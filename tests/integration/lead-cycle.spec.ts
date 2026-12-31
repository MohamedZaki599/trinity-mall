import { finishMfa } from "../mfa-login";
import { test, expect, type Page } from "@playwright/test";
import { fixtureCookie, staffFixtures } from "../crm-fixtures.mjs";
import { Pool } from "pg";
import { ADMIN_SESSION_MAX_AGE, SESSION_COOKIE } from "../../src/lib/auth/types";
import {
  assertLeadTestEnvironment,
  leadTestAdminPassword,
  leadTestAppUrl,
  leadTestDatabase,
  leadTestEnvironment,
  leadTestMailUrl,
} from "../../src/lib/lead-test-config.mjs";

const name = "Integration Test Lead";
const phone = "+201012345678";
const owner: string = staffFixtures.assigned.id;
const rejectedOwner: string = staffFixtures.other.id;
const cairoTime = "2020-01-15T10:30";
const followUpTime = "2020-01-15T08:30:00.000Z";

test.beforeEach(async ({ context }) => {
  assertLeadTestEnvironment();
  await context.route("**/*", async (route) => {
    if (new URL(route.request().url()).origin !== leadTestAppUrl) {
      await route.abort();
      throw new Error("Lead tests only permit browser requests to the loopback app");
    }
    await route.continue();
  });
});

test.describe("Arabic public experience", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("keeps public pages Arabic when an older English preference exists", async ({ page }) => {
    await page.goto("/contact");
    await expect(page.locator('input[name="rendered_at"]')).toHaveValue(/^\d{13}$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await page.evaluate(() => localStorage.setItem("trinity-locale", "en"));
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
    await expect(page.getByRole("button", { name: "English", exact: true })).toHaveCount(0);
    await page.goto("/units");
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
    await expect(page.getByRole("heading", { name: "شاركنا بنشاطك واحتياجك." })).toBeVisible();
  });

  test("navigation keeps Arabic labels and form context", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error" && /hydration|did not match|React error #418/i.test(message.text())) {
        errors.push(message.text());
      }
    });
    await page.goto("/contact");
    const timing = page.locator('input[name="rendered_at"]');
    await expect(timing).toHaveValue(/^\d{13}$/);
    await expect(page.getByRole("button", { name: "English", exact: true })).toHaveCount(0);
    await page.getByRole("link", { name: "استكشف المساحات", exact: true }).first().click();
    await expect(page).toHaveURL(/\/units$/);
    await page.getByRole("link", { name: "شراء", exact: true }).first().click();
    await expect(page).toHaveURL(/\/contact(?:\?.*)?$/);
    await expect(timing).toHaveValue(/^\d{13}$/);
    await expect(page.locator('select[name="category"]')).toHaveValue("buy");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    expect(errors).toEqual([]);
  });

  test("preselects activity and intent for all unit enquiry paths", async ({ page }) => {
    const cards = page.locator(".interest-card");
    const activities = ["بنوك وخدمات شركات", "تجزئة وعلامة تجارية", "مطعم أو كافيه", "مكتب إداري"];
    const paths = [
      { label: "شراء", category: "buy" },
      { label: "تأجير", category: "lease" },
      { label: "استفسار مؤسسي", category: "corporate" },
    ];

    for (let index = 0; index < activities.length; index += 1) {
      for (const path of paths) {
        await page.goto("/units");
        await cards.nth(index).getByRole("link", { name: path.label, exact: true }).click();
        const form = page.locator("form.enquiry-form");
        await expect(form.locator('[name="category"]')).toHaveValue(path.category);
        await expect(form.locator('[name="business"]')).toHaveValue(activities[index]);
      }
    }

    await page.goto("/contact?intent=purchase&interest=بنوك+وخدمات+شركات&area=40");
    const legacyForm = page.locator("form.enquiry-form");
    await expect(legacyForm.locator('[name="category"]')).toHaveValue("buy");
    await expect(legacyForm.locator('[name="business"]')).toHaveValue("بنوك وخدمات شركات");
    await expect(legacyForm.locator('[name="area"]')).toHaveValue("40");
  });
});

test.use({ storageState: { cookies: [], origins: [
  { origin: leadTestAppUrl, localStorage: [{ name: "trinity-locale", value: "en" }, { name: "trinity-crm-locale", value: "en" }] },
] } });

function leadRow(page: Page, leadName = name) {
  return page.getByRole("row").filter({ hasText: leadName });
}

async function signIn(page: Page, locale: "en" | "ar" = "en") {
  await page.getByLabel(locale === "en" ? "Email" : "البريد الإلكتروني").fill(leadTestEnvironment.ADMIN_EMAIL);
  await page.getByLabel(locale === "en" ? "Password" : "كلمة المرور").fill(leadTestAdminPassword);
  await page.getByRole("button", { name: locale === "en" ? "Sign in" : "تسجيل الدخول" }).click();
  await finishMfa(page, leadTestEnvironment.ADMIN_EMAIL);
  await expect(page).toHaveURL(/\/admin\/leads/);
}

async function capturedMail(page: Page) {
  const response = await page.request.get(`${leadTestMailUrl}/__captured`, { maxRedirects: 0 });
  expect(response.ok()).toBe(true);
  return response.json();
}

async function submitAttributionFixture(
  page: Page,
  pool: Pool,
  input: { name: string; phone: string; area?: string },
) {
  const form = page.locator("form.enquiry-form");
  await form.locator('[name="name"]').fill(input.name);
  await form.locator('[name="phone"]').fill(input.phone);
  if (input.area) await form.locator('[name="area"]').fill(input.area);
  await form.locator('[name="consent"]').check();
  const operation = await form.locator('[name="operation_id"]').inputValue();
  await expect.poll(async () => Date.now() - Number(await form.locator('[name="rendered_at"]').inputValue()))
    .toBeGreaterThan(2000);
  await form.getByRole("button", { name: "أرسل الاستفسار" }).click();
  await expect(form.locator(".form-success")).toContainText("تم استلام استفسارك");
  const [lead] = (await pool.query(
    "select category, business, area_sqm, attribution from enquiries where submission_operation_id = $1",
    [operation],
  )).rows;
  expect(lead).toBeTruthy();
  return lead;
}

test("preserves /units first-touch UTMs when the address bar is cleaned before interest navigation", async ({ page, context }) => {
  const pool = new Pool(leadTestDatabase);
  try {
    await context.setExtraHTTPHeaders({ "x-forwarded-for": "192.0.2.234" });
    await page.goto(`${leadTestAppUrl}/units?utm_source=units-entry&utm_medium=qa&utm_campaign=units-first-touch&utm_content=bank-buy&utm_term=bank`, { waitUntil: "domcontentloaded" });
    await expect.poll(() => page.evaluate(() => (
      window as Window & { __trinityFirstTouchCandidate?: { utmSource?: string | null } }
    ).__trinityFirstTouchCandidate?.utmSource)).toBe("units-entry");
    await page.evaluate(() => history.replaceState(null, "", window.location.pathname));
    await page.getByRole("link", { name: "شراء", exact: true }).first().click();

    const form = page.locator("form.enquiry-form");
    await expect(form.locator('[name="category"]')).toHaveValue("buy");
    await expect(form.locator('[name="business"]')).toHaveValue("بنوك وخدمات شركات");
    await expect(form.locator('[name="utm_source"]')).toHaveValue("units-entry");
    await expect(form.locator('[name="utm_medium"]')).toHaveValue("qa");
    await expect(form.locator('[name="utm_campaign"]')).toHaveValue("units-first-touch");
    await expect(form.locator('[name="utm_content"]')).toHaveValue("bank-buy");
    await expect(form.locator('[name="utm_term"]')).toHaveValue("bank");

    const lead = await submitAttributionFixture(page, pool, {
      name: "Synthetic units first-touch attribution lead",
      phone: "01012345791",
      area: "36",
    });
    expect(lead).toMatchObject({
      category: "buy",
      business: "بنوك وخدمات شركات",
      area_sqm: 36,
      attribution: {
        utmSource: "units-entry",
        utmMedium: "qa",
        utmCampaign: "units-first-touch",
        utmContent: "bank-buy",
        utmTerm: "bank",
        landingPage: "/units",
        intent: "buy",
        activity: "بنوك وخدمات شركات",
        sourcePage: "/units",
        sourceSection: "units-banks",
      },
    });
  } finally {
    await pool.end();
  }
});

