import { test, expect, type Page, type BrowserContext } from "@playwright/test";
import { Pool } from "pg";
import { randomBytes, randomUUID } from "node:crypto";
import { assertLeadTestEnvironment, leadTestDatabase, leadTestAppUrl, leadTestAdminPassword } from "../../src/lib/lead-test-config.mjs";
import { decryptMfa, encryptMfa, newMfaSecret, recoveryHash, totp } from "../../src/lib/auth/mfa-crypto.mjs";
import { digest, fixtureCookie, staffFixtures } from "../crm-fixtures.mjs";
import { spawnSync } from "node:child_process";

let pool: Pool;
let id: string;
let login: string;
test.beforeEach(async ({ context }) => {
  assertLeadTestEnvironment();
  pool = new Pool(leadTestDatabase);
  id = randomUUID(); login = `mfa-${id}@example.invalid`;
  await pool.query(`insert into crm_users(id,login,display_name,role,password_hash)
    select $1,$2,'Synthetic MFA','owner',password_hash from crm_users where login=$3`, [id, login, staffFixtures.owner.login]);
  await pool.query("delete from rate_limit_buckets where bucket_key like 'login:%' or bucket_key like 'mfa:%'");
  await context.addInitScript(() => localStorage.setItem("trinity-crm-locale", "en"));
  await context.route("**/*", async route => {
    if (new URL(route.request().url()).origin !== leadTestAppUrl) throw new Error("MFA tests are loopback only");
    await route.continue();
  });
});
test.afterEach(async () => {
  await pool.query("update crm_users set active=false,role='manager' where id=$1", [id]);
  await pool.query("delete from crm_sessions where user_id=$1", [id]);
  await pool.end();
});
async function passwordLogin(page: Page, password = leadTestAdminPassword) {
  await page.goto("/admin/login");
  await page.getByLabel("Email", { exact: true }).fill(login);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/login\/mfa/);
}
async function cookie(context: BrowserContext) {
  return (await context.cookies()).find(c => c.name === "trinity_crm")!;
}
async function submit(page: Page, code: string) {
  const button = page.getByRole("button", { name: "Verify", exact: true });
  await expect(button).toBeEnabled();
  await page.locator('input[name="code"]').fill(code);
  const response = page.waitForResponse(r => r.request().method() === "POST" && r.url().includes("/admin/login/mfa"));
  await button.click();
  await (await response).finished();
}
async function enroll(page: Page) {
  await passwordLogin(page);
  const secret = (await page.getByTestId("mfa-setup-key").textContent())!;
  const otp = totp(secret).generate();
  await submit(page, otp);
  await expect(page.getByTestId("recovery-codes")).toBeVisible();
  const codes = (await page.getByTestId("recovery-codes").textContent())!.trim().split("\n");
  expect(codes).toHaveLength(10);
  return { secret, otp, codes };
}
async function preauth(enrolled = true) {
  const token = randomBytes(32).toString("base64url");
  const secret = encryptMfa(newMfaSecret(), id);
  if (enrolled) await pool.query("update crm_users set mfa_secret=coalesce(mfa_secret,$1) where id=$2", [secret,id]);
  await pool.query(`insert into crm_sessions(token_hash,user_id,scope,expires_at,pending_secret)
    values($1,$2,'mfa',now()+interval '10 minutes',$3)`, [digest(token),id,enrolled ? null : secret]);
  return { name: "trinity_crm", value: token, url: leadTestAppUrl };
}

test("password-only privileged sessions cannot access direct URLs, APIs or staff database mutations", async ({ page, context }) => {
  await pool.query("update crm_users set role='owner' where id=$1", [id]);
  await passwordLogin(page);
  const pre = await cookie(context);
  const row = (await pool.query("select scope,mfa_verified,extract(epoch from expires_at-issued_at)::int lifetime from crm_sessions where token_hash=$1", [digest(pre.value)])).rows[0];
  expect(row).toEqual({ scope: "mfa", mfa_verified: false, lifetime: 600 });
  for (const path of ["/api/admin/export", "/api/admin/reports/export"]) expect((await context.request.get(path)).status()).toBe(401);
  for (const path of ["/admin/leads", "/admin/staff", "/admin/dashboard", "/admin/reports", "/admin/targets", "/admin/work/tasks"]) {
    await page.goto(path); await expect(page).toHaveURL(/\/admin\/login/);
  }
  expect((await pool.query("select crm_change_staff($1,$2,'deactivate',null) result", [digest(pre.value), id])).rows[0].result).toBe("unavailable");
  expect((await pool.query("select active from crm_users where id=$1", [id])).rows[0].active).toBe(true);
});

