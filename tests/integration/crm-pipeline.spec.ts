import { randomUUID } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { Pool } from "pg";
import { fixtureCookie, staffFixtures } from "../crm-fixtures.mjs";
import {
  assertLeadTestEnvironment, leadTestAppUrl, leadTestDatabase, leadTestMailUrl, leadTestNotificationSecret,
} from "../../src/lib/lead-test-config.mjs";

const { owner, manager, assigned, other, inactive } = staffFixtures;
let pool: Pool;
const path = "/admin/leads";
const editForm = "form.crm-customer-form:visible";
const privateLabel = "Synthetic protected lead";
const phone = "+201012347700";

test.beforeEach(async ({ context }) => {
  assertLeadTestEnvironment();
  pool = new Pool(leadTestDatabase);
  await context.route("**/*", async (route) => {
    if (new URL(route.request().url()).origin !== leadTestAppUrl) {
      await route.abort();
      throw new Error("Pipeline browser must stay on the loopback origin");
    }
    await route.continue();
  });
  await context.addInitScript(() => localStorage.setItem("trinity-crm-locale", "en"));
});
test.afterEach(async () => pool.end());

async function as(context: BrowserContext, login: string) {
  await context.addCookies([await fixtureCookie(pool, login)]);
}
function row(page: Page, name: string) {
  return page.getByRole("row").filter({ hasText: name });
}

async function openCustomerDetails(page: Page) {
  const panel = page.locator("details.crm-edit-panel:visible");
  if (!(await panel.evaluate((element) => (element as HTMLDetailsElement).open))) {
    await panel.locator(":scope > summary").click();
  }
}

async function openHistory(page: Page) {
  const panel = page.locator("details.crm-history:visible");
  if (!(await panel.evaluate((element) => (element as HTMLDetailsElement).open))) {
    await panel.locator(":scope > summary").click();
  }
}
async function seed(name: string, assignee: string | null, legacy = "new", mobile = phone) {
  const { rows: [{ id }] } = await pool.query(`
    insert into enquiries (name,phone_e164,category,assigned_user_id,status,consent_at,consent_policy_version)
    values ($1,$2,'buy',$3,$4,now(),'test-v1') returning id`, [name, mobile, assignee, legacy]);
  return id as string;
}
async function fillNew(page: Page, name: string, mobile = phone) {
  await page.getByLabel("Customer name").fill(name);
  await page.getByLabel("Egyptian mobile phone").fill(mobile);
  await page.getByLabel("Requested unit type").selectOption("commercial");
  await page.getByLabel("Lead source").selectOption("telephone");
}

test("owner, manager and representative create attributed leads without notifications or customer consent", async ({ page, context }) => {
  for (const [staff, target] of [[owner, assigned.id], [manager, null], [assigned, assigned.id]] as const) {
    await as(context, staff.login);
    await page.goto(`${path}/new`);
    const name = `Synthetic manual ${staff.role}`;
    await fillNew(page, name, "٠١٠١٢٣٤٧٧٠٠");
    if (staff === assigned) {
      await expect(page.getByLabel("Assigned staff")).toHaveCount(0);
      await page.locator(editForm).evaluate((form, target) => {
        const field = document.createElement("input");
        field.type = "hidden";
        field.name = "assignee";
        field.value = target;
        form.append(field);
      }, other.id);
    } else if (target) {
      await page.getByLabel("Assigned staff").selectOption(target);
    }
    await page.getByRole("button", { name: "Create lead", exact: true }).click();
    await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
    const { rows } = await pool.query(`
      select lead.assigned_user_id, lead.email, lead.consent_at, lead.source, lead.phone_e164, usr.login,
        count(evt.id)::int as audit_count, count(outbox.id)::int as notifications
      from enquiries lead join crm_users usr on usr.id = lead.manual_created_by
      left join audit_events evt on evt.enquiry_id = lead.id and evt.actor_user_id = usr.id and evt.action = 'enquiry.manual_created'
      left join lead_notifications outbox on outbox.enquiry_id = lead.id where lead.name = $1
      group by lead.id, usr.id`, [name]);
    expect(rows).toEqual([{ assigned_user_id: target, email: null, consent_at: null, source: "telephone",
      phone_e164: phone, login: staff.login, audit_count: 1, notifications: 0 }]);
  }
});

