import { finishMfa } from "../mfa-login";
import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { sealData } from "iron-session";
import { Pool } from "pg";
import { digest, fixtureCookie, staffFixtures } from "../crm-fixtures.mjs";
import {
  assertLeadTestEnvironment, leadTestAdminPassword, leadTestAppUrl, leadTestDatabase, leadTestEnvironment,
} from "../../src/lib/lead-test-config.mjs";

const { owner, manager, assigned, other, inactive } = staffFixtures;
const exportPath = "/api/admin/export";
const leadPath = "/admin/leads";
const staffPath = "/admin/staff";
let pool: Pool;

async function restrictToLocalApp(context: BrowserContext) {
  await context.route("**/*", async (route) => {
    if (new URL(route.request().url()).origin !== leadTestAppUrl) {
      await route.abort();
      throw new Error("CRM browser requests must stay on the guarded loopback origin");
    }
    await route.continue();
  });
}

test.beforeEach(async ({ context }) => {
  assertLeadTestEnvironment();
  pool = new Pool(leadTestDatabase);
  await restrictToLocalApp(context);
  await context.addInitScript(() => localStorage.setItem("trinity-crm-locale", "en"));
});

test.afterEach(async () => pool.end());

async function login(page: Page, email: string, password = leadTestAdminPassword) {
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

async function ownerPage(page: Page) {
  await page.context().addCookies([await fixtureCookie(pool, owner.login)]);
  await page.goto(staffPath);
  await expect(page.getByRole("heading", { name: "Staff accounts" })).toBeVisible();
}

async function newLead(name: string, user: string | null = null, legacy: string | null = null) {
  const { rows: [lead] } = await pool.query(
    `insert into enquiries (name, phone_e164, category, consent_at, consent_policy_version, assigned_user_id, assigned_to)
     values ($1, '+201012345622', 'buy', now(), 'test-v1', $2, $3) returning id`,
    [name, user, legacy],
  );
  return lead.id as string;
}

function leadRow(page: Page, name: string) {
  return page.getByRole("row").filter({ hasText: name });
}

async function pasteSession(context: BrowserContext, login: string) {
  const cookie = await fixtureCookie(pool, login);
  await context.addCookies([cookie]);
  return cookie;
}

test("three named roles authenticate and CRM defaults to Arabic independently of public language", async ({ page, context }) => {
  await pool.query("delete from rate_limit_buckets where bucket_key like 'login:%' or bucket_key like 'mfa:%'");
  await context.setExtraHTTPHeaders({ "x-forwarded-for": "192.0.2.170" });
  for (const [account, role] of [[owner, "System owner"], [manager, "Sales manager"], [assigned, "Sales representative"]] as const) {
    await login(page, account.login);
    if (account.role !== "representative") await finishMfa(page, account.login);
    await expect(page).toHaveURL(/\/admin\/leads$/);
    await expect(page.getByRole("navigation", { name: "CRM navigation" })).toContainText(role);
    await expect(page.getByRole("navigation", { name: "CRM navigation" })).toContainText(account.name);
    const session = (await context.cookies()).find((cookie) => cookie.name === "trinity_crm");
    expect(session).toMatchObject({ httpOnly: true, secure: true, sameSite: "Lax" });
  }
  const fresh = await page.context().browser()!.newContext();
  try {
    await restrictToLocalApp(fresh);
    const arabic = await fresh.newPage();
    await arabic.addInitScript(() => localStorage.setItem("trinity-locale", "en"));
    await arabic.goto(`${leadTestAppUrl}/admin/login`);
    await expect(arabic.getByRole("button", { name: "تسجيل الدخول" })).toBeVisible();
    await expect(arabic.locator("html")).toHaveAttribute("dir", "rtl");
    await arabic.locator(".login-shell").getByRole("button", { name: "English" }).click();
    await expect(arabic.locator("html")).toHaveAttribute("dir", "ltr");
  } finally {
    await fresh.close();
  }
});

test("unknown, invalid and inactive logins are generic and both rate buckets apply", async ({ page, context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": "192.0.2.171" });
  const errors = [
    [manager.login, "Synthetic incorrect password"],
    ["unknown@example.invalid", leadTestAdminPassword],
    [inactive.login, leadTestAdminPassword],
  ];
  for (const [email, password] of errors) {
    await login(page, email, password);
    await expect(page.locator(".login-shell").getByRole("alert")).toHaveText("Invalid email or password.");
    expect((await context.cookies()).find(({ name }) => name === "trinity_crm")).toBeUndefined();
  }
  for (let i = 0; i < 3; i++) {
    await login(page, `attempt-${i}@example.invalid`);
    await expect(page.locator(".login-shell").getByRole("alert")).toContainText(i === 2 ? "Too many attempts" : "Invalid email");
  }
  for (let i = 0; i < 6; i++) {
    await context.setExtraHTTPHeaders({ "x-forwarded-for": `192.0.2.${180 + i}` });
    await login(page, "normalized-quota@example.invalid");
    await expect(page.locator(".login-shell").getByRole("alert")).toContainText(i === 5 ? "Too many attempts" : "Invalid email");
  }
});

test("login rotates the presented session, logout revokes its copy and legacy seals are rejected", async ({ page, context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": "192.0.2.172" });
  const previous = await pasteSession(context, manager.login);
  await login(page, manager.login);
  await finishMfa(page, manager.login);
  await expect(page).toHaveURL(/\/admin\/leads$/);
  const current = (await context.cookies()).find(({ name }) => name === previous.name)!;
  expect(current.value).not.toBe(previous.value);
  expect((await pool.query("select 1 from crm_sessions where token_hash = $1", [digest(previous.value)])).rowCount).toBe(0);
  const stored = await pool.query(`select extract(epoch from expires_at - issued_at)::int as lifetime
    from crm_sessions where token_hash = $1`, [digest(current.value)]);
  expect(stored.rows).toEqual([{ lifetime: 28800 }]);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);
  expect((await context.cookies()).find(({ name }) => name === previous.name)).toBeUndefined();
  await context.addCookies([current]);
  await page.goto(leadPath);
  await expect(page).toHaveURL(/reason=session/);
  const legacy = await sealData({ admin: { email: owner.login, loggedInAt: Date.now() } },
    { password: leadTestEnvironment.SESSION_SECRET });
  await context.clearCookies();
  await context.addCookies([{ name: "trinity_admin", value: legacy, url: leadTestAppUrl }]);
  await page.goto(leadPath);
  await expect(page).toHaveURL(/\/admin\/login/);
  expect((await context.request.get(exportPath)).status()).toBe(401);
});

test("owner and manager see the queue, reps see only assigned rows in HTML, search, counts and pagination", async ({ page, context }) => {
  const mine = "Synthetic Scope Mine";
  const theirs = "Synthetic Scope Another";
  const open = "Synthetic Scope Unassigned";
  await newLead(mine, assigned.id);
  const theirsId = await newLead(theirs, other.id);
  await newLead(open, null, "Synthetic Unverified Legacy Label");
  for (const account of [owner, manager]) {
    await pasteSession(context, account.login);
    await page.goto(`${leadPath}?q=Synthetic%20Scope`);
    for (const name of [mine, theirs, open]) await expect(leadRow(page, name)).toBeVisible();
    await expect(page.getByText("Notifications queued or processing")).toBeVisible();
  }
  await pasteSession(context, assigned.login);
  const response = await page.goto(`${leadPath}?q=Synthetic%20Scope`);
  await expect(leadRow(page, mine)).toBeVisible();
  await expect(page.locator(".lead-meter:visible span")).toHaveText("1");
  await expect(page.getByText("Notifications queued or processing")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Export CSV" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Staff accounts" })).toHaveCount(0);
  const html = await response!.text();
  for (const secret of [theirs, theirsId, open, "Synthetic Unverified Legacy Label"]) expect(html).not.toContain(secret);
  await page.goto(`${leadPath}?q=Synthetic%20Scope&followUp=unassigned&status=new`);
  await expect(page.locator(".lead-meter:visible span")).toHaveText("0");
  await page.goto(`${leadPath}?q=Synthetic%20Scope&page=2`);
  await expect(page.locator("tbody tr")).toHaveCount(0);
  expect((await context.request.get(`${leadPath}/${theirsId}`)).status()).toBe(404);
  await page.goto(staffPath);
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("This page is available to system owners only.");
  expect((await context.request.get("/admin/register")).status()).toBe(404);
});