test("preserves homepage UTM values after a home CTA opens the contact form", async ({ page, context }) => {
  const pool = new Pool(leadTestDatabase);
  try {
    await context.setExtraHTTPHeaders({ "x-forwarded-for": "192.0.2.235" });
    await page.goto(`${leadTestAppUrl}/?utm_source=home-entry&utm_medium=qa&utm_campaign=home-first-touch`);
    await page.locator('a[href*="homepage-buy"]').first().click();
    const form = page.locator("form.enquiry-form");
    await expect(form.locator('[name="category"]')).toHaveValue("buy");
    await expect(form.locator('[name="utm_source"]')).toHaveValue("home-entry");
    const lead = await submitAttributionFixture(page, pool, {
      name: "Synthetic homepage first-touch attribution lead",
      phone: "01012345792",
    });
    expect(lead.attribution).toMatchObject({
      utmSource: "home-entry",
      utmMedium: "qa",
      utmCampaign: "home-first-touch",
      landingPage: "/",
      intent: "buy",
      sourcePage: "/",
      sourceSection: "homepage-buy",
    });
  } finally {
    await pool.end();
  }
});

test("preserves UTM values when a user lands directly on contact", async ({ page, context }) => {
  const pool = new Pool(leadTestDatabase);
  try {
    await context.setExtraHTTPHeaders({ "x-forwarded-for": "192.0.2.236" });
    await page.goto(`${leadTestAppUrl}/contact?utm_source=contact-entry&utm_medium=qa&utm_campaign=contact-first-touch&intent=rent&activity=Restaurant`);
    const form = page.locator("form.enquiry-form");
    await expect(form.locator('[name="category"]')).toHaveValue("lease");
    await expect(form.locator('[name="utm_campaign"]')).toHaveValue("contact-first-touch");
    const lead = await submitAttributionFixture(page, pool, {
      name: "Synthetic direct contact attribution lead",
      phone: "01012345793",
    });
    expect(lead.attribution).toMatchObject({
      utmSource: "contact-entry",
      utmMedium: "qa",
      utmCampaign: "contact-first-touch",
      landingPage: "/contact",
      intent: "rent",
      activity: "Restaurant",
    });
  } finally {
    await pool.end();
  }
});

test("retains landing attribution through unit interest routing and displays it in CRM", async ({ page, context }) => {
  const pool = new Pool(leadTestDatabase);
  try {
    await context.setExtraHTTPHeaders({ "x-forwarded-for": "192.0.2.232" });
    await page.goto(`${leadTestAppUrl}/?utm_source=package1&utm_medium=preview&utm_campaign=trust-check&utm_content=interest-card&utm_term=retail`);
    await expect(page.locator('input[name="utm_source"]')).toHaveValue("package1");
    await page.goto("/units");
    await page.getByRole("link", { name: "تأجير", exact: true }).first().click();
    await expect(page).toHaveURL(/intent=rent/);
    const form = page.locator("form.enquiry-form");
    await expect(form.locator('[name="category"]')).toHaveValue("lease");
    await expect(form.locator('[name="business"]')).toHaveValue("بنوك وخدمات شركات");
    await form.locator('[name="name"]').fill("Synthetic Package 1 attribution lead");
    await form.locator('[name="phone"]').fill("01012345789");
    await form.locator('[name="area"]').fill("60");
    await form.locator('[name="utm_campaign"]').fill("c".repeat(180));
    await form.locator('[name="consent"]').check();
    const operation = await form.locator('[name="operation_id"]').inputValue();
    await expect.poll(async () => Date.now() - Number(await form.locator('[name="rendered_at"]').inputValue()))
      .toBeGreaterThan(2000);
    await form.getByRole("button", { name: "أرسل الاستفسار" }).click();
    await expect(form.locator(".form-success")).toContainText("تم استلام استفسارك");

    const [lead] = (await pool.query(
      "select id, category, business, area_sqm, attribution from enquiries where submission_operation_id = $1",
      [operation],
    )).rows;
    expect(lead).toMatchObject({
      category: "lease",
      business: "بنوك وخدمات شركات",
      area_sqm: 60,
      attribution: {
        utmSource: "package1",
        utmMedium: "preview",
        utmCampaign: "c".repeat(150),
        utmContent: "interest-card",
        utmTerm: "retail",
        landingPage: "/",
        intent: "rent",
        activity: "بنوك وخدمات شركات",
        sourcePage: "/units",
        sourceSection: "units-banks",
      },
    });

    await signIn(page);
    await page.goto(`/admin/leads/${lead.id}`);
    await page.locator("details.crm-more-facts summary").click();
    await expect(page.locator(".crm-more-facts")).toContainText("trust-check");
    await expect(page.locator(".crm-more-facts")).toContainText("/units");
    await expect(page.locator(".crm-more-facts")).toContainText("بنوك وخدمات شركات");
    await expect(page.locator(".crm-more-facts")).toContainText("60 m²");

    const oldUnit = await page.goto("/units/sample-retail-frontage");
    expect(oldUnit?.status()).toBe(307);
    await expect(page).toHaveURL(/\/units$/);
  } finally {
    await pool.end();
  }
});

test("enquiries without UTMs remain valid and store empty attribution fields", async ({ page, context }) => {
  const pool = new Pool(leadTestDatabase);
  try {
    await context.setExtraHTTPHeaders({ "x-forwarded-for": "192.0.2.233" });
    await page.goto("/contact?intent=buy&activity=Retail&source_page=%2F&section=homepage-buy");
    const form = page.locator("form.enquiry-form");
    await expect(form.locator('[name="category"]')).toHaveValue("buy");
    await expect(form.locator('[name="business"]')).toHaveValue("Retail");
    await form.locator('[name="name"]').fill("Synthetic Package 1 no UTM lead");
    await form.locator('[name="phone"]').fill("01012345790");
    await form.locator('[name="consent"]').check();
    const operation = await form.locator('[name="operation_id"]').inputValue();
    await expect.poll(async () => Date.now() - Number(await form.locator('[name="rendered_at"]').inputValue()))
      .toBeGreaterThan(2000);
    await form.getByRole("button", { name: "أرسل الاستفسار" }).click();
    await expect(form.locator(".form-success")).toContainText("تم استلام استفسارك");
    const [lead] = (await pool.query(
      "select attribution from enquiries where submission_operation_id = $1",
      [operation],
    )).rows;
    expect(lead.attribution).toMatchObject({
      utmSource: null,
      utmMedium: null,
      utmCampaign: null,
      utmContent: null,
      utmTerm: null,
      intent: "buy",
      activity: "Retail",
      sourcePage: "/",
      sourceSection: "homepage-buy",
    });
  } finally {
    await pool.end();
  }
});

