import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import {
  assertLeadTestEnvironment, leadTestAppUrl, leadTestEnvironment,
} from "../src/lib/lead-test-config.mjs";

export const staffFixtures = {
  owner: { login: leadTestEnvironment.ADMIN_EMAIL, name: "Synthetic Owner", role: "owner" },
  manager: { login: "manager@example.invalid", name: "Synthetic Manager", role: "manager",
    id: "28b67f88-f63a-4a06-a359-dbf9331135e8" },
  assigned: { login: "rep-one@example.invalid", name: "Test Follow-up Owner", role: "representative",
    id: "28b67f88-f63a-4a06-a359-dbf9331135e9" },
  other: { login: "rep-two@example.invalid", name: "Synthetic Second Representative", role: "representative",
    id: "28b67f88-f63a-4a06-a359-dbf9331135ea" },
  inactive: { login: "inactive@example.invalid", name: "Synthetic Inactive Staff", role: "representative",
    id: "28b67f88-f63a-4a06-a359-dbf9331135eb" },
};

export function digest(token) {
  return createHash("sha256").update(token).digest("hex");
}

// Deliberately aged sessions and isolated actor fixtures use the guarded DB.
// No application route creates or accepts a test-only session.
/** @param {import("pg").Pool} pool @param {string} [login] @param {number} [age] */
export async function fixtureCookie(pool, login = staffFixtures.owner.login, age = 0, env = process.env) {
  assertLeadTestEnvironment(env);
  const token = randomBytes(32).toString("base64url");
  const result = await pool.query(`
    insert into crm_sessions (token_hash, user_id, issued_at, expires_at, mfa_verified)
    select $1, id, statement_timestamp() - make_interval(secs => $2),
      statement_timestamp() - make_interval(secs => $2) + interval '8 hours', role in ('owner', 'manager')
    from crm_users where login = $3
  `, [digest(token), age, login]);
  assert.equal(result.rowCount, 1);
  return { name: "trinity_crm", value: token, url: leadTestAppUrl };
}
