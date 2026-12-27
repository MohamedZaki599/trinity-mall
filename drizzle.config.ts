import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { defineConfig } from "drizzle-kit";
import { assertLeadTestEnvironment, isLeadTestMode, leadTestDatabase } from "./src/lib/lead-test-config.mjs";

if (!isLeadTestMode() && existsSync(".env.local")) {
  loadEnvFile(".env.local");
}

const integrationTest = isLeadTestMode();
if (integrationTest) assertLeadTestEnvironment();

// `generate` works offline; `migrate` needs a real URL and will fail to connect otherwise.
const url =
  process.env.DATABASE_URL_UNPOOLED ??
  process.env.DATABASE_URL ??
  "postgresql://placeholder:placeholder@localhost:5432/placeholder";

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: integrationTest ? { ...leadTestDatabase } : { url },
  strict: true,
  verbose: true,
});