test("manual validation rejects invalid contact, missing source and inactive assignee", async ({ page, context }) => {
  await as(context, owner.login);
  await page.goto(`${path}/new`);
  const name = "Synthetic invalid manual";
  await fillNew(page, name, "000");
  const button = page.getByRole("button", { name: "Create lead", exact: true });
  await button.click();
  await expect(page.getByRole("alert").filter({ hasText: "Check the required fields" })).toBeVisible();
  await page.getByLabel("Egyptian mobile phone").fill(phone);
  await page.getByLabel("Lead source").selectOption("");
  await page.locator(editForm).evaluate((form: HTMLFormElement) => { form.noValidate = true; });
  await button.click();
  await expect(page.getByRole("alert").filter({ hasText: "Check the required fields" })).toBeVisible();
  await page.getByLabel("Lead source").selectOption("telephone");
  await page.locator(editForm).evaluate((form, id) => {
    const select = form.querySelector('select[name="assignee"]')!;
    select.removeAttribute("name");
    const field = document.createElement("input");
    field.type = "hidden";
    field.name = "assignee";
    field.value = id;
    form.append(field);
  }, inactive.id);
  await button.click();
  await expect(page.getByText("The record or selected assignee is unavailable.")).toBeVisible();
  expect((await pool.query("select id from enquiries where name = $1", [name])).rowCount).toBe(0);
});

test("same manual operation serializes concurrent creation and later replay", async ({ page, context }) => {
  await as(context, owner.login);
  const others = [await context.newPage(), await context.newPage()];
  const tabs = [page, ...others];
  const name = "Synthetic concurrent manual";
  const operation = randomUUID();
  for (const tab of tabs) {
    await tab.goto(`${path}/new`);
    await fillNew(tab, name);
    await tab.locator(`${editForm} input[name=operation]`).evaluate((element, value) => {
      (element as HTMLInputElement).value = value;
    }, operation);
  }
  const locker = await pool.connect();
  try {
    await locker.query("begin");
    await locker.query("lock table enquiries in share mode");
    // Run the first two browsers while both INSERTs are held by a real database lock.
    await Promise.all(tabs.slice(0, 2).map((tab) => tab.getByRole("button", { name: "Create lead", exact: true }).click()));
    await expect.poll(async () => (await pool.query(`
      select count(*)::int as n from pg_stat_activity where datname = current_database()
      and wait_event_type = 'Lock' and query like '%enquiry.manual_created%'`)).rows[0].n).toBe(2);
  } finally {
    await locker.query("rollback");
    locker.release();
  }
  await expect(page.getByText(/Saved\.|This operation was already recorded\./)).toBeVisible();
  await expect(others[0].getByText(/Saved\.|This operation was already recorded\./)).toBeVisible();
  await others[1].getByRole("button", { name: "Create lead", exact: true }).click();
  await expect(others[1].getByText("This operation was already recorded.")).toBeVisible();
  expect((await pool.query(`select count(*)::int as n, count(evt.id)::int as audits from enquiries lead
    join audit_events evt on evt.enquiry_id = lead.id where lead.manual_operation_id = $1`, [operation])).rows)
    .toEqual([{ n: 1, audits: 1 }]);
});