test("enrollment confirms encrypted secret, hashes recovery codes and rotates a protected eight-hour session", async ({ page, context }) => {
  await passwordLogin(page);
  const old = await cookie(context);
  const secret = (await page.getByTestId("mfa-setup-key").textContent())!;
  expect((await pool.query("select mfa_secret from crm_users where id=$1", [id])).rows[0].mfa_secret).toBeNull();
  await submit(page, totp(secret).generate());
  await expect(page.getByTestId("recovery-codes")).toBeVisible();
  const codes = (await page.getByTestId("recovery-codes").textContent())!.trim().split("\n");
  const current = await cookie(context);
  expect(current.value).not.toBe(old.value);
  expect(current).toMatchObject({ httpOnly: true, secure: true, sameSite: "Lax" });
  expect((await pool.query("select 1 from crm_sessions where token_hash=$1", [digest(old.value)])).rowCount).toBe(0);
  const user = (await pool.query("select mfa_secret from crm_users where id=$1", [id])).rows[0];
  expect(user.mfa_secret).not.toContain(secret);
  expect(decryptMfa(user.mfa_secret, id)).toBe(secret);
  const hashes = (await pool.query("select code_hash from crm_recovery_codes where user_id=$1", [id])).rows.map(r=>r.code_hash).sort();
  expect(hashes).toEqual(codes.map(recoveryHash).sort());
  expect((await pool.query("select extract(epoch from expires_at-issued_at)::int lifetime,mfa_verified from crm_sessions where token_hash=$1", [digest(current.value)])).rows[0]).toEqual({ lifetime:28800,mfa_verified:true });
  await page.getByRole("link", { name: "Saved — continue" }).click();
  await expect(page).toHaveURL(/\/admin\/leads$/);
  const audit = JSON.stringify((await pool.query("select action,metadata from audit_events where target_user_id=$1", [id])).rows);
  expect(audit).toContain("mfa.enrolled");
  for (const value of [secret, ...codes, current.value]) expect(audit).not.toContain(value);
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toContain(secret);
});

test("incorrect and expired OTPs fail; verification is limited across replacement pre-auth sessions", async ({ page, context }) => {
  await passwordLogin(page);
  const secret = (await page.getByTestId("mfa-setup-key").textContent())!;
  await submit(page, totp(secret).generate({ timestamp: Date.now()-300000 }));
  await expect(page.locator("form").getByRole("alert")).toContainText("Invalid code");
  for (let i=0;i<4;i++) {
    await submit(page,"invalid");
    await expect(page.locator("form").getByRole("alert")).toContainText("Invalid code");
    expect((await pool.query("select sum(count)::int attempts from rate_limit_buckets where bucket_key=$1",[`mfa:account:${id}`])).rows[0].attempts).toBe(i+2);
  }
  await context.addCookies([await preauth(false)]);
  await page.goto("/admin/login/mfa");
  await submit(page,"invalid");
  await expect(page.locator("form").getByRole("alert")).toContainText("Too many attempts");
  expect((await pool.query("select mfa_secret from crm_users where id=$1", [id])).rows[0].mfa_secret).toBeNull();
});

test("OTP replay is rejected across sessions and concurrent verification has one winner", async ({ page, context }) => {
  const { otp } = await enroll(page);
  await context.addCookies([await preauth()]); await page.goto("/admin/login/mfa");
  await submit(page,otp); await expect(page.locator("form").getByRole("alert")).toContainText("Invalid code");
  const { mfa_secret: secret, mfa_last_step: step } = (await pool.query("select mfa_secret,mfa_last_step from crm_users where id=$1", [id])).rows[0];
  await expect.poll(()=>Math.floor(Date.now()/30000), { timeout:35000 }).toBeGreaterThan(step);
  const sessions = await Promise.all([preauth(),preauth()]);
  const result = await Promise.all(sessions.map(s=>pool.query("select crm_complete_mfa($1,$2,$3,$4,'[]',null,null) ok",
    [digest(s.value),secret,Math.floor(Date.now()/30000),digest(randomUUID())])));
  expect(result.map(r=>r.rows[0].ok).sort()).toEqual([false,true]);
});

