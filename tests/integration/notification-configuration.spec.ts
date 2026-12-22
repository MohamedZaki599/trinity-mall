import { expect, test } from "@playwright/test";
import { Pool } from "pg";
import { assertLeadTestEnvironment, leadTestAppUrl, leadTestDatabase, leadTestMailUrl } from "../../src/lib/lead-test-config.mjs";

test("public confirmation with missing Resend credentials requires committed lead, audit and outbox", async ({ page, context }) => {
  assertLeadTestEnvironment();
  expect(process.env.RESEND_API_KEY).toBeUndefined();
  await context.route("**/*", async (route) => {
    if (new URL(route.request().url()).origin !== leadTestAppUrl) {
      await route.abort();
      throw new Error("Lead tests only permit browser requests to the loopback app");
    }
    await route.continue();
  });
  await context.setExtraHTTPHeaders({ "x-forwarded-for": "192.0.2.216" });
  const pool = new Pool(leadTestDatabase);
  try {
    const before = await page.request.get(`${leadTestMailUrl}/__captured`, { maxRedirects: 0 });
    expect(before.ok()).toBe(true);
    const mailCount = (await before.json()).length;
    await page.goto("/contact");
    await page.getByRole("button", { name: "English", exact: true }).click();
    const form = page.locator("form.enquiry-form");
    await form.locator('[name="name"]').fill("Synthetic missing provider submission");
    await form.locator('[name="phone"]').fill("01012345116");
    await form.locator('[name="category"]').selectOption("buy");
    await form.locator('[name="consent"]').check();
    const operation = await form.locator('[name="operation_id"]').inputValue();
    await expect.poll(async () => Date.now() - Number(await form.locator('[name="rendered_at"]').inputValue()))
      .toBeGreaterThan(2000);
    await form.getByRole("button", { name: "Send enquiry" }).click();
    await expect(page.locator(".form-success")).toContainText("Your enquiry was received");
    await expect.poll(async () => (await pool.query(`
      select n.status, n.error_code, n.attempt_count, n.accepted_at
      from enquiries e
      join audit_events a on a.enquiry_id = e.id and a.action = 'enquiry.created'
      join lead_notifications n on n.enquiry_id = e.id
      where e.submission_operation_id = $1
    `, [operation])).rows).toEqual([
      { status: "failed", error_code: "configuration_missing", attempt_count: 0, accepted_at: null },
    ]);
    const after = await page.request.get(`${leadTestMailUrl}/__captured`, { maxRedirects: 0 });
    expect(after.ok()).toBe(true);
    expect((await after.json()).length).toBe(mailCount);
  } finally {
    await pool.end();
  }
});
