import { expect, type Page } from "@playwright/test";
import { Pool } from "pg";
import { assertLeadTestEnvironment, leadTestDatabase } from "../src/lib/lead-test-config.mjs";
import { decryptMfa, totp } from "../src/lib/auth/mfa-crypto.mjs";

// Complete the real MFA action; never manufacture a bypass for password-login cases.
export async function finishMfa(page: Page, login: string) {
  assertLeadTestEnvironment();
  await expect(page).toHaveURL(/\/admin\/login\/mfa/);
  const pool = new Pool(leadTestDatabase);
  try {
    const { rows: [user] } = await pool.query("select id,mfa_secret,mfa_last_step from crm_users where login=$1", [login]);
    const secret = user.mfa_secret ? decryptMfa(user.mfa_secret, user.id)
      : (await page.getByTestId("mfa-setup-key").textContent())!;
    await expect.poll(() => Math.floor(Date.now() / 30000), { timeout: 35000 }).toBeGreaterThan(user.mfa_last_step);
    const form = page.locator('form:has(input[name="code"])');
    const button = form.locator('button[type="submit"], button:not([type])');
    await expect(button).toBeEnabled();
    await form.locator('input[name="code"]').fill(totp(secret).generate());
    const response = page.waitForResponse(r => r.request().method() === "POST" && r.url().includes("/admin/login/mfa"));
    await button.click();
    await (await response).finished();
    if (!user.mfa_secret) {
      await expect(page.getByTestId("recovery-codes")).toBeVisible();
      await page.getByTestId("recovery-codes").locator("..").locator("a").click();
    }
  } finally { await pool.end(); }
}
