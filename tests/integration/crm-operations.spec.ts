import { randomUUID } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { Pool } from "pg";
import { digest, fixtureCookie, staffFixtures } from "../crm-fixtures.mjs";
import { assertLeadTestEnvironment, leadTestAppUrl, leadTestDatabase } from "../../src/lib/lead-test-config.mjs";
import { cairoDayStart, formatCairoDateTimeInput, parseCairoDateTimeLocal } from "../../src/lib/datetime/cairo";

const { owner, manager, assigned, inactive } = staffFixtures;
const start = "2030-02-10T10:00";
const end = "2030-02-10T11:00";
let pool: Pool;
let createdLeads: string[];
let sessionHashes: string[];
let other: { id: string; login: string };
let ownsOther: boolean;

test.beforeEach(async ({ context }) => {
  assertLeadTestEnvironment();
  pool = new Pool(leadTestDatabase);
  createdLeads = [];
  sessionHashes = [];
  const id = randomUUID();
  other = { id, login: `phase3d-${id}@example.invalid` };
  ownsOther = false;
  const { rows: accounts } = await pool.query(
    "select id, login, role, active from crm_users where login = any($1::text[]) order by login",
    [[owner.login, manager.login, assigned.login, inactive.login]],
  );
  expect(accounts).toHaveLength(4);
  for (const staff of [owner, manager, assigned, inactive]) {
    expect(accounts.find((account) => account.login === staff.login)).toMatchObject({
      role: staff.role, active: staff !== inactive, ...("id" in staff ? { id: staff.id } : {}),
    });
  }
  const inserted = await pool.query(`
    insert into crm_users (id, login, display_name, role, password_hash, active)
    select $1, $2, 'Synthetic Phase 3D representative', 'representative', password_hash, true
    from crm_users where login=$3 and role='owner' and active
    returning id, login, role, active
  `, [other.id, other.login, owner.login]);
  ownsOther = inserted.rowCount === 1;
  expect(inserted.rows).toEqual([{ ...other, role: "representative", active: true }]);
  await context.route("**/*", async (route) => {
    if (new URL(route.request().url()).origin !== leadTestAppUrl) {
      await route.abort();
      throw new Error("Only loopback browser requests are allowed");
    }
    await route.continue();
  });
  await context.addInitScript((origin) => {
    if (location.origin === origin) localStorage.setItem("trinity-crm-locale", "en");
  }, leadTestAppUrl);
});

test.afterEach(async () => {
  if (!pool) return;
  try {
    await pool.query("delete from crm_sessions where token_hash = any($1::text[])", [sessionHashes]);
    await pool.query("delete from enquiries where id = any($1::uuid[])", [createdLeads]);
    if (ownsOther) {
      expect((await pool.query("delete from crm_users where id=$1 and login=$2", [other.id, other.login])).rowCount).toBe(1);
    }
  } finally {
    await pool.end();
  }
});

async function as(context: BrowserContext, login: string, age = 0) {
  const cookie = await fixtureCookie(pool, login, age);
  sessionHashes.push(digest(cookie.value));
  await context.addCookies([cookie]);
  return cookie;
}

async function lead(assignee = assigned.id, name = "Synthetic operations lead") {
  const { rows: [{ id }] } = await pool.query(
    `insert into enquiries (name, phone_e164, category, assigned_user_id, consent_at, consent_policy_version, next_follow_up_at)
     values ($1,'+201012340398','buy',$2,now(),'test-v1','2029-01-01T10:00Z') returning id`, [name, assignee],
  );
  createdLeads.push(id);
  return id as string;
}

async function activity(page: Page, kind: string, summary: string, outcome?: string, direction?: string) {
  const panel = page.locator("details:visible").filter({ has: page.getByText("Record activity", { exact: true }) });
  if (await panel.getAttribute("open") === null) await panel.locator("summary").click();
  const form = panel.locator("form.crm-operation-form");
  await form.getByLabel("Activity type").selectOption(kind);
  await form.getByLabel("Internal summary").fill(summary);
  if (outcome) await form.getByLabel("Outcome").selectOption(outcome);
  if (direction) await form.getByLabel("Direction").selectOption(direction);
  return form;
}

async function newTask(page: Page, title: string, due = start, priority = "normal") {
  const panel = page.locator("#new-task:visible");
  if (await panel.getAttribute("open") === null) await panel.locator("summary").click();
  const form = panel.locator("form.crm-operation-form");
  await form.getByLabel("Title").fill(title);
  await form.getByLabel("Due time (Cairo)").fill(due);
  await form.getByLabel("Priority").selectOption(priority);
  return form;
}

async function viewing(page: Page, title: string, from = start, to = end) {
  const panel = page.locator("#new-viewing:visible");
  if (await panel.getAttribute("open") === null) await panel.locator("summary").click();
  const form = panel.locator("form.crm-operation-form");
  await form.getByLabel("Title").fill(title);
  await form.getByLabel("Viewing start (Cairo)").fill(from);
  await form.getByLabel("Viewing end (Cairo)").fill(to);
  return form;
}

async function save(form: ReturnType<Page["locator"]>, name: string, result = "Saved.") {
  await Promise.all([
    form.page().waitForResponse((response) => response.request().method() === "POST"),
    form.getByRole("button", { name, exact: true }).click(),
  ]);
  await expect(form.getByRole("status")).toHaveText(result);
}

