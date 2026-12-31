"use server";

import { cookies, headers } from "next/headers";
import { after } from "next/server";
import { compareLeadSubmission, createLead } from "@/db/lead-writes";
import { POLICY_VERSION } from "@/content/policy";
import { processLeadNotifications } from "@/lib/lead-notification-processor";
import { requestIpHash } from "@/lib/ip";
import { isEnquiryOperationId, type EnquiryState } from "@/lib/leads/state";
import { isRateLimited } from "@/lib/rate-limit";
import { parseEnquiryInput } from "@/lib/validation/enquiry";
import { FIRST_TOUCH_COOKIE_NAME, mergeFirstTouchAttribution } from "@/lib/leads/attribution-cookie";

const TEN_MINUTES = 10 * 60 * 1000;
const ONE_HOUR = 60 * 60 * 1000;
const ONE_DAY = 24 * ONE_HOUR;

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

async function recoverCommittedSubmission(submission: Parameters<typeof compareLeadSubmission>[0]): Promise<EnquiryState | null> {
  try {
    const result = await compareLeadSubmission(submission);
    if (result === "replay") return { status: "success" };
    if (result === "conflict") return { status: "error", fields: {}, form: "OPERATION_CONFLICT" };
  } catch {
    // Keep the original error when the recovery read cannot establish a result.
  }
  return null;
}

export async function submitEnquiry(
  _previous: EnquiryState,
  formData: FormData,
): Promise<EnquiryState> {
  // Bots fill hidden fields; drop silently so they do not learn the rule.
  if (field(formData, "company_website")) return { status: "success" };

  const renderedAt = Number(field(formData, "rendered_at"));
  if (Number.isFinite(renderedAt) && renderedAt > 0) {
    const age = Date.now() - renderedAt;
    if (age < 2000 || age > 2 * ONE_HOUR) {
      return { status: "error", fields: {}, form: "SPAM_REJECTED" };
    }
  }

  const parsed = parseEnquiryInput({
    name: field(formData, "name"),
    phone: field(formData, "phone"),
    email: field(formData, "email"),
    category: field(formData, "category"),
    business: field(formData, "business"),
    area: field(formData, "area"),
    message: field(formData, "message"),
    locale: field(formData, "locale"),
    consent: field(formData, "consent"),
  });

  if (!parsed.ok) return { status: "error", fields: parsed.fields };

  const operationId = field(formData, "operation_id");
  if (!isEnquiryOperationId(operationId) || formData.getAll("operation_id").length !== 1) {
    return { status: "error", fields: {}, form: "INVALID_OPERATION" };
  }

  const firstTouchCookie = (await cookies()).get(FIRST_TOUCH_COOKIE_NAME)?.value;
  const submission = {
    ...parsed.value,
    submissionOperationId: operationId,
    consentPolicyVersion: POLICY_VERSION,
    attribution: mergeFirstTouchAttribution({
      utmSource: field(formData, "utm_source"),
      utmMedium: field(formData, "utm_medium"),
      utmCampaign: field(formData, "utm_campaign"),
      utmContent: field(formData, "utm_content"),
      utmTerm: field(formData, "utm_term"),
      landingPage: field(formData, "landing_page"),
      referrer: field(formData, "referrer"),
      intent: parsed.value.category === "lease" ? "rent" : parsed.value.category,
      activity: parsed.value.business,
      sourcePage: field(formData, "source_page"),
      sourceSection: field(formData, "source_section"),
    }, firstTouchCookie),
  };
  const createdAt = new Date();
  let id: string;
  try {
    const requestHeaders = await headers();
    const ipHash = await requestIpHash();
    const limited = await isRateLimited([
      { key: `enquiry:ip:${ipHash}`, limit: 5, windowMs: TEN_MINUTES },
      { key: `enquiry:ipday:${ipHash}`, limit: 30, windowMs: ONE_DAY },
      { key: `enquiry:phone:${parsed.value.phoneE164}`, limit: 3, windowMs: ONE_HOUR },
    ]);

    const created = limited ? null : await createLead({
      ...submission,
      consentAt: createdAt,
      ipHash,
      userAgent: requestHeaders.get("user-agent")?.slice(0, 300) ?? null,
    });
    if (!created) {
      const result = await compareLeadSubmission(submission);
      if (result === "replay") return { status: "success" };
      if (result === "conflict") return { status: "error", fields: {}, form: "OPERATION_CONFLICT" };
      if (limited) return { status: "error", fields: {}, form: "RATE_LIMITED" };
      throw new Error("Enquiry creation returned neither a notification event nor an existing operation");
    }
    id = created;
  } catch {
    const recovered = await recoverCommittedSubmission(submission);
    if (recovered) return recovered;
    console.error("enquiry_submission_failed");
    return { status: "error", fields: {}, form: "SERVER_ERROR" };
  }

  after(async () => {
    try {
      await processLeadNotifications(id);
    } catch {
      console.error("enquiry_notification_processing_failed");
    }
  });
  return { status: "success", trackLead: true };
}
