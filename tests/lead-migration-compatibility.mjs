import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { assertLeadTestEnvironment } from "../src/lib/lead-test-config.mjs";
import { encryptMfa, newMfaSecret, recoveryHash } from "../src/lib/auth/mfa-crypto.mjs";

export async function verifyMigrationJournal(database, workspace, count) {
  const folder = join(workspace, "drizzle");
  const journal = JSON.parse(await readFile(join(folder, "meta", "_journal.json"), "utf8"));
  assert.equal(journal.entries.length, 11);
  const expected = await Promise.all(journal.entries.slice(0, count).map(async ({ tag, when }) => ({
    hash: createHash("sha256").update(await readFile(join(folder, `${tag}.sql`))).digest("hex"),
    created_at: String(when),
  })));
  const { rows } = await database.query("select hash, created_at from drizzle.__drizzle_migrations order by id");
  assert.deepEqual(rows, expected);
  console.log(`Verified ${count} ordered Drizzle migration journal entries and SQL hashes`);
}

export async function migrateFullLeadHistory(database, workspace) {
  await migrate(drizzle(database), { migrationsFolder: join(workspace, "drizzle") });
  console.log("Applied checked-in migrations with the local Drizzle PostgreSQL migrator");
}

async function snapshot(database, version) {
  const omitted = [
    ...(version < 7 ? ["work_archived_at", "work_assignment_changed_at"] : []),
    ...(version < 6 ? ["sales_stage", "unit_type", "budget_egp", "purchase_timeframe", "manual_operation_id",
      "manual_created_by", "crm_version", "crm_updated_at", "public_original"] : []),
    ...(version < 5 ? ["assigned_user_id"] : []),
    ...(version < 2 ? ["assigned_to", "next_follow_up_at"] : []),
    ...(version < 3 ? ["submission_operation_id"] : []),
  ];
  const { rows: [row] } = await database.query(`
    select (select jsonb_agg(to_jsonb(e) - $1::text[] order by id) from enquiries e) as leads,
           (select jsonb_agg(to_jsonb(a) - $2::text[] order by id) from audit_events a) as audits,
           (select jsonb_agg(to_jsonb(r) order by bucket_key, window_start) from rate_limit_buckets r) as rates
  `, [omitted, version < 5 ? ["actor_user_id", "target_user_id"] : []]);
  if (version >= 4) {
    row.notifications = (await database.query("select * from lead_notifications order by id")).rows;
  }
  if (version >= 5) {
    row.users = (await database.query("select id,login,display_name,password_hash,role,active,created_at from crm_users order by id")).rows;
    row.sessions = (await database.query("select token_hash,user_id,issued_at,expires_at from crm_sessions order by token_hash")).rows;
  }
  if (version >= 7) {
    for (const table of ["lead_activities", "activity_corrections", "lead_work", "work_history", "reminder_acknowledgements"]) {
      row[table] = (await database.query(`select jsonb_agg(to_jsonb(t) order by to_jsonb(t)) as rows from ${table} t`)).rows[0].rows;
    }
  }
  if (version >= 8) {
    row.targets = (await database.query(`select to_jsonb(t) - '{cadence,direction}'::text[] as row
      from crm_targets t order by t.id`)).rows.map(({ row }) => row);
  }
  if (version >= 10) {
    row.mfa = (await database.query("select id,mfa_secret,mfa_last_step from crm_users order by id")).rows;
    row.recovery = (await database.query("select * from crm_recovery_codes order by user_id,code_hash")).rows;
  }
  return row;
}