test("owner and manager assign, inactive targets fail, and a stale rep cannot write after reassignment", async ({ page, context }) => {
  const name = "Synthetic Named Assignment";
  const id = await newLead(name, null, "Historical Sales Label");
  await pasteSession(context, owner.login);
  await page.goto(`${leadPath}?q=${encodeURIComponent(name)}`);
  const row = leadRow(page, name);
  const assign = async (target: string) => {
    await row.getByLabel("Owner").selectOption(target);
    await row.getByRole("button", { name: "Save follow-up" }).click();
    await expect(row.getByRole("status")).toContainText("Follow-up saved");
  };
  await assign(assigned.id);
  await pasteSession(context, assigned.login);
  await page.reload();
  await expect(row).toBeVisible();
  await expect(row.getByLabel("Owner")).toHaveCount(0);
  await row.getByLabel("Next follow-up").fill("2032-01-15T14:00");
  await row.getByRole("button", { name: "Save follow-up" }).click();
  await expect(row.getByRole("status")).toContainText("Follow-up saved");
  await row.locator("form.lead-follow-up-editor").evaluate((form, target) => {
    const input = document.createElement("input");
    input.name = "assignedUserId";
    input.value = target;
    form.append(input);
  }, other.id);
  await row.getByRole("button", { name: "Save follow-up" }).click();
  await expect(row.getByRole("alert")).toContainText("permission to assign");
  await pasteSession(context, manager.login);
  await page.reload();
  await row.getByLabel("Owner").evaluate((select, target) => {
    (select as HTMLSelectElement).add(new Option("Inactive fixture", target, true, true));
  }, inactive.id);
  await row.getByRole("button", { name: "Save follow-up" }).click();
  await expect(row.getByRole("alert")).toContainText("no longer available");
  await assign(other.id);
  await pasteSession(context, assigned.login);
  await row.getByLabel("Lead status").selectOption("contacted");
  await expect(row.getByRole("alert").filter({ hasText: "Unable to update status" })).toBeVisible();
  await page.reload();
  await expect(row).toHaveCount(0);
  expect((await pool.query("select assigned_user_id, assigned_to, status from enquiries where id = $1", [id])).rows)
    .toEqual([{ assigned_user_id: other.id, assigned_to: "Historical Sales Label", status: "new" }]);
  const audit = await pool.query(`select actor_user_id, metadata from audit_events where enquiry_id = $1
    and action = 'enquiry.follow_up_changed' order by created_at`, [id]);
  expect(audit.rows.map(({ actor_user_id }) => actor_user_id)).toEqual([
    (await pool.query("select id from crm_users where login = $1", [owner.login])).rows[0].id,
    assigned.id, manager.id,
  ]);
});

