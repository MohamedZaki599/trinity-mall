import { pathToFileURL } from "node:url";
import { Client } from "pg";
import { hashPassword, normalizeLogin, validLogin, validPassword } from "../src/lib/auth/credentials.mjs";

export async function provisionFirstOwner(client, login, name, password) {
  login = normalizeLogin(login);
  name = name.trim();
  if (!validLogin(login) || !name || name.length > 120 || !validPassword(password)) {
    throw new Error("Invalid owner information");
  }

  const passwordHash = await hashPassword(password);
  await client.query("begin");
  try {
    await client.query("select pg_advisory_xact_lock(734631, 1)");
    await client.query("lock table crm_users in share row exclusive mode");
    const { rows: [{ existing }] } = await client.query("select exists(select 1 from crm_users) as existing");
    if (existing) throw new Error("Bootstrap requires an empty staff table");
    await client.query(`
      with created as (
        insert into crm_users (login, display_name, password_hash, role)
        values ($1, $2, $3, 'owner') returning id
      )
      insert into audit_events (actor, target_user_id, action)
      select 'operator', id, 'staff.owner_bootstrapped' from created
    `, [login, name, passwordHash]);
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  }
}

async function main() {
  const [login, name, ...extra] = process.argv.slice(2);
  const connectionString = process.env.CRM_BOOTSTRAP_DATABASE_URL;
  if (!connectionString || !login || !name || extra.length || process.stdin.isTTY) {
    throw new Error("Provide the approved explicit DB URL via environment, login and name as arguments, and password via a private stdin pipe.");
  }
  const target = new URL(connectionString);
  if (!["postgres:", "postgresql:"].includes(target.protocol)) throw new Error("Invalid database scheme");
  let input = "";
  for await (const chunk of process.stdin.setEncoding("utf8")) {
    input += chunk;
    if (Buffer.byteLength(input) > 1026) throw new Error("Password input is too large");
  }
  const password = input.replace(/\r?\n$/, "");
  if (password.includes("\r") || password.includes("\n")) throw new Error("Password input must be one line");

  const client = new Client({ connectionString, connectionTimeoutMillis: 5000 });
  try {
    await client.connect();
    await provisionFirstOwner(client, login, name, password);
    console.log("Initial owner provisioned and audited.");
  } finally {
    await client.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => {
    console.error("Owner bootstrap failed. Verify the approved database, applied migrations, empty staff table, and input.");
    process.exitCode = 1;
  });
}