// Called by the guarded runner only after it verifies the disposable DB identity.
export async function prepareLeadUpgrade(database, workspace, env, version) {
  assertLeadTestEnvironment(env);
  const current = join(workspace, "drizzle");
  const previous = join(workspace, "previous-drizzle");
  const journal = JSON.parse(await readFile(join(current, "meta", "_journal.json"), "utf8"));
  journal.entries = journal.entries.slice(0, version);
  await mkdir(join(previous, "meta"), { recursive: true });
  await writeFile(join(previous, "meta", "_journal.json"), JSON.stringify(journal));
  for (const { tag } of journal.entries) {
    await copyFile(join(current, `${tag}.sql`), join(previous, `${tag}.sql`));
  }
  await migrate(drizzle(database), { migrationsFolder: previous });
  await verifyMigrationJournal(database, workspace, version);
  const crmColumns = version >= 2 ? ", assigned_to, next_follow_up_at" : "";
  const firstCrm = version >= 2 ? ", 'Synthetic prior owner', '2030-01-01T10:00:00Z'" : "";
  const secondCrm = version >= 2 ? ", null, null" : "";
  await database.query(`
    with inserted as (
      insert into enquiries (name, phone_e164, email, category, consent_at, consent_policy_version${crmColumns})
      values ('Synthetic prior lead A', '+201012345680', 'prior@example.invalid', 'buy', now(), 'v1.0'${firstCrm}),
             ('Synthetic prior lead B', '+201012345680', 'prior@example.invalid', 'lease', now(), 'v1.0'${secondCrm})
      returning id
    )
    insert into audit_events (enquiry_id, actor, action) select id, 'visitor', 'enquiry.created' from inserted;
    insert into rate_limit_buckets (bucket_key, window_start, count) values ('synthetic-migration', now(), 2);
  `);
  if (version >= 3) {
    await database.query(`update enquiries set submission_operation_id = $1 where name = 'Synthetic prior lead A'`, [randomUUID()]);
  }
  await database.query(`update enquiries set status = case when name like '% A' then 'closed' else 'visit_scheduled' end`);
  if (version >= 4) {
    await database.query(`
      insert into lead_notifications (enquiry_id, type, provider_key, status, attempt_count)
      select id, 'lead.created', 'synthetic-migration-outbox', 'retrying', 1
      from enquiries where name = 'Synthetic prior lead A'
    `);
  }
  if (version >= 5) {
    const { rows: [staff] } = await database.query(`
      insert into crm_users (login, display_name, role, password_hash)
      values ('upgrade@example.invalid', 'Synthetic migration account', 'manager', $1) returning id
    `, [env.ADMIN_PASSWORD_HASH]);
    await database.query("update enquiries set assigned_user_id = $1 where name like '% A'", [staff.id]);
    await database.query("update audit_events set actor_user_id = $1", [staff.id]);
    await database.query(`insert into crm_sessions (token_hash, user_id, expires_at)
      values ($1, $2, now() + interval '1 hour')`, ["a".repeat(64), staff.id]);
    if (version >= 6) {
      await database.query(`
        update enquiries set sales_stage = 'qualified', crm_version = 2, crm_updated_at = now(),
          public_original = jsonb_build_object('name', name, 'phone_e164', phone_e164, 'email', email,
            'area_sqm', area_sqm, 'message', message)
        where name like '% A';
        update enquiries set deleted_at = now() where name like '% B';
        insert into audit_events (enquiry_id, actor, action, actor_user_id, from_status, to_status)
          select id, 'staff', 'enquiry.status_changed', assigned_user_id, 'new', 'qualified'
          from enquiries where name like '% A'
      `);
    }
    if (version >= 7) {
      await database.query(`
        update enquiries set work_assignment_changed_at = now() where name like '% A';
        insert into lead_activities (enquiry_id, actor_id, operation, kind, occurred_at, summary)
          select id, assigned_user_id, gen_random_uuid(), 'note', now(), 'Synthetic preserved activity'
          from enquiries where name like '% A';
        with task as (
          insert into lead_work (enquiry_id, creator_id, assignee_id, operation, kind, task_type, title,
            description, priority, state, starts_at)
          select id, assigned_user_id, assigned_user_id, gen_random_uuid(), 'task', 'call',
            'Synthetic preserved task', '', 'normal', 'pending', now() from enquiries where name like '% A'
          returning *
        )
        insert into work_history (work_id, actor_id, revision, event, state, starts_at, assignee_id)
          select id, creator_id, 0, 'created', state, starts_at, assignee_id from task;
      `);
    }
    if (version >= 8) {
      await database.query(`insert into crm_targets (id,user_id,metric,goal,starts_on,ends_on,active)
        values ($1,$2,'calls',7,'2025-01-01','2025-01-31',true)`, [randomUUID(), staff.id]);
    }
    if (version >= 10) {
      await database.query("update crm_users set mfa_secret=$1,mfa_last_step=123 where id=$2",
        [encryptMfa(newMfaSecret(), staff.id, env), staff.id]);
      await database.query("insert into crm_recovery_codes(user_id,code_hash) values($1,$2)",
        [staff.id, recoveryHash('synthetic-upgrade-recovery')]);
    }
  }
  return snapshot(database, version);
}