async function action(page: Page, id: string, event: string) {
  const row = page.locator(`#work-${id}:visible`);
  const menu = row.locator("details.crm-work-actions");
  if (!(await menu.evaluate((element) => (element as HTMLDetailsElement).open))) {
    await menu.locator(":scope > summary").click();
  }
  const panel = row.locator("details").filter({ has: page.getByText(event, { exact: true }) }).last();
  await panel.locator(":scope > summary").click();
  return panel.locator("form");
}

async function workId(enquiry: string, title: string) {
  const { rows } = await pool.query("select id from lead_work where enquiry_id=$1 and title=$2", [enquiry, title]);
  expect(rows).toHaveLength(1);
  return rows[0].id as string;
}

async function expectWorkProjection(page: Page, id: string, leadId: string, title: string) {
  const main = page.getByRole("main");
  const row = main.getByRole("listitem").and(page.locator(`#work-${id}:visible`));
  const titleText = page.getByText(title, { exact: true });
  await expect(row).toHaveCount(1);
  await expect(main.locator(`#work-${id}:visible`)).toHaveCount(1);
  await expect(row.getByRole("strong").getByText(title, { exact: true })).toBeVisible();
  await expect(main.locator("strong:visible").filter({ has: titleText })).toHaveCount(1);
  await expect(main.getByRole("strong").filter({ has: titleText })).toHaveCount(1);
  const detail = row.getByRole("link");
  await expect(detail).toHaveCount(1);
  await expect(detail).toHaveAttribute("href", `/admin/leads/${leadId}?workId=${id}#work-${id}`);
  const snapshot = await row.ariaSnapshot();
  expect(snapshot).toContain(title);
  return row;
}

async function switchToMobileArabic(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole("button", { name: "العربية", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
}

async function concurrentWrites(id: string, marker: string, triggers: (() => Promise<void>)[]) {
  const locker = await pool.connect();
  try {
    await locker.query("begin");
    await locker.query("select id from enquiries where id=$1 for update", [id]);
    await Promise.all(triggers.map((trigger) => trigger()));
    await expect.poll(async () => (await pool.query(`
      select count(*)::int as total from pg_stat_activity where datname=current_database()
      and wait_event_type='Lock' and query like $1`, [`%/* ${marker} */%`])).rows[0].total).toBe(triggers.length);
  } finally {
    await locker.query("rollback");
    locker.release();
  }
}

async function dbCount(table: "lead_work" | "lead_activities" | "audit_events", id: string) {
  return (await pool.query(`select count(*)::int as total from ${table} where enquiry_id=$1`, [id])).rows[0].total as number;
}

test("Cairo treats the DST gap and fold safely for new work", () => {
  expect(parseCairoDateTimeLocal("2026-04-24T00:30", true)).toBeNull();
  expect(parseCairoDateTimeLocal("2026-10-29T23:30", true)).toBeNull();
  expect(parseCairoDateTimeLocal("2026-10-29T23:30")?.toISOString()).toBe("2026-10-29T20:30:00.000Z");
  expect(cairoDayStart("2026-04-24")?.toISOString()).toBe("2026-04-23T22:00:00.000Z");
  expect(cairoDayStart("2026-04-25")?.toISOString()).toBe("2026-04-24T21:00:00.000Z");
  expect(parseCairoDateTimeLocal("2026-02-30T10:00", true)).toBeNull();
});

test("calls, manual contacts and notes are attributed, and corrections keep their originals", async ({ context, page }) => {
  const id = await lead();
  for (const [staff, kind, outcome, direction] of [
    [owner, "call", "connected", "incoming"], [manager, "whatsapp", "attempted", "outgoing"],
    [assigned, "email", "connected", "outgoing"], [assigned, "note", null, null],
  ] as const) {
    await as(context, staff.login);
    await page.goto(`/admin/leads/${id}`);
    const form = await activity(page, kind, `Synthetic ${kind}`, outcome ?? undefined, direction ?? undefined);
    if (kind === "call") {
      expect(await form.locator("select[name=outcome] option").count()).toBe(8);
      await form.getByLabel("Duration in seconds").fill("100");
    }
    await save(form, "Save activity");
  }
  const { rows } = await pool.query("select id, kind, actor_id, summary, direction, outcome, duration_seconds from lead_activities where enquiry_id=$1", [id]);
  expect(rows).toHaveLength(4);
  const { rows: [ownerAccount] } = await pool.query("select id from crm_users where login=$1", [owner.login]);
  expect(rows.find((row) => row.kind === "call")).toMatchObject({
    actor_id: ownerAccount.id, direction: "incoming", duration_seconds: 100,
  });
  const note = rows.find((row) => row.kind === "note");
  expect(note).toMatchObject({ actor_id: assigned.id, summary: "Synthetic note" });
  const original = page.locator(`#activity-${note.id}:visible`);
  await original.getByText("Add correction").click();
  const correction = original.locator("form");
  await correction.getByLabel("Reason").fill("Clarification");
  await correction.getByLabel("Correction", { exact: true }).fill("Synthetic correction");
  await save(correction, "Save correction");
  await expect(original.getByText("Synthetic note")).toBeVisible();
  await expect(page.getByText("Synthetic correction", { exact: true })).toBeVisible();
  expect((await pool.query("select actor_id, reason from activity_corrections where activity_id=$1", [note.id])).rows)
    .toEqual([{ actor_id: assigned.id, reason: "Clarification" }]);
  expect((await pool.query("select 1 from lead_notifications where enquiry_id=$1", [id])).rowCount).toBe(0);
  const link = `/admin/leads/${id}`;
  await as(context, other.login);
  const denied = await context.request.get(link);
  expect(denied.status()).toBe(404);
  expect(await denied.text()).not.toContain("Synthetic correction");
});

test("tasks use independent priorities, derived follow-up and attributed lifecycle", async ({ context, page }) => {
  await as(context, assigned.login);
  const id = await lead();
  await page.goto(`/admin/leads/${id}`);
  for (const [index, priority] of ["urgent", "high", "normal", "low"].entries()) {
    const form = await newTask(page, `Synthetic task ${priority}`, `2030-02-1${index}T10:00`, priority);
    await save(form, "Create task");
  }
  const { rows } = await pool.query("select priority, state, assignee_id from lead_work where enquiry_id=$1 order by starts_at", [id]);
  expect(rows.map((row) => row.priority)).toEqual(["urgent", "high", "normal", "low"]);
  expect(rows.every((row) => row.state === "pending" && row.assignee_id === assigned.id)).toBe(true);
  expect((await pool.query("select next_follow_up_at from enquiries where id=$1", [id])).rows[0].next_follow_up_at.toISOString())
    .toBe("2029-01-01T10:00:00.000Z");
  const task = await workId(id, "Synthetic task urgent");
  await (await action(page, task, "Start")).getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.locator(`#work-${task}:visible`)).toContainText("In progress");
  await page.goto("/admin/work/tasks?state=in_progress");
  await expectWorkProjection(page, task, id, "Synthetic task urgent");
  await expect(page.getByText("Synthetic task high", { exact: true })).toHaveCount(0);
  await (await action(page, task, "Complete")).getByRole("button", { name: "Complete", exact: true }).click();
  await expect(page.locator(`#work-${task}:visible`)).toHaveCount(0);
  expect((await pool.query("select event, actor_id from work_history where work_id=$1 order by revision", [task])).rows)
    .toEqual(["created", "started", "completed"].map((event) => ({ event, actor_id: assigned.id })));
  const target = await workId(id, "Synthetic task high");
  await page.goto(`/admin/leads/${id}`);
  const cancel = await action(page, target, "Cancel");
  await cancel.getByLabel("Reason").fill("Task replaced");
  page.once("dialog", (dialog) => dialog.accept());
  await cancel.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.locator(`#work-${target}:visible`)).toContainText("Cancelled");
});