test("detail HTML and RSC are private and scoped; reassignment rejects a stale representative editor", async ({ page, context }) => {
  const visible = await seed("Synthetic editable record", assigned.id);
  const protectedId = await seed(privateLabel, other.id);
  const unassigned = await seed("Synthetic unassigned private", null);
  for (const account of [owner, manager]) {
    await as(context, account.login);
    await page.goto(`${path}/${protectedId}`);
    await expect(page.getByRole("heading", { name: privateLabel })).toBeVisible();
  }
  await as(context, assigned.login);
  for (const hidden of [protectedId, unassigned]) {
    const variants: Record<string, string>[] = [{}, { RSC: "1", "Next-Router-Prefetch": "1" }];
    for (const headers of variants) {
      const response = await context.request.get(`${path}/${hidden}`, { headers });
      expect(response.status()).toBe(404);
      expect(response.headers()["cache-control"]).toContain("no-store");
      expect(await response.text()).not.toMatch(/Synthetic protected lead|Synthetic unassigned private|\+201012347700/);
    }
  }
  await page.goto(`${path}/${visible}`);
  await openCustomerDetails(page);
  const customerForm = page.locator(editForm);
  const field = customerForm.getByLabel("Customer name");
  await expect(field).toHaveValue("Synthetic editable record");
  await field.fill("Synthetic authorized edit");
  await customerForm.getByRole("button", { name: "Save customer details" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await page.reload();
  await openCustomerDetails(page);
  await expect(field).toHaveValue("Synthetic authorized edit");
  const locker = await pool.connect();
  const saved = page.waitForResponse((response) => response.request().method() === "POST");
  try {
    await locker.query("begin");
    await locker.query("update enquiries set assigned_user_id = $1 where id = $2", [other.id, visible]);
    await field.fill("Synthetic unauthorized edit");
    await customerForm.getByRole("button", { name: "Save customer details" }).click();
    await expect.poll(async () => (await pool.query(`select count(*)::int as waiting from pg_stat_activity
      where datname = current_database() and wait_event_type = 'Lock'
      and query like '%enquiry.customer_edited%'`)).rows[0].waiting).toBe(1);
    await locker.query("commit");
  } finally {
    await locker.query("rollback");
    locker.release();
  }
  await saved;
  expect((await pool.query("select name from enquiries where id = $1", [visible])).rows)
    .toEqual([{ name: "Synthetic authorized edit" }]);
});

test("stale customer forms preserve the winning change and unrelated qualification", async ({ page, context }) => {
  const id = await seed("Synthetic stale edit base", assigned.id);
  await as(context, assigned.login);
  const second = await context.newPage();
  await Promise.all([page.goto(`${path}/${id}`), second.goto(`${path}/${id}`)]);
  await openCustomerDetails(page);
  await openCustomerDetails(second);
  await page.getByLabel("Customer name").fill("Synthetic edit winner");
  await page.getByLabel("Customer-estimated budget (EGP)").fill("2350000.50");
  await page.getByRole("button", { name: "Save customer details" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await second.getByLabel("Customer requirements").fill("Synthetic stale requirements");
  await second.getByRole("button", { name: "Save customer details" }).click();
  await expect(second.getByText("The record changed. Reopen it before editing.")).toBeVisible();
  expect((await pool.query("select name, message, budget_egp from enquiries where id = $1", [id])).rows)
    .toEqual([{ name: "Synthetic edit winner", message: null, budget_egp: "2350000.50" }]);
});

test("duplicate lookup returns only the current scope and an independent repeat is allowed", async ({ page, context }) => {
  const mobile = "+201012347701";
  await seed("Synthetic duplicate hidden", other.id, "new", mobile);
  await as(context, assigned.login);
  await page.goto(`${path}/new`);
  await fillNew(page, "Synthetic legitimate repeat", "01012347701");
  await page.getByRole("button", { name: "Check for possible duplicate" }).click();
  await expect(page.getByText("No match in your accessible records.")).toBeVisible();
  await page.getByRole("button", { name: "Create lead", exact: true }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Create another lead" }).click();
  await page.getByLabel("Egyptian mobile phone").fill(mobile);
  await page.getByRole("button", { name: "Check for possible duplicate" }).click();
  await expect(page.getByText("Another enquiry with this phone may exist in your accessible records.")).toBeVisible();
  expect((await pool.query("select id from enquiries where phone_e164 = $1", [mobile])).rowCount).toBe(2);
});

test("loss validates details, reopening is privileged, and attributable history survives", async ({ page, context }) => {
  const id = await seed("Synthetic lost stage", assigned.id);
  await as(context, assigned.login);
  await page.goto(`${path}/${id}`);
  await page.getByLabel("Lead status").selectOption("lost");
  await page.getByRole("button", { name: "Save stage" }).click();
  expect((await pool.query("select sales_stage from enquiries where id = $1", [id])).rows).toEqual([{ sales_stage: null }]);
  await page.getByLabel("Loss reason").selectOption("other");
  await page.getByRole("button", { name: "Save stage" }).click();
  expect((await pool.query("select sales_stage from enquiries where id = $1", [id])).rows).toEqual([{ sales_stage: null }]);
  await page.getByLabel("Reason details").fill("Synthetic loss context");
  await page.getByRole("button", { name: "Save stage" }).click();
  await openHistory(page);
  await expect(page.getByText("Synthetic loss context", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Lead status")).toHaveCount(0);
  for (const account of [manager, owner]) {
    await as(context, account.login);
    await page.reload();
    await page.getByLabel("Lead status").selectOption("qualified");
    await page.getByRole("button", { name: "Save stage" }).click();
    const reopening = `Synthetic reopening by ${account.role}`;
    await openHistory(page);
    await page.getByLabel("Reopening reason").fill(reopening);
    await page.getByRole("button", { name: "Save stage" }).click();
    await openHistory(page);
    await expect(page.getByText(reopening, { exact: true })).toBeVisible();
    await expect(page.getByLabel("Lead status")).toHaveValue("qualified");
    if (account === manager) {
      await page.getByLabel("Lead status").selectOption("lost");
      await page.getByLabel("Loss reason").selectOption("price_mismatch");
      await page.getByRole("button", { name: "Save stage" }).click();
      await openHistory(page);
      await expect(page.getByText("Price mismatch", { exact: true })).toBeVisible();
    }
  }
  expect((await pool.query(`select evt.from_status, evt.to_status, usr.login, evt.metadata->>'lossReason' as reason
    from audit_events evt join crm_users usr on usr.id = evt.actor_user_id where enquiry_id = $1
      and action = 'enquiry.status_changed' order by evt.created_at, evt.id`, [id])).rows).toEqual([
    { from_status: "new", to_status: "lost", login: assigned.login, reason: "other" },
    { from_status: "lost", to_status: "qualified", login: manager.login, reason: null },
    { from_status: "qualified", to_status: "lost", login: manager.login, reason: "price_mismatch" },
    { from_status: "lost", to_status: "qualified", login: owner.login, reason: null },
  ]);
});

test("management can archive and restore with history; representatives and active counts exclude archives", async ({ page, context }) => {
  const name = "Synthetic archive restoration";
  const id = await seed(name, assigned.id);
  for (const [archiver, restorer] of [[owner, manager], [manager, owner]] as const) {
    await as(context, archiver.login);
    await page.goto(`${path}?q=${encodeURIComponent(name)}`);
    page.once("dialog", (dialog) => dialog.accept());
    await row(page, name).getByRole("button", { name: "Archive" }).click();
    await expect(page.locator(".lead-meter:visible span")).toHaveText("0");
    await as(context, assigned.login);
    await page.goto(`${path}/${id}`);
    await expect(page.getByRole("heading", { name: "Enquiry unavailable" })).toBeVisible();
    await page.goto(`${path}?archive=archived&q=${encodeURIComponent(name)}`);
    await expect(page.locator(".lead-meter:visible span")).toHaveText("0");
    await as(context, restorer.login);
    await page.goto(`${path}?archive=archived&q=${encodeURIComponent(name)}`);
    await row(page, name).getByRole("button", { name: "Restore" }).click();
    await expect(page.locator(".lead-meter:visible span")).toHaveText("0");
    await page.goto(`${path}/${id}`);
    await expect(page.getByRole("heading", { name })).toBeVisible();
  }
  expect((await pool.query(`select action, login from audit_events evt join crm_users usr on usr.id = evt.actor_user_id
    where enquiry_id = $1 order by evt.created_at, evt.id`, [id])).rows).toEqual([
    { action: "enquiry.deleted", login: owner.login }, { action: "enquiry.restored", login: manager.login },
    { action: "enquiry.deleted", login: manager.login }, { action: "enquiry.restored", login: owner.login },
  ]);
});

test("representative POSTs from stale management forms cannot archive or restore assigned leads", async ({ page, context }) => {
  const id = await seed("Synthetic direct archive denial", assigned.id);
  await as(context, manager.login);
  await page.goto(`${path}/${id}`);
  await as(context, assigned.login);
  page.once("dialog", (dialog) => dialog.accept());
  const archiveReply = page.waitForResponse((response) => response.request().method() === "POST");
  await page.getByRole("button", { name: "Archive" }).click();
  await archiveReply;
  expect((await pool.query("select deleted_at from enquiries where id = $1", [id])).rows).toEqual([{ deleted_at: null }]);
  await pool.query("update enquiries set deleted_at = now() where id = $1", [id]);
  await as(context, owner.login);
  await page.reload();
  await as(context, assigned.login);
  const restoreReply = page.waitForResponse((response) => response.request().method() === "POST");
  await page.getByRole("button", { name: "Restore" }).click();
  await restoreReply;
  expect((await pool.query("select deleted_at from enquiries where id = $1", [id])).rows)
    .toEqual([{ deleted_at: expect.any(Date) }]);
  expect((await pool.query("select id from audit_events where enquiry_id = $1", [id])).rowCount).toBe(0);
});

test("Table and Kanban share filters and bounded scope on mobile; keyboard stage control updates the card", async ({ page, context }) => {
  const name = "Synthetic kanban mobile card";
  await seed(name, assigned.id);
  await seed("Synthetic kanban mobile hidden", other.id);
  await as(context, assigned.login);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${path}?q=kanban+mobile&source=website`);
  await expect(page.locator(".lead-meter:visible span")).toHaveText("1");
  await page.getByRole("link", { name: "Kanban View" }).click();
  await expect(page).toHaveURL(/q=kanban\+mobile.*source=website/);
  await expect(page.locator(".crm-column:visible")).toHaveCount(10);
  await expect(page.getByText("Confirmation deferred", { exact: true })).toHaveCount(2);
  await expect(page.locator(".lead-meter:visible span")).toHaveText("1");
  const card = page.locator(".crm-card:visible").filter({ hasText: name });
  const stage = card.getByLabel("Lead status");
  await stage.focus();
  await stage.press("ArrowDown");
  const moved = page.getByRole("region", { name: "Contacted", exact: true }).getByRole("link", { name });
  await expect(moved).toBeVisible();
  await expect(moved).toBeFocused();
  const widths = await page.evaluate(() => ({ width: innerWidth, document: document.documentElement.scrollWidth,
    board: document.querySelector(".crm-kanban")!.scrollWidth }));
  expect(widths.document).toBeLessThanOrEqual(widths.width);
  expect(widths.board).toBeGreaterThan(widths.width);
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await page.evaluate(() => localStorage.removeItem("trinity-crm-locale"));
  // The inherited test setup sets English on each navigation. Use the in-app selector to verify RTL.
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole("button", { name: "العربية" }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
});

test("a stale Kanban card reports a conflict and an assignee change forbids its next transition", async ({ page, context }) => {
  const name = "Synthetic stale kanban";
  const id = await seed(name, assigned.id);
  await as(context, assigned.login);
  await page.goto(`${path}?view=kanban&q=${encodeURIComponent(name)}`);
  const card = page.locator(".crm-card:visible").filter({ hasText: name });
  const control = card.getByLabel("Lead status");
  await pool.query("update enquiries set crm_version = crm_version + 1 where id = $1", [id]);
  await control.selectOption("qualified");
  await expect(card.getByRole("alert")).toContainText("The lead changed");
  await expect(control).toHaveValue("new");
  await pool.query("update enquiries set assigned_user_id = $1 where id = $2", [other.id, id]);
  await control.selectOption("contacted");
  await expect(card.getByRole("alert")).toHaveText("Unable to update status.");
  await expect(control).toHaveValue("new");
  await page.reload();
  await expect(card).toHaveCount(0);
  expect((await pool.query("select sales_stage from enquiries where id = $1", [id])).rows).toEqual([{ sales_stage: null }]);
});

test("legacy closure remains unresolved and accepts no stage action", async ({ page, context }) => {
  const id = await seed("Synthetic legacy unresolved case", null, "closed");
  await as(context, owner.login);
  await page.goto(`${path}/${id}`);
  const facts = page.locator("details.crm-more-facts:visible");
  await facts.locator(":scope > summary").click();
  await expect(page.getByText("Review required", { exact: true })).toBeVisible();
  await expect(page.getByText("Closed", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Lead status")).toHaveCount(0);
  expect((await pool.query("select sales_stage from enquiries where id = $1", [id])).rows).toEqual([{ sales_stage: null }]);
});

test("direct stage commands reject disabled outcomes and forbidden edges without auditing a change", async ({ page, context }) => {
  const name = "Synthetic direct confirmation denial";
  const id = await seed(name, assigned.id);
  await as(context, owner.login);
  await page.goto(`${path}/${id}`);
  const control = page.getByLabel("Lead status");
  for (const destination of ["reserved", "won", "viewing_completed"]) {
    await control.evaluate((element, stage) => {
      (element as HTMLSelectElement).add(new Option("Synthetic destination", stage));
    }, destination);
    await control.selectOption(destination);
    await expect(page.getByText("Unable to update status.", { exact: true })).toBeVisible();
    await expect(control).toHaveValue("new");
  }
  expect((await pool.query("select sales_stage from enquiries where id = $1", [id])).rows).toEqual([{ sales_stage: null }]);
  expect((await pool.query("select id from audit_events where enquiry_id = $1", [id])).rowCount).toBe(0);
});

test("required audit failure rolls back manual creation, editing and restoration", async ({ page, context }) => {
  const name = "Synthetic rollback lead";
  const id = await seed(name, assigned.id);
  await as(context, owner.login);
  await pool.query(`alter table audit_events add constraint phase3c_test_required_audit
    check (action not in ('enquiry.manual_created','enquiry.customer_edited','enquiry.restored')) not valid`);
  try {
    await page.goto(`${path}/new`);
    await fillNew(page, "Synthetic rejected manual audit");
    await page.getByRole("button", { name: "Create lead", exact: true }).click();
    await expect(page.getByText("Unable to save. Try again.")).toBeVisible();
    expect((await pool.query("select id from enquiries where name = 'Synthetic rejected manual audit'")).rowCount).toBe(0);
    await page.goto(`${path}/${id}`);
    await openCustomerDetails(page);
    const customerForm = page.locator(editForm);
    await customerForm.getByLabel("Customer name").fill("Synthetic rejected edit audit");
    await customerForm.getByRole("button", { name: "Save customer details" }).click();
    await expect(page.getByText("Unable to save. Try again.")).toBeVisible();
    expect((await pool.query("select name, crm_version, public_original from enquiries where id = $1", [id])).rows)
      .toEqual([{ name, crm_version: 0, public_original: null }]);
    await openCustomerDetails(page);
    await pool.query("update enquiries set deleted_at = now() where id = $1", [id]);
    await page.reload();
    await page.getByRole("button", { name: "Restore" }).click();
    await expect(page.getByText("Unable to restore.")).toBeVisible();
    expect((await pool.query("select deleted_at from enquiries where id = $1", [id])).rows)
      .toEqual([{ deleted_at: expect.any(Date) }]);
  } finally {
    await pool.query("alter table audit_events drop constraint phase3c_test_required_audit");
  }
});

test("edited public lead retains its original replay and exact notification request data", async ({ page, context }) => {
  const name = "Synthetic original public receipt";
  await context.setExtraHTTPHeaders({ "x-forwarded-for": "192.0.2.236" });
  await page.goto("/contact");
  const publicForm = page.locator("form.enquiry-form");
  await publicForm.locator('[name="name"]').fill(name);
  await publicForm.locator('[name="phone"]').fill("01012347709");
  await publicForm.locator('[name="category"]').selectOption("buy");
  await publicForm.locator('[name="consent"]').check();
  const timestamp = Number(await publicForm.locator('[name="rendered_at"]').inputValue());
  await expect.poll(() => Date.now() - timestamp).toBeGreaterThan(2000);
  const submission = page.waitForRequest((request) => request.method() === "POST" && new URL(request.url()).pathname === "/contact");
  await publicForm.locator('button[type="submit"]').click();
  const request = await submission;
  await expect(page.locator(".form-success")).toBeVisible();
  await expect.poll(async () => (await pool.query(`
    select evt.status from enquiries lead join lead_notifications evt on evt.enquiry_id = lead.id
    where lead.name = $1`, [name])).rows[0]?.status).toBe("sent");
  const { rows: [original] } = await pool.query(`
    select lead.id, evt.provider_key, evt.request_digest from enquiries lead
    join lead_notifications evt on evt.enquiry_id = lead.id where lead.name = $1 and evt.status = 'sent'`, [name]);
  expect(original).toBeDefined();
  await as(context, owner.login);
  await page.goto(`${path}/${original.id}`);
  await openCustomerDetails(page);
  const customerForm = page.locator(editForm);
  await customerForm.getByLabel("Customer name").fill("Synthetic corrected public customer");
  await customerForm.getByLabel("Customer requirements").fill("Synthetic new operational requirements");
  await customerForm.getByRole("button", { name: "Save customer details" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  const replay = await context.request.post("/contact", { headers: await request.allHeaders(), data: request.postDataBuffer()! });
  expect(await replay.text()).toContain('"status":"success"');
  // The fake provider already accepted this key. A body change would fail its idempotency check.
  await pool.query("update lead_notifications set status = 'retrying', next_attempt_at = now() where enquiry_id = $1", [original.id]);
  const processed = await context.request.get("/api/cron/lead-notifications", {
    headers: { authorization: `Bearer ${leadTestNotificationSecret}` },
  });
  expect(processed.ok()).toBeTruthy();
  expect((await pool.query("select status, request_digest, attempt_count from lead_notifications where enquiry_id = $1", [original.id])).rows)
    .toEqual([{ status: "sent", request_digest: original.request_digest, attempt_count: 2 }]);
  const captured = await context.request.get(`${leadTestMailUrl}/__captured`);
  const messages = (await captured.json() as Array<{ subject: string; html: string }>).filter((entry) => entry.subject.includes(name));
  expect(messages).toHaveLength(2);
  expect(messages[1].html).toBe(messages[0].html);
});

test("six thousand synthetic leads retain Table and Kanban bounds with matching scoped totals", async ({ page, context }) => {
  await as(context, assigned.login);
  await pool.query(`
    insert into enquiries (name, phone_e164, category, consent_at, consent_policy_version, assigned_user_id, sales_stage)
    select 'Synthetic scale probe ' || i, '+201012347750', 'buy', now(), 'test-v1',
      case when i % 2 = 0 then $1::uuid else $2::uuid end,
      case when i % 4 < 2 then 'new' else 'qualified' end from generate_series(1, 6000) i`,
    [assigned.id, other.id]);
  try {
    const scripts = new Set<string>();
    page.on("response", (response) => {
      const url = new URL(response.url());
      if (url.origin === leadTestAppUrl && url.pathname.endsWith(".js")) scripts.add(url.pathname);
    });
    for (const view of ["table", "kanban"]) {
      const route = `${path}?q=scale+probe&view=${view}`;
      const calls = [];
      let bytes = 0;
      for (let attempt = 0; attempt < 6; attempt++) {
        const start = performance.now();
        const response = await context.request.get(route);
        expect(response.ok()).toBeTruthy();
        bytes = (await response.body()).byteLength;
        if (attempt) calls.push(Math.round(performance.now() - start));
      }
      const began = performance.now();
      await page.goto(route);
      const selector = view === "table" ? "tbody tr:visible" : ".crm-card:visible";
      await expect(page.locator(selector)).toHaveCount(view === "table" ? 25 : 16);
      await expect(page.locator(".lead-meter:visible span")).toHaveText("3000");
      console.log(`Phase 3C synthetic ${view}: warm HTML response ms [${calls.join(", ")}], ${bytes} decoded bytes, browser rows ready ${Math.round(performance.now() - began)} ms`);
      if (view === "table") await page.getByRole("link", { name: "Next" }).click();
      else await page.getByRole("region", { name: "New", exact: true }).getByRole("link", { name: "Next" }).click();
      await expect(page.locator(selector)).toHaveCount(view === "table" ? 25 : 16);
      await expect(page.locator(".lead-meter:visible span")).toHaveText("3000");
    }
    const sizes = await Promise.all([...scripts].map(async (url) => {
      const resource = await context.request.get(url);
      return (await resource.body()).byteLength;
    }));
    console.log(`Phase 3C CRM browser script footprint: ${sizes.length} unique chunks, ${sizes.reduce((sum, size) => sum + size, 0)} decoded bytes including shared runtime`);
  } finally {
    await pool.query("delete from enquiries where name like 'Synthetic scale probe %'");
  }
});
