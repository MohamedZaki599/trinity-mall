import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import type { PipelineStage, Timeframe, UnitType } from "@/lib/leads/pipeline";
import type { LeadAttribution } from "@/lib/leads/attribution";

export const enquiryCategories = ["buy", "lease", "corporate", "general"] as const;
export const enquiryStatuses = [
  "new",
  "contacted",
  "visit_scheduled",
  "negotiation",
  "closed",
] as const;
export const enquiryLocales = ["ar", "en"] as const;

export type EnquiryCategory = (typeof enquiryCategories)[number];
export type EnquiryStatus = (typeof enquiryStatuses)[number];
export type EnquiryLocale = (typeof enquiryLocales)[number];

export const crmRoles = ["owner", "manager", "representative"] as const;
export type CrmRole = (typeof crmRoles)[number];

export const crmUsers = pgTable("crm_users", {
  id: uuid("id").primaryKey().defaultRandom(),
  login: text("login").notNull().unique(),
  displayName: text("display_name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: text("role").$type<CrmRole>().notNull(),
  active: boolean("active").notNull().default(true),
  mfaSecret: text("mfa_secret"),
  mfaRequired: boolean("mfa_required").notNull().default(false),
  mfaLastStep: integer("mfa_last_step").notNull().default(-1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check("crm_users_role_check", sql`${table.role} in ('owner', 'manager', 'representative')`),
  check("crm_users_login_check", sql`length(${table.login}) between 3 and 254 and ${table.login} ~ '^[a-z0-9._%+@-]+$'`),
  check("crm_users_name_check", sql`length(btrim(${table.displayName})) between 1 and 120`),
  check("crm_users_password_check", sql`${table.passwordHash} like '$argon2id$%'`),
]);

export const crmSessions = pgTable("crm_sessions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id").notNull().references(() => crmUsers.id, { onDelete: "restrict" }),
  issuedAt: timestamp("issued_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  scope: text("scope").notNull().default("full"),
  mfaVerified: boolean("mfa_verified").notNull().default(false),
  pendingSecret: text("pending_secret"),
}, (table) => [
  check("crm_sessions_scope_check", sql`${table.scope} in ('full', 'mfa')`),
  check("crm_sessions_preauth_lifetime", sql`${table.scope} <> 'mfa' or ${table.expiresAt} <= ${table.issuedAt} + interval '10 minutes'`),
  check("crm_sessions_token_check", sql`${table.tokenHash} ~ '^[a-f0-9]{64}$'`),
  check("crm_sessions_lifetime_check", sql`${table.expiresAt} > ${table.issuedAt} and ${table.expiresAt} <= ${table.issuedAt} + interval '8 hours'`),
  index("crm_sessions_user_idx").on(table.userId),
  index("crm_sessions_expiry_idx").on(table.expiresAt),
]);

export const crmRecoveryCodes = pgTable("crm_recovery_codes", {
  userId: uuid("user_id").notNull().references(() => crmUsers.id, { onDelete: "restrict" }),
  codeHash: text("code_hash").notNull(),
}, (table) => [primaryKey({ columns: [table.userId, table.codeHash] })]);

export const crmTargets = pgTable("crm_targets", {
  id: uuid("id").primaryKey(),
  userId: uuid("user_id").references(() => crmUsers.id, { onDelete: "restrict" }),
  metric: text("metric").notNull(),
  goal: integer("goal").notNull(),
  cadence: text("cadence").default("monthly").notNull(),
  direction: text("direction").default("minimum").notNull(),
  startsOn: date("starts_on").notNull(),
  endsOn: date("ends_on").notNull(),
  active: boolean("active").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check("crm_targets_metric_check", sql`${t.metric} in ('calls','contacts','tasks_completed','viewings_completed',
    'first_attempt_minutes','first_contact_minutes','on_time_tasks','viewing_attendance','no_future_followup')`),
  check("crm_targets_goal_check", sql`${t.goal} between 0 and case when ${t.metric} in ('on_time_tasks','viewing_attendance')
    then 100 else 1000000 end`),
  check("crm_targets_cadence_check", sql`${t.cadence} in ('daily','weekly','monthly')`),
  check("crm_targets_direction_check", sql`${t.direction} in ('minimum','maximum')`),
  check("crm_targets_period_check", sql`${t.endsOn} - ${t.startsOn} between 0 and 365`),
  index("crm_targets_active_period").on(t.userId, t.startsOn, t.endsOn).where(sql`${t.active}`),
]);

export const enquiries = pgTable(
  "enquiries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    submissionOperationId: uuid("submission_operation_id").unique("enquiries_submission_operation_id_unique"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    name: text("name").notNull(),
    phoneE164: text("phone_e164").notNull(),
    email: text("email"),
    category: text("category").$type<EnquiryCategory>().notNull(),
    business: text("business"),
    areaSqm: integer("area_sqm"),
    message: text("message"),
    locale: text("locale").$type<EnquiryLocale>().notNull().default("ar"),
    source: text("source").notNull().default("website"),
    status: text("status").$type<EnquiryStatus>().notNull().default("new"),
    salesStage: text("sales_stage").$type<Exclude<PipelineStage, "review">>(),
    unitType: text("unit_type").$type<UnitType>(),
    budgetEgp: numeric("budget_egp", { precision: 14, scale: 2 }),
    purchaseTimeframe: text("purchase_timeframe").$type<Timeframe>(),
    manualOperationId: uuid("manual_operation_id"),
    manualCreatedBy: uuid("manual_created_by").references(() => crmUsers.id, { onDelete: "restrict" }),
    crmVersion: integer("crm_version").notNull().default(0),
    crmUpdatedAt: timestamp("crm_updated_at", { withTimezone: true }),
    publicOriginal: jsonb("public_original"),
    attribution: jsonb("attribution").$type<LeadAttribution>(),
    assignedTo: text("assigned_to"),
    assignedUserId: uuid("assigned_user_id").references(() => crmUsers.id, { onDelete: "restrict" }),
    nextFollowUpAt: timestamp("next_follow_up_at", { withTimezone: true }),
    workArchivedAt: timestamp("work_archived_at", { withTimezone: true }),
    workAssignmentChangedAt: timestamp("work_assignment_changed_at", { withTimezone: true }),
    isDemo: boolean("is_demo").notNull().default(false),
    consentAt: timestamp("consent_at", { withTimezone: true }),
    consentPolicyVersion: text("consent_policy_version"),
    ipHash: text("ip_hash"),
    userAgent: text("user_agent"),
    emailSentAt: timestamp("email_sent_at", { withTimezone: true }),
    emailError: text("email_error"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    index("enquiries_created_at_idx").on(table.createdAt.desc()),
    index("enquiries_status_created_at_idx").on(table.status, table.createdAt.desc()),
    index("enquiries_phone_idx").on(table.phoneE164),
    index("enquiries_ip_created_at_idx").on(table.ipHash, table.createdAt),
    index("enquiries_active_assignee_idx").on(table.assignedUserId, table.createdAt.desc(), table.id.desc())
      .where(sql`${table.deletedAt} is null`),
    unique("enquiries_manual_operation_unique").on(table.manualCreatedBy, table.manualOperationId),
    index("enquiries_archive_order_idx").on(table.createdAt.desc(), table.id.desc())
      .where(sql`${table.deletedAt} is not null`),
    check("enquiries_sales_stage_check", sql`${table.salesStage} in ('new','contacted','qualified','viewing_scheduled','viewing_completed','negotiation','nurturing','lost')`),
    check("enquiries_unit_type_check", sql`${table.unitType} in ('commercial','administrative')`),
    check("enquiries_budget_check", sql`${table.budgetEgp} > 0 and ${table.budgetEgp} <= 999999999999.99`),
    check("enquiries_timeframe_check", sql`${table.purchaseTimeframe} in ('within_3_months','within_6_months','later','undecided')`),
    check("enquiries_crm_version_check", sql`${table.crmVersion} >= 0`),
    check("enquiries_provenance_check", sql`(
      (${table.manualCreatedBy} is null and ${table.manualOperationId} is null
        and ${table.consentAt} is not null and ${table.consentPolicyVersion} is not null)
      or (${table.manualCreatedBy} is not null and ${table.manualOperationId} is not null
        and ${table.consentAt} is null and ${table.consentPolicyVersion} is null
        and ${table.submissionOperationId} is null and ${table.unitType} is not null
        and ${table.source} in ('website','telephone','whatsapp','direct_visit','advertising','referral','other'))
    )`),
    check(
      "enquiries_category_check",
      sql`${table.category} in ('buy', 'lease', 'corporate', 'general')`,
    ),
    check(
      "enquiries_status_check",
      sql`${table.status} in ('new', 'contacted', 'visit_scheduled', 'negotiation', 'closed')`,
    ),
    check("enquiries_locale_check", sql`${table.locale} in ('ar', 'en')`),
    check("enquiries_phone_check", sql`${table.phoneE164} ~ '^\\+201[0125][0-9]{8}$'`),
    check(
      "enquiries_area_check",
      sql`${table.areaSqm} is null or (${table.areaSqm} > 0 and ${table.areaSqm} < 100000)`,
    ),
  ],
);

export const auditEvents = pgTable(
  "audit_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    enquiryId: uuid("enquiry_id").references(() => enquiries.id, { onDelete: "set null" }),
    actor: text("actor").notNull(),
    actorUserId: uuid("actor_user_id").references(() => crmUsers.id, { onDelete: "restrict" }),
    targetUserId: uuid("target_user_id").references(() => crmUsers.id, { onDelete: "restrict" }),
    action: text("action").notNull(),
    fromStatus: text("from_status"),
    toStatus: text("to_status"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("audit_events_enquiry_created_idx").on(table.enquiryId, table.createdAt)],
);

export const leadActivities = pgTable("lead_activities", {
  id: uuid("id").primaryKey().defaultRandom(),
  enquiryId: uuid("enquiry_id").notNull().references(() => enquiries.id, { onDelete: "cascade" }),
  actorId: uuid("actor_id").notNull().references(() => crmUsers.id),
  operation: uuid("operation").notNull(),
  kind: text("kind").notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
  recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
  direction: text("direction"),
  outcome: text("outcome"),
  durationSeconds: integer("duration_seconds"),
  summary: text("summary").notNull(),
  revision: integer("revision").notNull().default(0),
}, (t) => [
  unique("lead_activities_actor_operation").on(t.actorId, t.operation),
  index("lead_activities_timeline").on(t.enquiryId, t.occurredAt, t.id),
  check("lead_activities_shape", sql`
    ${t.kind} in ('call','whatsapp','email','walk_in','meeting','note')
    and ${t.revision} >= 0 and length(${t.summary}) <= 1000
    and (${t.durationSeconds} is null or (${t.kind} = 'call' and ${t.durationSeconds} between 1 and 86400))
    and case when ${t.kind} = 'note' then
      ${t.direction} is null and ${t.outcome} is null and length(btrim(${t.summary})) > 0
    else coalesce(${t.direction} in ('incoming','outgoing') and (
      (${t.kind} = 'call' and ${t.outcome} in ('connected','no_answer','unavailable','busy','invalid_number','callback','interested','not_interested'))
      or (${t.kind} <> 'call' and ${t.outcome} in ('connected','attempted','callback','interested','not_interested'))
    ), false) end`),
]);

export const activityCorrections = pgTable("activity_corrections", {
  id: uuid("id").primaryKey().defaultRandom(),
  activityId: uuid("activity_id").notNull().references(() => leadActivities.id, { onDelete: "cascade" }),
  actorId: uuid("actor_id").notNull().references(() => crmUsers.id),
  operation: uuid("operation").notNull(),
  revision: integer("revision").notNull(),
  reason: text("reason").notNull(),
  summary: text("summary").notNull(),
  recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("activity_corrections_actor_operation").on(t.actorId, t.operation),
  unique("activity_corrections_activity_revision").on(t.activityId, t.revision),
  check("activity_corrections_content", sql`${t.revision} > 0 and
    length(btrim(${t.reason})) between 1 and 300 and length(btrim(${t.summary})) between 1 and 1000`),
]);

export const leadWork = pgTable("lead_work", {
  id: uuid("id").primaryKey().defaultRandom(),
  enquiryId: uuid("enquiry_id").notNull().references(() => enquiries.id, { onDelete: "cascade" }),
  creatorId: uuid("creator_id").notNull().references(() => crmUsers.id),
  assigneeId: uuid("assignee_id").references(() => crmUsers.id),
  operation: uuid("operation").notNull(),
  kind: text("kind").notNull(),
  taskType: text("task_type"),
  title: text("title").notNull(),
  description: text("description").notNull(),
  priority: text("priority"),
  state: text("state").notNull(),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }),
  revision: integer("revision").notNull().default(0),
  scheduleRevision: integer("schedule_revision").notNull().default(0),
  activatedAt: timestamp("activated_at", { withTimezone: true }).notNull().defaultNow(),
  responsibilityAt: timestamp("responsibility_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("lead_work_actor_operation").on(t.creatorId, t.operation),
  index("lead_work_lead_schedule").on(t.enquiryId, t.startsAt, t.id),
  index("lead_work_assignee_schedule").on(t.assigneeId, t.startsAt, t.id),
  index("lead_work_kind_schedule").on(t.kind, t.startsAt, t.id),
  index("lead_work_open_schedule").on(t.assigneeId, t.startsAt, t.id)
    .where(sql`${t.state} in ('pending','in_progress','scheduled','confirmed')`),
  check("lead_work_shape", sql`
    length(btrim(${t.title})) between 1 and 120 and length(${t.description}) <= 1000
    and ${t.revision} >= ${t.scheduleRevision} and ${t.scheduleRevision} >= 0
    and case ${t.kind}
      when 'task' then coalesce(${t.taskType} in ('call','whatsapp','email','meeting','other')
        and ${t.priority} in ('urgent','high','normal','low') and ${t.endsAt} is null
        and ${t.state} in ('pending','in_progress','completed','cancelled'), false)
      when 'viewing' then ${t.taskType} is null and ${t.priority} is null and ${t.endsAt} is not null
        and ${t.endsAt} > ${t.startsAt} and ${t.state} in ('scheduled','confirmed','completed','no_show','cancelled')
      else false end`),
]);