test("public enquiry, local email and authorized follow-up", async ({ page, context }) => {
  const pool = new Pool(leadTestDatabase);
  try {
    await test.step("01 Public contact form retains its render timestamp and confirms submission", async () => {
      await page.goto(`${leadTestAppUrl}/contact`);
      await page.getByLabel("الاسم الكامل").fill(name);
      await page.getByLabel("رقم الهاتف").fill("01012345678");
      await page.getByLabel("ما الذي تبحث عنه؟").selectOption("buy");
      await page.locator('input[name="consent"]').check();
      const renderedAt = page.locator('input[name="rendered_at"]');
      const timestamp = Number(await renderedAt.inputValue());
      expect.soft(timestamp, "The hydrated contact form should retain its render timestamp").toBeGreaterThan(0);
      if (timestamp > 0) {
        await expect.poll(() => Date.now() - timestamp).toBeGreaterThan(2000);
      }
      await page.getByRole("button", { name: "أرسل الاستفسار" }).click();
      await expect(page.getByRole("status")).toContainText("تم استلام استفسارك");
    });

    const id = await test.step("02 One normalized lead persists with consent and initial status", async () => {
      const result = await pool.query(
        "select id, name, source, status, locale, category, consent_at, consent_policy_version from enquiries where phone_e164 = $1",
        [phone],
      );
      expect(result.rows).toEqual([expect.objectContaining({
        name, source: "website", status: "new", locale: "ar", category: "buy",
        consent_at: expect.any(Date), consent_policy_version: expect.stringMatching(/\S/),
      })]);
      return result.rows[0].id as string;
    });

    await test.step("03 Creation audit links to the lead", async () => {
      const result = await pool.query(
        "select actor, to_status, metadata from audit_events where enquiry_id = $1 and action = 'enquiry.created'",
        [id],
      );
      expect(result.rows).toEqual([{ actor: "visitor", to_status: "new", metadata: { source: "website", locale: "ar" } }]);
    });

    await test.step("04 Loopback sink captures exactly one matching notification", async () => {
      await expect.poll(async () => (await capturedMail(page)).length).toBe(1);
      const [notification] = await capturedMail(page);
      expect(notification.committedAtDelivery).toBe(true);
      expect(notification.to).toContain(leadTestEnvironment.LEAD_NOTIFICATION_TO);
      expect(notification.subject).toContain(name);
      expect(notification.html).toContain(id);
    });

    await test.step("05 Successful mail capture is recorded on the lead", async () => {
      await expect.poll(async () => {
        const result = await pool.query("select email_sent_at, email_error from enquiries where id = $1", [id]);
        return result.rows;
      }).toEqual([{ email_sent_at: expect.any(Date), email_error: null }]);
    });

    await test.step("06 Anonymous admin navigation redirects to sign-in", async () => {
      await page.goto(`${leadTestAppUrl}/admin/leads`);
      await expect(page).toHaveURL(/\/admin\/login/);
    });

    await test.step("07 Synthetic administrator can sign in and see the lead", async () => {
      await signIn(page);
      await expect(leadRow(page)).toBeVisible();
      await expect(leadRow(page)).toContainText(phone);
    });

    await test.step("08 Owner and Cairo follow-up can be saved", async () => {
      const row = leadRow(page);
      await row.getByLabel("Owner").selectOption(owner);
      await row.getByLabel("Next follow-up").fill(cairoTime);
      await row.getByRole("button", { name: "Save follow-up" }).click();
      await expect(row.getByRole("status")).toContainText("Follow-up saved");
    });

    await test.step("09 Follow-up round-trips from UTC storage to Cairo after reload", async () => {
      const result = await pool.query("select assigned_user_id, next_follow_up_at from enquiries where id = $1", [id]);
      expect(result.rows).toEqual([{ assigned_user_id: owner, next_follow_up_at: new Date(followUpTime) }]);
      await page.reload();
      await expect(leadRow(page).getByLabel("Owner")).toHaveValue(owner);
      await expect(leadRow(page).getByLabel("Next follow-up")).toHaveValue(cairoTime);
    });

    const followUpAudit = () => pool.query(
      "select actor, actor_user_id, metadata from audit_events where enquiry_id = $1 and action = 'enquiry.follow_up_changed' order by created_at",
      [id],
    );
    await test.step("10 Follow-up audit records actor and before/after values", async () => {
      expect((await followUpAudit()).rows).toEqual([{
        actor: "staff",
        actor_user_id: (await pool.query("select id from crm_users where login = $1", [leadTestEnvironment.ADMIN_EMAIL])).rows[0].id,
        metadata: { assignedUserId: { from: null, to: owner }, nextFollowUpAt: { from: null, to: followUpTime } },
      }]);
    });

    await test.step("11 An unchanged save creates no extra follow-up audit", async () => {
      const row = leadRow(page);
      await row.getByRole("button", { name: "Save follow-up" }).click();
      await expect(row.getByRole("status")).toContainText("Follow-up saved");
      expect((await followUpAudit()).rowCount).toBe(1);
    });

    await test.step("12 Overdue highlighting and filter exclude closed rows", async () => {
      await pool.query(
        `insert into enquiries (name, phone_e164, category, status, consent_at, consent_policy_version, assigned_user_id, next_follow_up_at)
         values ('Closed overdue test lead', '+201012345679', 'buy', 'closed', now(), 'test-v1', $2, $1),
                ('Unassigned test lead', '+201012345680', 'general', 'new', now(), 'test-v1', null, null)`,
        [followUpTime, owner],
      );
      await page.reload();
      await expect(leadRow(page)).toHaveClass(/lead-overdue/);
      await expect(leadRow(page, "Closed overdue test lead")).toBeVisible();
      await expect(leadRow(page, "Closed overdue test lead")).not.toHaveClass(/lead-overdue/);
      await page.locator('.lead-filters:visible select[name="followUp"]').selectOption("overdue");
      await page.getByRole("button", { name: "Apply" }).click();
      await expect(page).toHaveURL(/followUp=overdue/);
      await expect(leadRow(page)).toBeVisible();
      await expect(leadRow(page, "Closed overdue test lead")).toHaveCount(0);
      await expect(leadRow(page, "Unassigned test lead")).toHaveCount(0);
    });

    await test.step("13 Unassigned filter includes unowned rows and excludes owned rows", async () => {
      await page.locator('.lead-filters:visible select[name="followUp"]').selectOption("unassigned");
      await page.getByRole("button", { name: "Apply" }).click();
      await expect(page).toHaveURL(/followUp=unassigned/);
      await expect(leadRow(page, "Unassigned test lead")).toBeVisible();
      await expect(leadRow(page)).toHaveCount(0);
    });

    await test.step("14 Expired session blocks mutation and prompts the administrator to sign in", async () => {
      await page.goto(`${leadTestAppUrl}/admin/leads?followUp=overdue`);
      const row = leadRow(page);
      await expect(row).toBeVisible();
      const before = await databaseCounts(pool);
      const fullRow = (await pool.query("select * from enquiries where id = $1", [id])).rows;
      await context.addCookies([await fixtureCookie(pool, undefined, ADMIN_SESSION_MAX_AGE + 120)]);
      await row.getByLabel("Owner").selectOption(rejectedOwner);
      const submitted = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.origin === leadTestAppUrl && url.pathname === "/admin/leads" && response.request().method() === "POST";
      });
      await row.getByRole("button", { name: "Save follow-up" }).click();
      const response = await submitted;
      await response.finished();
      await test.info().attach("Expired-session follow-up response", {
        body: JSON.stringify({ status: response.status(), location: response.headers().location ?? null }),
        contentType: "application/json",
      });
      const result = await pool.query("select assigned_user_id, next_follow_up_at from enquiries where id = $1", [id]);
      expect(result.rows).toEqual([{ assigned_user_id: owner, next_follow_up_at: new Date(followUpTime) }]);
      expect((await followUpAudit()).rowCount).toBe(1);
      expect(await databaseCounts(pool)).toEqual(before);
      expect((await pool.query("select * from enquiries where id = $1", [id])).rows).toEqual(fullRow);
      await expect.poll(async () =>
        new URL(page.url()).pathname === "/admin/login" ||
        await row.getByRole("alert").filter({ hasText: "Your session expired" }).isVisible(),
      { message: "An expired session should prompt for sign-in" }).toBe(true);
      expect(response.status()).toBe(200);
      expect(await response.text()).not.toContain(name);
      const feedback = row.getByRole("alert").filter({ hasText: "Your session expired" });
      await expect(feedback.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/admin/login");
    });
  } finally {
    await pool.end();
  }
});

test.describe("Arabic form and dashboard", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("Arabic form hydrates with a timestamp and no hydration errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const response = await page.goto(`${leadTestAppUrl}/contact`);
    expect(await response?.text()).toContain('name="rendered_at" value=""');
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
    await expect(page.getByRole("button", { name: "أرسل الاستفسار" })).toBeVisible();
    await expect(page.locator('input[name="rendered_at"]')).toHaveValue(/^\d{13}$/);
    expect(errors).toEqual([]);
  });

  test("missing and invalid admin sessions preserve data and show Arabic sign-in feedback", async ({ page, context }) => {
    const pool = new Pool(leadTestDatabase);
    const fixtureName = "Synthetic session check";
    const listUrl = `${leadTestAppUrl}/admin/leads`;
    try {
      const { rows: [fixture] } = await pool.query(
        `insert into enquiries (name, phone_e164, category, consent_at, consent_policy_version)
         values ($1, '+201012345685', 'lease', now(), 'test-v1') returning *`,
        [fixtureName],
      );
      const auditCount = async () => (await pool.query("select count(*) from audit_events where action not like 'mfa.%'")).rows[0].count;
      const initialAuditCount = await auditCount();
      const expectUnchanged = async () => {
        expect((await pool.query("select * from enquiries where id = $1", [fixture.id])).rows).toEqual([fixture]);
        expect(await auditCount()).toBe(initialAuditCount);
      };
      await page.goto(listUrl);
      await expect(page).toHaveURL(/\/admin\/login/);
      await expect(page.getByText(fixtureName)).toHaveCount(0);
      const deniedExport = await page.request.get(`${leadTestAppUrl}/api/admin/export`, { maxRedirects: 0 });
      expect(deniedExport.status()).toBe(401);
      expect(await deniedExport.text()).toBe("Unauthorized");

      await signIn(page, "ar");
      const validCookie = (await context.cookies()).find(({ name }) => name === SESSION_COOKIE);
      expect(validCookie).toBeDefined();
      const row = leadRow(page, fixtureName);
      for (const kind of ["missing", "invalid"]) {
        await test.step(`Reject a follow-up with a ${kind} session`, async () => {
          await context.clearCookies();
          if (kind === "invalid") {
            await context.addCookies([{ name: SESSION_COOKIE, value: "invalid-test-session", url: leadTestAppUrl }]);
          }
          await row.locator('select[name="assignedUserId"]').selectOption(rejectedOwner);
          await row.getByRole("button", { name: "حفظ المتابعة" }).click();
          const feedback = row.getByRole("alert");
          await expect(feedback).toContainText("انتهت صلاحية الجلسة.");
          await expect(feedback.getByRole("link", { name: "تسجيل الدخول" })).toBeVisible();
          await expectUnchanged();
        });
      }

      await test.step("Reject permanent demo removal, status change and soft deletion, then sign in without replay", async () => {
        const snapshotDemo = await pool.query(
          `insert into enquiries (name, phone_e164, category, consent_at, consent_policy_version, is_demo)
           values ('Synthetic demo session check', '+201012345686', 'lease', now(), 'test-v1', true) returning *`,
        );
        const demoId = snapshotDemo.rows[0].id;
        await context.addCookies([validCookie!]);
        await page.reload();
        await expect(leadRow(page, "Synthetic demo session check")).toBeVisible();
        await context.clearCookies();
        await page.getByRole("button", { name: "إزالة البيانات التجريبية" }).click();
        await expect(page).toHaveURL(/\/admin\/login\?reason=session/);
        await expect(page.getByRole("status").filter({ hasText: "انتهت صلاحية الجلسة." })).toBeVisible();
        expect((await pool.query("select * from enquiries where id = $1", [demoId])).rows).toEqual(snapshotDemo.rows);
        await expectUnchanged();

        await context.addCookies([validCookie!]);
        await page.goto(listUrl);
        await context.clearCookies();
        await row.getByLabel("حالة الاستفسار").selectOption("contacted");
        await expect(page).toHaveURL(/\/admin\/login\?reason=session/);
        await expectUnchanged();

        await context.addCookies([validCookie!]);
        await page.goto(listUrl);
        await expect(row).toBeVisible();
        await context.clearCookies();
        page.once("dialog", (dialog) => dialog.accept());
        await row.getByRole("button", { name: "أرشفة", exact: true }).click();
        await expect(page).toHaveURL(/\/admin\/login\?reason=session/);
        await expectUnchanged();
        await signIn(page, "ar");
        await expect(row).toBeVisible();
        await expectUnchanged();
      });
    } finally {
      await pool.end();
    }
  });
});

