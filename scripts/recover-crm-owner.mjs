import { pathToFileURL } from "node:url";
import { Client } from "pg";
import { hashPassword, validPassword, normalizeLogin, validLogin } from "../src/lib/auth/credentials.mjs";

// Operator-only: no HTTP route, runtime invocation or bypass code.
export async function recoverOwner(client, login, password, reference) {
  login = normalizeLogin(login);
  if (!validLogin(login) || !validPassword(password) || !/^[A-Z0-9-]{4,64}$/.test(reference)) {
    throw new Error("Invalid recovery input");
  }
  const passwordHash = await hashPassword(password);
  await client.query("begin");
  try {
    await client.query("select pg_advisory_xact_lock(734631, 1)");
    const { rows: [owner] } = await client.query("select id from crm_users where login=$1 and active and role='owner' for update", [login]);
    if (!owner) throw new Error("Recovery requires an existing active owner");
    await client.query("update crm_users set password_hash=$1,mfa_secret=null,mfa_last_step=-1 where id=$2", [passwordHash, owner.id]);
    await client.query("delete from crm_sessions where user_id=$1", [owner.id]);
    await client.query("delete from crm_recovery_codes where user_id=$1", [owner.id]);
    await client.query(`insert into audit_events(actor,target_user_id,action,metadata)
      values('operator',$1,'mfa.emergency_owner_recovery',jsonb_build_object('reference',$2::text))`, [owner.id, reference]);
    await client.query("commit");
  } catch (error) { await client.query("rollback"); throw error; }
}

async function main() {
  const [login, reference, acknowledgement, ...extra] = process.argv.slice(2);
  const connectionString = process.env.CRM_RECOVERY_DATABASE_URL;
  if (!connectionString || acknowledgement !== "--approved-emergency-recovery" || extra.length || process.stdin.isTTY) {
    throw new Error("Explicit operator database, login, incident reference, acknowledgement and private password stdin required");
  }
  const target = new URL(connectionString);
  if (!["postgres:", "postgresql:"].includes(target.protocol)) throw new Error("Invalid database scheme");
  let input = "";
  for await (const chunk of process.stdin.setEncoding("utf8")) {
    input += chunk;
    if (Buffer.byteLength(input) > 1026) throw new Error("Input too large");
  }
  const password = input.replace(/\r?\n$/, "");
  if (/[\r\n]/.test(password)) throw new Error("One password line required");
  const client = new Client({ connectionString, connectionTimeoutMillis: 5000 });
  try { await client.connect(); await recoverOwner(client, login, password, reference); }
  finally { await client.end(); }
  console.log("Owner recovered and sessions revoked. Mandatory MFA enrollment is required at next sign-in.");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => { console.error("Owner recovery failed; verify approved target and private input."); process.exitCode = 1; });
}