export async function verifyPipelineUpgrade(database, before, version) {
  const after = await snapshot(database, version);
  // V1.1 deliberately revokes historical unverified manager sessions, with an audit.
  // All pre-existing audit records and business records must remain byte-equivalent.
  const policyAudits = after.audits.filter(a => a.action === 'session.policy_revoked');
  after.audits = after.audits.filter(a => a.action !== 'session.policy_revoked');
  if (version >= 5) {
    assert.equal(before.sessions.length, 1);
    assert.deepEqual(after.sessions, []);
    assert.equal(policyAudits.length, 1);
    assert.equal(policyAudits[0].target_user_id, before.users[0].id);
    assert.deepEqual(policyAudits[0].metadata, { sessionsRevoked: 1 });
    assert.deepEqual(after, { ...before, sessions: [] });
  } else {
    assert.deepEqual(policyAudits, []);
    assert.deepEqual(after, before);
  }
  assert.equal((await database.query("select 1 from crm_users where mfa_secret is not null or mfa_last_step <> -1")).rowCount, version >= 10 ? 1 : 0);
  assert.equal((await database.query("select 1 from crm_users where mfa_required")).rowCount, version >= 10 ? 1 : 0);
  assert.equal((await database.query("select 1 from crm_sessions where mfa_verified or scope <> 'full' or pending_secret is not null")).rowCount, 0);
  assert.equal((await database.query("select 1 from crm_recovery_codes")).rowCount, version >= 10 ? 1 : 0);
  if (version < 6) {
    assert.equal((await database.query(`select 1 from enquiries where sales_stage is not null
      or crm_version <> 0 or public_original is not null`)).rowCount, 0);
    assert.equal((await database.query(`select 1 from audit_events where action = 'enquiry.status_changed'`)).rowCount, 0);
  }
  const { rows: [empty] } = await database.query(`
    select not exists (select 1 from enquiries where work_archived_at is not null or work_assignment_changed_at is not null)
      and not exists (select 1 from lead_activities) and not exists (select 1 from activity_corrections)
      and not exists (select 1 from lead_work) and not exists (select 1 from work_history)
      and not exists (select 1 from reminder_acknowledgements) as untouched
  `);
  assert.equal(empty.untouched, version < 7);
  if (version >= 7) {
    assert.equal(before.lead_activities.length, 1);
    assert.equal(before.lead_work.length, 1);
    assert.equal(before.work_history.length, 1);
  }
  const targets = await database.query("select cadence,direction from crm_targets order by id");
  assert.deepEqual(targets.rows, version >= 8 ? [{ cadence: "monthly", direction: "minimum" }] : []);
  const { rows: indexes } = await database.query(`
    select indexname from pg_indexes where schemaname = 'public' and indexname in
      ('lead_activities_timeline','lead_work_lead_schedule','lead_work_assignee_schedule',
        'lead_work_kind_schedule','lead_work_open_schedule')
  `);
  assert.equal(indexes.length, 5);
  if (version === 5) {
    assert.equal(before.users.length, 1);
    assert.equal(before.sessions.length, 1);
  }
  console.log("Verified historical statuses, lead data, audit and available identity and outbox snapshots without stage backfill");
}

export async function verifyPhase3bUpgrade(database, before) {
  assert.deepEqual(await snapshot(database, 4), before);
  assert.equal(before.notifications.length, 1);
  assert.equal((await database.query("select 1 from enquiries where assigned_user_id is not null")).rowCount, 0);
  assert.equal((await database.query("select 1 from audit_events where actor_user_id is not null or target_user_id is not null")).rowCount, 0);
  assert.equal((await database.query("select 1 from crm_users")).rowCount, 0);
  assert.equal((await database.query("select 1 from crm_sessions")).rowCount, 0);
  console.log("Verified 0003 to 0004 preservation of leads, legacy assignment, dates, audits, operation UUID, outbox and rate bucket");
}