test("Arabic public form keeps the hydrated timestamp through validation and successful retry", async ({ page }) => {
  await page.addInitScript(() => {
    new MutationObserver(() => {
      const timing = document.querySelector<HTMLInputElement>('input[name="rendered_at"]');
      if (timing?.value && !timing.dataset.firstTimestamp) timing.dataset.firstTimestamp = timing.value;
    }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ["value"] });
  });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const response = await page.goto(`${leadTestAppUrl}/contact`);
  expect(await response?.text()).toContain('<html lang="ar"');
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  const timing = page.locator('input[name="rendered_at"]');
  await expect(timing).toHaveValue(/^\d{13}$/);
  const timestamp = await timing.inputValue();
  await expect(timing).toHaveAttribute("data-first-timestamp", timestamp);
  const operation = page.locator('input[name="operation_id"]');
  const firstOperation = await operation.inputValue();
  await page.getByLabel("طبيعة النشاط").fill("Synthetic retained activity");
  await expect.poll(() => Date.now() - Number(timestamp)).toBeGreaterThan(2000);
  await page.getByRole("button", { name: "أرسل الاستفسار" }).click();
  await expect(page.getByLabel("الاسم الكامل")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("يرجى إدخال اسم صحيح (حرفان على الأقل).")).toBeVisible();
  await expect(timing).toHaveValue(timestamp);
  await expect(operation).toHaveValue(firstOperation);
  await expect(page.getByLabel("طبيعة النشاط")).toHaveValue("Synthetic retained activity");
  await page.getByLabel("الاسم الكامل").fill("Synthetic validation retry");
  await page.getByLabel("رقم الهاتف").fill("01012345687");
  await page.getByLabel("ما الذي تبحث عنه؟").selectOption("buy");
  await page.locator('input[name="consent"]').check();
  await page.getByRole("button", { name: "أرسل الاستفسار" }).click();
  await expect(page.getByRole("status")).toContainText("تم استلام استفسارك");
  await expect(timing).toHaveCount(0);
  await page.reload();
  await expect(timing).toHaveValue(/^\d{13}$/);
  await expect(timing).not.toHaveValue(timestamp);
  expect(errors).toEqual([]);
});

for (const timestamp of ["missing", "malformed", "too fast", "too old"] as const) {
  test(`enquiry timing check handles a ${timestamp} timestamp`, async ({ page }) => {
    const pool = new Pool(leadTestDatabase);
    try {
      await page.goto(`${leadTestAppUrl}/contact`);
      const timing = page.locator('input[name="rendered_at"]');
      await expect(timing).toHaveValue(/^\d{13}$/);
      const count = async () => (await pool.query("select count(*) from enquiries")).rows[0].count;
      const before = await count();
      // Missing and malformed values proceed to normal field validation.
      // A timed rejection must also block otherwise valid form data.
      if (timestamp === "too fast" || timestamp === "too old") {
        await page.getByLabel("الاسم الكامل").fill("Synthetic rejected timing");
        await page.getByLabel("رقم الهاتف").fill("01012345688");
        await page.getByLabel("ما الذي تبحث عنه؟").selectOption("buy");
        await page.locator('input[name="consent"]').check();
      }
      await timing.evaluate((input, value) => {
        if (value === "missing") input.removeAttribute("name");
        else if (value === "malformed") (input as HTMLInputElement).value = "invalid-time";
        else (input as HTMLInputElement).value = String(Date.now() - (value === "too old" ? 7_201_000 : 0));
      }, timestamp);
      await page.getByRole("button", { name: "أرسل الاستفسار" }).click();
      if (timestamp === "missing" || timestamp === "malformed") {
        await expect(page.getByLabel("الاسم الكامل")).toHaveAttribute("aria-invalid", "true");
      } else {
        await expect(page.locator("form.enquiry-form").getByRole("alert")).toContainText("تعذّر إرسال النموذج.");
      }
      expect(await count()).toBe(before);
    } finally {
      await pool.end();
    }
  });
}

test("existing lead management and export", async ({ page }) => {
  const pool = new Pool(leadTestDatabase);
  const fixtureName = "Synthetic admin management lead";
  try {
    const [fixture] = (await pool.query(
      `insert into enquiries (name, phone_e164, category, consent_at, consent_policy_version, assigned_user_id, next_follow_up_at)
       values ($1, '+201012345681', 'lease', now(), 'test-v1', $2, $3) returning id`,
      [fixtureName, owner, followUpTime],
    )).rows;
    await page.goto(`${leadTestAppUrl}/admin/leads`);
    const row = leadRow(page, fixtureName);
    const exportUrl = `${leadTestAppUrl}/api/admin/export`;

    await test.step("15 CSV export rejects anonymous access and includes the synthetic lead after sign-in", async () => {
      expect((await page.request.get(exportUrl, { maxRedirects: 0 })).status()).toBe(401);
      await signIn(page);
      const response = await page.request.get(exportUrl, { maxRedirects: 0 });
      expect(response.status()).toBe(200);
      expect(response.headers()["content-type"]).toContain("text/csv");
      expect(await response.text()).toContain(fixtureName);
    });

    await test.step("16 Status change persists and generates its existing audit event", async () => {
      await row.getByLabel("Lead status").selectOption("contacted");
      await expect.poll(async () => (await pool.query(
        "select from_status, to_status from audit_events where enquiry_id = $1 and action = 'enquiry.status_changed'",
        [fixture.id],
      )).rows).toEqual([{ from_status: "new", to_status: "contacted" }]);
      await page.reload();
      await expect(row.getByLabel("Lead status")).toHaveValue("contacted");
    });

    await test.step("17 Search, status and follow-up filters can be combined", async () => {
      const filters = page.locator(".lead-filters:visible");
      await filters.getByPlaceholder("Name, phone or email").fill(fixtureName);
      await filters.locator('select[name="status"]').selectOption("contacted");
      await filters.locator('select[name="followUp"]').selectOption("overdue");
      await page.getByRole("button", { name: "Apply" }).click();
      await expect(page).toHaveURL(/status=contacted.*followUp=overdue/);
      await expect(row).toBeVisible();
      await expect(page.locator("tbody tr")).toHaveCount(1);
    });

    await test.step("18 Clearing follow-up persists nulls and audits the cleared values", async () => {
      await page.goto(`${leadTestAppUrl}/admin/leads`);
      await row.getByLabel("Owner").selectOption("");
      await row.getByLabel("Next follow-up").fill("");
      await row.getByRole("button", { name: "Save follow-up" }).click();
      await expect(row.getByRole("status")).toContainText("Follow-up saved");
      const result = await pool.query("select assigned_user_id, next_follow_up_at from enquiries where id = $1", [fixture.id]);
      expect(result.rows).toEqual([{ assigned_user_id: null, next_follow_up_at: null }]);
      const audit = await pool.query(
        "select metadata from audit_events where enquiry_id = $1 and action = 'enquiry.follow_up_changed'",
        [fixture.id],
      );
      expect(audit.rows).toEqual([{
        metadata: { assignedUserId: { from: owner, to: null }, nextFollowUpAt: { from: followUpTime, to: null } },
      }]);
    });

    await test.step("19 Soft deletion hides the lead from dashboard and export and retains its audit", async () => {
      page.once("dialog", (dialog) => dialog.accept());
      await row.getByRole("button", { name: "Archive" }).click();
      await expect(row).toHaveCount(0);
      const result = await pool.query("select deleted_at from enquiries where id = $1", [fixture.id]);
      expect(result.rows).toEqual([{ deleted_at: expect.any(Date) }]);
      const audit = await pool.query(
        "select from_status from audit_events where enquiry_id = $1 and action = 'enquiry.deleted'", [fixture.id],
      );
      expect(audit.rows).toEqual([{ from_status: "contacted" }]);
      const response = await page.request.get(exportUrl, { maxRedirects: 0 });
      expect(response.status()).toBe(200);
      expect(await response.text()).not.toContain(fixtureName);
    });
  } finally {
    await pool.end();
  }
});

