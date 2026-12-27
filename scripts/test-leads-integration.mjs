import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { existsSync } from "node:fs";
import {
  cp,
  mkdtemp,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { Pool } from "pg";
import {
  migrateFullLeadHistory,
  prepareLeadUpgrade,
  verifyCrmConstraints,
  verifyInitialUpgrade,
  verifyMigrationJournal,
  verifyPhase2bUpgrade,
  verifyPhase2cUpgrade,
  verifyPhase3bUpgrade,
  verifyPipelineUpgrade,
} from "../tests/lead-migration-compatibility.mjs";
import { runNotificationChecks } from "../tests/lead-notification-integration.mjs";
import { measureLeadBaseline } from "../tests/lead-phase2e-baseline.mjs";
import { prepareCrmFixtures } from "../tests/crm-setup.mjs";
import {
  assertLeadTestEnvironment,
  leadTestAppPort,
  leadTestAppUrl,
  leadTestCronSecret,
  leadTestDatabase,
  leadTestEnvironment,
  leadTestMailPort,
  leadTestNotificationSecret,
} from "../src/lib/lead-test-config.mjs";

const workspace = process.cwd();
const composeFile = "compose.lead-test.yml";
const tempPrefix = "trinity-lead-integration-";
const projectName = `${tempPrefix}${randomUUID()}`;
const capturedEmails = [];
let isolatedWorkspace;

function platformEnv() {
  const allowed = [
    "PATH",
    "PATHEXT",
    "SYSTEMROOT",
    "WINDIR",
    "COMSPEC",
    "TEMP",
    "TMP",
    "USERPROFILE",
    "APPDATA",
    "LOCALAPPDATA",
    "PROGRAMDATA",
    "PROCESSOR_ARCHITECTURE",
    "PLAYWRIGHT_BROWSERS_PATH",
  ];
  return Object.fromEntries(
    allowed
      .filter((key) => process.env[key] !== undefined)
      .map((key) => [key, process.env[key]]),
  );
}

function run(command, args, { env, cwd = isolatedWorkspace } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env,
      stdio: "inherit",
      shell: false,
    });
    child.once("error", reject);
    child.once("exit", (code, signal) => {
      console.log(`$ ${JSON.stringify([command, ...args])} [exit ${signal ?? code}]`);
      if (code === 0) resolve();
      else reject(new Error(`${command} exited with ${signal ?? code}`));
    });
  });
}

function output(command, args, env = platformEnv()) {
  return new Promise((resolveOutput, reject) => {
    const child = spawn(command, args, {
      cwd: workspace,
      env,
      stdio: ["ignore", "pipe", "inherit"],
      shell: false,
    });
    let text = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => (text += chunk));
    child.once("error", reject);
    child.once("exit", (code) => {
      console.log(`$ ${JSON.stringify([command, ...args])} [exit ${code}]`);
      if (code === 0) resolveOutput(text.trim());
      else reject(new Error(`${command} preflight failed`));
    });
  });
}

async function createIsolatedWorkspace(migrationsOnly) {
  isolatedWorkspace = await mkdtemp(join(tmpdir(), tempPrefix));
  console.log(`Isolated workspace: ${isolatedWorkspace}`);
  // Turbopack resolves files only inside the build root, including node_modules.
  const entries = [
    "drizzle", "node_modules", "public", "src", "tests", "scripts/bootstrap-crm-owner.mjs", "scripts/recover-crm-owner.mjs", "drizzle.config.ts",
    "next.config.ts", "package.json", "package-lock.json", "playwright.leads.config.ts", "tsconfig.json",
  ];
  for (const entry of entries) {
    if (migrationsOnly && !["drizzle", "src", "drizzle.config.ts", "tsconfig.json", "package.json"].includes(entry)) continue;
    await cp(join(workspace, entry), join(isolatedWorkspace, entry), {
      recursive: true,
      verbatimSymlinks: true,
      filter: (source) => !basename(source).toLowerCase().startsWith(".env"),
    });
  }
}

