export const leadTestDatabase = Object.freeze({
  host: "127.0.0.1",
  port: 15432,
  user: "trinity_test",
  password: "integration-only-test-password",
  database: "trinity_lead_test",
  ssl: false,
});

export const leadTestAppPort = 3108;
export const leadTestMailPort = 4011;
export const leadTestAppUrl = `http://${leadTestDatabase.host}:${leadTestAppPort}`;
export const leadTestMailUrl = `http://${leadTestDatabase.host}:${leadTestMailPort}`;
export const leadTestAdminPassword = "Trinity-Test-Only-741!";
export const leadTestNotificationSecret = "trinity-lead-test-only-scheduler-secret";
export const leadTestCronSecret = "trinity-lead-test-only-vercel-cron-secret";

const { host, port, user, password, database } = leadTestDatabase;
const databaseUrl = `postgresql://${user}:${password}@${host}:${port}/${database}`;

// Public test fixtures. These values are only accepted in the loopback test environment.
export const leadTestEnvironment = Object.freeze({
  TRINITY_LEAD_INTEGRATION_TEST: "1",
  LEAD_TEST_DB_PORT: String(port),
  DATABASE_URL: databaseUrl,
  DATABASE_URL_UNPOOLED: databaseUrl,
  ADMIN_EMAIL: "lead-test@example.invalid",
  ADMIN_PASSWORD_HASH: "$argon2id$v=19$m=19456,t=2,p=1$DsSuy5zTujWTs7Zj37eIeA$0omNiNE2rr1j8JDEvv5HuihvWiI9uuZxWyh1DR7jlms",
  SESSION_SECRET: "lead-integration-session-secret-only-for-tests",
  CRM_MFA_ENCRYPTION_KEY: "abababababababababababababababababababababababababababababababab",
  IP_HASH_SECRET: "lead-integration-ip-secret-only",
  RESEND_API_KEY: "re_test_local_capture_only",
  RESEND_TEST_BASE_URL: leadTestMailUrl,
  LEAD_NOTIFICATION_TO: "capture@example.invalid",
  LEAD_NOTIFICATION_FROM: "Trinity Test <test@example.invalid>",
  SEED_DEMO_DATA: "false",
  NEXT_PUBLIC_SITE_URL: leadTestAppUrl,
  PLAYWRIGHT_TEST_BASE_URL: leadTestAppUrl,
  PLAYWRIGHT_BROWSERS_PATH: "0",
  NEXT_TELEMETRY_DISABLED: "1",
  NODE_ENV: "production",
  HOSTNAME: host,
  PORT: String(leadTestAppPort),
});

export function isLeadTestMode(environment = process.env) {
  const mode = environment.TRINITY_LEAD_INTEGRATION_TEST;
  if (mode === "1") return true;
  if ((mode !== undefined && mode !== "0") || environment.RESEND_TEST_BASE_URL !== undefined ||
      environment.LEAD_TEST_DB_PORT !== undefined || environment.LEAD_NOTIFICATION_TEST_WITHOUT_PROVIDER !== undefined) {
    throw new Error("Lead test settings require explicit integration-test mode");
  }
  return false;
}

export function assertLeadTestEnvironment(environment = process.env) {
  for (const field of ["DATABASE_URL", "DATABASE_URL_UNPOOLED"]) {
    const value = environment[field];
    const url = typeof value === "string" ? URL.parse(value) : null;
    if (!url || url.protocol !== "postgresql:" || url.hostname !== host ||
        url.port !== String(port) || url.username !== user || url.password !== password ||
        url.pathname !== `/${database}` || url.search || url.hash || value !== databaseUrl) {
      throw new Error(`Unsafe lead test setting: ${field}`);
    }
  }

  for (const [field, value] of Object.entries(leadTestEnvironment)) {
    if (field === "RESEND_API_KEY" && environment.LEAD_NOTIFICATION_TEST_WITHOUT_PROVIDER === "1"
      && environment[field] === undefined) continue;
    if (environment[field] !== value) throw new Error(`Unsafe lead test setting: ${field}`);
  }

  if (environment.LEAD_NOTIFICATION_CRON_SECRET !== undefined
    && environment.LEAD_NOTIFICATION_CRON_SECRET !== leadTestNotificationSecret) {
    throw new Error("Unsafe lead test setting: LEAD_NOTIFICATION_CRON_SECRET");
  }
  if (environment.CRON_SECRET !== undefined && environment.CRON_SECRET !== leadTestCronSecret) {
    throw new Error("Unsafe lead test setting: CRON_SECRET");
  }
  if (environment.LEAD_NOTIFICATION_TEST_WITHOUT_PROVIDER !== undefined
    && (environment.LEAD_NOTIFICATION_TEST_WITHOUT_PROVIDER !== "1" || environment.RESEND_API_KEY !== undefined)) {
    throw new Error("Unsafe lead test setting: LEAD_NOTIFICATION_TEST_WITHOUT_PROVIDER");
  }

  for (const field of Object.keys(environment)) {
    const key = field.toUpperCase();
    if (key.startsWith("PG") || /^(RESEND_BASE_URL|HTTPS?_PROXY|ALL_PROXY|NODE_USE_ENV_PROXY)$/.test(key)) {
      throw new Error(`Unexpected lead test setting: ${key}`);
    }
  }
}
