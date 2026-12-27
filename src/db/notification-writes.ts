import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { enquiries, leadNotifications, type NotificationStatus } from "@/db/schema";
import type { NotificationFailure } from "@/lib/notification-provider";

export const retryWindowSeconds = 23 * 60 * 60;
const retryWindow = sql`(${retryWindowSeconds}::integer * interval '1 second')`;

export type NotificationClaim = {
  id: string;
  enquiry_id: string;
  type: string;
  payload_version: number;
  attempt_count: number;
  lease_owner: string;
  provider_key: string;
  request_digest: string | null;
  retry_expired: boolean;
};

export async function claimNotification(enquiryId?: string) {
  const lead = enquiryId ? sql`and enquiry_id = ${enquiryId}::uuid` : sql.empty();
  const { rows: [claim] } = await getDb().execute<NotificationClaim>(sql`
    with eligible as (
      select id from ${leadNotifications}
      where ((status in ('pending', 'retrying') and next_attempt_at <= now())
        or (status = 'processing' and lease_until <= now()))
        ${lead}
      order by case when status = 'processing' then lease_until else next_attempt_at end, id
      limit 1 for update skip locked
    )
    update ${leadNotifications} as event
    set status = 'processing', lease_owner = gen_random_uuid(), lease_until = now() + interval '90 seconds',
        may_have_accepted = event.may_have_accepted or event.dispatch_started,
        dispatch_started = false, updated_at = now()
    from eligible where event.id = eligible.id
    returning event.id, event.enquiry_id, event.type, event.payload_version, event.attempt_count,
      event.lease_owner, event.provider_key, event.request_digest,
      coalesce(event.first_attempt_at + ${retryWindow} <= now() + interval '15 seconds', false) as retry_expired
  `);
  return claim;
}

export async function readNotificationLead(id: string) {
  type Record = Pick<typeof enquiries.$inferSelect,
    "id" | "name" | "phoneE164" | "email" | "category" | "business" | "areaSqm" | "message" | "locale">;
  const { rows: [lead] } = await getDb().execute<Record & { receivedAt: string }>(sql`
    select original.id, original.name, original.phone_e164 as "phoneE164", original.email,
      original.category, original.business, original.area_sqm as "areaSqm", original.message,
      original.locale, original.consent_at::text as "receivedAt"
    from enquiries as lead
    cross join lateral jsonb_populate_record(lead, coalesce(lead.public_original, '{}'::jsonb)) as original
    where lead.id = ${id}::uuid and lead.consent_at is not null
  `);
  return lead ? { ...lead, createdAt: new Date(lead.receivedAt) } : undefined;
}

function ownsLease(claim: NotificationClaim) {
  return sql`id = ${claim.id}::uuid and lease_owner = ${claim.lease_owner}::uuid
    and status = 'processing' and lease_until > clock_timestamp()`;
}

export async function startNotificationDispatch(claim: NotificationClaim, digest: string) {
  const { rows } = await getDb().execute(sql`
    update ${leadNotifications}
    set dispatch_started = true, attempt_count = attempt_count + 1,
        first_attempt_at = coalesce(first_attempt_at, now()), request_digest = ${digest}, updated_at = now()
    where ${ownsLease(claim)} and not dispatch_started
      and (request_digest is null or request_digest = ${digest})
      and lease_until > clock_timestamp() + interval '15 seconds'
      and (first_attempt_at is null or first_attempt_at + ${retryWindow} > clock_timestamp() + interval '15 seconds')
    returning id
  `);
  return rows.length === 1;
}

export async function finishNotification(
  claim: NotificationClaim,
  result: { id: string } | NotificationFailure,
  retryDelaySeconds: number | null = null,
) {
  const providerId = "id" in result ? result.id : null;
  const code = "code" in result ? result.code : null;
  const ambiguous = "ambiguous" in result && result.ambiguous === true;
  const retryAt = sql`now() + (${retryDelaySeconds}::integer * interval '1 second')`;
  const { rows: [outcome] } = await getDb().execute<{ status: NotificationStatus }>(sql`
    with finished as (
      update ${leadNotifications}
      set status = case
          when ${providerId}::text is not null then 'sent'
          when ${retryAt} < first_attempt_at + ${retryWindow} - interval '15 seconds' then 'retrying'
          when may_have_accepted or ${ambiguous} then 'uncertain'
          else 'failed'
        end,
        next_attempt_at = coalesce(${retryAt}, next_attempt_at),
        provider_message_id = ${providerId}, error_code = ${code},
        accepted_at = case when ${providerId}::text is not null then now() end,
        may_have_accepted = ${providerId}::text is null and (may_have_accepted or ${ambiguous}),
        lease_owner = null, lease_until = null, dispatch_started = false, updated_at = now()
      where ${ownsLease(claim)}
      returning enquiry_id, status, accepted_at
    )
    update ${enquiries}
    set email_sent_at = finished.accepted_at,
        email_error = case when finished.status in ('failed', 'uncertain') then 'Lead notification failed' end
    from finished where ${enquiries}.id = finished.enquiry_id
    returning finished.status
  `);
  return outcome?.status;
}