test("owner exports with audit and cache protection, other roles and guests receive no data", async ({ context }) => {
  const name = "Synthetic Restricted Export";
  await newLead(name);
  for (const account of [manager, assigned]) {
    await pasteSession(context, account.login);
    const denied = await context.request.get(exportPath);
    expect(denied.status()).toBe(403);
    expect(await denied.text()).not.toContain(name);
    expect(denied.headers()["cache-control"]).toContain("no-store");
  }
  await context.clearCookies();
  expect((await context.request.get(exportPath)).status()).toBe(401);
  await pasteSession(context, owner.login);
  const before = (await pool.query("select count(*)::int as total from audit_events where action = 'enquiry.exported'")).rows[0].total;
  const csv = await context.request.get(exportPath);
  expect(csv.status()).toBe(200);
  expect(await csv.text()).toContain(name);
  expect(csv.headers()["cache-control"]).toContain("no-store");
  expect((await pool.query(`select count(*)::int as total from audit_events a join crm_users u on u.id = a.actor_user_id
    where a.action = 'enquiry.exported' and u.login = $1`, [owner.login])).rows[0].total).toBe(before + 1);
  await pool.query("alter table audit_events add constraint crm_export_test_failure check (action <> 'enquiry.exported') not valid");
  try {
    const rejected = await context.request.get(exportPath);
    expect(rejected.status()).toBe(503);
    expect(await rejected.text()).not.toContain(name);
  } finally {
    await pool.query("alter table audit_events drop constraint crm_export_test_failure");
  }
});