export const workHistory = pgTable("work_history", {
  id: uuid("id").primaryKey().defaultRandom(),
  workId: uuid("work_id").notNull().references(() => leadWork.id, { onDelete: "cascade" }),
  actorId: uuid("actor_id").notNull().references(() => crmUsers.id),
  revision: integer("revision").notNull(),
  event: text("event").notNull(),
  previousState: text("previous_state"),
  state: text("state").notNull(),
  previousStartsAt: timestamp("previous_starts_at", { withTimezone: true }),
  previousEndsAt: timestamp("previous_ends_at", { withTimezone: true }),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }),
  previousAssigneeId: uuid("previous_assignee_id").references(() => crmUsers.id),
  assigneeId: uuid("assignee_id").references(() => crmUsers.id),
  reason: text("reason"),
  outcome: text("outcome"),
  feedback: text("feedback"),
  nextAction: text("next_action"),
  recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("work_history_work_revision").on(t.workId, t.revision),
  check("work_history_shape", sql`
    ${t.revision} >= 0 and ${t.event} in ('created','started','confirmed','completed','no_show','cancelled','rescheduled','reassigned')
    and (${t.event} not in ('cancelled','rescheduled','reassigned') or
         coalesce(length(btrim(${t.reason})) between 1 and 300, false))
    and (${t.outcome} is null or length(btrim(${t.outcome})) between 1 and 300)
    and (${t.feedback} is null or length(${t.feedback}) <= 1000)
    and (${t.nextAction} is null or length(${t.nextAction}) <= 300)`),
]);