test("recovery revokes every session and requires a newly confirmed authenticator", async ({ page, context }) => {
  const { codes, secret: original } = await enroll(page);
  const old = await cookie(context);
  await passwordLogin(page);
  await page.locator('input[name="recovery"]').check(); await submit(page,codes[0]);
  await expect(page.getByTestId("mfa-setup-key")).toBeVisible();
  const replacement = await cookie(context);
  expect(replacement.value).not.toBe(old.value);
  expect((await pool.query("select 1 from crm_sessions where token_hash=$1",[digest(old.value)])).rowCount).toBe(0);
  expect((await context.request.get("/api/admin/export")).status()).toBe(401);
  expect((await pool.query("select 1 from crm_recovery_codes where user_id=$1",[id])).rowCount).toBe(0);
  const secret = (await page.getByTestId("mfa-setup-key").textContent())!; expect(secret).not.toBe(original);
  await submit(page,totp(secret).generate()); await expect(page.getByTestId("recovery-codes")).toBeVisible();
  await passwordLogin(page); await page.locator('input[name="recovery"]').check(); await submit(page,codes[0]);
  await expect(page.locator("form").getByRole("alert")).toContainText("Invalid code");
});

test("concurrent recovery-code consumption succeeds exactly once and invalidates sibling challenges", async ({ page }) => {
  const { codes } = await enroll(page);
  const sessions = await Promise.all([preauth(),preauth()]);
  const secret = (await pool.query("select mfa_secret from crm_users where id=$1",[id])).rows[0].mfa_secret;
  const result = await Promise.all(sessions.map(s=>pool.query("select crm_complete_mfa($1,$2,null,$3,'[]',$4,$5) ok",
    [digest(s.value),secret,digest(randomUUID()),recoveryHash(codes[0]),encryptMfa(newMfaSecret(),id)])));
  expect(result.map(r=>r.rows[0].ok).sort()).toEqual([false,true]);
  expect((await pool.query("select scope,mfa_verified from crm_sessions where user_id=$1",[id])).rows).toEqual([{ scope:"mfa",mfa_verified:false }]);
  expect((await pool.query("select 1 from audit_events where target_user_id=$1 and action='mfa.recovered'",[id])).rowCount).toBe(1);
});

test("stale server actions cannot use a pre-authentication session", async ({ page, context }) => {
  await context.addCookies([await fixtureCookie(pool)]); await page.goto("/admin/staff");
  const form = page.locator("form").filter({ has: page.getByRole("button", { name:"Create account" }) });
  // The action reference was delivered to an authenticated owner before the cookie changed.
  await form.getByLabel("Email").fill(`blocked-${id}@example.invalid`);
  await form.getByLabel("Name", { exact: true }).fill("Forbidden staff");
  await form.getByLabel("New password").fill(leadTestAdminPassword);
  await context.addCookies([await preauth()]);
  await form.getByRole("button", { name:"Create account" }).click();
  await expect(form.getByRole("alert")).toBeVisible();
  expect((await pool.query("select 1 from crm_users where login=$1",[`blocked-${id}@example.invalid`])).rowCount).toBe(0);
});

test("expired and deactivated challenges fail closed; live MFA removal revokes access", async ({ page, context }) => {
  await enroll(page);
  await pool.query("update crm_users set mfa_secret=null where id=$1",[id]);
  await page.goto("/admin/leads"); await expect(page).toHaveURL(/\/admin\/login/);
  const pre = await preauth(); await context.addCookies([pre]);
  await pool.query("update crm_sessions set issued_at=now()-interval '11 minutes',expires_at=now()-interval '1 minute' where token_hash=$1",[digest(pre.value)]);
  await page.goto("/admin/login/mfa"); await expect(page).toHaveURL(/\/admin\/login$/);
  await context.addCookies([await preauth()]); await pool.query("update crm_users set active=false where id=$1",[id]);
  await page.goto("/admin/login/mfa"); await expect(page).toHaveURL(/\/admin\/login$/);
});