export async function verifyCrmConstraints(database, env) {
  assertLeadTestEnvironment(env);
  const client = await database.connect();
  try {
    await client.query("begin");
    const { rows: [account] } = await client.query(`
      insert into crm_users (login, display_name, role, password_hash)
      values ('constraint-check@example.invalid', 'Synthetic Constraint Check', 'owner', $1)
      returning id
    `, [env.ADMIN_PASSWORD_HASH]);
    const token = "f".repeat(64);
    const insertSession = `insert into crm_sessions (token_hash, user_id, expires_at) values ($1, $2, $3)`;
    await client.query(insertSession, [token, account.id, new Date(Date.now() + 60_000)]);
    const { rows: [lead] } = await client.query("select id from enquiries order by id limit 1");
    const operation = randomUUID();
    const activityInsert = `insert into lead_activities (enquiry_id, actor_id, operation, kind, occurred_at, summary,
      direction, outcome, duration_seconds) values ($1,$2,$3,'call',now(),'Synthetic contact','incoming',$4,$5)`;
    const workInsert = `insert into lead_work (enquiry_id, creator_id, assignee_id, operation, kind, task_type, title,
      description, priority, state, starts_at, ends_at)
      values ($1,$2,$2,$3,$4,$5,'Synthetic work','',$6,$7,now(),case when $4='viewing' then now() - interval '1 hour' end)`;
    const targetInsert = `insert into crm_targets (id,user_id,metric,goal,starts_on,ends_on)
      values ($1,$2,$3,$4,'2025-01-01',$5)`;
    await client.query(activityInsert, [lead.id, account.id, operation, "connected", null]);
    const {
      rows: [work],
    } = await client.query(workInsert + " returning id", [lead.id, account.id, randomUUID(), "task", "call", "normal", "pending"]);
    const violations = [
      ["update crm_users set login = upper(login) where id = $1", [account.id], "23514", "crm_users_login_check"],
      ["update crm_users set role = 'external' where id = $1", [account.id], "23514", "crm_users_role_check"],
      ["update crm_users set password_hash = 'invalid' where id = $1", [account.id], "23514", "crm_users_password_check"],
      [insertSession, ["wrong", account.id, new Date(Date.now() + 60_000)], "23514", "crm_sessions_token_check"],
      [insertSession, ["e".repeat(64), account.id, new Date(Date.now() + 9 * 3600_000)], "23514", "crm_sessions_lifetime_check"],
      [insertSession, ["e".repeat(64), randomUUID(), new Date(Date.now() + 60_000)], "23503", "crm_sessions_user_id_crm_users_id_fk"],
      [insertSession, [token, account.id, new Date(Date.now() + 60_000)], "23505", "crm_sessions_pkey"],
      ["update crm_sessions set scope = 'bypass' where token_hash=$1", [token], "23514", "crm_sessions_scope_check"],
      ["update crm_sessions set scope = 'mfa', expires_at=issued_at+interval '11 minutes' where token_hash=$1", [token], "23514", "crm_sessions_preauth_lifetime"],
      ["insert into crm_recovery_codes(user_id,code_hash) values($1,$2)", [randomUUID(), "a".repeat(64)], "23503", "crm_recovery_codes_user_id_crm_users_id_fk"],
      ["update enquiries set assigned_user_id = $1", [randomUUID()], "23503", "enquiries_assigned_user_id_crm_users_id_fk"],
      ["insert into audit_events (actor, actor_user_id, action) values ('staff', $1, 'test')",
        [randomUUID()], "23503", "audit_events_actor_user_id_crm_users_id_fk"],
      ["update enquiries set sales_stage = 'reserved'", [], "23514", "enquiries_sales_stage_check"],
      ["update enquiries set sales_stage = 'won'", [], "23514", "enquiries_sales_stage_check"],
      ["update enquiries set consent_at = null", [], "23514", "enquiries_provenance_check"],
      ["update enquiries set budget_egp = -1", [], "23514", "enquiries_budget_check"],
      ["update enquiries set crm_version = -1", [], "23514", "enquiries_crm_version_check"],
      [activityInsert, [lead.id, account.id, randomUUID(), "unknown", null], "23514", "lead_activities_shape"],
      [activityInsert, [lead.id, account.id, randomUUID(), "connected", -1], "23514", "lead_activities_shape"],
      [activityInsert, [lead.id, account.id, operation, "connected", null], "23505", "lead_activities_actor_operation"],
      [workInsert, [lead.id, account.id, randomUUID(), "task", "call", "unknown", "pending"], "23514", "lead_work_shape"],
      [workInsert, [lead.id, account.id, randomUUID(), "viewing", null, null, "scheduled"], "23514", "lead_work_shape"],
      [`insert into reminder_acknowledgements (work_id, recipient_id, schedule_revision, threshold)
        values ($1,$2,0,'invalid')`, [work.id, account.id], "23514", "reminder_acknowledgements_threshold"],
      [targetInsert, [randomUUID(), account.id, "invalid", 1, "2025-01-02"], "23514", "crm_targets_metric_check"],
      [targetInsert, [randomUUID(), null, "contacts", -1, "2025-01-02"], "23514", "crm_targets_goal_check"],
      [targetInsert, [randomUUID(), null, "viewing_attendance", 101, "2025-01-02"], "23514", "crm_targets_goal_check"],
      [targetInsert, [randomUUID(), null, "calls", 1, "2024-12-31"], "23514", "crm_targets_period_check"],
      [targetInsert, [randomUUID(), randomUUID(), "calls", 1, "2025-01-02"], "23503", "crm_targets_user_id_crm_users_id_fk"],
      [`insert into crm_targets (id,metric,goal,starts_on,ends_on,cadence)
        values ($1,'calls',0,'2025-01-01','2025-01-02','hourly')`, [randomUUID()], "23514", "crm_targets_cadence_check"],
      [`insert into crm_targets (id,metric,goal,starts_on,ends_on,direction)
        values ($1,'calls',0,'2025-01-01','2025-01-02','equal')`, [randomUUID()], "23514", "crm_targets_direction_check"],
    ];
    for (const [query, parameters, code, constraint] of violations) {
      await client.query("savepoint crm_constraint");
      await assert.rejects(client.query(query, parameters), { code, constraint });
      await client.query("rollback to savepoint crm_constraint");
      await client.query("release savepoint crm_constraint");
    }
    console.log(`Verified ${violations.length} CRM identity, session, assignment, actor, pipeline, work and target constraint rejection assertions`);
  } finally {
    await client.query("rollback");
    client.release();
  }
}

