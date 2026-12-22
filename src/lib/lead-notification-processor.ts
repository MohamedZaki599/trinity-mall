import "server-only";
import { createHmac } from "node:crypto";
import {
  claimNotification, finishNotification, readNotificationLead, retryWindowSeconds,
  startNotificationDispatch, type NotificationClaim,
} from "@/db/notification-writes";
import { renderLeadEmailV1 } from "@/lib/email";
import { notificationEnv } from "@/lib/env";
import { sendNotification } from "@/lib/notification-provider";

const retryDelays = [60, 300, 900, 3_600, 21_600];
const maxAttempts = retryDelays.length + 1;
const maxBatch = 4;
const startBudgetMs = 20_000;

async function processClaim(claim: NotificationClaim) {
  if (claim.retry_expired) return finishNotification(claim, { code: "retry_window_expired" });
  if (claim.attempt_count >= maxAttempts) return finishNotification(claim, { code: "attempts_exhausted" });
  if (claim.type !== "lead.created" || claim.payload_version !== 1) {
    return finishNotification(claim, { code: "payload_version" });
  }

  const config = notificationEnv();
  if (!config) return finishNotification(claim, { code: "configuration_missing" });
  const lead = await readNotificationLead(claim.enquiry_id);
  if (!lead) return;
  const body = renderLeadEmailV1(lead, config.LEAD_NOTIFICATION_FROM, config.LEAD_NOTIFICATION_TO);
  // A credential change can move the request to a different idempotency scope.
  const digest = createHmac("sha256", config.RESEND_API_KEY).update(body).digest("hex");
  if (claim.request_digest !== null && claim.request_digest !== digest) {
    return finishNotification(claim, { code: "payload_changed" });
  }

  const dispatchStarted = performance.now();
  if (!(await startNotificationDispatch(claim, digest))) return;
  // A delayed database round trip must not consume the lease/window margin.
  const result = performance.now() - dispatchStarted <= 5_000
    ? await sendNotification(config, claim.provider_key, body)
    : { code: "dispatch_delayed" as const, retry: true };
  const delay = retryDelays[claim.attempt_count];
  const nextDelay = "retry" in result && result.retry && delay !== undefined
    ? Math.max(Math.round(delay * (0.9 + Math.random() * 0.2)),
      Math.min(result.retryAfterSeconds ?? 0, retryWindowSeconds))
    : null;
  return finishNotification(claim, result, nextDelay);
}

export async function processLeadNotifications(enquiryId?: string) {
  const deadline = performance.now() + startBudgetMs;
  const limit = enquiryId ? 1 : maxBatch;
  let processed = 0;
  for (let index = 0; index < limit && performance.now() < deadline; index += 1) {
    const claim = await claimNotification(enquiryId);
    if (!claim) break;
    if (await processClaim(claim)) processed += 1;
  }
  return processed;
}