async function fillSyntheticEnquiry(page: Page, fixtureName: string, localPhone: string) {
  await page.goto("/contact");
  const form = page.locator("form.enquiry-form");
  await form.locator('[name="name"]').fill(fixtureName);
  await form.locator('[name="phone"]').fill(localPhone);
  await form.locator('[name="category"]').selectOption("buy");
  await form.locator('[name="consent"]').check();
  const timestamp = Number(await form.locator('[name="rendered_at"]').inputValue());
  expect(timestamp).toBeGreaterThan(0);
  await expect.poll(() => Date.now() - timestamp).toBeGreaterThan(2000);
  return form;
}

async function databaseCounts(pool: Pool) {
  const { rows: [counts] } = await pool.query(
    `select (select count(*)::int from enquiries) as leads, (select count(*)::int from audit_events) as audits,
            (select count(*)::int from lead_notifications) as notifications`,
  );
  return counts;
}

async function operationCounts(pool: Pool, operation: string) {
  const { rows: [counts] } = await pool.query(
    `select count(distinct e.id)::int as leads, count(distinct a.id)::int as audits,
            count(n.id)::int as notifications
     from enquiries e left join audit_events a on a.enquiry_id = e.id and a.action = 'enquiry.created'
     left join lead_notifications n on n.enquiry_id = e.id
     where e.submission_operation_id = $1`, [operation],
  );
  return counts;
}

async function notificationCount(page: Page, name: string) {
  return (await capturedMail(page)).filter(
    ({ subject }: { subject: string }) => subject.includes(name),
  ).length;
}

test("three concurrent identical actions wait in PostgreSQL and commit one lead, audit and notification", async ({ page, context }) => {
  const pool = new Pool(leadTestDatabase);
  const locker = await pool.connect();
  const fixtureName = "Synthetic concurrent submission";
  try {
    await context.setExtraHTTPHeaders({ "x-forwarded-for": "192.0.2.60" });
    const form = await fillSyntheticEnquiry(page, fixtureName, "01012345669");
    const operation = await form.locator('[name="operation_id"]').inputValue();
    await pool.query(`
      create function phase2c_pause_creation_audit() returns trigger language plpgsql as $$
      begin
        perform pg_advisory_xact_lock(24002);
        return new;
      end $$;
      create trigger phase2c_pause_creation_audit before insert on audit_events
      for each row when (new.action = 'enquiry.created')
      execute function phase2c_pause_creation_audit();
    `);
    await locker.query("begin");
    await locker.query("select pg_advisory_xact_lock(24002)");
    const transport = { maxRedirects: 0, maxRetries: 0 };
    await page.route("**/contact", async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      const replies = await Promise.all(Array.from({ length: 3 }, () => route.fetch(transport)));
      // An acknowledged operation can still be confirmed at the phone limit.
      replies.push(await route.fetch(transport));
      for (const reply of replies) {
        expect(reply.ok()).toBe(true);
        const body = await reply.text();
        expect(body).toContain('"status":"success"');
        expect(body).not.toContain('"id":');
        expect(body).not.toContain(fixtureName);
      }
      await route.fulfill({ response: replies[0] });
    });
    try {
      await form.getByRole("button", { name: "أرسل الاستفسار" }).click();
      await expect.poll(async () => (await pool.query(
        `select count(*)::int as waiting from pg_stat_activity
         where datname = current_database() and wait_event_type = 'Lock'
           and query like '%with created as (insert into "enquiries"%'`,
      )).rows[0].waiting).toBe(3);
      expect(await operationCounts(pool, operation)).toEqual({ leads: 0, audits: 0, notifications: 0 });
    } finally {
      await locker.query("rollback");
    }
    await expect(page.locator(".form-success")).toContainText("تم استلام استفسارك");
    expect(await operationCounts(pool, operation)).toEqual({ leads: 1, audits: 1, notifications: 1 });
    expect((await pool.query(
      "select count from rate_limit_buckets where bucket_key = 'enquiry:phone:+201012345669'",
    )).rows).toEqual([{ count: 4 }]);
    await expect.poll(() => notificationCount(page, fixtureName)).toBe(1);
  } finally {
    locker.release();
    await pool.query("drop trigger if exists phase2c_pause_creation_audit on audit_events");
    await pool.query("drop function if exists phase2c_pause_creation_audit()");
    await pool.end();
  }
});

test("CSV export puts legacy formula-like values and leading controls in text cells", async ({ context }) => {
  const pool = new Pool(leadTestDatabase);
  try {
    await context.addCookies([await fixtureCookie(pool)]);
    const { rows: [fixture] } = await pool.query(
      `insert into enquiries (name, phone_e164, category, business, message, consent_at, consent_policy_version)
       values ($1, '+201012345660', 'buy', $2, $3, now(), 'test-v1') returning id`,
      ["  ＝2", "\tInventory", "\r\nNote, \"quoted\""],
    );
    const response = await context.request.get("/api/admin/export", { maxRedirects: 0 });
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toBe("no-store");
    const csv = await response.text();
    expect(csv).toContain(`${fixture.id},`);
    expect(csv).toContain(",'  ＝2,");
    expect(csv).toContain(",'\tInventory,");
    expect(csv).toContain(",\"'\r\nNote, \"\"quoted\"\"\",");
    await pool.query("delete from enquiries where id = $1", [fixture.id]);
  } finally {
    await pool.end();
  }
});

test("a database failure before lead insertion keeps the enquiry retryable", async ({ page, context }) => {
  const pool = new Pool(leadTestDatabase);
  try {
    await context.setExtraHTTPHeaders({ "x-forwarded-for": "192.0.2.91" });
    const form = await fillSyntheticEnquiry(page, "Synthetic pre-write failure", "01012345661");
    const operation = await form.locator('[name="operation_id"]').inputValue();
    const submit = form.getByRole("button", { name: "أرسل الاستفسار" });
    await pool.query(`alter table rate_limit_buckets add constraint phase2e_before_creation
      check (bucket_key <> 'enquiry:phone:+201012345661')`);
    try {
      await submit.click();
      await expect(form.getByRole("alert")).toHaveText("حدث خطأ غير متوقع. حاول لاحقًا.");
      await expect(page.locator(".form-success")).toHaveCount(0);
      expect(await operationCounts(pool, operation)).toEqual({ leads: 0, audits: 0, notifications: 0 });
      await expect(form.locator('[name="operation_id"]')).toHaveValue(operation);
    } finally {
      await pool.query("alter table rate_limit_buckets drop constraint phase2e_before_creation");
    }
    await submit.click();
    await expect(page.locator(".form-success")).toContainText("تم استلام استفسارك");
    expect(await operationCounts(pool, operation)).toEqual({ leads: 1, audits: 1, notifications: 1 });
    await expect.poll(() => notificationCount(page, "Synthetic pre-write failure")).toBe(1);
  } finally {
    await pool.end();
  }
});