export async function verifyInitialUpgrade(database, before) {
  assert.deepEqual(await snapshot(database, 1), before);
  assert.deepEqual((await database.query(`select assigned_to, next_follow_up_at, submission_operation_id
    from enquiries`)).rows, Array.from({ length: 2 }, () => ({
    assigned_to: null, next_follow_up_at: null, submission_operation_id: null,
  })));
  console.log("Verified preservation of two migration 0000 leads, two audits, one rate bucket and additive null defaults");
}

export async function verifyPhase2cUpgrade(database, before) {
  assert.deepEqual(await snapshot(database, 3), before);
  assert.equal(before.leads.length, 2);
  assert.equal(before.audits.length, 2);
  assert.equal(before.rates.length, 1);
  assert.ok(before.leads.some((lead) => lead.submission_operation_id));
  assert.equal((await database.query("select 1 from lead_notifications")).rowCount, 0);
  const client = await database.connect();
  try {
    await client.query("begin");
    const lead = before.leads[0].id;
    const insert = "insert into lead_notifications (enquiry_id, type, provider_key) values ($1, $2, $3)";
    await client.query(insert, [lead, "lead.created", "migration-check"]);
    await assert.rejects(client.query(insert, [lead, "lead.created", "different-key"]),
      { code: "23505", constraint: "lead_notifications_enquiry_type_unique" });
    await client.query("rollback");
    await client.query("begin");
    await client.query(insert, [lead, "lead.created", "migration-check"]);
    await assert.rejects(client.query(insert, [before.leads[1].id, "lead.created", "migration-check"]),
      { code: "23505", constraint: "lead_notifications_provider_key_unique" });
  } finally {
    try {
      await client.query("rollback");
    } finally {
      client.release();
    }
  }
  assert.equal((await database.query("select 1 from lead_notifications")).rowCount, 0);
  console.log("Verified preserved Phase 2C leads, audit, CRM, rate limits and operation UUIDs, no backfill, and both outbox uniqueness constraints");
}

export async function verifyPhase2bUpgrade(database, before) {
  assert.deepEqual(await snapshot(database, 2), before);
  assert.equal(before.leads.length, 2);
  assert.equal(before.audits.length, 2);
  assert.equal(before.rates.length, 1);
  const operation = randomUUID();
  const client = await database.connect();
  try {
    await client.query("begin");
    const { rowCount } = await client.query("select 1 from enquiries where submission_operation_id is null");
    assert.equal(rowCount, 2);
    await client.query("update enquiries set submission_operation_id = $1 where name = 'Synthetic prior lead A'", [operation]);
    await assert.rejects(
      client.query("update enquiries set submission_operation_id = $1 where name = 'Synthetic prior lead B'", [operation]),
      { code: "23505", constraint: "enquiries_submission_operation_id_unique" },
    );
  } finally {
    try {
      await client.query("rollback");
    } finally {
      client.release();
    }
  }
  assert.deepEqual(await snapshot(database, 2), before);
  console.log("Verified two unchanged leads, two audits, one rate bucket, CRM follow-up fields, nullable keys and SQLSTATE 23505");
}
