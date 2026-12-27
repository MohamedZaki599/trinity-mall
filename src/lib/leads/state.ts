import type { EnquiryField } from "@/lib/validation/enquiry";

export type EnquiryState =
  | { status: "idle" }
  | { status: "success"; trackLead?: boolean }
  | { status: "error"; fields: Partial<Record<EnquiryField, string>>; form?: string };

export const initialEnquiryState: EnquiryState = { status: "idle" };

export function isEnquiryOperationId(value: string): boolean {
  return value.length === 36 && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