test("owner staff lifecycle revokes sessions and preserves attributed history", async ({ page, context }) => {
  const loginName = "lifecycle@example.invalid";
  const display = "Synthetic Lifecycle Staff";
  const alternate = leadTestAdminPassword + "-replacement";
  await ownerPage(page);
  const ownerCookie = (await context.cookies()).find(({ name }) => name === "trinity_crm")!;
  const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Create account" }) });
  async function fillCreate(email: string) {
    await form.getByLabel("Name", { exact: true }).fill(display);
    await form.getByLabel("Email", { exact: true }).fill(email);
    await form.getByLabel("New password").fill(leadTestAdminPassword);
  }
  for (const account of [manager, assigned]) {
    await context.addCookies([ownerCookie]);
    await page.goto(staffPath);
    await fillCreate(loginName);
    await pasteSession(context, account.login);
    await form.getByRole("button", { name: "Create account" }).click();
    await expect(form.getByRole("alert")).toContainText("owner account");
  }
  expect((await pool.query("select id from crm_users where login = $1", [loginName])).rowCount).toBe(0);
  await context.addCookies([ownerCookie]);
  await page.goto(staffPath);
  await fillCreate(loginName.toUpperCase());
  await form.getByRole("button", { name: "Create account" }).click();
  await expect(form.getByRole("status")).toHaveText("Saved.");
  await fillCreate(loginName);
  await form.getByRole("button", { name: "Create account" }).click();
  await expect(form.getByRole("alert")).toContainText("already in use");
  const { rows: [account] } = await pool.query("select id, password_hash from crm_users where login = $1", [loginName]);
  expect(account.password_hash).toMatch(/^\$argon2id\$/);

  const actions = page.locator("details").filter({ hasText: display });
  async function editAsOwner() {
    await context.addCookies([ownerCookie]);
    const result = await page.goto(staffPath);
    expect(await result!.text()).not.toContain(account.password_hash);
    await actions.locator("summary").click();
  }
  async function expectRevoked(cookie: Awaited<ReturnType<typeof fixtureCookie>>) {
    expect((await pool.query("select 1 from crm_sessions where token_hash = $1", [digest(cookie.value)])).rowCount).toBe(0);
    await context.addCookies([cookie]);
    expect((await context.request.get(exportPath)).status()).toBe(401);
  }
  async function openStaffActions() {
    if (!(await actions.evaluate((element) => (element as HTMLDetailsElement).open))) {
      await actions.locator(":scope > summary").click();
    }
  }

  let subjectCookie = await fixtureCookie(pool, loginName);
  await editAsOwner();
  await actions.getByRole("button", { name: "Revoke sessions" }).click();
  await expect(actions.getByRole("status")).toHaveText("Saved.");
  await expectRevoked(subjectCookie);
  subjectCookie = await fixtureCookie(pool, loginName);

  await editAsOwner();
  await actions.getByLabel("Role").selectOption("manager");
  await pasteSession(context, assigned.login);
  await actions.getByRole("button", { name: "Save role" }).click();
  await expect(actions.getByRole("alert")).toContainText("owner account");
  expect((await pool.query("select role from crm_users where id = $1", [account.id])).rows[0].role).toBe("representative");
  await editAsOwner();
  await actions.getByLabel("Role").selectOption("manager");
  await actions.getByRole("button", { name: "Save role" }).click();
  await expect(actions.getByRole("status")).toHaveText("Saved.");
  await expectRevoked(subjectCookie);
  subjectCookie = await fixtureCookie(pool, loginName);

  await editAsOwner();
  await actions.getByLabel("New password").fill(alternate);
  await actions.getByRole("button", { name: "Replace password" }).click();
  await expect(actions.getByRole("status")).toHaveText("Saved.");
  await expectRevoked(subjectCookie);
  await context.setExtraHTTPHeaders({ "x-forwarded-for": "192.0.2.173" });
  await login(page, loginName);
  await expect(page.locator(".login-shell").getByRole("alert")).toHaveText("Invalid email or password.");
  await login(page, loginName, alternate);
  // Newly created, unenrolled managers use the approved password-only policy.
  await expect(page).toHaveURL(/\/admin\/leads$/);
  const roleBefore = page.getByRole("navigation", { name: "CRM navigation" });
  await expect(roleBefore).toContainText("Sales manager");
  subjectCookie = await fixtureCookie(pool, loginName);

  await editAsOwner();
  page.once("dialog", (dialog) => dialog.accept());
  await actions.getByRole("button", { name: "Deactivate account" }).click();
  await openStaffActions();
  await expect(actions.getByRole("status")).toHaveText("Saved.");
  await expectRevoked(subjectCookie);
  await login(page, loginName, alternate);
  await expect(page.locator(".login-shell").getByRole("alert")).toHaveText("Invalid email or password.");

  await editAsOwner();
  await actions.getByRole("button", { name: "Reactivate account" }).click();
  await openStaffActions();
  await expect(actions.getByRole("status")).toHaveText("Saved.");
  await login(page, loginName, alternate);
  // Newly created, unenrolled managers use the approved password-only policy.
  await expect(page).toHaveURL(/\/admin\/leads$/);
  const { rows: events } = await pool.query(`select a.action, a.metadata, u.login from audit_events a
    join crm_users u on u.id = a.actor_user_id where a.target_user_id = $1 and a.action like 'staff.%' order by a.created_at`, [account.id]);
  expect(events.map(({ action, login }) => [action, login])).toEqual([
    "staff.created", "staff.sessions_revoked", "staff.role_changed", "staff.password_reset",
    "staff.deactivated", "staff.reactivated",
  ].map((action) => [action, owner.login]));
  const recorded = JSON.stringify(events);
  for (const secret of [account.password_hash, alternate, subjectCookie.value, digest(subjectCookie.value)]) {
    expect(recorded).not.toContain(secret);
  }
});