export const reminderAcknowledgements = pgTable("reminder_acknowledgements", {
  workId: uuid("work_id").notNull().references(() => leadWork.id, { onDelete: "cascade" }),
  recipientId: uuid("recipient_id").notNull().references(() => crmUsers.id),
  scheduleRevision: integer("schedule_revision").notNull(),
  threshold: text("threshold").notNull(),
  recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.workId, t.recipientId, t.scheduleRevision, t.threshold] }),
  check("reminder_acknowledgements_threshold", sql`${t.scheduleRevision} >= 0 and
    ${t.threshold} in ('day','hour','overdue')`),
]);

export const rateLimitBuckets = pgTable(
  "rate_limit_buckets",
  {
    bucketKey: text("bucket_key").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.bucketKey, table.windowStart] })],
);

export const notificationStatuses = ["pending", "processing", "retrying", "sent", "failed", "uncertain"] as const;
export type NotificationStatus = (typeof notificationStatuses)[number];

export const leadNotifications = pgTable(
  "lead_notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    enquiryId: uuid("enquiry_id").notNull().references(() => enquiries.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    payloadVersion: integer("payload_version").notNull().default(1),
    status: text("status").$type<NotificationStatus>().notNull().default("pending"),
    attemptCount: integer("attempt_count").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
    leaseOwner: uuid("lease_owner"),
    leaseUntil: timestamp("lease_until", { withTimezone: true }),
    dispatchStarted: boolean("dispatch_started").notNull().default(false),
    firstAttemptAt: timestamp("first_attempt_at", { withTimezone: true }),
    mayHaveAccepted: boolean("may_have_accepted").notNull().default(false),
    providerKey: text("provider_key").notNull().unique(),
    requestDigest: text("request_digest"),
    providerMessageId: text("provider_message_id"),
    errorCode: text("error_code"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  },
  (table) => [
    unique("lead_notifications_enquiry_type_unique").on(table.enquiryId, table.type),
    index("lead_notifications_due_idx").on(table.nextAttemptAt, table.id)
      .where(sql`${table.status} in ('pending', 'retrying')`),
    index("lead_notifications_expired_lease_idx").on(table.leaseUntil, table.id)
      .where(sql`${table.status} = 'processing'`),
    check("lead_notifications_status_check",
      sql`${table.status} in ('pending', 'processing', 'retrying', 'sent', 'failed', 'uncertain')`),
    check("lead_notifications_attempt_check", sql`${table.attemptCount} >= 0`),
    check("lead_notifications_lease_check", sql`
      (${table.status} = 'processing' and ${table.leaseOwner} is not null and ${table.leaseUntil} is not null)
      or (${table.status} <> 'processing' and ${table.leaseOwner} is null and ${table.leaseUntil} is null
          and not ${table.dispatchStarted})
    `),
  ],
);
