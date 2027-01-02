import { firstTouchCookieFromRequest, mergeFirstTouchAttribution } from "@/lib/leads/attribution-cookie";
import type { EnquiryValues } from "@/lib/validation/enquiry";

export type EnquirySubmission = EnquiryValues & {
  submissionOperationId: string;
  consentPolicyVersion: string;
  attribution: ReturnType<typeof mergeFirstTouchAttribution>;
};

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

export function buildEnquirySubmission(
  values: EnquiryValues,
  operationId: string,
  consentPolicyVersion: string,
  formData: FormData,
  cookieStoreValue: string | null | undefined,
  cookieHeader: string | null | undefined,
): EnquirySubmission {
  const firstTouchCookie = firstTouchCookieFromRequest(cookieStoreValue, cookieHeader);
  return {
    ...values,
    submissionOperationId: operationId,
    consentPolicyVersion,
    attribution: mergeFirstTouchAttribution({
      utmSource: field(formData, "utm_source"),
      utmMedium: field(formData, "utm_medium"),
      utmCampaign: field(formData, "utm_campaign"),
      utmContent: field(formData, "utm_content"),
      utmTerm: field(formData, "utm_term"),
      landingPage: field(formData, "landing_page"),
      referrer: field(formData, "referrer"),
      intent: values.category === "lease" ? "rent" : values.category,
      activity: values.business,
      sourcePage: field(formData, "source_page"),
      sourceSection: field(formData, "source_section"),
    }, firstTouchCookie),
  };
}