test("overlap is advisory, rescheduling preserves intervals, and cancellation requires a reason", async ({ context, page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await as(context, manager.login);
  const id = await lead();
  await page.goto(`/admin/leads/${id}`);
  await save(await viewing(page, "Synthetic first viewing"), "Schedule viewing");
  const second = await viewing(page, "Synthetic second viewing", "2030-02-10T10:30", "2030-02-10T11:30");
  await save(second, "Schedule viewing", "This time overlaps another viewing for this staff member. Review the time or confirm to continue.");
  await second.getByLabel("Continue despite overlap").check();
  await save(second, "Schedule viewing");
  const secondId = await workId(id, "Synthetic second viewing");
  const first = await workId(id, "Synthetic first viewing");
  await (await action(page, first, "Confirm")).getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(page.locator(`#work-${first}:visible`)).toContainText("Confirmed");
  await page.goto(`/admin/leads/${id}`);
  const move = await action(page, first, "Reschedule");
  await move.getByLabel("Reason").fill("Customer requested a different time");
  await move.getByLabel("Viewing start (Cairo)").fill("2030-02-11T10:00");
  await move.getByLabel("Viewing end (Cairo)").fill("2030-02-11T11:00");
  await save(move, "Reschedule");
  const { rows: [history] } = await pool.query(
    "select previous_starts_at, starts_at, state from work_history where work_id=$1 and event='rescheduled'", [first]);
  expect(history.previous_starts_at.toISOString()).toBe("2030-02-10T08:00:00.000Z");
  expect(history.starts_at.toISOString()).toBe("2030-02-11T08:00:00.000Z");
  expect(history.state).toBe("scheduled");
  const calendar = "/admin/work/calendar?period=day&date=2030-02-10";
  await page.goto(calendar);
  await expect(page.getByRole("heading", { name: "My Calendar", exact: true })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.getByText("Synthetic first viewing", { exact: true })).toHaveCount(0);
  await expectWorkProjection(page, secondId, id, "Synthetic second viewing");
  await switchToMobileArabic(page);
  await expect(page.getByRole("heading", { name: "تقويمي", exact: true })).toBeVisible();
  const mobileViewing = await expectWorkProjection(page, secondId, id, "Synthetic second viewing");
  await mobileViewing.getByRole("link").focus();
  await expect(mobileViewing.getByRole("link")).toBeFocused();
  await expect(page.getByText("Synthetic first viewing", { exact: true })).toHaveCount(0);
  expect((await pool.query(`
    select id, state, revision, schedule_revision, assignee_id, starts_at::text
    from lead_work where enquiry_id=$1 order by starts_at
  `, [id])).rows).toEqual([
    { id: secondId, state: "scheduled", revision: 0, schedule_revision: 0, assignee_id: manager.id,
      starts_at: "2030-02-10 08:30:00+00" },
    { id: first, state: "scheduled", revision: 2, schedule_revision: 1, assignee_id: manager.id,
      starts_at: "2030-02-11 08:00:00+00" },
  ]);
  await page.goto(`/admin/leads/${id}`);
  const cancel = await action(page, first, "Cancel");
  await expect(cancel.getByLabel("Reason")).toHaveAttribute("required", "");
  await cancel.getByLabel("Reason").fill("Customer cancelled");
  page.once("dialog", (dialog) => dialog.accept());
  await cancel.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.locator(`#work-${first}:visible`)).toContainText("Cancelled");
});

