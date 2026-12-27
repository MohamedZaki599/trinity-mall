import { randomUUID } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { Pool } from "pg";
import { digest, fixtureCookie, staffFixtures } from "../crm-fixtures.mjs";
import { assertLeadTestEnvironment, leadTestAppUrl, leadTestDatabase } from "../../src/lib/lead-test-config.mjs";

const { owner, manager, assigned, inactive } = staffFixtures;
const filters = "period=custom&from=2025-04-25&to=2025-04-25&source=referral&unit=administrative";
let pool: Pool;
let leadIds: string[];
let sessionHashes: string[];
let targetIds: string[];

test.beforeEach(async ({ context }) => {
  assertLeadTestEnvironment();
  pool = new Pool(leadTestDatabase);
  leadIds = [];
  sessionHashes = [];
  targetIds = [];
  await context.route("**/*", async (route) => {
    if (new URL(route.request().url()).origin !== leadTestAppUrl) {
      await route.abort();
      throw new Error("Only loopback browser requests are allowed");
    }
    await route.continue();
  });
  await context.addInitScript((origin) => {
    if (location.origin === origin && !localStorage.getItem("trinity-crm-locale")) {
      localStorage.setItem("trinity-crm-locale", "en");
    }
  }, leadTestAppUrl);
});

test.afterEach(async () => {
  try {
    await pool.query("delete from crm_sessions where token_hash = any($1::text[])", [sessionHashes]);
    await pool.query("delete from audit_events where enquiry_id = any($1::uuid[])", [leadIds]);
    await pool.query("delete from enquiries where id = any($1::uuid[])", [leadIds]);
    await pool.query("delete from audit_events where metadata->>'target' = any($1::text[])", [targetIds]);
    await pool.query("delete from crm_targets where id = any($1::uuid[])", [targetIds]);
  } finally {
    await pool.end();
  }
});

async function login(context: BrowserContext, login: string) {
  const cookie = await fixtureCookie(pool, login);
  sessionHashes.push(digest(cookie.value));
  await context.addCookies([cookie]);
}

async function lead(at: string, user: string | null, options: { demo?: boolean; archived?: boolean } = {}) {
  const id = randomUUID();
  leadIds.push(id);
  await pool.query(`insert into enquiries
    (id,name,phone_e164,category,created_at,assigned_user_id,consent_at,consent_policy_version,
     source,unit_type,sales_stage,is_demo,deleted_at)
    values ($1,'Synthetic Report Lead','+201012340398','buy',$2,$3,$2,'test-v1','referral',
      'administrative','qualified',$4,case when $5 then now() end)`,
    [id, at, user, options.demo ?? false, options.archived ?? false]);
  return id;
}

function metric(page: Page, key: string) {
  return page.locator(`tr[data-metric="${key}"]:visible > td, .crm-kpi-card[data-metric="${key}"]:visible strong bdi`);
}

function dashboardKpi(page: Page, key: string) {
  return page.locator(`.crm-kpi-card[data-metric="${key}"] strong > bdi`).first();
}

async function revealZeroMetrics(page: Page, section: string) {
  const zeroMetrics = page.locator(`#report-section-${section} details.crm-report-zero`);
  if (await zeroMetrics.count()) await zeroMetrics.locator("summary").first().click();
}