test("emergency owner recovery is audited, revokes sessions and returns to mandatory enrollment", async ({ page, context }) => {
  await pool.query("update crm_users set role='owner' where id=$1",[id]);
  await enroll(page); const old = await cookie(context);
  const password = "Synthetic-Recovered-Password-879!";
  const recovery = spawnSync(process.execPath, ["scripts/recover-crm-owner.mjs", login, "LOCAL-REHEARSAL", "--approved-emergency-recovery"], {
    input: password, encoding: "utf8", env: { ...process.env, CRM_RECOVERY_DATABASE_URL: process.env.DATABASE_URL },
  });
  expect(recovery.status, recovery.stderr).toBe(0);
  expect((await pool.query("select role,active,mfa_secret from crm_users where id=$1",[id])).rows[0]).toEqual({ role:"owner",active:true,mfa_secret:null });
  expect((await pool.query("select 1 from crm_sessions where token_hash=$1",[digest(old.value)])).rowCount).toBe(0);
  expect((await pool.query("select 1 from crm_recovery_codes where user_id=$1",[id])).rowCount).toBe(0);
  await passwordLogin(page,password); await expect(page.getByTestId("mfa-setup-key")).toBeVisible();
  expect((await context.request.get("/api/admin/export")).status()).toBe(401);
  const audit = (await pool.query("select actor,metadata from audit_events where target_user_id=$1 and action='mfa.emergency_owner_recovery'",[id])).rows;
  expect(audit).toEqual([{ actor:"operator", metadata:{ reference:"LOCAL-REHEARSAL" } }]);
});

test("Arabic enrollment and verification remain usable without persisting secrets", async ({ page }) => {
  await page.addInitScript(()=>localStorage.setItem("trinity-crm-locale","ar"));
  await page.context().addCookies([await preauth(false)]); await page.goto("/admin/login/mfa");
  await expect(page.getByRole("heading",{ name:"التحقق بخطوتين" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir","rtl");
  const secret=(await page.getByTestId("mfa-setup-key").textContent())!;
  await page.locator('input[name="code"]').fill(totp(secret).generate());
  await page.getByRole("button",{name:"تأكيد",exact:true}).click();
  await expect(page.getByRole("heading",{name:"رموز الاسترداد"})).toBeVisible();
  expect(await page.evaluate(()=>JSON.stringify({...localStorage}))).not.toContain(secret);
});

test("unenrolled manager signs in without MFA and cannot administer accounts or export", async ({ page, context }) => {
  await pool.query("update crm_users set role='manager' where id=$1", [id]);
  await page.goto('/admin/login');
  await page.getByLabel('Email', { exact: true }).fill(login);
  await page.getByLabel('Password', { exact: true }).fill(leadTestAdminPassword);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/leads$/);
  const token = (await cookie(context)).value;
  expect((await pool.query("select scope,mfa_verified,extract(epoch from expires_at-issued_at)::int lifetime from crm_sessions where token_hash=$1", [digest(token)])).rows[0]).toEqual({ scope: 'full', mfa_verified: false, lifetime: 28800 });
  for (const path of ['/api/admin/export','/api/admin/reports/export']) expect((await context.request.get(path)).status()).toBe(403);
  await page.goto('/admin/staff');
  await expect(page.getByRole('button', { name: 'Create account', exact: true })).toHaveCount(0);
  expect((await pool.query("select crm_change_staff($1,$2,'role','owner') result", [digest(token), id])).rows[0].result).toBe('unavailable');
  const owner = await fixtureCookie(pool);
  expect((await pool.query("select crm_change_staff($1,$2,'role','owner') result", [digest(owner.value), id])).rows[0].result).toBe('ok');
  expect((await pool.query('select 1 from crm_sessions where token_hash=$1', [digest(token)])).rowCount).toBe(0);
  // Even a forged old password-only session is denied by the live owner check.
  await pool.query("insert into crm_sessions(token_hash,user_id,expires_at) values($1,$2,now()+interval '1 hour')", [digest(token),id]);
  expect((await context.request.get('/api/admin/export')).status()).toBe(401);
  await passwordLogin(page);
  await expect(page.getByTestId('mfa-setup-key')).toBeVisible();
});

test("enrolled manager retains factor and cannot bypass recovery by restarting password login", async ({ page }) => {
  const { codes } = await enroll(page);
  await pool.query("update crm_users set role='manager' where id=$1", [id]);
  await passwordLogin(page);
  await expect(page.getByTestId('mfa-setup-key')).toHaveCount(0);
  await page.locator('input[name="recovery"]').check(); await submit(page, codes[0]);
  await expect(page.getByTestId('mfa-setup-key')).toBeVisible();
  expect((await pool.query('select mfa_required from crm_users where id=$1',[id])).rows[0].mfa_required).toBe(true);
  await passwordLogin(page);
  await expect(page.getByTestId('mfa-setup-key')).toBeVisible();
  const secret = (await page.getByTestId('mfa-setup-key').textContent())!;
  await submit(page, totp(secret).generate());
  await expect(page.getByTestId('recovery-codes')).toBeVisible();
});
