import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import {
  leadTestAppUrl,
  leadTestCronSecret,
  leadTestNotificationSecret,
} from "../src/lib/lead-test-config.mjs";

const route = `${leadTestAppUrl}/api/cron/lead-notifications`;
const dedicatedAuthorization = `Bearer ${leadTestNotificationSecret}`;
const cronAuthorization = `Bearer ${leadTestCronSecret}`;

function invoke(headers = { authorization: dedicatedAuthorization }) {
  return fetch(route, { headers, redirect: "error", signal: AbortSignal.timeout(30_000) });
}

async function processed(expected = 1, authorization = dedicatedAuthorization) {
  const response = await invoke({ authorization });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  assert.deepEqual(await response.json(), { processed: expected });
}

async function awaitCondition(check) {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const result = await check();
    if (result) return result;
    await delay(25);
  }
  throw new Error("Timed out waiting for the expected test synchronization point");
}

export async function runNotificationChecks(db, mail, app) {
  const fixtures = [];
  let passed = 0;

  async function check(name, test) {
    try {
      await test();
      passed += 1;
      console.log(`PASS — ${name}`);
    } catch (error) {
      console.error(`FAIL — ${name} [${error.code ?? error.name}]`);
      throw error;
    } finally {
      await db.query("delete from enquiries where id = any($1::uuid[])", [fixtures.splice(0)]);
    }
  }

  async function seed(scenario, name = "Synthetic recovery test") {
    const { rows: [lead] } = await db.query(`
      with created as (
        insert into enquiries (name, phone_e164, email, category, locale, message, consent_at, consent_policy_version)
        values ($1, '+201012345681', 'synthetic@example.invalid', 'buy', 'ar', '<b>تجربة</b>', now(), 'v1')
        returning id
      ), audited as (
        insert into audit_events (enquiry_id, actor, action) select id, 'visitor', 'enquiry.created' from created
        returning enquiry_id
      )
      insert into lead_notifications (enquiry_id, type, provider_key)
      select enquiry_id, 'lead.created', $2 from audited returning enquiry_id as id
    `, [name, `lead.created/${randomUUID()}`]);
    fixtures.push(lead.id);
    if (scenario) mail.scenarios.set(lead.id, scenario);
    return lead.id;
  }

  async function event(id) {
    return (await db.query(`
      select n.*, extract(epoch from (n.next_attempt_at - n.updated_at))::float8 as retry_delay,
             e.email_error, e.email_sent_at
      from lead_notifications n join enquiries e on e.id = n.enquiry_id where e.id = $1
    `, [id])).rows[0];
  }

  async function makeDue(id) {
    await db.query("update lead_notifications set next_attempt_at = now() where enquiry_id = $1", [id]);
  }

  async function expireLease(id) {
    await db.query("update lead_notifications set lease_until = now() - interval '1 second' where enquiry_id = $1", [id]);
  }

  await check("dedicated scheduler secret authorizes processing and preserves email rendering and public response privacy", async () => {
    const id = await seed(undefined, "Synthetic\r\nBcc: blocked");
    await processed();
    const row = await event(id);
    assert.equal(row.status, "sent");
    assert.equal(row.attempt_count, 1);
    assert.ok(row.accepted_at instanceof Date);
    assert.deepEqual(row.email_sent_at, row.accepted_at);
    const [request] = mail.attempts(id);
    assert.equal(mail.accepted(request.key), row.provider_message_id);
    const body = JSON.parse(request.body);
    assert.equal(body.to, "capture@example.invalid");
    assert.equal(body.from, "Trinity Test <test@example.invalid>");
    assert.equal(body.subject, "New buy enquiry — Synthetic Bcc: blocked");
    assert.ok(body.html.includes("&lt;b&gt;تجربة&lt;/b&gt;"));
    assert.ok(body.html.includes(">ar<"));
  });

  await check("Vercel CRON_SECRET authorizes notification processing", async () => {
    const id = await seed();
    await app.stopApp();
    await app.startApp({ scheduler: "cron" });
    for (const headers of [{}, { authorization: "Bearer incorrect" }]) {
      const response = await invoke(headers);
      assert.equal(response.status, 401);
      assert.equal((await event(id)).status, "pending");
    }
    assert.equal(mail.attempts(id).length, 0);
    await processed(1, cronAuthorization);
    assert.equal((await event(id)).status, "sent");
    await app.stopApp();
    await app.startApp();
  });

  await check("missing or incorrect authorization and HEAD cannot claim work", async () => {
    const id = await seed();
    for (const headers of [{}, { authorization: "Bearer incorrect" }]) {
      const response = await invoke(headers);
      assert.equal(response.status, 401);
      assert.match(response.headers.get("cache-control") ?? "", /no-store/);
      assert.equal(await response.text(), "");
    }
    const head = await fetch(route, {
      method: "HEAD",
      headers: { authorization: dedicatedAuthorization },
      redirect: "error",
    });
    assert.equal(head.status, 405);
    assert.equal((await event(id)).status, "pending");
    assert.equal(mail.attempts(id).length, 0);
    await processed();
  });

  await check("temporary provider failure schedules bounded jitter and retries with identical request bytes", async () => {
    const id = await seed(({ count, accept, reply }) => {
      if (count === 1) reply(503, { name: "service_unavailable", message: "synthetic provider details" });
      else reply(200, { id: accept() });
    });
    await processed();
    const retry = await event(id);
    assert.equal(retry.status, "retrying");
    assert.equal(retry.error_code, "provider_temporary");
    assert.ok(retry.retry_delay >= 54 && retry.retry_delay <= 66);
    await processed(0);
    await makeDue(id);
    await processed();
    assert.equal((await event(id)).status, "sent");
    const [first, second] = mail.attempts(id);
    assert.deepEqual(second, first);
  });

  await check("rate limiting respects Retry-After and remains within the automatic retry window", async () => {
    const id = await seed(({ reply }) => reply(429, { name: "rate_limit_exceeded" }, { "retry-after": "180" }));
    await processed();
    const row = await event(id);
    assert.equal(row.status, "retrying");
    assert.equal(row.error_code, "provider_rate_limit");
    assert.equal(row.retry_delay, 180);
    assert.equal(row.may_have_accepted, false);
    mail.scenarios.set(id, ({ reply }) => reply(429, { name: "rate_limit_exceeded" }, { "retry-after": "86400" }));
    await makeDue(id);
    await processed();
    assert.equal((await event(id)).status, "failed");
  });

  await check("permanent request and provider authentication rejections are terminal", async () => {
    for (const [status, code] of [[422, "provider_request"], [401, "provider_auth"]]) {
      const id = await seed(({ reply }) => reply(status, { message: "synthetic provider details" }));
      await processed();
      const row = await event(id);
      assert.equal(row.status, "failed");
      assert.equal(row.error_code, code);
      assert.equal(row.attempt_count, 1);
      assert.equal(row.email_error, "Lead notification failed");
      await processed(0);
      assert.equal(mail.attempts(id).length, 1);
      const { rows: [counts] } = await db.query(`
        select count(distinct e.id)::int as leads, count(a.id)::int as audits
        from enquiries e join audit_events a on a.enquiry_id = e.id where e.id = $1
      `, [id]);
      assert.deepEqual(counts, { leads: 1, audits: 1 });
    }
  });

  await check("six temporary failures exhaust the retry schedule without a seventh dispatch", async () => {
    const id = await seed(({ reply }) => reply(503, {}));
    const retryDelays = [60, 300, 900, 3_600, 21_600];
    for (const expected of retryDelays) {
      await processed();
      const row = await event(id);
      assert.equal(row.status, "retrying");
      assert.ok(row.retry_delay >= Math.round(expected * 0.9) && row.retry_delay <= Math.round(expected * 1.1));
      await makeDue(id);
    }
    await processed();
    assert.equal((await event(id)).status, "uncertain");
    assert.equal((await event(id)).attempt_count, 6);
    await processed(0);
    assert.equal(mail.attempts(id).length, 6);
  });

  await check("provider acceptance with a lost response is retried idempotently", async () => {
    const id = await seed(({ accept, disconnect }) => { accept(); disconnect(); });
    await processed();
    const first = await event(id);
    assert.equal(first.status, "retrying");
    assert.equal(first.error_code, "provider_network");
    assert.equal(first.may_have_accepted, true);
    await makeDue(id);
    await processed();
    assert.equal((await event(id)).provider_message_id, mail.accepted(first.provider_key));
    assert.equal((await event(id)).status, "sent");
    assert.deepEqual(mail.attempts(id)[0], mail.attempts(id)[1]);
  });

  await check("stalled provider response times out and preserves ambiguity", async () => {
    const id = await seed(() => {});
    await processed();
    const row = await event(id);
    assert.equal(row.status, "retrying");
    assert.equal(row.error_code, "provider_timeout");
    assert.equal(row.may_have_accepted, true);
  });

  await check("malformed acceptance and in-progress idempotency responses are ambiguous", async () => {
    for (const [status, payload, code] of [
      [200, {}, "provider_response_unknown"],
      [409, { name: "concurrent_idempotent_requests" }, "provider_key_in_progress"],
    ]) {
      const id = await seed(({ reply }) => reply(status, payload));
      await processed();
      const row = await event(id);
      assert.equal(row.status, "retrying");
      assert.equal(row.error_code, code);
      assert.equal(row.may_have_accepted, true);
    }
  });

  await check("provider payload conflict and local rendered payload drift stop retries", async () => {
    const conflict = await seed(({ reply }) => reply(409, { name: "invalid_idempotent_request" }));
    await processed();
    assert.equal((await event(conflict)).status, "uncertain");
    assert.equal((await event(conflict)).error_code, "provider_key_conflict");
    const id = await seed(({ reply }) => reply(503, {}));
    await processed();
    await db.query("update enquiries set message = 'Synthetic changed payload' where id = $1", [id]);
    await makeDue(id);
    await processed();
    assert.equal((await event(id)).status, "uncertain");
    assert.equal((await event(id)).error_code, "payload_changed");
    assert.equal(mail.attempts(id).length, 1);
  });

  await check("expired idempotency window preserves an ambiguous event without a resend", async () => {
    const id = await seed(({ accept, disconnect }) => { accept(); disconnect(); });
    await processed();
    await db.query(`update lead_notifications set first_attempt_at = now() - interval '24 hours',
      next_attempt_at = now() where enquiry_id = $1`, [id]);
    await processed();
    assert.equal((await event(id)).status, "uncertain");
    assert.equal((await event(id)).error_code, "retry_window_expired");
    assert.equal(mail.attempts(id).length, 1);
  });

  await check("concurrent invocations avoid an owned event and expired lease fencing rejects a stale result", async () => {
    const gate = Promise.withResolvers();
    const id = await seed(async ({ count, accept, reply }) => {
      if (count === 1) {
        await gate.promise;
        reply(422, { name: "validation_error" });
      } else reply(200, { id: accept() });
    });
    const worker = invoke();
    try {
      await awaitCondition(() => mail.attempts(id).length === 1);
      const owned = await event(id);
      assert.equal(owned.status, "processing");
      assert.equal(owned.dispatch_started, true);
      await Promise.all([processed(0), processed(0)]);
      assert.equal(mail.attempts(id).length, 1);
      await expireLease(id);
      await processed();
      const completed = await event(id);
      assert.equal(completed.status, "sent");
      assert.equal(completed.attempt_count, 2);
      gate.resolve();
      assert.deepEqual(await (await worker).json(), { processed: 0 });
      assert.deepEqual(await event(id), completed);
    } finally {
      gate.resolve();
      await worker.catch(() => {});
    }
  });

  await check("one scheduled invocation claims no more than four eligible events", async () => {
    const ids = [];
    for (let index = 0; index < 5; index += 1) ids.push(await seed());
    const firstBatch = performance.now();
    await processed(4);
    const firstBatchMs = Math.round(performance.now() - firstBatch);
    const outcomes = await Promise.all(ids.map(event));
    assert.equal(outcomes.filter((row) => row.status === "sent").length, 4);
    assert.equal(outcomes.filter((row) => row.status === "pending").length, 1);
    const secondBatch = performance.now();
    await processed();
    console.log(`Local fake-provider backlog drain (4 then 1 events): ${firstBatchMs} ms, ${Math.round(performance.now() - secondBatch)} ms`);
  });

  await check("atomic claiming skips a row locked by another PostgreSQL transaction", async () => {
    const locked = await seed();
    const ready = await seed();
    const locker = await db.connect();
    try {
      await locker.query("begin");
      await locker.query("select id from lead_notifications where enquiry_id = $1 for update", [locked]);
      await processed();
      assert.equal((await event(locked)).status, "pending");
      assert.equal((await event(ready)).status, "sent");
      assert.equal(mail.attempts(locked).length, 0);
    } finally {
      await locker.query("rollback");
      locker.release();
    }
    await processed();
    assert.equal((await event(locked)).status, "sent");
  });

  await check("acceptance persistence failure rolls back the outcome and recovers via the original provider key", async () => {
    const id = await seed();
    await db.query(`alter table enquiries add constraint phase2d_pause_acceptance
      check (email_sent_at is null) not valid`);
    try {
      const response = await invoke();
      assert.equal(response.status, 503);
      assert.equal(await response.text(), "");
      const row = await event(id);
      assert.equal(row.status, "processing");
      assert.equal(row.accepted_at, null);
      assert.equal(row.email_sent_at, null);
      assert.ok(mail.accepted(row.provider_key));
    } finally {
      await db.query("alter table enquiries drop constraint phase2d_pause_acceptance");
    }
    await expireLease(id);
    await processed();
    assert.equal((await event(id)).status, "sent");
    assert.deepEqual(mail.attempts(id)[0], mail.attempts(id)[1]);
  });

  await check("termination before the provider call recovers an abandoned claim without consuming an attempt", async () => {
    const id = await seed();
    const locker = await db.connect();
    let worker;
    try {
      await db.query(`
        create function phase2d_pause_dispatch() returns trigger language plpgsql as $$
        begin perform pg_advisory_xact_lock(24003); return new; end $$;
        create trigger phase2d_pause_dispatch before update on lead_notifications
        for each row when (new.dispatch_started and not old.dispatch_started)
        execute function phase2d_pause_dispatch();
      `);
      await locker.query("begin");
      await locker.query("select pg_advisory_xact_lock(24003)");
      worker = invoke().catch(() => null);
      const backend = await awaitCondition(async () => (await db.query(`
        select pid from pg_stat_activity where wait_event = 'advisory'
          and query like '%set dispatch_started = true%'
      `)).rows[0]);
      assert.equal((await event(id)).attempt_count, 0);
      await app.stopApp();
      assert.equal(await worker, null);
      // Cancel the still-blocked PostgreSQL statement before releasing the test gate.
      await locker.query("select pg_cancel_backend($1)", [backend.pid]);
      await awaitCondition(async () => (await db.query(
        "select 1 from pg_stat_activity where pid = $1 and wait_event = 'advisory'", [backend.pid],
      )).rowCount === 0);
      assert.equal(mail.attempts(id).length, 0);
    } finally {
      await locker.query("rollback");
      locker.release();
      await db.query("drop trigger if exists phase2d_pause_dispatch on lead_notifications");
      await db.query("drop function if exists phase2d_pause_dispatch()");
    }
    assert.equal((await event(id)).status, "processing");
    assert.equal((await event(id)).dispatch_started, false);
    await expireLease(id);
    await app.startApp();
    await processed();
    assert.equal((await event(id)).attempt_count, 1);
    assert.equal((await event(id)).status, "sent");
    assert.equal(mail.attempts(id).length, 1);
  });

  await check("termination after fake acceptance recovers the same provider ID with the same key and payload", async () => {
    const gate = Promise.withResolvers();
    const id = await seed(async ({ accept, reply }) => {
      const messageId = accept();
      await gate.promise;
      reply(200, { id: messageId });
    });
    const worker = invoke().catch(() => null);
    try {
      const before = await awaitCondition(async () => {
        const row = await event(id);
        return row && mail.accepted(row.provider_key) && row;
      });
      assert.equal(before.status, "processing");
      assert.equal(before.accepted_at, null);
      await app.stopApp();
      assert.equal(await worker, null);
      gate.resolve();
      await expireLease(id);
      await app.startApp();
      await processed();
      const after = await event(id);
      assert.equal(after.status, "sent");
      assert.equal(after.attempt_count, 2);
      assert.equal(after.provider_message_id, mail.accepted(before.provider_key));
      assert.deepEqual(mail.attempts(id)[0], mail.attempts(id)[1]);
    } finally {
      gate.resolve();
      await worker;
    }
  });

  await check("missing scheduler secret fails closed even with otherwise valid authorization", async () => {
    const id = await seed();
    await app.stopApp();
    await app.startApp({ scheduler: false });
    const response = await invoke();
    assert.equal(response.status, 503);
    assert.equal(await response.text(), "");
    assert.equal((await event(id)).status, "pending");
    assert.equal(mail.attempts(id).length, 0);
  });

  await check("missing provider configuration preserves lead, audit and a terminal diagnostic without dispatch", async () => {
    const id = await seed();
    await app.stopApp();
    await app.startApp({ provider: false });
    await processed();
    assert.equal((await event(id)).status, "failed");
    assert.equal((await event(id)).error_code, "configuration_missing");
    assert.equal((await event(id)).attempt_count, 0);
    assert.equal(mail.attempts(id).length, 0);
    assert.equal((await db.query("select 1 from audit_events where enquiry_id = $1", [id])).rowCount, 1);
  });

  console.log(`Phase 2D processor integration: ${passed} passed, zero failed or skipped`);
  await app.testMissingProvider();
}
