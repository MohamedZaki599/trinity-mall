import assert from "node:assert/strict";
import { leadTestAppUrl } from "../src/lib/lead-test-config.mjs";
import { fixtureCookie } from "./crm-fixtures.mjs";

// Runs only from the guarded Phase 2E suite after the loopback database and
// application identities have been verified.
export async function measureLeadBaseline(database, env) {
  const cookie = await fixtureCookie(database, undefined, undefined, env);
  const client = await database.connect();
  try {
    await client.query("begin");
    const start = performance.now();
    // Similar shape to createLead, with a bounded synthetic batch for planning.
    await client.query(`
      with leads as (
        insert into enquiries (name, phone_e164, category, consent_at, consent_policy_version, submission_operation_id)
        select 'Synthetic baseline ' || i, '+201012345660', 'buy', now(), 'v1', gen_random_uuid()
        from generate_series(1, 600) i returning id, name
      ), audits as (
        insert into audit_events (enquiry_id, actor, action)
        select id, 'visitor', 'enquiry.created' from leads returning enquiry_id
      )
      insert into lead_notifications (enquiry_id, type, provider_key, status)
      select audits.enquiry_id, 'lead.created', 'baseline/' || audits.enquiry_id,
        case when leads.name in ('Synthetic baseline 1', 'Synthetic baseline 2') then 'pending' else 'sent' end
      from audits join leads on leads.id = audits.enquiry_id
    `);
    console.log(`Baseline SQL lead/audit/outbox insert, 600 rows per table, excluding commit: ${Math.round(performance.now() - start)} ms`);
    await client.query("analyze enquiries, lead_notifications");
    const plans = {
      "operation lookup": `select id from enquiries where submission_operation_id =
        (select submission_operation_id from enquiries limit 1)`,
      "CRM ordered page": `select id from enquiries where deleted_at is null order by created_at desc limit 25`,
      "CRM free text": `select count(*) from enquiries where deleted_at is null
        and (name ilike '%Synthetic%' or phone_e164 ilike '%Synthetic%' or email ilike '%Synthetic%')`,
      "outbox eligible lock": `select id from lead_notifications
        where ((status in ('pending', 'retrying') and next_attempt_at <= now())
          or (status = 'processing' and lease_until <= now()))
        order by case when status = 'processing' then lease_until else next_attempt_at end, id
        limit 1 for update skip locked`,
    };
    for (const [label, query] of Object.entries(plans)) {
      const plan = await client.query(`explain (analyze, buffers) ${query}`);
      console.log(`Baseline plan — ${label}\n${plan.rows.map((row) => row["QUERY PLAN"]).join("\n")}`);
    }
    await client.query("commit");
    for (const [path, headers] of [["/contact", {}], ["/admin/leads", { cookie: `${cookie.name}=${cookie.value}` }]]) {
      const samples = [];
      for (let i = 0; i < 21; i += 1) {
        const began = performance.now();
        const response = await fetch(new URL(path, leadTestAppUrl), {
          headers, redirect: "error", signal: AbortSignal.timeout(10_000),
        });
        assert.equal(response.status, 200);
        await response.arrayBuffer();
        if (i > 0) samples.push(Math.round(performance.now() - began));
      }
      console.log(`Baseline request ${path} ms (one warm-up omitted): ${JSON.stringify(samples)}`);
    }
  } finally {
    await client.query("rollback");
    await client.query("delete from audit_events where enquiry_id in (select id from enquiries where name like 'Synthetic baseline %')");
    await client.query("delete from enquiries where name like 'Synthetic baseline %'");
    client.release();
  }
}