test("the server rejects a session issued beyond eight hours despite a valid matching cookie", async ({ page, context }) => {
  const pool = new Pool(leadTestDatabase);
  try {
    const { rows: [lead] } = await pool.query(
      `insert into enquiries (name, phone_e164, category, consent_at, consent_policy_version)
       values ('Synthetic session age', '+201012345663', 'buy', now(), 'test-v1') returning id`,
    );
    await context.addCookies([await fixtureCookie(pool)]);
    await page.goto("/admin/leads");
    const row = leadRow(page, "Synthetic session age");
    await expect(row).toBeVisible();
    await context.addCookies([await fixtureCookie(pool, undefined, ADMIN_SESSION_MAX_AGE + 60)]);
    await row.getByLabel("Owner").selectOption(rejectedOwner);
    await row.getByRole("button", { name: "Save follow-up" }).click();
    await expect(row.getByRole("alert")).toContainText(/sign in/i);
    const result = await pool.query(`select assigned_user_id,
      (select count(*)::int from audit_events where enquiry_id = $1) as audits
      from enquiries where id = $1`, [lead.id]);
    expect(result.rows).toEqual([{ assigned_user_id: null, audits: 0 }]);
    const csv = await context.request.get("/api/admin/export", { maxRedirects: 0 });
    expect(csv.status()).toBe(401);
    await page.goto("/admin/leads");
    await expect(page).toHaveURL(/\/admin\/login\?next=/);
    await pool.query("delete from enquiries where id = $1", [lead.id]);
  } finally {
    await pool.end();
  }
});

test("concurrent distinct operations for the same contact each commit", async ({ page, context }) => {
  const pool = new Pool(leadTestDatabase);
  const locker = await pool.connect();
  try {
    await context.setExtraHTTPHeaders({ "x-forwarded-for": "192.0.2.92" });
    const second = await context.newPage();
    const forms = await Promise.all([
      fillSyntheticEnquiry(page, "Synthetic parallel enquiry A", "01012345662"),
      fillSyntheticEnquiry(second, "Synthetic parallel enquiry B", "01012345662"),
    ]);
    await Promise.all(forms.map((form) => form.locator('[name="email"]').fill("parallel@example.invalid")));
    const keys = await Promise.all(forms.map((form) => form.locator('[name="operation_id"]').inputValue()));
    expect(new Set(keys).size).toBe(2);
    await locker.query("begin");
    await locker.query("lock table enquiries in share mode");
    try {
      await Promise.all(forms.map((form) => form.getByRole("button", { name: "أرسل الاستفسار" }).click()));
      await expect.poll(async () => (await pool.query(`
        select count(*)::int as waiting from pg_stat_activity
        where datname = current_database() and wait_event_type = 'Lock'
          and query like '%with created as (insert into "enquiries"%'
      `)).rows[0].waiting).toBe(2);
    } finally {
      await locker.query("rollback");
    }
    const start = performance.now();
    await Promise.all([page, second].map((tab) => expect(tab.locator(".form-success")).toContainText("تم استلام استفسارك")));
    console.log(`Local paired enquiry lock release to both browser receipts: ${Math.round(performance.now() - start)} ms`);
    for (const key of keys) {
      expect(await operationCounts(pool, key)).toEqual({ leads: 1, audits: 1, notifications: 1 });
    }
    for (const name of ["Synthetic parallel enquiry A", "Synthetic parallel enquiry B"]) {
      await expect.poll(() => notificationCount(page, name)).toBe(1);
    }
  } finally {
    locker.release();
    await pool.end();
  }
});

test("lost success response retries the same operation and shows success without duplicate side effects", async ({ page, context }) => {
  const pool = new Pool(leadTestDatabase);
  const fixtureName = "Synthetic interrupted request";
  const localPhone = "01012345668";
  try {
    await context.setExtraHTTPHeaders({ "x-forwarded-for": "192.0.2.61" });
    const form = await fillSyntheticEnquiry(page, fixtureName, localPhone);
    const operation = form.locator('[name="operation_id"]');
    const savedOperation = await operation.inputValue();
    let posts = 0;
    let release!: () => void;
    const hold = new Promise<void>((resolve) => { release = resolve; });
    await page.route("**/contact", async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      posts += 1;
      if (posts !== 1) return route.fallback();
      try {
        const reply = await route.fetch({ maxRedirects: 0, maxRetries: 0 });
        expect(await reply.text()).toContain('"status":"success"');
        await hold;
      } finally {
        await route.abort();
      }
    });
    try {
      await form.getByRole("button", { name: "أرسل الاستفسار" }).evaluate((button) => {
        const submit = button as HTMLButtonElement;
        submit.click();
        submit.click();
      });
      await expect(form.getByRole("button", { name: "Sending…" })).toBeDisabled();
      await expect(form.getByRole("status")).toHaveText("Sending…");
      await expect.poll(() => operationCounts(pool, savedOperation)).toEqual({ leads: 1, audits: 1, notifications: 1 });
    } finally {
      release();
    }
    await expect(page.locator(".form-success")).toContainText("تم استلام استفسارك");
    await expect.poll(() => posts).toBe(2);
    expect(await page.evaluate(() => sessionStorage.getItem("trinity-enquiry-contact"))).toBeNull();
    expect(await operationCounts(pool, savedOperation)).toEqual({ leads: 1, audits: 1, notifications: 1 });
    await expect.poll(() => notificationCount(page, fixtureName)).toBe(1);
    expect((await pool.query("select locale from enquiries where submission_operation_id = $1", [savedOperation])).rows)
      .toEqual([{ locale: "ar" }]);
  } finally {
    await pool.end();
  }
});

test("sequential retries compare normalized fields, reject conflicts and preserve deliberate repeat enquiries", async ({ page, context }) => {
  const pool = new Pool(leadTestDatabase);
  const fixtureName = "Synthetic repeat customer";
  const localPhone = "01012345666";
  const customerEmail = "repeat@example.invalid";
  try {
    await context.setExtraHTTPHeaders({ "x-forwarded-for": "192.0.2.62" });
    const form = await fillSyntheticEnquiry(page, fixtureName, localPhone);
    const key = form.locator('[name="operation_id"]');
    const firstKey = await key.inputValue();
    await form.locator('[name="email"]').fill(customerEmail);
    await form.locator('[name="area"]').fill("45");
    await form.getByRole("button", { name: "أرسل الاستفسار" }).click();
    await expect(page.locator(".form-success")).toBeVisible();
    expect(await operationCounts(pool, firstKey)).toEqual({ leads: 1, audits: 1, notifications: 1 });
    await page.getByRole("button", { name: "ابدأ استفسارًا جديدًا" }).click();
    await expect(key).not.toHaveValue(firstKey);

    // Restore the first attempt as an interrupted submission and retry with
    // different raw spellings of the same normalized values.
    await page.evaluate((id) => sessionStorage.setItem("trinity-enquiry-contact", id), firstKey);
    await fillSyntheticEnquiry(page, `  ${fixtureName}  `, "+20 10-1234-5666");
    await expect(key).toHaveValue(firstKey);
    await form.locator('[name="email"]').fill(customerEmail);
    await form.locator('[name="area"]').fill("045");
    await form.getByRole("button", { name: "أرسل الاستفسار" }).click();
    await expect(page.locator(".form-success")).toBeVisible();
    expect(await operationCounts(pool, firstKey)).toEqual({ leads: 1, audits: 1, notifications: 1 });
    await expect.poll(() => notificationCount(page, fixtureName)).toBe(1);

    await page.evaluate((id) => sessionStorage.setItem("trinity-enquiry-contact", id), firstKey);
    await fillSyntheticEnquiry(page, fixtureName, localPhone);
    await form.locator('[name="email"]').fill(customerEmail);
    await form.locator('[name="area"]').fill("46");
    await form.getByRole("button", { name: "أرسل الاستفسار" }).click();
    await expect(form.getByRole("alert")).toContainText("تختلف هذه التفاصيل");
    await expect(page.locator(".form-success")).toHaveCount(0);
    await expect(form.locator('[name="area"]')).toHaveValue("46");
    await expect(key).toHaveValue(firstKey);
    expect(await operationCounts(pool, firstKey)).toEqual({ leads: 1, audits: 1, notifications: 1 });
    expect(await notificationCount(page, fixtureName)).toBe(1);

    await form.getByRole("button", { name: "ابدأ استفسارًا جديدًا" }).click();
    await expect(key).not.toHaveValue(firstKey);
    // The repeat uses the same phone and email. The earlier attempts still
    // counted against the real phone limit, so advance only that test bucket.
    await pool.query("delete from rate_limit_buckets where bucket_key = $1", ["enquiry:phone:+201012345666"]);
    await form.locator('[name="name"]').fill(fixtureName);
    await form.locator('[name="phone"]').fill(localPhone);
    await form.locator('[name="email"]').fill(customerEmail);
    await form.locator('[name="category"]').selectOption("lease");
    await form.locator('[name="consent"]').check();
    const secondKey = await key.inputValue();
    await expect.poll(async () => Date.now() - Number(await form.locator('[name="rendered_at"]').inputValue()))
      .toBeGreaterThan(2000);
    await form.getByRole("button", { name: "أرسل الاستفسار" }).click();
    await expect(page.locator(".form-success")).toContainText("تم استلام استفسارك");
    expect(await operationCounts(pool, secondKey)).toEqual({ leads: 1, audits: 1, notifications: 1 });
    expect((await pool.query(
      "select category from enquiries where phone_e164 = $1 and email = $2 order by category", ["+201012345666", customerEmail],
    )).rows).toEqual([{ category: "buy" }, { category: "lease" }]);
    await expect.poll(() => notificationCount(page, fixtureName)).toBe(2);
  } finally {
    await pool.end();
  }
});