test("reminder levels, acknowledgement and scoped calendars", async ({ context, page }) => {
  const id = await lead();
  const protectedLead = await lead(other.id, "Synthetic protected work lead");
  await as(context, assigned.login);
  await page.goto(`/admin/leads/${id}`);
  await save(await newTask(page, "Synthetic reminder", formatCairoDateTimeInput(new Date(Date.now() + 8 * 3_600_000))), "Create task");
  const item = await workId(id, "Synthetic reminder");
  await pool.query(`insert into lead_work (enquiry_id, creator_id, assignee_id, operation, kind, task_type,
    title, description, priority, state, starts_at) values ($1,$2,$2,$3,'task','call',
    'Synthetic hidden reminder','','normal','pending',now() - interval '1 day')`, [protectedLead, assigned.id, randomUUID()]);
  await page.goto("/admin/work/reminders");
  await expect(page.getByText("Within 24 hours")).toBeVisible();
  await expect(page.getByText("Synthetic hidden reminder")).toHaveCount(0);
  await page.getByRole("button", { name: "Acknowledge" }).click();
  await expect(page.getByText("Acknowledged", { exact: true })).toBeVisible();
  await expect(page.getByText("Unread reminders · 0")).toBeVisible();
  await pool.query("update lead_work set starts_at=now() + interval '30 minutes' where id=$1", [item]);
  await page.reload();
  await expect(page.getByText("Within one hour")).toBeVisible();
  await expect(page.getByText("Unread reminders · 1")).toBeVisible();
  await pool.query("update lead_work set starts_at=now() - interval '1 minute' where id=$1", [item]);
  await page.reload();
  await expect(page.getByText("Overdue", { exact: false }).last()).toBeVisible();
  await pool.query("update lead_work set state='completed' where id=$1", [item]);
  await page.reload();
  await expect(page.getByText("No reminders.")).toBeVisible();
  for (const period of ["day", "week", "month"]) {
    await page.goto(`/admin/work/calendar?period=${period}`);
    await expect(page.getByRole("heading", { name: "My Calendar", exact: true })).toBeVisible();
    await expect(page.getByText("Synthetic hidden reminder")).toHaveCount(0);
  }
  const denied = await context.request.get("/admin/work/team-calendar");
  expect(await denied.text()).not.toContain("Synthetic protected work lead");
  for (const staff of [owner, manager]) {
    await as(context, staff.login);
    await page.goto("/admin/work/team-calendar");
    await expect(page.getByRole("heading", { name: "Team Calendar", exact: true })).toBeVisible();
  }
});

