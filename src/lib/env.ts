import "server-only";
import { z } from "zod";
import { assertLeadTestEnvironment, isLeadTestMode } from "./lead-test-config.mjs";

const serverSchema = z.object({
  DATABASE_URL: z.url(),
  DATABASE_URL_UNPOOLED: z.url().optional(),
  IP_HASH_SECRET: z.string().min(16),
  RESEND_TEST_BASE_URL: z.url().optional(),
  RESEND_API_KEY: z.string().optional(),
  CRON_SECRET: z.string().min(16).optional(),
  SEED_DEMO_DATA: z.enum(["true", "false"]).optional(),
});

const notificationSchema = z.object({
  RESEND_API_KEY: z.string().min(10).regex(/^[^\s]+$/),
  LEAD_NOTIFICATION_TO: z.email(),
  LEAD_NOTIFICATION_FROM: z.string().min(3).regex(/^[^\r\n]+$/),
});

export function notificationEnv() {
  const { RESEND_TEST_BASE_URL } = env();
  const result = notificationSchema.safeParse(process.env);
  return result.success ? { ...result.data, RESEND_TEST_BASE_URL } : null;
}

export type ServerEnv = z.infer<typeof serverSchema>;

let cached: ServerEnv | null = null;

// Validated lazily so `next build` works without production secrets present.
export function env(): ServerEnv {
  if (cached) return cached;
  if (isLeadTestMode()) assertLeadTestEnvironment();

  const parsed = serverSchema.safeParse(process.env);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Invalid or missing environment variables: ${fields}`);
  }

  cached = parsed.data;
  return cached;
}

export const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