for (const [label, invalid] of [["missing", ""], ["malformed", "not-a-uuid"], ["oversized", "0".repeat(4096)]]) {
  test(`${label} operation identifier cannot consume quota or create a lead`, async ({ page, context }) => {
    const pool = new Pool(leadTestDatabase);
    try {
      await context.setExtraHTTPHeaders({ "x-forwarded-for": "192.0.2.63" });
      const form = await fillSyntheticEnquiry(page, "Synthetic invalid operation", "01012345665");
      const before = await databaseCounts(pool);
      await form.locator('[name="operation_id"]').evaluate((element, value) => {
        if (value) (element as HTMLInputElement).value = value;
        else element.removeAttribute("name");
      }, invalid);
      await form.getByRole("button", { name: "أرسل الاستفسار" }).click();
      await expect(form.getByRole("alert")).toHaveText("تعذّر بدء الإرسال. أعد تحميل الصفحة وحاول مرة أخرى.");
      expect(await databaseCounts(pool)).toEqual(before);
      expect((await pool.query(
        "select 1 from rate_limit_buckets where bucket_key = 'enquiry:phone:+201012345665'",
      )).rowCount).toBe(0);
      expect(await notificationCount(page, "Synthetic invalid operation")).toBe(0);
    } finally {
      await pool.end();
    }
  });
}

for (const failure of ["lead", "audit", "outbox"] as const) {
  test(`enquiry ${failure} insert failure rolls back lead and audit and sends no email`, async ({ page }) => {
    const pool = new Pool(leadTestDatabase);
    const localPhone = { lead: "01012345690", audit: "01012345691", outbox: "01012345689" }[failure];
    const table = { lead: "enquiries", audit: "audit_events", outbox: "lead_notifications" }[failure];
    const check = failure === "lead"
      ? "name <> 'Synthetic transaction failure'"
      : failure === "audit" ? "action <> 'enquiry.created'" : "type <> 'lead.created'";
    try {
      const before = await databaseCounts(pool);
      const mailCount = (await capturedMail(page)).length;
      await pool.query(`alter table ${table} add constraint phase2b_injected_failure check (${check}) not valid`);
      const form = await fillSyntheticEnquiry(page, "Synthetic transaction failure", localPhone);
      await form.getByRole("button", { name: "أرسل الاستفسار" }).click();
      await expect(form.getByRole("alert")).toHaveText(failure === "audit"
        ? "حدث خطأ غير متوقع. حاول لاحقًا."
        : "حدث خطأ غير متوقع. حاول لاحقًا.");
      await expect(page.locator(".form-success")).toHaveCount(0);
      expect(await databaseCounts(pool)).toEqual(before);
      expect((await pool.query(
        "select count from rate_limit_buckets where bucket_key = $1",
        [`enquiry:phone:+20${localPhone.slice(1)}`],
      )).rows).toEqual([{ count: 1 }]);
      expect(await capturedMail(page)).toHaveLength(mailCount);
    } finally {
      await pool.query(`alter table ${table} drop constraint if exists phase2b_injected_failure`);
      await pool.end();
    }
  });
}

test("Arabic enquiry commits its audit before a rejected notification", async ({ page, context }) => {
  const pool = new Pool(leadTestDatabase);
  const fixtureName = "Synthetic notification failure";
  try {
    await context.setExtraHTTPHeaders({ "x-forwarded-for": "192.0.2.42" });
    const mailCount = (await capturedMail(page)).length;
    const form = await fillSyntheticEnquiry(page, fixtureName, "01012345692");
    const operation = await form.locator('[name="operation_id"]').inputValue();
    await form.getByRole("button", { name: "أرسل الاستفسار" }).click();
    await expect(page.locator(".form-success")).toContainText("تم استلام استفسارك");
    await expect.poll(async () => (await pool.query(
      `select e.locale, e.email_sent_at, e.email_error, a.actor, a.to_status, a.metadata
       from enquiries e join audit_events a on a.enquiry_id = e.id
       where e.name = $1 and a.action = 'enquiry.created'`,
      [fixtureName],
    )).rows).toEqual([{
      locale: "ar", email_sent_at: null, email_error: "Lead notification failed",
      actor: "visitor", to_status: "new", metadata: { source: "website", locale: "ar" },
    }]);
    const attempts = await capturedMail(page);
    expect(attempts).toHaveLength(mailCount + 1);
    expect(attempts.at(-1)).toMatchObject({ committedAtDelivery: true });
    expect(attempts.some(({ subject }: { subject: string }) => subject.includes("Synthetic transaction failure"))).toBe(false);
    await page.evaluate((id) => sessionStorage.setItem("trinity-enquiry-contact", id), operation);
    const replay = await fillSyntheticEnquiry(page, fixtureName, "01012345692");
    await replay.getByRole("button", { name: "أرسل الاستفسار" }).click();
    await expect(page.locator(".form-success")).toContainText("تم استلام استفسارك");
    expect(await operationCounts(pool, operation)).toEqual({ leads: 1, audits: 1, notifications: 1 });
    expect(await notificationCount(page, fixtureName)).toBe(1);
  } finally {
    await pool.end();
  }
});

test("one operation retries after both lead and audit rollback with the same draft", async ({ page, context }) => {
  const pool = new Pool(leadTestDatabase);
  const fixtureName = "Synthetic rollback and retry";
  try {
    await context.setExtraHTTPHeaders({ "x-forwarded-for": "192.0.2.64" });
    const form = await fillSyntheticEnquiry(page, fixtureName, "01012345664");
    const key = form.locator('[name="operation_id"]');
    const operation = await key.inputValue();
    const before = await databaseCounts(pool);
    const submit = form.getByRole("button", { name: "أرسل الاستفسار" });
    for (const [table, check] of [
      ["enquiries", "name <> 'Synthetic rollback and retry'"],
      ["audit_events", "action <> 'enquiry.created'"],
    ]) {
      await pool.query(`alter table ${table} add constraint phase2c_rollback_failure check (${check}) not valid`);
      const [response] = await Promise.all([
        page.waitForResponse((result) => result.request().method() === "POST"),
        submit.click(),
      ]);
      expect(await response.text()).toContain("SERVER_ERROR");
      await expect(form.getByRole("alert")).toHaveText("حدث خطأ غير متوقع. حاول لاحقًا.");
      await expect(submit).toBeEnabled();
      expect(await databaseCounts(pool)).toEqual(before);
      expect(await operationCounts(pool, operation)).toEqual({ leads: 0, audits: 0, notifications: 0 });
      expect(await notificationCount(page, fixtureName)).toBe(0);
      await expect(key).toHaveValue(operation);
      await expect(form.locator('[name="name"]')).toHaveValue(fixtureName);
      await pool.query(`alter table ${table} drop constraint phase2c_rollback_failure`);
    }
    await submit.click();
    await expect(page.locator(".form-success")).toBeVisible();
    expect(await operationCounts(pool, operation)).toEqual({ leads: 1, audits: 1, notifications: 1 });
    await expect.poll(() => notificationCount(page, fixtureName)).toBe(1);
  } finally {
    await pool.query("alter table enquiries drop constraint if exists phase2c_rollback_failure");
    await pool.query("alter table audit_events drop constraint if exists phase2c_rollback_failure");
    await pool.end();
  }
});