async function assertPortFree(port) {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", () =>
      reject(new Error(`Port ${port} is already in use; no test services were started`)),
    );
    server.listen(port, leadTestDatabase.host, resolve);
  });
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
}

async function waitForHttp(url, processHandle, label) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (processHandle?.exitCode !== null && processHandle?.exitCode !== undefined) {
      throw new Error(`${label} exited before becoming ready`);
    }
    try {
      const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(1000) });
      if (response.ok) return;
    } catch {}
    await delay(1000);
  }
  throw new Error(`${label} did not become ready at ${url}`);
}

async function startMailCapture(database) {
  const accepted = new Map();
  const scenarios = new Map();
  const attempts = new Map();
  const server = createServer(async (request, response) => {
    if (request.method === "GET" && request.url === "/__health") {
      response.writeHead(200).end("ok");
      return;
    }
    if (request.method === "GET" && request.url === "/__captured") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify(capturedEmails));
      return;
    }
    if (
      request.method !== "POST" ||
      request.url !== "/emails" ||
      request.headers.authorization !== `Bearer ${leadTestEnvironment.RESEND_API_KEY}`
    ) {
      response.writeHead(404).end();
      return;
    }

    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString("utf8");
    let email;
    try {
      email = JSON.parse(body);
    } catch {
      response.writeHead(400).end(JSON.stringify({ message: "Invalid JSON" }));
      return;
    }
    const id = /Lead ID: ([\da-f-]{36})</.exec(email.html ?? "")?.[1];
    try {
      const { rows } = await database.query(
        `select 1 from enquiries join audit_events on enquiry_id = enquiries.id
         where enquiries.id = $1 and action = 'enquiry.created'`,
        [id],
      );
      capturedEmails.push({ ...email, committedAtDelivery: rows.length === 1 });
    } catch {
      response.writeHead(500, { "content-type": "application/json" });
      response.end(JSON.stringify({ message: "Could not verify committed lead" }));
      return;
    }
    if (email.subject === "New buy enquiry — Synthetic notification failure") {
      response.writeHead(422, { "content-type": "application/json" });
      response.end(JSON.stringify({ message: "Synthetic provider detail", name: "validation_error" }));
      return;
    }
    const key = request.headers["idempotency-key"];
    const requests = attempts.get(id) ?? [];
    requests.push({ key, body });
    attempts.set(id, requests);
    const reply = (status, data, headers = {}) => {
      if (!response.destroyed) {
        response.writeHead(status, { "content-type": "application/json", ...headers }).end(JSON.stringify(data));
      }
    };
    const existing = key && accepted.get(key);
    if (existing) {
      if (existing.body !== body) reply(409, { name: "invalid_idempotent_request" });
      else reply(200, { id: existing.id });
      return;
    }
    const accept = () => {
      const messageId = `test-email-${capturedEmails.length}`;
      if (key) accepted.set(key, { body, id: messageId });
      return messageId;
    };
    const scenario = scenarios.get(id);
    if (scenario) {
      try {
        await scenario({ accept, reply, disconnect: () => response.destroy(), count: requests.length });
      } catch {
        reply(500, { name: "application_error" });
      }
    } else {
      reply(200, { id: accept() });
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(leadTestMailPort, leadTestDatabase.host, resolve);
  });
  return {
    server, scenarios,
    attempts: (id) => attempts.get(id) ?? [],
    accepted: (key) => accepted.get(key)?.id,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const migrationArgument = args[0] === "--upgrade-only" && args.length === 2 && /^[0-9]$/.test(args[1]);
  const performanceRun = args[0] === "--phase2e" && args.length === 1;
  const operationsOnly = args[0] === "--phase3d-only" && args.length === 1;
  const securityOnly = args[0] === "--phase3g-only" && args.length === 1;
  const reportsOnly = args[0] === "--phase3e-only" && args.length === 1;
  const compatibilityVersion = args[0] === "--phase2b-compatibility" ? 2 : args[0] === "--phase2c-compatibility" ? 3 : null;
  const version = migrationArgument ? Number(args[1]) + 1 : compatibilityVersion;
  const compatibilitySource = compatibilityVersion ? args[1] : undefined;
  if (args.length && !migrationArgument && !performanceRun && !operationsOnly && !reportsOnly && !securityOnly && (!compatibilitySource || args.length !== 2)) {
    throw new Error("Use --upgrade-only <0|1|2|3|4|5|6|7|8|9>, --phase2e, --phase3d-only, --phase3e-only, --phase3g-only, a compatibility flag with saved source, or no arguments");
  }
  for (const field of Object.keys(process.env)) {
    const key = field.toUpperCase();
    if (/^(DATABASE_URL(?:_.*)?|PG.*|RESEND_.*|ADMIN_.*|LEAD_NOTIFICATION_.*|LEAD_TEST_DB_PORT|TRINITY_LEAD_INTEGRATION_TEST|CRM_MFA_.*|SESSION_SECRET|IP_HASH_SECRET|CRON_SECRET|PLAYWRIGHT_TEST_BASE_URL|NEXT_PUBLIC_SITE_URL|SEED_DEMO_DATA)$/.test(key)) {
      throw new Error(`Start the lead test runner without ambient application settings: ${key}`);
    }
  }
  if (process.env.PLAYWRIGHT_BROWSERS_PATH !== undefined && process.env.PLAYWRIGHT_BROWSERS_PATH !== "0") {
    throw new Error("The lead test runner requires the workspace-local Chromium installation");
  }
  const env = { ...platformEnv(), ...leadTestEnvironment };
  assertLeadTestEnvironment(env);

  await assertPortFree(leadTestDatabase.port);
  await assertPortFree(leadTestMailPort);
  await assertPortFree(leadTestAppPort);

  if (process.env.DOCKER_HOST || process.env.DOCKER_CONTEXT) {
    throw new Error("Unset DOCKER_HOST and DOCKER_CONTEXT; remote Docker contexts are not allowed");
  }
  const dockerContext = JSON.parse(await output("docker", ["context", "inspect"]))[0];
  const dockerHost = dockerContext?.Endpoints?.docker?.Host;
  const approvedSockets = process.platform === "win32"
    ? ["npipe:////./pipe/docker_engine", "npipe:////./pipe/dockerDesktopLinuxEngine"]
    : ["unix:///var/run/docker.sock"];
  if (!approvedSockets.includes(dockerHost)) {
    throw new Error("Docker must use a local Docker Desktop/engine socket for this test");
  }
  const dockerEnv = { ...platformEnv(), COMPOSE_DISABLE_ENV_FILE: "1" };
  const compose = ["--host", dockerHost, "compose", "-f", composeFile, "-p", projectName];

  // Playwright resolves its browser cache when loaded.
  process.env.PLAYWRIGHT_BROWSERS_PATH = env.PLAYWRIGHT_BROWSERS_PATH;
  const { chromium } = await import("@playwright/test");
  if (!migrationArgument && !existsSync(chromium.executablePath())) {
    throw new Error(
      "Install Chromium with PLAYWRIGHT_BROWSERS_PATH=0 and the local Playwright CLI.",
    );
  }

  await run("docker", [...compose, "config", "--quiet"], { env: dockerEnv, cwd: workspace });
  const existing = await output("docker", [...compose, "ps", "--all", "-q"], dockerEnv);
  if (existing) {
    throw new Error(`Compose project ${projectName} already exists; refusing to alter it`);
  }

  let composeStarted = false;
  let appProcess;
  let mail;
  let database;
  try {
    await createIsolatedWorkspace(migrationArgument);
    console.log("Starting isolated PostgreSQL test database...");
    composeStarted = true;
    await run("docker", [...compose, "up", "-d", "--wait"], { env: dockerEnv, cwd: workspace });
    const binding = await output("docker", [...compose, "port", "postgres", "5432"], dockerEnv);
    if (binding !== `${leadTestDatabase.host}:${leadTestDatabase.port}`) {
      throw new Error("The disposable PostgreSQL container did not publish the approved loopback port");
    }
    database = new Pool(leadTestDatabase);
    const { rows: [identity] } = await database.query(
      "select current_database() as db, current_user as role, current_setting('server_version') as version",
    );
    if (identity.db !== leadTestDatabase.database || identity.role !== leadTestDatabase.user
      || !identity.version.startsWith("17.")) {
      throw new Error("PostgreSQL is not the expected disposable test database");
    }
    console.log(`Verified disposable PostgreSQL ${identity.version}`);

    const previous = version && await prepareLeadUpgrade(database, isolatedWorkspace, env, version);
    console.log("Applying migrations to the verified loopback test database...");
    const migrateArgs = ["node_modules/drizzle-kit/bin.cjs", "migrate", "--config=drizzle.config.ts"];
    const migrateCurrent = () => migrationArgument
      ? migrateFullLeadHistory(database, isolatedWorkspace)
      : run(process.execPath, migrateArgs, { env });
    await migrateCurrent();
    await verifyMigrationJournal(database, isolatedWorkspace, 11);
    if ((version < 8 || !version) && (await database.query("select 1 from crm_targets limit 1")).rowCount) {
      throw new Error("Migration must not seed targets");
    }
    if (previous) {
      if (version === 1) await verifyInitialUpgrade(database, previous);
      else if (version === 2) await verifyPhase2bUpgrade(database, previous);
      else if (version === 3) await verifyPhase2cUpgrade(database, previous);
      else if (version === 4) await verifyPhase3bUpgrade(database, previous);
      await verifyPipelineUpgrade(database, previous, version);
      if (version < 4 && (await database.query("select 1 from lead_notifications")).rowCount !== 0) {
        throw new Error("Historical leads must not enqueue notifications when migrated");
      }
      await migrateCurrent();
      await verifyMigrationJournal(database, isolatedWorkspace, 11);
      await verifyPipelineUpgrade(database, previous, version);
      if (version === 4) {
        await verifyPhase3bUpgrade(database, previous);
      }
      await verifyCrmConstraints(database, env);
    }
    if (migrationArgument) return;
    await prepareCrmFixtures(database, env);
    if (compatibilitySource) {
      const previousFiles = version === 3
        ? ["src/app/actions/enquiry.ts", "src/db/schema.ts", "src/db/lead-writes.ts", "src/lib/email.ts", "src/lib/env.ts"]
        : ["src/app/actions/enquiry.ts", "src/components/enquiry-form.tsx",
          "src/db/schema.ts", "src/db/lead-writes.ts", "src/lib/leads/state.ts", "src/lib/email.ts", "src/lib/env.ts"];
      for (const file of previousFiles) {
        await cp(join(compatibilitySource, file), join(isolatedWorkspace, file));
      }
      // The prior schema/email modules do not export the new processor dependencies.
      for (const file of ["src/app/api/cron/lead-notifications/route.ts", "src/db/notification-writes.ts",
        "src/lib/lead-notification-processor.ts", "src/lib/notification-provider.ts"]) {
        await rm(join(isolatedWorkspace, file));
      }
      console.log(`Loaded ${previousFiles.length} saved Phase 2${version === 3 ? "C" : "B"} source files into the isolated build`);
    }
    mail = await startMailCapture(database);
    console.log("Building the app with test-only environment values...");
    const next = "node_modules/next/dist/bin/next";
    const buildStarted = performance.now();
    await run(process.execPath, [next, "build"], { env });
    if (performanceRun) console.log(`Baseline build wall time: ${Math.round(performance.now() - buildStarted)} ms`);

    const startArgs = [next, "start", "--hostname", leadTestDatabase.host, "--port", String(leadTestAppPort)];
    const stopApp = async () => {
      if (!appProcess?.pid || appProcess.exitCode !== null || appProcess.signalCode !== null) return;
      const exited = once(appProcess, "exit");
      appProcess.kill();
      await exited;
    };
    const startApp = async ({ scheduler = "dedicated", provider = true } = {}) => {
      const appEnv = { ...env };
      if (!compatibilitySource && scheduler === "dedicated") {
        appEnv.LEAD_NOTIFICATION_CRON_SECRET = leadTestNotificationSecret;
      } else if (!compatibilitySource && scheduler === "cron") {
        appEnv.CRON_SECRET = leadTestCronSecret;
      }
      if (!provider) {
        delete appEnv.RESEND_API_KEY;
        appEnv.LEAD_NOTIFICATION_TEST_WITHOUT_PROVIDER = "1";
      }
      assertLeadTestEnvironment(appEnv);
      console.log(`$ ${JSON.stringify([process.execPath, ...startArgs])}`);
      const startupStarted = performance.now();
      appProcess = spawn(process.execPath, startArgs, {
        cwd: isolatedWorkspace, env: appEnv,
        stdio: "inherit",
        shell: false,
      });
      appProcess.once("exit", (code, signal) => console.log(`Next.js test server [exit ${signal ?? code}]`));
      await waitForHttp(`${leadTestAppUrl}/contact`, appProcess, "Next.js test app");
      if (performanceRun) console.log(`Baseline app spawn to contact readiness: ${Math.round(performance.now() - startupStarted)} ms`);
    };
    await startApp();
    if (performanceRun) await measureLeadBaseline(database, env);
    console.log("Running the contact-to-admin lead lifecycle...");
    const reportDir = join(workspace, ".next", "lead-test-reports", projectName);
    const operations = () => run(process.execPath, ["node_modules/playwright/cli.js", "test", "--config=playwright.leads.config.ts",
      "crm-operations.spec.ts", "--reporter=list,json", "--output", join(reportDir, "operations-artifacts")], {
      env: { ...env, PLAYWRIGHT_JSON_OUTPUT_FILE: join(reportDir, "operations.json") },
    });
    const reports = () => run(process.execPath, ["node_modules/playwright/cli.js", "test", "--config=playwright.leads.config.ts",
      "crm-reports.spec.ts", "--reporter=list,json", "--output", join(reportDir, "reports-artifacts")], {
      env: { ...env, PLAYWRIGHT_JSON_OUTPUT_FILE: join(reportDir, "reports.json") },
    });
    const security = () => run(process.execPath, ["node_modules/playwright/cli.js", "test", "--config=playwright.leads.config.ts",
      "crm-mfa.spec.ts", "--reporter=list,json", "--output", join(reportDir, "mfa-artifacts")], {
      env: { ...env, PLAYWRIGHT_JSON_OUTPUT_FILE: join(reportDir, "mfa.json") },
    });
    if (securityOnly) { await security(); return; }
    if (operationsOnly) {
      await operations();
      return;
    }
    if (reportsOnly) {
      await reports();
      return;
    }
    const failedSuites = [];
    const collectSuite = async (name, execute) => {
      try {
        await execute();
      } catch (error) {
        failedSuites.push(name);
        console.error(`${name}: ${error instanceof Error ? error.message : "failed"}`);
      }
    };
    const lifecycle = () => run(process.execPath, ["node_modules/playwright/cli.js", "test", "--config=playwright.leads.config.ts", "lead-cycle.spec.ts",
      "--reporter=list,json", "--output", join(reportDir, "artifacts"),
      ...(compatibilitySource ? ["--grep", "public enquiry, local email and authorized follow-up|existing lead management and export"] : []),
    ], {
      env: { ...env, PLAYWRIGHT_JSON_OUTPUT_FILE: join(reportDir, "report.json") },
    });
    if (compatibilitySource) await lifecycle();
    else await collectSuite("Lifecycle Chromium", lifecycle);
    if (previous) {
      const { rows } = await database.query(`
        select assigned_to, next_follow_up_at::text, submission_operation_id
        from enquiries where name = 'Synthetic prior lead A'
      `);
      if (rows.length !== 1 || rows[0].assigned_to !== "Synthetic prior owner"
        || rows[0].next_follow_up_at !== "2030-01-01 10:00:00+00"
        || rows[0].submission_operation_id !== (version === 2 ? null :
          previous.leads.find((lead) => lead.name === "Synthetic prior lead A").submission_operation_id)) {
        throw new Error("Previous application did not preserve the pre-migration CRM fixture");
      }
      const { rowCount } = await database.query(`
        select 1 from enquiries join audit_events on enquiry_id = enquiries.id
        where enquiries.name = 'Integration Test Lead' and action = 'enquiry.created'
          and (submission_operation_id is null) = $1
      `, [version === 2]);
      if (rowCount !== 1 || (await database.query("select 1 from lead_notifications")).rowCount !== 0) {
        throw new Error("Previous application did not write one expected lead and audit without outbox work");
      }
      console.log("Verified the previous application kept the upgraded fixture and wrote one lead with an audit and no outbox");
    } else {
      await collectSuite("Named access Chromium", () => run(process.execPath, ["node_modules/playwright/cli.js", "test", "--config=playwright.leads.config.ts",
        "crm-access.spec.ts", "--reporter=list,json", "--output", join(reportDir, "crm-artifacts")], {
        env: { ...env, PLAYWRIGHT_JSON_OUTPUT_FILE: join(reportDir, "crm.json") },
      }));
      await collectSuite("Pipeline Chromium", () => run(process.execPath, ["node_modules/playwright/cli.js", "test", "--config=playwright.leads.config.ts",
        "crm-pipeline.spec.ts", "--reporter=list,json", "--output", join(reportDir, "pipeline-artifacts")], {
        env: { ...env, PLAYWRIGHT_JSON_OUTPUT_FILE: join(reportDir, "pipeline.json") },
      }));
      await collectSuite("Operational sales Chromium", operations);
      await collectSuite("CRM reporting Chromium", reports);
      await collectSuite("MFA and recovery Chromium", security);
      await collectSuite("Meta Pixel Chromium", () => run(process.execPath, ["node_modules/playwright/cli.js", "test", "--config=playwright.leads.config.ts", "meta-pixel.spec.ts", "--reporter=list,json", "--output", join(reportDir, "pixel-artifacts")], { env: { ...env, PLAYWRIGHT_JSON_OUTPUT_FILE: join(reportDir, "pixel.json") } }));
      const configurationEnv = { ...env, LEAD_NOTIFICATION_TEST_WITHOUT_PROVIDER: "1" };
      delete configurationEnv.RESEND_API_KEY;
      await collectSuite("Processor and missing-provider checks", () => runNotificationChecks(database, mail, {
        startApp, stopApp,
        testMissingProvider: () => run(process.execPath, ["node_modules/playwright/cli.js", "test",
          "--config=playwright.leads.config.ts", "notification-configuration.spec.ts", "--reporter=list,json",
          "--output", join(reportDir, "configuration-artifacts")], {
          env: { ...configurationEnv, PLAYWRIGHT_JSON_OUTPUT_FILE: join(reportDir, "configuration.json") },
        }),
      }));
      if (failedSuites.length) throw new Error(`Acceptance failed in: ${failedSuites.join(", ")}`);
    }
  } finally {
    try {
      if (appProcess?.pid && appProcess.exitCode === null && appProcess.signalCode === null) {
        const exited = once(appProcess, "exit");
        appProcess.kill();
        await exited;
      }
      if (mail) {
        mail.server.closeAllConnections();
        await new Promise((resolveClose, rejectClose) =>
          mail.server.close((error) => (error ? rejectClose(error) : resolveClose())),
        );
      }
      if (database) await database.end();
      if (composeStarted) {
        await run("docker", [...compose, "down", "--volumes"], { env: dockerEnv, cwd: workspace });
      }
    } finally {
      if (isolatedWorkspace) {
        const temporary = resolve(isolatedWorkspace);
        if (dirname(temporary) !== resolve(tmpdir()) || !basename(temporary).startsWith(tempPrefix)) {
          throw new Error("Refusing to remove an unexpected integration-test workspace path");
        }
        await rm(temporary, { recursive: true, force: true });
      }
    }
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(
    message === "spawn docker ENOENT"
      ? "Docker CLI is unavailable. Install and start Docker Desktop; no migration or email was attempted."
      : message,
  );
  process.exitCode = 1;
});
