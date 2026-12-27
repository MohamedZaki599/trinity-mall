import { createHash, timingSafeEqual } from "node:crypto";
import { processLeadNotifications } from "@/lib/lead-notification-processor";

export const maxDuration = 30;

const headers = { "cache-control": "private, no-store" };
const secretPattern = /^[a-zA-Z0-9_-]{32,256}$/;

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

export async function GET(request: Request) {
  const secrets = [process.env.CRON_SECRET, process.env.LEAD_NOTIFICATION_CRON_SECRET]
    .filter((secret): secret is string => secret !== undefined);
  if (!secrets.length || secrets.some((secret) => !secretPattern.test(secret))) {
    return new Response(null, { status: 503, headers });
  }
  const authorization = request.headers.get("authorization") ?? "";
  const authorizationDigest = digest(authorization);
  let authorized = false;
  for (const secret of secrets) {
    authorized = timingSafeEqual(authorizationDigest, digest(`Bearer ${secret}`)) || authorized;
  }
  if (!authorized) {
    return new Response(null, { status: 401, headers });
  }
  try {
    return Response.json({ processed: await processLeadNotifications() }, { headers });
  } catch {
    console.error("scheduled_lead_notification_processing_failed");
    return new Response(null, { status: 503, headers });
  }
}

export function HEAD() {
  return new Response(null, { status: 405, headers: { ...headers, allow: "GET" } });
}