test("authenticated CRM update and audit failures preserve complete rows and audits", async ({ page }) => {
  const pool = new Pool(leadTestDatabase);
  const fixtureName = "Synthetic transaction CRM row";
  try {
    const { rows: [fixture] } = await pool.query(
      `insert into enquiries (name, phone_e164, category, consent_at, consent_policy_version, is_demo)
       values ($1, '+201012345693', 'buy', now(), 'test-v1', true) returning *`,
      [fixtureName],
    );
    await pool.query("insert into audit_events (enquiry_id, actor, action) values ($1, 'fixture', 'enquiry.created')", [fixture.id]);
    await page.goto("/admin/login");
    await signIn(page);
    const before = await databaseCounts(pool);
    const assertUnchanged = async () => {
      expect(await databaseCounts(pool)).toEqual(before);
      expect((await pool.query("select * from enquiries where id = $1", [fixture.id])).rows).toEqual([fixture]);
      expect((await pool.query("select enquiry_id, action from audit_events where enquiry_id = $1", [fixture.id])).rows)
        .toEqual([{ enquiry_id: fixture.id, action: "enquiry.created" }]);
    };
    const row = leadRow(page, fixtureName);
    const failures = [
      { label: "follow-up update", table: "enquiries", check: `assigned_user_id is distinct from '${rejectedOwner}'::uuid` },
      { label: "follow-up audit", table: "audit_events", check: "action <> 'enquiry.follow_up_changed'" },
      { label: "status audit", table: "audit_events", check: "action <> 'enquiry.status_changed'" },
      { label: "soft delete audit", table: "audit_events", check: "action <> 'enquiry.deleted'" },
      { label: "demo removal audit", table: "audit_events", check: "action <> 'enquiry.demo_removed'" },
    ];
    for (const { label, table, check } of failures) {
      await test.step(label, async () => {
        await pool.query(`alter table ${table} add constraint phase2b_injected_failure check (${check}) not valid`);
        try {
          const posted = page.waitForResponse((response) => response.request().method() === "POST"
            && new URL(response.url()).pathname === "/admin/leads");
          if (label.startsWith("follow-up")) {
            await row.getByLabel("Owner").selectOption(rejectedOwner);
            await row.getByRole("button", { name: "Save follow-up" }).click();
            expect((await posted).status()).toBe(200);
            await expect(row.getByRole("alert")).toHaveText("Could not save follow-up. Please try again.");
          } else if (label === "status audit") {
            await row.getByLabel("Lead status").selectOption("contacted");
            expect((await posted).status()).toBe(200);
            await expect(row.getByLabel("Lead status")).toHaveValue("new");
          } else {
            if (label === "soft delete audit") {
              page.once("dialog", (dialog) => dialog.accept());
              await row.getByRole("button", { name: "Archive", exact: true }).click();
            } else {
              await page.getByRole("button", { name: "Remove demo rows" }).click();
            }
            const response = await posted;
            expect(response.status()).toBe(500);
            expect(await response.text()).not.toContain("phase2b_injected_failure");
          }
          await assertUnchanged();
        } finally {
          await pool.query(`alter table ${table} drop constraint phase2b_injected_failure`);
        }
        await page.reload();
        await expect(row).toBeVisible();
      });
    }

    await test.step("demo removal commits deletion, foreign-key detachment and its audit together", async () => {
      await page.getByRole("button", { name: "Remove demo rows" }).click();
      await expect(row).toHaveCount(0);
      expect((await pool.query("select id from enquiries where id = $1", [fixture.id])).rows).toEqual([]);
      expect((await pool.query(
        "select enquiry_id, action from audit_events where actor = 'fixture' or action = 'enquiry.demo_removed' order by action",
      )).rows).toEqual([
        { enquiry_id: null, action: "enquiry.created" },
        { enquiry_id: null, action: "enquiry.demo_removed" },
      ]);
    });
  } finally {
    await pool.end();
  }
});

test("concurrent editors preserve separate fields and reject stale stage revisions", async ({ page, context }) => {
  const pool = new Pool(leadTestDatabase);
  const fixtureName = "Synthetic concurrent lead";
  const locker = await pool.connect();
  try {
    const { rows: [{ id }] } = await pool.query(
      `insert into enquiries (name, phone_e164, category, consent_at, consent_policy_version)
       values ($1, '+201012345694', 'buy', now(), 'test-v1') returning id`,
      [fixtureName],
    );
    // Sign-in is covered separately. Use a guarded fixture without consuming the login quota.
    await context.addCookies([await fixtureCookie(pool)]);
    await page.goto("/admin/leads");
    const otherPage = await context.newPage();
    await otherPage.goto("/admin/leads");
    const first = leadRow(page, fixtureName);
    const second = leadRow(otherPage, fixtureName);

    async function overlap(firstClick: () => Promise<unknown>, secondClick: () => Promise<unknown>) {
      await locker.query("begin");
      try {
        await locker.query("select id from enquiries where id = $1 for update", [id]);
        await firstClick();
        await secondClick();
        await expect.poll(async () => (await pool.query(
          `select count(*)::int as waiting from pg_stat_activity where
           datname = current_database() and wait_event_type = 'Lock'
             and query like '%with actor as materialized%'`,
        )).rows[0].waiting).toBe(2);
      } finally {
        await locker.query("rollback");
      }
    }

    await test.step("separate edits from two stale forms both persist", async () => {
      await first.getByLabel("Owner").selectOption(owner);
      await second.getByLabel("Next follow-up").fill(cairoTime);
      await overlap(
        () => first.getByRole("button", { name: "Save follow-up" }).click(),
        () => second.getByRole("button", { name: "Save follow-up" }).click(),
      );
      await expect(first.getByRole("status")).toHaveText("Follow-up saved.");
      await expect(second.getByRole("status")).toHaveText("Follow-up saved.");
      const { rows } = await pool.query("select assigned_user_id, next_follow_up_at from enquiries where id = $1", [id]);
      expect(rows).toEqual([{ assigned_user_id: owner, next_follow_up_at: new Date(followUpTime) }]);
      const { rows: audits } = await pool.query(
        "select metadata from audit_events where enquiry_id = $1 and action = 'enquiry.follow_up_changed'", [id],
      );
      expect(audits).toHaveLength(2);
      expect(audits.filter(({ metadata }) => metadata.assignedUserId.from !== metadata.assignedUserId.to)).toHaveLength(1);
      expect(audits.filter(({ metadata }) => metadata.nextFollowUpAt.from !== metadata.nextFollowUpAt.to)).toHaveLength(1);
    });

    await test.step("competing stage updates accept one revision and keep the losing write out of history", async () => {
      await Promise.all([page.reload(), otherPage.reload()]);
      await overlap(
        () => first.getByLabel("Lead status").selectOption("contacted"),
        () => second.getByLabel("Lead status").selectOption("negotiation"),
      );
      await expect(first.getByLabel("Lead status")).toBeEnabled();
      await expect(second.getByLabel("Lead status")).toBeEnabled();
      const { rows: audits } = await pool.query(
        "select from_status, to_status from audit_events where enquiry_id = $1 and action = 'enquiry.status_changed'", [id],
      );
      expect(audits).toHaveLength(1);
      expect(audits[0].from_status).toBe("new");
      expect(["contacted", "negotiation"]).toContain(audits[0].to_status);
      expect((await pool.query("select status, sales_stage from enquiries where id = $1", [id])).rows)
        .toEqual([{ status: "new", sales_stage: audits[0].to_status }]);
    });
  } finally {
    locker.release();
    await pool.end();
  }
});

test("honeypot and phone limit still reject submissions before lead and audit writes", async ({ page, context }) => {
  const pool = new Pool(leadTestDatabase);
  const fixtureName = "Synthetic rate limit fixture";
  const localPhone = "01012345695";
  try {
    await context.setExtraHTTPHeaders({ "x-forwarded-for": "192.0.2.43" });
    const before = await databaseCounts(pool);
    const mailCount = (await capturedMail(page)).length;
    const honeypotForm = await fillSyntheticEnquiry(page, fixtureName, localPhone);
    await honeypotForm.locator('[name="company_website"]').evaluate((input) => {
      (input as HTMLInputElement).value = "synthetic-bot";
    });
    await honeypotForm.getByRole("button", { name: "أرسل الاستفسار" }).click();
    await expect(page.locator(".form-success")).toContainText("تم استلام استفسارك");
    expect(await databaseCounts(pool)).toEqual(before);
    expect(await capturedMail(page)).toHaveLength(mailCount);

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const form = await fillSyntheticEnquiry(page, fixtureName, localPhone);
      await form.getByRole("button", { name: "أرسل الاستفسار" }).click();
      if (attempt <= 3) {
        await expect(page.locator(".form-success")).toContainText("تم استلام استفسارك");
      } else {
        await expect(form.getByRole("alert")).toHaveText("Too many submissions. Please try again shortly.");
      }
    }
    expect(await databaseCounts(pool)).toEqual({
      leads: before.leads + 3, audits: before.audits + 3, notifications: before.notifications + 3,
    });
    expect((await pool.query(
      "select count from rate_limit_buckets where bucket_key = $1",
      [`enquiry:phone:+20${localPhone.slice(1)}`],
    )).rows).toEqual([{ count: 4 }]);
    await expect.poll(async () => (await capturedMail(page)).length).toBe(mailCount + 3);
  } finally {
    await pool.end();
  }
});
