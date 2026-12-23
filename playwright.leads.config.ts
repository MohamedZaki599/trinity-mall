import { defineConfig } from "@playwright/test";
import { assertLeadTestEnvironment, leadTestAppUrl } from "./src/lib/lead-test-config.mjs";

assertLeadTestEnvironment();

export default defineConfig({
  testDir: "./tests/integration",
  testMatch: process.env.LEAD_NOTIFICATION_TEST_WITHOUT_PROVIDER === "1"
    ? "notification-configuration.spec.ts"
    : ["lead-cycle.spec.ts", "crm-access.spec.ts", "crm-pipeline.spec.ts", "crm-operations.spec.ts", "crm-reports.spec.ts", "crm-mfa.spec.ts", "meta-pixel.spec.ts"],
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: leadTestAppUrl,
    browserName: "chromium",
    headless: true,
    serviceWorkers: "block",
  },
  reporter: "list",
});
