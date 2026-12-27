import { encryptMfa, newMfaSecret } from "../src/lib/auth/mfa-crypto.mjs";
import assert from "node:assert/strict";
import { provisionFirstOwner } from "../scripts/bootstrap-crm-owner.mjs";
import { assertLeadTestEnvironment, leadTestAdminPassword } from "../src/lib/lead-test-config.mjs";
import { staffFixtures } from "./crm-fixtures.mjs";

export async function prepareCrmFixtures(pool, env) {
  assertLeadTestEnvironment(env);
  const client = await pool.connect();
  try {
    const { owner, ...accounts } = staffFixtures;
    await provisionFirstOwner(client, owner.login, owner.name, leadTestAdminPassword);
    await assert.rejects(provisionFirstOwner(client, owner.login, owner.name, leadTestAdminPassword),
      { message: "Bootstrap requires an empty staff table" });
    assert.equal((await client.query("select 1 from audit_events where action = 'staff.owner_bootstrapped'")).rowCount, 1);
    for (const account of Object.values(accounts)) {
      await client.query(`
        insert into crm_users (id, login, display_name, role, password_hash, active)
        select $1, $2, $3, $4, password_hash, $5 from crm_users where login = $6
      `, [account.id, account.login, account.name, account.role, account !== accounts.inactive, owner.login]);
    }
    const privileged = await client.query("select id from crm_users where role in ('owner','manager')");
    for (const { id } of privileged.rows) {
      await client.query("update crm_users set mfa_secret = $1 where id = $2", [encryptMfa(newMfaSecret(), id, env), id]);
    }
    console.log("Verified explicit audited bootstrap, repeat bootstrap denial and disposable named staff setup");
  } finally {
    client.release();
  }
}
