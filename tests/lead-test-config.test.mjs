import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { verify } from "@node-rs/argon2";
import {
  assertLeadTestEnvironment,
  isLeadTestMode,
  leadTestAdminPassword,
  leadTestCronSecret,
  leadTestEnvironment,
} from "../src/lib/lead-test-config.mjs";

const databaseUrl = new URL(leadTestEnvironment.DATABASE_URL);

test("accepts the loopback fixture and its synthetic admin password", async () => {
  assert.equal(isLeadTestMode(leadTestEnvironment), true);
  assert.doesNotThrow(() => assertLeadTestEnvironment(leadTestEnvironment));
  assert.equal(await verify(leadTestEnvironment.ADMIN_PASSWORD_HASH, leadTestAdminPassword), true);
});

test("leaves normal application database settings outside test mode", () => {
  assert.equal(isLeadTestMode({ DATABASE_URL: "postgresql://example.invalid/app" }), false);
  assert.equal(isLeadTestMode({ TRINITY_LEAD_INTEGRATION_TEST: "0" }), false);
});

test("fails closed when reserved test settings lack explicit test mode", () => {
  for (const settings of [
    { RESEND_TEST_BASE_URL: leadTestEnvironment.RESEND_TEST_BASE_URL },
    { LEAD_TEST_DB_PORT: leadTestEnvironment.LEAD_TEST_DB_PORT },
    { TRINITY_LEAD_INTEGRATION_TEST: "true" },
  ]) {
    assert.throws(() => isLeadTestMode(settings), /explicit integration-test mode/);
  }
});

for (const [label, change] of Object.entries({
  "a different protocol": (url) => { url.protocol = "postgres:"; },
  "an external host": (url) => { url.hostname = "example.invalid"; },
  "a hostname alias": (url) => { url.hostname = "localhost"; },
  "an unexpected port": (url) => { url.port = "5432"; },
  "an unapproved database": (url) => { url.pathname = "/another_test"; },
  "a different user": (url) => { url.username = "different_user"; },
  "a different password": (url) => { url.password = "different-fixture-value"; },
  "query options": (url) => { url.searchParams.set("sslmode", "require"); },
  "a fragment": (url) => { url.hash = "test"; },
})) {
  test(`rejects ${label} in either database URL`, () => {
    const candidate = new URL(databaseUrl);
    change(candidate);
    for (const field of ["DATABASE_URL", "DATABASE_URL_UNPOOLED"]) {
      assert.throws(() => assertLeadTestEnvironment({ ...leadTestEnvironment, [field]: candidate.href }),
        { message: `Unsafe lead test setting: ${field}` });
    }
  });
}

test("rejects malformed, missing, and non-canonical database URLs", () => {
  for (const value of [undefined, "malformed", `${databaseUrl.href}?`, `${databaseUrl.href}#`]) {
    assert.throws(() => assertLeadTestEnvironment({ ...leadTestEnvironment, DATABASE_URL: value }),
      { message: "Unsafe lead test setting: DATABASE_URL" });
  }
});

