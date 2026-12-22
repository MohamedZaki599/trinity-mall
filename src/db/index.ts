import "server-only";
import { Pool } from "pg";
import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-http";
import { drizzle as drizzlePostgres } from "drizzle-orm/node-postgres";
import { env } from "@/lib/env";
import { isLeadTestMode, leadTestDatabase } from "@/lib/lead-test-config.mjs";
import * as schema from "./schema";

function createNeonClient(databaseUrl: string) {
  return drizzleNeon(neon(databaseUrl), { schema });
}

type AppDatabase = Pick<
  ReturnType<typeof createNeonClient>,
  "select" | "insert" | "update" | "delete" | "execute"
>;

function createClient(): AppDatabase {
  const { DATABASE_URL } = env();
  if (isLeadTestMode()) {
    // Both Drizzle adapters expose the same query API but use incompatible result HKT types.
    return drizzlePostgres(new Pool(leadTestDatabase), {
      schema,
    }) as unknown as AppDatabase;
  }
  return createNeonClient(DATABASE_URL);
}

let cached: AppDatabase | null = null;

// Initialised on first query so builds do not require database secrets.
export function getDb() {
  if (!cached) cached = createClient();
  return cached;
}