test("archival suspension survives restoration and inactive work is visible only to authorized management", async ({ context, page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const id = await lead();
  await as(context, assigned.login);
  await page.goto(`/admin/leads/${id}`);
  await save(await newTask(page, "Synthetic archive task"), "Create task");
  const item = await workId(id, "Synthetic archive task");
  const representative = (await context.cookies()).find((cookie) => cookie.name === "trinity_crm")!;
  const repHeaders = { cookie: `${representative.name}=${representative.value}` };
  const detail = `/admin/leads/${id}`;
  await as(context, manager.login);
  await page.reload();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(page.getByText("Archived enquiry", { exact: true })).toBeVisible();
  const archived = (await pool.query(
    "select deleted_at, work_archived_at, assigned_user_id from enquiries where id=$1", [id],
  )).rows[0];
  expect(archived).toMatchObject({
    deleted_at: expect.any(Date), work_archived_at: expect.any(Date), assigned_user_id: assigned.id,
  });
  const archivedResponse = await context.request.get(detail, { headers: repHeaders });
  expect(archivedResponse.status()).toBe(404);
  expect(await archivedResponse.text()).not.toContain("Synthetic archive task");
  await Promise.all([
    page.waitForResponse((response) => response.request().method() === "POST"),
    page.getByRole("button", { name: "Restore", exact: true }).click(),
  ]);
  await expect.poll(async () => (await pool.query(
    "select deleted_at, work_archived_at, assigned_user_id from enquiries where id=$1", [id],
  )).rows[0]).toEqual({ ...archived, deleted_at: null });
  await expect(page.locator(`#work-${item}:visible`)).toContainText("Suspended after archival");
  expect((await pool.query(`
    select action, actor_user_id from audit_events where enquiry_id=$1
    and action in ('work.created','enquiry.deleted','enquiry.restored') order by created_at, id
  `, [id])).rows).toEqual([
    { action: "work.created", actor_user_id: assigned.id },
    { action: "enquiry.deleted", actor_user_id: manager.id },
    { action: "enquiry.restored", actor_user_id: manager.id },
  ]);
  expect((await pool.query("select event, actor_id, state from work_history where work_id=$1 order by revision", [item])).rows)
    .toEqual([{ event: "created", actor_id: assigned.id, state: "pending" }]);
  const restored = await context.request.get(detail, { headers: repHeaders });
  expect(restored.status()).toBe(200);
  expect(await restored.text()).toContain("Synthetic archive task");
  for (const path of ["/admin/work/tasks", "/admin/work/reminders"]) {
    const personal = await context.request.get(path, { headers: repHeaders });
    expect(personal.status()).toBe(200);
    expect(await personal.text()).not.toContain("Synthetic archive task");
  }
  const inactiveLeadName = "Synthetic inactive work lead";
  const inactiveLead = await lead(inactive.id, inactiveLeadName);
  await pool.query(`insert into lead_work (enquiry_id, creator_id, assignee_id, operation, kind, task_type,
    title, description, priority, state, starts_at) values ($1,$2,$2,$3,'task','call',
    'Synthetic inactive work','','normal','pending',now())`, [inactiveLead, inactive.id, randomUUID()]);
  const inactiveWork = await workId(inactiveLead, "Synthetic inactive work");
  expect((await pool.query(`
    select w.id, w.kind, w.state, w.creator_id, w.assignee_id, e.assigned_user_id, u.active
    from lead_work w join enquiries e on e.id=w.enquiry_id join crm_users u on u.id=w.assignee_id
    where w.enquiry_id=$1
  `, [inactiveLead])).rows).toEqual([{
    id: inactiveWork, kind: "task", state: "pending", creator_id: inactive.id,
    assignee_id: inactive.id, assigned_user_id: inactive.id, active: false,
  }]);
  const teamTasks = "/admin/work/team-tasks?queue=inactive";
  await page.goto(teamTasks);
  await expect(page.getByRole("heading", { name: "Team Tasks", exact: true })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  const managerRow = await expectWorkProjection(page, inactiveWork, inactiveLead, "Synthetic inactive work");
  await expect(managerRow).toContainText("Responsibility needs review");
  await expect(managerRow).toContainText(inactive.name);
  await switchToMobileArabic(page);
  await expect(page.getByRole("heading", { name: "مهام الفريق", exact: true })).toBeVisible();
  const mobileRow = await expectWorkProjection(page, inactiveWork, inactiveLead, "Synthetic inactive work");
  await mobileRow.getByRole("link", { name: inactiveLeadName }).focus();
  await expect(mobileRow.getByRole("link", { name: inactiveLeadName })).toBeFocused();
  await as(context, owner.login);
  await page.reload();
  await expectWorkProjection(page, inactiveWork, inactiveLead, "Synthetic inactive work");
  await as(context, inactive.login);
  const inactiveDenied = await context.request.get("/admin/work/reminders", { maxRedirects: 0 });
  const inactiveBody = await inactiveDenied.text();
  if (inactiveDenied.status() === 307) {
    expect(inactiveDenied.headers().location).toMatch(/\/admin\/login\?.*reason=session/);
  } else {
    // A streamed shell keeps its original HTTP status. Require the server redirect payload.
    expect(inactiveDenied.status()).toBe(200);
    expect(inactiveBody).toMatch(/\/admin\/login\?[^"'\s]*reason=session/);
    expect(inactiveBody).toMatch(/NEXT_REDIRECT|__next-page-redirect/);
  }
  expect(inactiveBody).not.toContain("Synthetic inactive work");
  await as(context, assigned.login);
  const protectedLead = await context.request.get(`/admin/leads/${inactiveLead}?workId=${inactiveWork}`);
  expect(protectedLead.status()).toBe(404);
  expect(await protectedLead.text()).not.toContain(inactiveLeadName);
  const denied = await context.request.get(teamTasks);
  const deniedBody = await denied.text();
  if (denied.status() !== 404) {
    expect(denied.status()).toBe(200);
    expect(deniedBody).toMatch(/NEXT_HTTP_ERROR_FALLBACK;404|This page could not be found/);
  }
  expect(deniedBody).not.toContain(inactiveWork);
  expect(deniedBody).not.toContain("Synthetic inactive work");
});

test("concurrent retries create one activity and one independent task", async ({ context, page }) => {
  const id = await lead();
  await as(context, assigned.login);
  const otherPage = await context.newPage();
  const tabs = [page, otherPage];
  for (const kind of ["activity", "task"] as const) {
    const operation = randomUUID();
    const forms = await Promise.all(tabs.map(async (tab) => {
      await tab.goto(`/admin/leads/${id}`);
      await tab.evaluate((operationId) => {
        Object.defineProperty(window.crypto, "randomUUID", { value: () => operationId, configurable: true });
      }, operation);
      return kind === "activity" ? activity(tab, "call", "Synthetic concurrent call", "no_answer", "outgoing")
        : newTask(tab, "Synthetic concurrent task");
    }));
    await concurrentWrites(id, kind === "activity" ? "crm_record_activity" : "crm_create_work",
      forms.map((form) => () => form.getByRole("button", {
        name: kind === "activity" ? "Save activity" : "Create task", exact: true,
      }).click()));
    await Promise.all(forms.map((form) => expect(form.getByRole("status")).toHaveText(/Saved\.|already saved/)));
    expect(await dbCount(kind === "activity" ? "lead_activities" : "lead_work", id)).toBe(1);
  }
  expect(await dbCount("audit_events", id)).toBe(2);
  const { rows: [enquiry] } = await pool.query("select sales_stage from enquiries where id=$1", [id]);
  expect(enquiry.sales_stage).toBeNull();
});

test("task completion, reschedule and cancellation resolve stale work revisions", async ({ context, page }) => {
  const id = await lead();
  await as(context, assigned.login);
  await page.goto(`/admin/leads/${id}`);
  await save(await newTask(page, "Synthetic race task"), "Create task");
  await save(await viewing(page, "Synthetic race viewing"), "Schedule viewing");
  const task = await workId(id, "Synthetic race task");
  const appointment = await workId(id, "Synthetic race viewing");
  const tab = await context.newPage();
  for (const [target, first, second] of [[task, "Complete", "Complete"], [appointment, "Reschedule", "Cancel"]]) {
    await Promise.all([page.goto(`/admin/leads/${id}`), tab.goto(`/admin/leads/${id}`)]);
    const firstForm = await action(page, target, first);
    const secondForm = await action(tab, target, second);
    if (target === appointment) {
      await firstForm.getByLabel("Reason").fill("Requested a later time");
      await firstForm.getByLabel("Viewing start (Cairo)").fill("2030-02-12T10:00");
      await firstForm.getByLabel("Viewing end (Cairo)").fill("2030-02-12T11:00");
      await secondForm.getByLabel("Reason").fill("Requested cancellation");
      tab.once("dialog", (dialog) => dialog.accept());
    }
    await concurrentWrites(id, "crm_change_work", [
      () => firstForm.getByRole("button", { name: first, exact: true }).click(),
      () => secondForm.getByRole("button", { name: second, exact: true }).click(),
    ]);
    await expect.poll(async () => (await pool.query("select revision from lead_work where id=$1", [target])).rows[0].revision)
      .toBe(1);
    await expect.poll(async () => (await pool.query("select count(*)::int as n from work_history where work_id=$1", [target])).rows[0].n)
      .toBe(2);
  }
});

test("audit failure rolls back activity and work atomically", async ({ context, page }) => {
  const id = await lead();
  await as(context, manager.login);
  await page.goto(`/admin/leads/${id}`);
  await pool.query(`alter table audit_events add constraint phase3d_audit_failure
    check (action not in ('activity.created','work.created')) not valid`);
  try {
    await save(await activity(page, "note", "Synthetic audit rollback"), "Save activity", "Could not save. Try again.");
    await save(await newTask(page, "Synthetic task rollback"), "Create task", "Could not save. Try again.");
    await save(await viewing(page, "Synthetic viewing rollback"), "Schedule viewing", "Could not save. Try again.");
    expect(await dbCount("lead_activities", id)).toBe(0);
    expect(await dbCount("lead_work", id)).toBe(0);
    expect(await dbCount("audit_events", id)).toBe(0);
  } finally {
    await pool.query("alter table audit_events drop constraint phase3d_audit_failure");
  }
});

test("successful contact requires explicit stage confirmation and no-show is explicit", async ({ context, page }) => {
  const id = await lead();
  await as(context, assigned.login);
  await page.goto(`/admin/leads/${id}`);
  await save(await activity(page, "call", "Synthetic connected", "connected", "outgoing"), "Save activity");
  expect((await pool.query("select sales_stage from enquiries where id=$1", [id])).rows[0].sales_stage).toBeNull();
  const confirm = page.getByRole("button", { name: "Confirm stage change to Contacted" });
  await expect(confirm).toBeVisible();
  await confirm.click();
  await expect.poll(async () => (await pool.query("select sales_stage from enquiries where id=$1", [id])).rows[0].sales_stage)
    .toBe("contacted");
  await save(await viewing(page, "Synthetic elapsed viewing", "2025-02-10T10:00", "2025-02-10T11:00"), "Schedule viewing");
  const idWork = await workId(id, "Synthetic elapsed viewing");
  expect((await pool.query("select state from lead_work where id=$1", [idWork])).rows[0].state).toBe("scheduled");
  await (await action(page, idWork, "Record no-show")).getByRole("button", { name: "Record no-show" }).click();
  await expect(page.locator(`#work-${idWork}:visible`)).toContainText("No-show");
  expect((await pool.query("select sales_stage from enquiries where id=$1", [id])).rows[0].sales_stage).toBe("contacted");
  expect(await dbCount("lead_activities", id)).toBe(1);
});

test("operational query bounds and mobile calendar are observable with synthetic work", async ({ context, page }) => {
  const id = await lead();
  await as(context, assigned.login);
  await pool.query(`
    insert into lead_activities (enquiry_id, actor_id, operation, kind, summary, occurred_at)
      select $1,$2,gen_random_uuid(),'note','Synthetic bounded activity ' || i, now() - i * interval '1 second'
      from generate_series(1,180) i;
  `, [id, assigned.id]);
  await pool.query(`
    insert into lead_work (enquiry_id, creator_id, assignee_id, operation, kind, task_type,
      title, description, priority, state, starts_at)
      select $1,$2,$2,gen_random_uuid(),'task','call','Synthetic bounded task ' || i,'','normal','pending',now() + i * interval '1 minute'
      from generate_series(1,180) i
  `, [id, assigned.id]);
  const chunks = new Map<string, Promise<number>>();
  page.on("response", (response) => {
    if (!new URL(response.url()).pathname.endsWith(".js") || !response.ok() || chunks.has(response.url())) return;
    chunks.set(response.url(), response.body().then((body) => body.length, () => 0));
  });
  for (const [path, count] of [[`/admin/leads/${id}`, 50], ["/admin/work/tasks", 25],
    ["/admin/work/reminders", 25], ["/admin/work/calendar?period=month", 100]] as const) {
    const started = performance.now();
    const response = await page.goto(path);
    await expect(page.locator(".crm-operation-list > li:visible")).toHaveCount(count);
    const htmlBytes = (await response!.body()).length;
    console.log(`Operational probe ${path.includes("/admin/leads/") ? "lead-detail" : path}: ${Math.round(performance.now() - started)}ms, ${htmlBytes} decoded HTML bytes, ${count} rows`);
  }
  const sizes = await Promise.all(chunks.values());
  console.log(`Operational probe JavaScript: ${sizes.length} distinct chunks, ${sizes.reduce((sum, value) => sum + value, 0)} decoded bytes`);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("button", { name: "العربية", exact: true }).click();
  expect(await page.locator("html").getAttribute("dir")).toBe("rtl");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole("link", { name: "اليوم", exact: true }).focus();
  await expect(page.getByRole("link", { name: "اليوم", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "الفترة التالية", exact: true })).toBeFocused();
});

test("lead transfer invalidates an in-flight representative mutation and queues the existing task", async ({ context, page }) => {
  const id = await lead();
  await as(context, assigned.login);
  await page.goto(`/admin/leads/${id}`);
  await save(await newTask(page, "Synthetic transfer work"), "Create task");
  const item = await workId(id, "Synthetic transfer work");
  const form = await action(page, item, "Complete");
  const locker = await pool.connect();
  try {
    await locker.query("begin");
    await locker.query(`update enquiries set assigned_user_id=$2,
      work_assignment_changed_at=clock_timestamp() where id=$1`, [id, other.id]);
    await form.getByRole("button", { name: "Complete", exact: true }).click();
    await expect.poll(async () => (await pool.query(`
      select count(*)::int as total from pg_stat_activity where datname=current_database()
      and wait_event_type='Lock' and query like '%/* crm_change_work */%'`)).rows[0].total).toBe(1);
    await locker.query("commit");
  } finally {
    await locker.query("rollback");
    locker.release();
  }
  await expect(form.getByRole("status")).toHaveText("This record or staff account is unavailable.");
  expect((await context.request.get(`/admin/leads/${id}`)).status()).toBe(404);
  await as(context, manager.login);
  await page.goto("/admin/work/team-tasks?queue=review");
  const reassign = await action(page, item, "Reassign");
  await reassign.getByLabel("Responsible staff").selectOption(other.id);
  await reassign.getByLabel("Reason").fill("Transfer with lead");
  await reassign.getByRole("button", { name: "Reassign", exact: true }).click();
  await expect(page.locator(`#work-${item}:visible`)).toHaveCount(0);
  expect((await pool.query("select assignee_id, creator_id, state from lead_work where id=$1", [item])).rows[0])
    .toEqual({ assignee_id: other.id, creator_id: assigned.id, state: "pending" });
});

test("concurrent corrections and reminder acknowledgements write one attributed revision", async ({ context, page }) => {
  const id = await lead();
  await as(context, assigned.login);
  await page.goto(`/admin/leads/${id}`);
  await save(await activity(page, "note", "Synthetic note race original"), "Save activity");
  await save(await newTask(page, "Synthetic reminder race", formatCairoDateTimeInput(new Date(Date.now() + 3_600_000 * 5))), "Create task");
  const activityId = (await pool.query("select id from lead_activities where enquiry_id=$1", [id])).rows[0].id;
  const tab = await context.newPage();
  const tabs = [page, tab];
  const forms = await Promise.all(tabs.map(async (target, index) => {
    await target.goto(`/admin/leads/${id}`);
    const original = target.locator(`#activity-${activityId}:visible`);
    await original.getByText("Add correction").click();
    const form = original.locator("form");
    await form.getByLabel("Reason").fill("Correction race");
    await form.getByLabel("Correction", { exact: true }).fill(`Synthetic revised text ${index}`);
    return form;
  }));
  await concurrentWrites(id, "crm_correct_activity", forms.map((form) => () => form.getByRole("button", {
    name: "Save correction", exact: true,
  }).click()));
  await expect.poll(async () => (await pool.query(
    "select count(*)::int as n from activity_corrections where activity_id=$1", [activityId])).rows[0].n).toBe(1);
  await Promise.all(tabs.map((target) => target.goto("/admin/work/reminders")));
  await concurrentWrites(id, "crm_acknowledge_reminder", tabs.map((target) => () =>
    target.locator(".crm-operation-list > li:visible").filter({ hasText: "Synthetic reminder race" })
      .getByRole("button", { name: "Acknowledge" }).click()));
  await expect.poll(async () => (await pool.query(`
    select count(*)::int as n from reminder_acknowledgements ack
    join lead_work w on w.id=ack.work_id where w.enquiry_id=$1`, [id])).rows[0].n).toBe(1);
  expect((await pool.query(`
    select count(*)::int as n from audit_events where enquiry_id=$1 and action='work.reminder_acknowledged'`, [id])).rows[0].n).toBe(1);
});

test("expired and revoked sessions cannot submit already-open operations forms", async ({ page, context }) => {
  const id = await lead();
  await as(context, assigned.login);
  await page.goto(`/admin/leads/${id}`);
  const call = await activity(page, "call", "Synthetic expired activity", "connected", "outgoing");
  const task = await newTask(page, "Synthetic expired task");
  await as(context, assigned.login, 8 * 3600 + 60);
  await save(call, "Save activity", "Your session expired. Sign in again.");
  await save(task, "Create task", "Your session expired. Sign in again.");
  const session = await as(context, assigned.login);
  const appointment = await viewing(page, "Synthetic revoked viewing");
  await pool.query("delete from crm_sessions where token_hash=$1", [digest(session.value)]);
  await save(appointment, "Schedule viewing", "Your session expired. Sign in again.");
  expect(await dbCount("lead_activities", id)).toBe(0);
  expect(await dbCount("lead_work", id)).toBe(0);
});

test("viewing completion records outcome without activating a verified sale or an automatic stage", async ({ page, context }) => {
  const id = await lead();
  await pool.query("update enquiries set sales_stage='contacted' where id=$1", [id]);
  await as(context, manager.login);
  await page.goto(`/admin/leads/${id}`);
  await save(await viewing(page, "Synthetic completion viewing"), "Schedule viewing");
  await page.getByRole("button", { name: "Confirm stage change to Viewing scheduled" }).click();
  await expect.poll(async () => (await pool.query("select sales_stage from enquiries where id=$1", [id])).rows[0].sales_stage)
    .toBe("viewing_scheduled");
  await page.reload();
  const item = await workId(id, "Synthetic completion viewing");
  const form = await action(page, item, "Complete");
  await form.getByLabel("Viewing outcome").fill("Customer toured the site");
  await form.getByLabel("Customer feedback").fill("Asked for more information");
  await form.getByLabel("Next action").fill("Review requirements");
  await form.getByRole("button", { name: "Complete", exact: true }).click();
  await expect(page.locator(`#work-${item}:visible`)).toContainText("Completed");
  await expect(page.getByRole("button", { name: "Confirm stage change to Viewing completed" })).toBeVisible();
  expect((await pool.query("select sales_stage from enquiries where id=$1", [id])).rows[0].sales_stage).toBe("viewing_scheduled");
  expect((await pool.query(`select outcome, feedback, next_action from work_history
    where work_id=$1 and event='completed'`, [item])).rows).toEqual([{
    outcome: "Customer toured the site", feedback: "Asked for more information", next_action: "Review requirements",
  }]);
});

test("competing task reassignments respect the work revision", async ({ page, context }) => {
  const id = await lead();
  await as(context, manager.login);
  await page.goto(`/admin/leads/${id}`);
  const task = await newTask(page, "Synthetic task reassignment race");
  await task.getByLabel("Responsible staff").selectOption(assigned.id);
  await save(task, "Create task");
  const item = await workId(id, "Synthetic task reassignment race");
  const tab = await context.newPage();
  await Promise.all([page.goto(`/admin/leads/${id}`), tab.goto(`/admin/leads/${id}`)]);
  const forms = await Promise.all([action(page, item, "Reassign"), action(tab, item, "Reassign")]);
  const { rows: [ownerAccount] } = await pool.query("select id from crm_users where login=$1", [owner.login]);
  for (const [index, form] of forms.entries()) {
    await form.getByLabel("Responsible staff").selectOption(index === 0 ? ownerAccount.id : manager.id);
    await form.getByLabel("Reason").fill("Confirm responsibility");
  }
  await concurrentWrites(id, "crm_change_work", forms.map((form) => () =>
    form.getByRole("button", { name: "Reassign", exact: true }).click()));
  await expect.poll(async () => (await pool.query(
    "select count(*)::int as n from work_history where work_id=$1 and event='reassigned'", [item])).rows[0].n).toBe(1);
  const { rows: [updated] } = await pool.query("select revision, assignee_id from lead_work where id=$1", [item]);
  expect(updated.revision).toBe(1);
  expect([ownerAccount.id, manager.id]).toContain(updated.assignee_id);
});

test("a work assignment waiting on deactivation cannot assign to an inactive account", async ({ page, context }) => {
  const id = await lead(other.id);
  await as(context, manager.login);
  await page.goto(`/admin/leads/${id}`);
  const form = await newTask(page, "Synthetic deactivation assignment");
  await form.getByLabel("Responsible staff").selectOption(other.id);
  const locker = await pool.connect();
  try {
    await locker.query("begin");
    await locker.query("update crm_users set active=false where id=$1", [other.id]);
    await form.getByRole("button", { name: "Create task", exact: true }).click();
    await expect.poll(async () => (await pool.query(`
      select count(*)::int as total from pg_stat_activity where datname=current_database()
      and wait_event_type='Lock' and query like '%/* crm_create_work */%'`)).rows[0].total).toBe(1);
    await locker.query("commit");
    await expect(form.getByRole("status")).toHaveText("This record or staff account is unavailable.");
    expect(await dbCount("lead_work", id)).toBe(0);
  } finally {
    await locker.query("rollback");
    locker.release();
    await pool.query("update crm_users set active=true where id=$1", [other.id]);
  }
});

test("the reminder center offers a private error state and recovers after retry", async ({ page, context }) => {
  await as(context, assigned.login);
  await pool.query("alter table reminder_acknowledgements rename to reminder_acknowledgements_fixture");
  try {
    await page.goto("/admin/work/reminders");
    await expect(page.getByRole("alert").filter({ hasText: "Unable to load the work workspace." })).toBeVisible();
    await expect(page.getByText("reminder_acknowledgements", { exact: false })).toHaveCount(0);
  } finally {
    await pool.query("alter table reminder_acknowledgements_fixture rename to reminder_acknowledgements");
  }
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("No reminders.", { exact: true })).toBeVisible();
});
