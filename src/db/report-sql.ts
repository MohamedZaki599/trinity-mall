import "server-only";
import { sql, type SQL } from "drizzle-orm";

export function successfulContact(outcome: SQL) {
  return sql`${outcome} in ('connected','interested','not_interested')`;
}
