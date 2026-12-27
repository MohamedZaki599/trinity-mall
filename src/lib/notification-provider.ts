import "server-only";
import { notificationEnv } from "@/lib/env";

export const providerTimeoutMs = 5_000;
export type NotificationFailure = {
  code: "provider_network" | "provider_timeout" | "provider_rate_limit" | "provider_temporary"
    | "provider_request" | "provider_auth" | "provider_configuration" | "provider_quota"
    | "provider_response_unknown" | "provider_key_conflict" | "provider_key_in_progress"
    | "configuration_missing" | "payload_version" | "payload_changed" | "dispatch_delayed"
    | "attempts_exhausted" | "retry_window_expired";
  retry?: boolean;
  ambiguous?: boolean;
  retryAfterSeconds?: number;
};

type ProviderConfig = NonNullable<ReturnType<typeof notificationEnv>>;

export async function sendNotification(config: ProviderConfig, key: string, body: string): Promise<
  { id: string } | NotificationFailure
> {
  const signal = AbortSignal.timeout(providerTimeoutMs);
  try {
    const response = await fetch(new URL("/emails", config.RESEND_TEST_BASE_URL ?? "https://api.resend.com"), {
      method: "POST",
      redirect: "manual",
      cache: "no-store",
      signal,
      headers: {
        authorization: `Bearer ${config.RESEND_API_KEY}`,
        "content-type": "application/json",
        "idempotency-key": key,
      },
      body,
    });
    const retryAfter = response.headers.get("retry-after");
    const status = response.status;
    let payload: { id?: unknown; name?: unknown } | null = null;
    try {
      payload = await response.json();
    } catch (error) {
      if (signal.aborted) throw error;
    }
    const name = payload?.name;
    if (response.ok && typeof payload?.id === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(payload.id)) {
      return { id: payload.id };
    }
    if (status === 409 && name === "invalid_idempotent_request") {
      return { code: "provider_key_conflict", ambiguous: true };
    }
    if (status === 409 && name === "concurrent_idempotent_requests") {
      return { code: "provider_key_in_progress", retry: true, ambiguous: true };
    }
    if (status === 401 || status === 403) return { code: "provider_auth" };
    if (name === "invalid_from_address" || name === "invalid_to_address" || name === "domain_not_verified") {
      return { code: "provider_configuration" };
    }
    if (status === 429 && (name === "daily_quota_exceeded" || name === "monthly_quota_exceeded")) {
      return { code: "provider_quota" };
    }
    if (status === 429 || status === 408 || status >= 500) {
      return {
        code: status === 429 ? "provider_rate_limit" : status === 408 ? "provider_timeout" : "provider_temporary",
        retry: true,
        ambiguous: status !== 429,
        retryAfterSeconds: retryAfter && /^\d+$/.test(retryAfter) ? Number(retryAfter) : undefined,
      };
    }
    if (status >= 400 && status < 500 && status !== 409) return { code: "provider_request" };
    return { code: "provider_response_unknown", retry: true, ambiguous: true };
  } catch {
    return { code: signal.aborted ? "provider_timeout" : "provider_network", retry: true, ambiguous: true };
  }
}
