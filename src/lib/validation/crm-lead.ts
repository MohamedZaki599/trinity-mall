import { z } from "zod";
import { normalizeEgyptianPhone } from "@/lib/validation/enquiry";
import { sources, timeframes, unitTypes, isKey } from "@/lib/leads/pipeline";

const optional = (limit: number) => z.string().trim().max(limit).transform((value) => value || null);
const phone = z.string().max(40).transform((value) => normalizeEgyptianPhone(
  value.replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 1776)),
)).pipe(z.string());

export const crmPhone = phone;
const customer = z.object({
  name: z.string().trim().min(2).max(120),
  phone,
  email: z.email().max(254).or(z.literal("")).transform((value) => value || null),
  unitType: z.string().refine((value) => isKey(unitTypes, value) || value === ""),
  area: z.string().regex(/^(?:[1-9][0-9]{0,4})?$/).transform((value) => value ? Number(value) : null),
  budget: z.string().regex(/^(?:[0-9]{1,12}(?:\.[0-9]{1,2})?)?$/)
    .refine((value) => !value || Number(value) > 0).transform((value) => value || null),
  timeframe: z.string().refine((value) => isKey(timeframes, value) || value === ""),
  message: optional(2000),
});

export function parseCustomer(form: FormData) {
  const values = Object.fromEntries(Object.keys(customer.shape).map((key) => [key, form.get(key)]));
  return customer.safeParse(values);
}

export type CustomerInput = z.output<typeof customer>;

export const manualMetadata = z.object({
  operation: z.uuidv4(),
  source: z.string().refine((value) => isKey(sources, value)),
  assignee: z.uuid().or(z.literal("")).nullable(),
  locale: z.enum(["ar", "en"]),
});

export const revision = z.string().regex(/^[0-9]{1,10}$/).transform(Number).pipe(z.number().max(2147483647));
export const reasonText = z.string().trim().max(300);