test("manager report presentation preserves KPI values, compact staff rows and mobile navigation", async ({ page, context }, testInfo) => {
  await login(context, manager.login);
  await lead("2025-04-25T10:00:00Z", manager.id);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/reports");
  await expect(page.getByRole("heading", { name: "CRM reports" })).toBeVisible();
  const filtersPanel = page.locator(".crm-report-filter").first();
  await expect(filtersPanel).not.toHaveAttribute("open", "");
  await filtersPanel.locator("summary").click();
  await expect(filtersPanel.getByLabel("Period")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Report sections" }).getByRole("link").first()).toHaveAttribute("href", "#report-section-targets");

  await page.goto("/admin/reports?" + filters);
  await expect(page.locator(".crm-report-kpi")).toHaveCount(8);
  await expect(page.locator('.crm-report-kpi[data-metric="notifications.failed"] .crm-report-kpi-label')).toHaveText("Notification queue health");
  for (const key of ["leads.total", "leads.new_period", "leads.qualified"]) {
    const section = key.split(".")[0];
    const cardValue = page.locator(`.crm-report-kpi[data-metric="${key}"] strong bdi`);
    const tableValue = page.locator(`#report-section-${section} tr[data-metric="${key}"] td`).first();
    await expect(cardValue).toHaveText(await tableValue.innerText());
  }
  const activityZeros = page.locator("#report-section-activity details.crm-report-zero");
  await expect(activityZeros).toHaveCount(1);
  await expect(activityZeros).not.toHaveAttribute("open", "");
  await activityZeros.locator("summary").first().click();
  await expect(metric(page, "activity.calls")).toHaveText(["0", "0"]);

  const staffRows = page.locator("#report-section-staff .crm-report-staff-row");
  const staffNames = await staffRows.locator("h3").allTextContents();
  expect(staffNames.length).toBeGreaterThan(0);
  expect(new Set(staffNames).size).toBe(staffNames.length);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await testInfo.attach("reports-390-en-ltr", { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });

  await page.setViewportSize({ width: 1920, height: 1080 });
  const jumpNav = page.getByRole("navigation", { name: "Report sections" });
  await expect.poll(() => jumpNav.evaluate((nav) => getComputedStyle(nav).flexWrap)).toBe("wrap");
  expect(await jumpNav.evaluate((nav) => nav.scrollWidth <= nav.clientWidth)).toBe(true);
  await expect(page.locator("#report-section-staff .crm-report-staff-head > span")).toHaveCount(8);
  await expect(page.locator("#report-section-staff .crm-report-staff-head")).toBeVisible();
  await jumpNav.getByRole("link", { name: "Sources" }).click();
  await expect.poll(() => page.locator("#report-section-sources").evaluate((section) => section.getBoundingClientRect().top)).toBeGreaterThanOrEqual(120);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("button", { name: "العربية" }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { name: "تقارير إدارة العملاء" })).toBeVisible();
  const reportNumerals = (await page.locator(".crm-report bdi[dir='ltr']").allTextContents()).join(" ");
  expect(reportNumerals).not.toMatch(/[٠-٩۰-۹]/);
  await testInfo.attach("reports-390-ar-rtl", { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
});

test("Cairo day uses half-open DST boundaries and excludes demo and archived leads", async ({ page, context }) => {
  await login(context, owner.login);
  await lead("2025-04-24T21:59:59.999Z", null);
  await lead("2025-04-24T22:00:00Z", assigned.id);
  await lead("2025-04-25T20:59:59.999Z", inactive.id);
  await lead("2025-04-25T21:00:00Z", null);
  await lead("2025-04-25T12:00:00Z", null, { demo: true });
  await lead("2025-04-25T12:00:00Z", null, { archived: true });
  await page.goto("/admin/reports?" + filters);
  await expect(metric(page, "leads.new_period")).toHaveText(["2", "1"]);
  await expect(metric(page, "sources.referral")).toHaveText(["2", "1"]);
  await expect(metric(page, "pipeline.qualified")).toHaveText(["4"]);
  await expect(metric(page, "leads.inactive_leads")).toHaveText(["1", "—"]);
});

test("manager reports route loads and dashboard lead KPIs preserve active filters", async ({ page, context }, testInfo) => {
  const guest = await context.request.get("/admin/reports");
  expect(new URL(guest.url()).pathname).toBe("/admin/login");
  await login(context, manager.login);
  const response = await page.goto("/admin/reports?" + filters + "&staff=" + manager.id + "&stage=qualified");
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "CRM reports" })).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await testInfo.attach("manager-report-1440-en", { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
  const printAttempt = await context.request.get("/admin/reports?" + filters + "&print=1");
  expect(await printAttempt.text()).not.toContain("class=\"crm-report-heading\"");

  await lead("2025-04-25T10:00:00Z", manager.id);
  await page.goto("/admin/dashboard?" + filters + "&staff=" + manager.id + "&stage=qualified");
  await expect(metric(page, "leads.total")).toHaveText("1");
  const totalHref = await page.getByRole("link", { name: /Total leads/ }).getAttribute("href");
  expect(totalHref).not.toContain("from=");
  expect(totalHref).not.toContain("to=");
  expect(totalHref).toContain("assignee=" + manager.id);
  expect(totalHref).toContain("source=referral");
  expect(totalHref).toContain("unit=administrative");
  expect(totalHref).toContain("status=qualified");
  await page.goto("/admin/leads" + totalHref?.slice("/admin/leads".length));
  await expect(page.getByLabel("Unit interest")).toHaveCount(1);
  await expect(page.getByLabel("Unit interest")).toHaveValue("administrative");
  await expect(page.locator(".lead-meter:visible span")).toHaveText("1");
  await testInfo.attach("filtered-drilldown-1440-en", { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });

  await page.goto("/admin/dashboard?" + filters + "&staff=" + manager.id + "&stage=qualified");
  await expect(dashboardKpi(page, "leads.new_period")).toHaveText("1");
  const periodHref = await page.getByRole("link", { name: /New leads in period/ }).getAttribute("href");
  expect(periodHref).toContain("from=2025-04-25");
  expect(periodHref).toContain("to=2025-04-25");
  expect(periodHref).toContain("assignee=" + manager.id);
  expect(periodHref).toContain("source=referral");
  expect(periodHref).toContain("unit=administrative");
  expect(periodHref).toContain("status=qualified");
  await page.goto("/admin/leads" + periodHref?.slice("/admin/leads".length));
  await expect(page.locator(".lead-meter:visible span")).toHaveText("1");
});

test("CRM navigation stays collapsed accessibly and lead rows remain usable at mobile widths", async ({ page, context }, testInfo) => {
  await login(context, manager.login);
  const id = await lead("2025-04-25T10:00:00Z", assigned.id);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/leads?from=2025-04-25&to=2025-04-25&source=referral&unit=administrative");
  const toggle = page.getByRole("button", { name: "Menu" });
  const reportLink = page.getByRole("navigation", { name: "CRM navigation" }).getByRole("link", { name: "Reports" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(reportLink).toBeHidden();
  await testInfo.attach("navigation-collapsed-390-en", { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(reportLink).toBeVisible();
  await testInfo.attach("navigation-expanded-390-en", { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
  await page.keyboard.press("Escape");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toBeFocused();
  await expect(reportLink).toBeHidden();
  await toggle.click();
  await reportLink.click();
  await expect(page).toHaveURL(/\/admin\/reports$/);
  await expect(page.getByRole("heading", { name: "CRM reports" })).toBeVisible();
  await page.goto("/admin/leads?from=2025-04-25&to=2025-04-25&source=referral&unit=administrative");

  const customer = page.getByRole("row", { name: /Synthetic Report Lead/ });
  await expect(customer.getByRole("link", { name: `Call Synthetic Report Lead` })).toBeVisible();
  await expect(customer.getByRole("link", { name: `WhatsApp Synthetic Report Lead` })).toBeVisible();
  await expect(customer.getByRole("link", { name: "Details" })).toHaveAttribute("href", `/admin/leads/${id}`);
  for (const width of [320, 360, 390, 430, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (width <= 760) await expect(toggle).toBeVisible();
    else await expect(reportLink).toBeVisible();
    await testInfo.attach(`lead-list-${width}-en`, { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/admin/leads/${id}`);
  await expect(page.getByRole("heading", { name: /Synthetic Report Lead/ })).toBeVisible();
  await testInfo.attach("customer-details-390-en", { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
  for (const [name, url] of [["tasks", "/admin/work/tasks"], ["reminders", "/admin/work/reminders"],
    ["calendar-week", "/admin/work/calendar?period=week"], ["calendar-month", "/admin/work/calendar?period=month"]]) {
    await page.goto(url);
    await testInfo.attach(`${name}-390-en`, { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
  }
});

test("past legacy follow-up dates do not inflate overdue open-task counts", async ({ page, context }) => {
  await login(context, manager.login);
  await page.goto("/admin/reports");
  await revealZeroMetrics(page, "leads");
  const noFollowupBefore = Number(await metric(page, "leads.no_followup").first().innerText());
  const legacy = await lead("2025-04-25T10:00:00Z", assigned.id);
  const overdueTask = await lead("2025-04-25T10:00:00Z", assigned.id);
  const completedTask = await lead("2025-04-25T10:00:00Z", assigned.id);
  const futureViewing = await lead("2025-04-25T10:00:00Z", assigned.id);
  await pool.query("update enquiries set next_follow_up_at=now()-interval '1 day' where id=$1", [legacy]);
  await pool.query(`insert into lead_work
    (enquiry_id,creator_id,assignee_id,operation,kind,task_type,priority,title,description,state,starts_at,ends_at)
    values ($1,$3,$3,$5,'task','call','normal','Overdue open synthetic task','','pending',now()-interval '1 hour',null),
      ($2,$3,$3,$6,'task','call','normal','Completed synthetic task','','completed',now()-interval '2 hours',null),
      ($4,$3,$3,$7,'viewing',null,null,'Future synthetic viewing','','scheduled',now()+interval '3 days',now()+interval '3 days 1 hour')`,
    [overdueTask, completedTask, assigned.id, futureViewing, randomUUID(), randomUUID(), randomUUID()]);

  await page.goto("/admin/reports");
  await expect(metric(page, "tasks.overdue")).toHaveText("1");
  await expect(metric(page, "leads.no_followup").first()).toHaveText(String(noFollowupBefore + 4));

  await page.goto("/admin/leads?from=2025-04-25&to=2025-04-25&source=referral&unit=administrative&followUp=missing");
  const oldDate = page.getByRole("row", { name: /Synthetic Report Lead/ }).filter({ has: page.locator(`a[href="/admin/leads/${legacy}"]`) });
  await expect(oldDate).toContainText("Past legacy date");
  await expect(page.locator(".lead-meter:visible span")).toHaveText("4");
  await page.goto("/admin/leads?from=2025-04-25&to=2025-04-25&source=referral&unit=administrative");
  const openTask = page.getByRole("row").filter({ has: page.locator(`a[href="/admin/leads/${overdueTask}"]`) });
  await expect(openTask).toContainText("Overdue task");
});

test("representative sees assigned leads, own activities and no team aggregates in the dashboard response", async ({ page, context }) => {
  await login(context, assigned.login);
  const own = await lead("2025-04-25T10:00:00Z", assigned.id);
  const other = await lead("2025-04-25T10:00:00Z", inactive.id);
  await pool.query(`insert into lead_activities (enquiry_id,actor_id,operation,kind,occurred_at,direction,outcome,summary)
    values ($1,$3,$5,'call','2025-04-25T10:12:00Z','outgoing','connected','Own call'),
      ($1,$4,$6,'call','2025-04-25T10:01:00Z','outgoing','connected','Other actor'),
      ($2,$3,$7,'call','2025-04-25T10:02:00Z','outgoing','connected','Other lead'),
      ($1,$3,gen_random_uuid(),'call','2025-04-25T10:05:00Z','outgoing','no_answer','Unsuccessful call')`,
    [own, other, assigned.id, manager.id, randomUUID(), randomUUID(), randomUUID()]);
  await pool.query(`with original as (
      update lead_activities set revision=1 where enquiry_id=$1 and summary='Own call' returning id,actor_id
    )
    insert into activity_corrections(activity_id,actor_id,operation,revision,reason,summary)
      select id,actor_id,gen_random_uuid(),1,'Synthetic correction','Edited record' from original`, [own]);
  const response = await page.goto("/admin/dashboard?" + filters + "&staff=" + inactive.id);
  const html = await response!.text();
  expect(html).not.toContain(inactive.name);
  expect(html).not.toContain(other);
  expect(html).not.toContain("notifications.expired_lease");
  await expect(dashboardKpi(page, "leads.new_period")).toHaveText("1");
  await page.locator("details").filter({ has: page.locator('tr[data-metric="activity.calls"]') }).first().locator("summary").click();
  await expect(metric(page, "activity.calls")).toHaveText(["2", "0"]);
  await expect(metric(page, "activity.contacts")).toHaveText(["1", "0"]);
  await expect(metric(page, "activity.average_attempt")).toHaveText(["5", "Unavailable"]);
  await expect(metric(page, "activity.first_contact")).toHaveText(["12", "Unavailable"]);
  await expect(metric(page, "activity.average_contact")).toHaveText(["12", "Unavailable"]);
  const regularResponse = await context.request.get("/admin/dashboard?" + filters);
  expect(await regularResponse.text()).not.toContain(inactive.id);
  await expect(page.getByRole("link", { name: "My reminders" })).toBeVisible();
  const team = await context.request.get("/admin/reports?" + filters);
  expect(await team.text()).not.toContain("crm-report-table");
});

test("historical stage attribution uses the transition actor and current counts use assignment", async ({ page, context }) => {
  await login(context, manager.login);
  const entry = await lead("2025-04-25T10:00:00Z", assigned.id);
  await pool.query(`insert into audit_events
    (enquiry_id,actor,actor_user_id,action,from_status,to_status,metadata,created_at)
    values ($1,'staff',$2,'enquiry.status_changed','qualified','lost','{"pipeline":true,"lossReason":"price_mismatch"}',
      '2025-04-25T11:00:00Z')`, [entry, manager.id]);
  await page.goto("/admin/reports?" + filters + "&staff=" + manager.id);
  await revealZeroMetrics(page, "leads");
  await expect(metric(page, "leads.new_period")).toHaveText(["0", "0"]);
  await expect(metric(page, "losses.lost_leads")).toHaveText(["1", "0"]);
  await expect(metric(page, "losses.price_mismatch")).toHaveText(["1", "0"]);
  await expect(metric(page, "funnel.qualified → lost")).toHaveText(["1", "0"]);
});

test("missing observation, zero counts and invalid dates have distinct results", async ({ page, context }) => {
  await login(context, owner.login);
  await page.goto("/admin/reports?" + filters);
  await revealZeroMetrics(page, "activity");
  await expect(metric(page, "activity.calls")).toHaveText(["0", "0"]);
  await expect(metric(page, "activity.first_attempt")).toHaveText(["Unavailable", "Unavailable"]);
  await page.goto("/admin/reports?period=custom&from=2025-02-31&to=2025-02-01");
  await expect(page.getByRole("alert").filter({ hasText: "Choose a period" })).toBeVisible();
  await expect(metric(page, "activity.calls")).toHaveCount(0);
});

test("owner notification metrics distinguish an expired lease and due backlog from provider acceptance", async ({ page, context }) => {
  await login(context, owner.login);
  const one = await lead("2025-04-25T10:00:00Z", null);
  const two = await lead("2025-04-25T10:00:00Z", null);
  const before = await pool.query(`select
    count(*) filter (where status='pending')::int as pending,
    count(*) filter (where status='processing' and lease_until <= now())::int as expired,
    count(*) filter (where status='sent')::int as sent
    from lead_notifications`);
  await pool.query(`insert into lead_notifications
    (enquiry_id,type,status,provider_key,lease_owner,lease_until,next_attempt_at) values
    ($1,'synthetic-report','pending',$3,null,null,now()-interval '45 minutes'),
    ($2,'synthetic-report','processing',$4,$5,now()-interval '5 minutes',now())`,
    [one, two, randomUUID(), randomUUID(), randomUUID()]);
  await page.goto("/admin/dashboard");
  await page.locator("details").filter({ has: page.locator('tr[data-metric="notifications.pending"]') }).first().locator("summary").click();
  const counts = before.rows[0];
  await expect(metric(page, "notifications.pending")).toHaveText(String(counts.pending + 1));
  await expect(metric(page, "notifications.expired_lease")).toHaveText(String(counts.expired + 1));
  await expect(metric(page, "notifications.sent")).toHaveText(String(counts.sent));
  await login(context, manager.login);
  await page.goto("/admin/dashboard");
  await page.locator("details").filter({ has: page.locator('tr[data-metric="notifications.expired_lease"]') }).first().locator("summary").click();
  await expect(metric(page, "notifications.expired_lease")).toHaveText(String(counts.expired + 1));
  await expect(page.getByRole("link", { name: "Download CSV" })).toHaveCount(0);
});

test("report export is owner-only, filtered, CSV-safe and audited", async ({ context }) => {
  const url = "/api/admin/reports/export?" + filters;
  const count = async () => (await pool.query(
    "select count(*)::int as total from audit_events where action = 'crm.report_exported'",
  )).rows[0].total;
  const initial = await count();
  expect((await context.request.get(url)).status()).toBe(401);
  await login(context, manager.login);
  expect((await context.request.get(url)).status()).toBe(403);
  await login(context, assigned.login);
  expect((await context.request.get(url)).status()).toBe(403);
  expect(await count()).toBe(initial);
  await login(context, owner.login);
  expect((await context.request.head(url)).status()).toBe(405);
  await pool.query("update crm_users set display_name = '=1+1' where id=$1", [inactive.id]);
  try {
    const response = await context.request.get(url);
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toContain("no-store");
    const csv = await response.text();
    expect(csv).toContain("leads,new_period,,period,0,0,2025-04-25,2025-04-25,Africa/Cairo,");
    expect(csv).toContain("staff,total,'=1+1,snapshot,");
    expect(await count()).toBe(initial + 1);
  } finally {
    await pool.query("update crm_users set display_name=$2 where id=$1", [inactive.id, inactive.name]);
  }
});

test("target creation and activation are owner-only and store attributable history", async ({ context, page }) => {
  await login(context, owner.login);
  await page.goto("/admin/targets");
  const create = page.locator("form:visible").filter({ has: page.getByRole("button", { name: "Save inactive target" }) });
  const id = await create.locator('input[name="id"]').inputValue();
  targetIds.push(id);
  await create.getByLabel("Scope").selectOption("person");
  await create.getByLabel("Staff member for individual target").selectOption(assigned.id);
  await create.getByLabel("Goal", { exact: true }).fill("8");
  await create.getByLabel("From", { exact: true }).fill("2025-01-01");
  await create.getByLabel("Through", { exact: true }).fill("2025-01-31");
  await login(context, manager.login);
  await create.getByRole("button", { name: "Save inactive target" }).click();
  await expect(page).toHaveURL(/\/admin\/dashboard$/);
  expect((await pool.query("select 1 from crm_targets where id=$1", [id])).rowCount).toBe(0);
  await login(context, owner.login);
  await page.goto("/admin/targets");
  const savedId = await create.locator('input[name="id"]').inputValue();
  targetIds.push(savedId);
  await create.getByLabel("Goal", { exact: true }).fill("5");
  await create.getByLabel("Measurement period").selectOption("weekly");
  await create.getByLabel("Threshold").selectOption("maximum");
  await create.getByLabel("From", { exact: true }).fill("2025-01-01");
  await create.getByLabel("Through", { exact: true }).fill("2025-01-31");
  await create.getByRole("button", { name: "Save inactive target" }).click();
  await expect(page).toHaveURL(/result=saved/);
  const saved = page.locator(`[data-target-id="${savedId}"]:visible`);
  await expect(saved).toContainText("Inactive");
  await saved.getByRole("button", { name: "Activate", exact: true }).click();
  await expect(saved.getByRole("button", { name: "Deactivate" })).toBeVisible();
  await saved.getByRole("button", { name: "Deactivate" }).click();
  await expect(saved.getByRole("button", { name: "Activate", exact: true })).toBeVisible();
  const audit = await pool.query(`select a.action,a.metadata->>'active' as active,
    a.metadata->>'cadence' as cadence,a.metadata->>'direction' as direction,u.login from audit_events a
    join crm_users u on u.id=a.actor_user_id where metadata->>'target'=$1 order by a.created_at`, [savedId]);
  expect(audit.rows).toEqual([
    { action: "crm.target_created", active: "false", cadence: "weekly", direction: "maximum", login: owner.login },
    { action: "crm.target_state_changed", active: "true", cadence: null, direction: null, login: owner.login },
    { action: "crm.target_state_changed", active: "false", cadence: null, direction: null, login: owner.login },
  ]);
});

test("personal target progress contains no team target or another representative’s target", async ({ context, page }) => {
  const personal = randomUUID();
  const team = randomUUID();
  const someoneElse = randomUUID();
  targetIds.push(personal, team, someoneElse);
  const leadId = await lead(new Date(Date.now() - 60_000).toISOString(), assigned.id);
  await pool.query(`insert into crm_targets (id,user_id,metric,goal,starts_on,ends_on,active)
    select id,usr,'calls',goal,local_day-1,local_day+1,true
    from (values ($1::uuid,$4::uuid,7),($2::uuid,null,11),($3::uuid,$5::uuid,13)) v(id,usr,goal)
    cross join (select (now() at time zone 'Africa/Cairo')::date as local_day) d`,
    [personal, team, someoneElse, assigned.id, inactive.id]);
  await pool.query(`insert into lead_activities (enquiry_id,actor_id,operation,kind,occurred_at,direction,outcome,summary)
    values ($1,$2,$4,'call',now()-interval '30 seconds','outgoing','connected','Own call'),
      ($1,$3,$5,'call',now()-interval '20 seconds','outgoing','connected','Other call')`,
    [leadId, assigned.id, inactive.id, randomUUID(), randomUUID()]);
  await login(context, assigned.login);
  const response = await page.goto("/admin/dashboard");
  const body = await response!.text();
  expect(body).not.toContain(team);
  expect(body).not.toContain(someoneElse);
  await expect(page.locator(`[data-target-id="${personal}"]:visible`)).toContainText("1 / 7");
  await login(context, manager.login);
  await page.goto("/admin/dashboard");
  await expect(page.locator(`[data-target-id="${team}"]:visible`)).toContainText("2 / 11");
});

test("viewing attendance uses explicit historical outcomes and only open items appear in the agenda", async ({ context, page }) => {
  await login(context, manager.login);
  const id = await lead("2025-04-25T10:00:00Z", assigned.id);
  await pool.query(`with events as (
      insert into lead_work (enquiry_id,creator_id,assignee_id,operation,kind,title,description,state,starts_at,ends_at)
      select $1,$2,$3,gen_random_uuid(),'viewing',v.title,'',v.state,v.starts,v.starts+interval '1 hour'
      from (values ('Completed synthetic viewing','completed','2025-04-25T11:00Z'::timestamptz),
        ('No-show synthetic viewing','no_show','2025-04-25T12:00Z'::timestamptz),
        ('Upcoming synthetic viewing','scheduled',now()+interval '1 hour')) v(title,state,starts)
      returning *
    )
    insert into work_history (work_id,actor_id,revision,event,state,starts_at,ends_at,assignee_id,recorded_at,outcome)
      select id,creator_id,0,state,state,starts_at,ends_at,assignee_id,starts_at+interval '1 hour',
        case when state='completed' then 'Synthetic completion' end
      from events where state in ('completed','no_show')`, [id, manager.id, assigned.id]);
  await page.goto("/admin/dashboard?" + filters + "&kind=viewing");
  await page.locator("details").filter({ has: page.locator('tr[data-metric="viewings.completed"]') }).first().locator("summary").click();
  await expect(metric(page, "viewings.completed")).toHaveText(["1", "0"]);
  await expect(metric(page, "viewings.no_show")).toHaveText(["1", "0"]);
  await expect(metric(page, "viewings.attendance_rate")).toHaveText(["50", "Unavailable"]);
  await expect(page.getByRole("link", { name: "Upcoming synthetic viewing" })).toBeVisible();
  await expect(page.getByRole("link", { name: "No-show synthetic viewing" })).toHaveCount(0);
});

test("responsive English and Arabic reporting keeps a visible tabular chart alternative and owner print view", async ({ context, page }, testInfo) => {
  await login(context, owner.login);
  await lead("2025-04-25T10:00:00Z", assigned.id);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/reports?" + filters);
  await expect(page.getByRole("heading", { name: "CRM reports" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.getByRole("row", { name: "Referral 1 0" })).toBeVisible();
  const sources = page.locator('section[aria-labelledby="report-heading-sources"]:visible');
  await sources.getByLabel("Highlight category").selectOption("referral");
  await sources.getByLabel("Chart period").selectOption("previous");
  await expect(sources.getByRole("list", { name: "Chart" })).toContainText("Referral · 0");
  await expect(page.getByRole("row", { name: "Referral 1 0" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
  await testInfo.attach("reporting-390-en-ltr", { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("button", { name: "العربية" }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { name: "تقارير إدارة العملاء" })).toBeVisible();
  await testInfo.attach("reporting-390-ar-rtl", { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
  await page.getByRole("link", { name: "تقرير للطباعة" }).click();
  await expect(page.getByRole("button", { name: "طباعة" })).toBeVisible();
  await expect(page.getByRole("button", { name: "تطبيق" })).toHaveCount(0);
});

test("a maximum daily goal accepts zero and unobserved time or rates remain unavailable", async ({ context, page }) => {
  await login(context, assigned.login);
  const ids = Array.from({ length: 3 }, () => randomUUID());
  targetIds.push(...ids);
  await pool.query(`insert into crm_targets(id,user_id,metric,goal,starts_on,ends_on,active,cadence,direction)
    select v.id,$4,v.metric,v.goal,d.local_day-7,d.local_day+7,true,v.cadence,v.direction
    from (values ($1::uuid,'calls',0,'daily','maximum'),($2::uuid,'first_attempt_minutes',0,'weekly','maximum'),
      ($3::uuid,'viewing_attendance',75,'monthly','minimum')) v(id,metric,goal,cadence,direction)
    cross join (select (now() at time zone 'Africa/Cairo')::date as local_day) d`, [...ids, assigned.id]);
  await page.goto("/admin/dashboard");
  await expect(page.locator(`[data-target-id="${ids[0]}"]:visible`)).toContainText("Daily");
  await expect(page.locator(`[data-target-id="${ids[0]}"]:visible`)).toContainText("0 / 0 · Maximum · Currently meets threshold");
  const timingTarget = page.locator(`[data-target-id="${ids[1]}"]:visible`);
  await expect(timingTarget).toContainText("Unavailable / 0 · Maximum · Insufficient data");
  await expect(page.locator(`[data-target-id="${ids[2]}"]:visible`)).toContainText("Unavailable / 75 · Minimum · Insufficient data");

  const { rows: [{ created, attempted }] } = await pool.query<{ created: string; attempted: string }>(`
    select greatest(now() - interval '2 seconds',
      date_trunc('week', now() at time zone 'Africa/Cairo') at time zone 'Africa/Cairo')::text as created,
      now()::text as attempted
  `);
  const entry = await lead(created, assigned.id);
  await pool.query(`insert into lead_activities (enquiry_id,actor_id,operation,kind,occurred_at,direction,outcome,summary)
    values ($1,$2,gen_random_uuid(),'call',$3,'outgoing','no_answer','Synthetic attempt')`, [entry, assigned.id, attempted]);
  await page.reload();
  await expect(timingTarget).toContainText("/ 0 · Maximum · Currently outside threshold");
});

test("an open dashboard refreshes periodically without reloading the document", async ({ context, page }) => {
  await login(context, assigned.login);
  await page.clock.install();
  await page.goto("/admin/dashboard?" + filters);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(dashboardKpi(page, "leads.new_period")).toHaveText("0");
  const originalDocument = await page.evaluateHandle(() => document);
  await lead("2025-04-25T10:00:00Z", assigned.id);
  await page.clock.fastForward(120_000);
  await expect(dashboardKpi(page, "leads.new_period")).toHaveText("1");
  expect(await page.evaluate((original) => original === document, originalDocument)).toBe(true);
});

test("six thousand synthetic leads and activities keep reporting bounded with independent totals", async ({ context, page }) => {
  await login(context, owner.login);
  const label = "Synthetic reporting workload " + randomUUID();
  const inserted = await pool.query(`insert into enquiries
    (name,phone_e164,category,assigned_user_id,consent_at,consent_policy_version,created_at,source,unit_type,sales_stage)
    select $1,'+201012340398','buy',case when i%2=0 then $2::uuid end,
      now(),'test-v1','2025-04-25T10:00Z','referral','administrative','qualified' from generate_series(1,6000) i
    returning id`, [label, assigned.id]);
  leadIds.push(...inserted.rows.map(({ id }) => id));
  await pool.query(`insert into lead_activities (enquiry_id,actor_id,operation,kind,occurred_at,direction,outcome,summary)
    select id,$2,gen_random_uuid(),'call','2025-04-25T10:20Z','outgoing','connected','Synthetic workload'
    from enquiries where name=$1`, [label, assigned.id]);
  const started = performance.now();
  const response = await page.goto("/admin/reports?" + filters);
  await expect(metric(page, "leads.new_period")).toHaveText(["6,000", "0"]);
  await expect(metric(page, "activity.first_contact")).toHaveText(["20", "Unavailable"]);
  await expect(metric(page, "activity.contacts")).toHaveText(["6,000", "0"]);
  const milliseconds = Math.round(performance.now() - started);
  const bytes = Buffer.byteLength(await response!.text());
  expect(bytes).toBeLessThan(300_000);
  await pool.query("analyze enquiries, lead_activities");
  const requests = [];
  for (let sample = 0; sample < 3; sample++) {
    const requestStarted = performance.now();
    const warm = await context.request.get("/admin/reports?" + filters);
    expect((await warm.text()).includes("leads.new_period")).toBe(true);
    requests.push(Math.round(performance.now() - requestStarted));
  }
  console.log(`Reporting synthetic workload: 6,000 leads and 6,000 calls, ${milliseconds}ms to verified browser metrics, ${bytes} decoded HTML bytes`);
  console.log(`Warm report HTML response samples after fixture statistics refresh in ms: ${requests.join(", ")}`);
  await login(context, assigned.login);
  await page.goto("/admin/dashboard?" + filters);
  await expect(dashboardKpi(page, "leads.new_period")).toHaveText("3,000");
  await page.locator("details").filter({ has: page.locator('tr[data-metric="activity.contacts"]') }).first().locator("summary").click();
  await expect(metric(page, "activity.contacts")).toHaveText(["3,000", "0"]);
});