test("rejects the retired PostgreSQL port before the migration CLI can connect", () => {
  const retired = new URL(databaseUrl);
  retired.port = "55432";
  for (const field of ["DATABASE_URL", "DATABASE_URL_UNPOOLED"]) {
    const result = spawnSync(process.execPath, ["--input-type=module", "-e", "import './drizzle.config.ts';"], {
      env: { ...leadTestEnvironment, [field]: retired.href },
      encoding: "utf8",
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, new RegExp(`Unsafe lead test setting: ${field}\\b`));
  }
  assert.throws(() => assertLeadTestEnvironment({ ...leadTestEnvironment, LEAD_TEST_DB_PORT: retired.port }),
    { message: "Unsafe lead test setting: LEAD_TEST_DB_PORT" });
});

for (const [field, value] of Object.entries({
  PLAYWRIGHT_TEST_BASE_URL: "https://example.invalid",
  NEXT_PUBLIC_SITE_URL: "https://example.invalid",
  RESEND_TEST_BASE_URL: "http://127.0.0.1:4012",
  RESEND_API_KEY: "re_unapproved_fixture",
  LEAD_NOTIFICATION_TO: "different@example.invalid",
  LEAD_NOTIFICATION_FROM: "different@example.invalid",
  ADMIN_EMAIL: "different@example.invalid",
  ADMIN_PASSWORD_HASH: "unapproved-fixture-hash",
  SESSION_SECRET: "unapproved-session-fixture",
  IP_HASH_SECRET: "unapproved-ip-fixture",
  SEED_DEMO_DATA: "true",
  PLAYWRIGHT_BROWSERS_PATH: "other-browser-cache",
})) {
  test(`rejects an unapproved ${field}`, () => {
    assert.throws(() => assertLeadTestEnvironment({ ...leadTestEnvironment, [field]: value }),
      { message: `Unsafe lead test setting: ${field}` });
  });
}

test("rejects ambient routing overrides", () => {
  for (const field of ["PGHOST", "PGPORT", "PGOPTIONS", "PGSSLMODE", "RESEND_BASE_URL", "HTTP_PROXY"]) {
    assert.throws(() => assertLeadTestEnvironment({ ...leadTestEnvironment, [field]: "unapproved-fixture" }),
      { message: `Unexpected lead test setting: ${field}` });
  }
});

test("allows only the approved synthetic Vercel cron secret in test mode", () => {
  assert.doesNotThrow(() => assertLeadTestEnvironment({
    ...leadTestEnvironment, CRON_SECRET: leadTestCronSecret,
  }));
  assert.throws(() => assertLeadTestEnvironment({
    ...leadTestEnvironment, CRON_SECRET: "unapproved-fixture",
  }), { message: "Unsafe lead test setting: CRON_SECRET" });
});

test("notification test variants allow only the synthetic scheduler token or an absent provider key", () => {
  const { RESEND_API_KEY, ...withoutProvider } = leadTestEnvironment;
  assert.ok(RESEND_API_KEY);
  assert.doesNotThrow(() => assertLeadTestEnvironment({
    ...withoutProvider, LEAD_NOTIFICATION_TEST_WITHOUT_PROVIDER: "1",
  }));
  assert.throws(() => assertLeadTestEnvironment({
    ...leadTestEnvironment, LEAD_NOTIFICATION_TEST_WITHOUT_PROVIDER: "1",
  }), /Unsafe lead test setting: LEAD_NOTIFICATION_TEST_WITHOUT_PROVIDER/);
  assert.throws(() => assertLeadTestEnvironment({
    ...leadTestEnvironment, LEAD_NOTIFICATION_CRON_SECRET: "c".repeat(40),
  }), /Unsafe lead test setting: LEAD_NOTIFICATION_CRON_SECRET/);
  assert.throws(() => isLeadTestMode({ LEAD_NOTIFICATION_TEST_WITHOUT_PROVIDER: "1" }),
    /Lead test settings require explicit integration-test mode/);
});

test("runner rejects ambient database settings before service preflight", () => {
  const result = spawnSync(process.execPath, ["scripts/test-leads-integration.mjs"], {
    env: { DATABASE_URL: "postgresql://example.invalid/app" },
    encoding: "utf8",
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /without ambient application settings: DATABASE_URL/);
});

test("standalone Playwright config refuses an external app origin", () => {
  const result = spawnSync(process.execPath, ["node_modules/playwright/cli.js", "test",
    "--config=playwright.leads.config.ts", "--list"], {
    env: { ...leadTestEnvironment, PLAYWRIGHT_TEST_BASE_URL: "https://example.invalid" },
    encoding: "utf8",
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Unsafe lead test setting: PLAYWRIGHT_TEST_BASE_URL/);
});

test("app accepts approved test configuration and rejects unapproved cron credentials", () => {
  const args = ["--conditions=react-server", "--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import { env } from './src/lib/env.ts';
    import { leadTestEnvironment } from './src/lib/lead-test-config.mjs';
    assert.equal(env().RESEND_API_KEY, leadTestEnvironment.RESEND_API_KEY);
    assert.equal(env().RESEND_TEST_BASE_URL, leadTestEnvironment.RESEND_TEST_BASE_URL);
    assert.equal(env().CRON_SECRET, undefined);
  `];
  const accepted = spawnSync(process.execPath, args, { env: { ...leadTestEnvironment }, encoding: "utf8" });
  assert.equal(accepted.status, 0, accepted.stderr);
  const rejected = spawnSync(process.execPath, args, {
    env: { ...leadTestEnvironment, CRON_SECRET: "unapproved-retention-fixture" },
    encoding: "utf8",
  });
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /Unsafe lead test setting: CRON_SECRET/);
});

test("Drizzle test config accepts explicit loopback fields and rejects non-disposable settings", () => {
  const args = ["--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import config from './drizzle.config.ts';
    import { leadTestDatabase } from './src/lib/lead-test-config.mjs';
    assert.deepEqual(config.dbCredentials, leadTestDatabase);
  `];
  const accepted = spawnSync(process.execPath, args, { env: { ...leadTestEnvironment }, encoding: "utf8" });
  assert.equal(accepted.status, 0, accepted.stderr);
  const rejected = spawnSync(process.execPath, args, {
    env: { ...leadTestEnvironment, DATABASE_URL_UNPOOLED: "postgresql://example.invalid/app" },
    encoding: "utf8",
  });
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /Unsafe lead test setting: DATABASE_URL_UNPOOLED/);
});