test("the last active owner cannot be deactivated or demoted", async ({ page }) => {
  await ownerPage(page);
  const card = page.locator("details").filter({ hasText: owner.name });
  await card.locator("summary").click();
  page.once("dialog", (dialog) => dialog.accept());
  await card.getByRole("button", { name: "Deactivate account" }).click();
  if (!(await card.evaluate((element) => (element as HTMLDetailsElement).open))) {
    await card.locator(":scope > summary").click();
  }
  await expect(card.getByRole("alert")).toContainText("At least one active owner");
  await card.getByLabel("Role").selectOption("manager");
  await card.getByRole("button", { name: "Save role" }).click();
  if (!(await card.evaluate((element) => (element as HTMLDetailsElement).open))) {
    await card.locator(":scope > summary").click();
  }
  await expect(card.getByRole("alert").filter({ hasText: "At least one active owner" })).toHaveCount(2);
  expect((await pool.query("select role, active from crm_users where login = $1", [owner.login])).rows)
    .toEqual([{ role: "owner", active: true }]);
});

test("a representative mutation waiting on a reassigning transaction cannot commit", async ({ page, context }) => {
  const name = "Synthetic Reassignment Race";
  const id = await newLead(name, assigned.id);
  await pasteSession(context, assigned.login);
  await page.goto(`${leadPath}?q=${encodeURIComponent(name)}`);
  const row = leadRow(page, name);
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("update enquiries set assigned_user_id = $1 where id = $2", [other.id, id]);
    await row.getByLabel("Lead status").selectOption("contacted");
    await expect.poll(async () => (await pool.query(`select count(*)::int as waiting from pg_stat_activity
      where datname = current_database() and wait_event_type = 'Lock' and query like '%enquiry.status_changed%'`)).rows[0].waiting).toBe(1);
    await client.query("commit");
    await expect(row.getByRole("alert")).toContainText("Unable to update status");
    expect((await pool.query("select status, assigned_user_id from enquiries where id = $1", [id])).rows)
      .toEqual([{ status: "new", assigned_user_id: other.id }]);
    expect((await pool.query("select id from audit_events where enquiry_id = $1", [id])).rowCount).toBe(0);
  } finally {
    await client.query("rollback");
    client.release();
  }
});

test("deactivation racing a lead update revokes the browser and leaves a manager-visible inactive assignment", async ({ page, context }) => {
  const name = "Synthetic Account Revocation Race";
  const id = await newLead(name, other.id);
  await pasteSession(context, other.login);
  await page.goto(`${leadPath}?q=${encodeURIComponent(name)}`);
  const row = leadRow(page, name);
  const ownerCookie = await fixtureCookie(pool, owner.login);
  const client = await pool.connect();
  try {
    await client.query("begin");
    const result = await client.query("select crm_change_staff($1, $2, 'deactivate', null) as result",
      [digest(ownerCookie.value), other.id]);
    expect(result.rows).toEqual([{ result: "ok" }]);
    await row.getByLabel("Lead status").selectOption("contacted");
    await expect.poll(async () => (await pool.query(`select count(*)::int as waiting from pg_stat_activity
      where datname = current_database() and wait_event_type = 'Lock' and query like '%enquiry.status_changed%'`)).rows[0].waiting).toBe(1);
    await client.query("commit");
    await expect(row.getByRole("alert")).toContainText("Unable to update status");
    expect((await pool.query("select status, assigned_user_id from enquiries where id = $1", [id])).rows)
      .toEqual([{ status: "new", assigned_user_id: other.id }]);
    await page.reload();
    await expect(page).toHaveURL(/reason=session/);
    await pasteSession(context, manager.login);
    await page.goto(`${leadPath}?q=${encodeURIComponent(name)}&followUp=inactive`);
    await expect(row.getByText("Inactive account")).toBeVisible();
    await row.getByLabel("Owner").selectOption(assigned.id);
    await row.getByRole("button", { name: "Save follow-up" }).click();
    await expect(row).toHaveCount(0);
    expect((await pool.query("select assigned_user_id from enquiries where id = $1", [id])).rows)
      .toEqual([{ assigned_user_id: assigned.id }]);
  } finally {
    await client.query("rollback");
    client.release();
  }
});
