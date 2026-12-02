'use strict';
const {test, before, after, afterEach} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {PGlite} = require('@electric-sql/pglite');

const migration = fs.readFileSync(path.join(__dirname, '../supabase/migrations/20261202042823_trybe_attribution_outbox.sql'), 'utf8');
let db;
const fixtureLine = {
  id: 'fixture-product', name: 'Fixture product', size: 'pack', qty: 2,
  unit_price_cents: 5000, gross_cents: 10000, discount_cents: 1000,
  line_total_cents: 9000, customer_email: 'private@example.invalid',
};

async function invoice(overrides = {}) {
  const row = {
    id: randomUUID(), customer_id: randomUUID(), kind: 'goods', status: 'accepted',
    currency: 'USD', total_cents: 9795, paid_at: null,
    request_data: {
      attribution: {trybe_vid: 'fixture_visitor_123'}, checkout: {},
      email: 'private@example.invalid', address: {line1: 'Private address'},
    },
    pricing: {lines: [fixtureLine], customer_email: 'private@example.invalid'},
    ...overrides,
  };
  await db.query(`insert into public.commerce_invoices
    (id, customer_id, customer_email, customer_name, kind, status, currency,
     total_cents, paid_at, request_data, pricing)
    values ($1,$2,'private@example.invalid','Private customer',$3,$4,$5,$6,$7,$8,$9)`,
  [row.id, row.customer_id, row.kind, row.status, row.currency, row.total_cents,
    row.paid_at, JSON.stringify(row.request_data), JSON.stringify(row.pricing)]);
  return row.id;
}
async function pay(id) {
  await db.query("update public.commerce_invoices set status='paid', paid_at=now() where id=$1", [id]);
}
async function queued(id) {
  return (await db.query('select * from public.commerce_trybe_orders where invoice_id=$1', [id])).rows[0];
}
async function claim(limit = 4) {
  return (await db.query('select public.commerce_claim_trybe_orders($1) result', [limit])).rows[0].result;
}
async function finish(item, outcome, error = null, retryAt = null) {
  return (await db.query('select public.commerce_finish_trybe_order($1,$2,$3,$4,$5) result',
    [item.invoice_id, item.claim_token, outcome, error, retryAt])).rows[0].result;
}
async function dispatch() {
  return (await db.query('select commerce_internal.dispatch_due_invoice_emails() result')).rows[0].result;
}

before(async () => {
  db = new PGlite();
  // Minimal existing commerce schema; all HTTP/HMAC facilities are local stubs.
  // There is deliberately no cron API: this migration must not add a schedule.
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema commerce_internal;
    create table public.commerce_invoices (
      id uuid primary key, customer_id uuid not null,
      customer_email text not null, customer_name text not null,
      kind text not null check (kind in ('goods','membership')),
      status text not null check (status in
        ('requested','issued','accepted','paid','processing','shipped','delivered','void','refunded')),
      currency text check (currency in ('USD','CAD')),
      total_cents integer, paid_at timestamptz, request_data jsonb not null, pricing jsonb
    );
    create table public.commerce_notifications (state text, next_attempt_at timestamptz);
    create table public.commerce_supplier_jobs (status text, next_attempt_at timestamptz, lease_until timestamptz);
    create table public.commerce_supplier_settings (enabled boolean, verified_at timestamptz, max_order_cents integer);
    create table public.commerce_polygon_usdc_intents (status text, updated_at timestamptz);
    create schema vault;
    create table vault.decrypted_secrets (name text, decrypted_secret text);
    create schema extensions;
    create function extensions.hmac(bytea,bytea,text) returns bytea language sql
      as $$select decode(repeat('a',64),'hex')$$;
    create schema net;
    create table net.calls (id bigint generated always as identity primary key,
      url text, headers jsonb, body jsonb, timeout_ms integer);
    create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds integer)
      returns bigint language plpgsql as $$declare result bigint; begin
        insert into net.calls(url,headers,body,timeout_ms)
        values(url,headers,body,timeout_milliseconds) returning id into result;
        return result;
      end$$;
  `);
  await invoice({status: 'paid', paid_at: new Date().toISOString()});
  await db.exec(migration);
});
after(async () => { if (db) await db.close(); });
afterEach(async () => {
  await db.exec(`truncate public.commerce_trybe_orders, public.commerce_invoices,
    public.commerce_notifications, public.commerce_supplier_jobs,
    public.commerce_supplier_settings, public.commerce_polygon_usdc_intents,
    vault.decrypted_secrets, net.calls restart identity`);
});

test('migration does not backfill old paid orders; only valid newly paid goods enter the queue', async () => {
  assert.equal((await db.query('select count(*)::int n from public.commerce_trybe_orders')).rows[0].n, 0);
  const unpaid = await invoice();
  assert.equal(await queued(unpaid), undefined);
  await db.query("update public.commerce_invoices set status='paid' where id=$1", [unpaid]);
  assert.equal(await queued(unpaid), undefined, 'paid timestamp is mandatory');
  const invalid = [
    {kind: 'membership'}, {total_cents: 0}, {total_cents: -1}, {total_cents: null},
    {request_data: {}}, {request_data: {attribution: {trybe_vid: null}}},
    {request_data: {attribution: {trybe_vid: 123456789}}},
    {request_data: {attribution: {trybe_vid: 'short'}}},
    {request_data: {attribution: {trybe_vid: 'invalid visitor!'}}},
    {request_data: {attribution: {trybe_vid: 'a'.repeat(201)}}},
    {request_data: {attribution: {trybe_vid: 'fixture_visitor_123'}, checkout: {coupon: 'CARDTEST'}}},
    {request_data: {attribution: {trybe_vid: 'fixture_visitor_123'}, checkout: {coupon: ' cardtest '}}},
  ];
  for (const row of invalid) {
    const id = await invoice(row);
    await pay(id);
    assert.equal(await queued(id), undefined, JSON.stringify(row));
  }
  // Guest purchases still have an internal customer UUID. Guest status must not
  // inherit the separate eligibility rules of the native partner commission.
  const guest = await invoice({currency: 'CAD', request_data: {
    attribution: {trybe_vid: 'guest_visitor-123'}, checkout: {guest: true},
  }});
  await pay(guest);
  const item = await queued(guest);
  assert.equal(item.state, 'queued');
  assert.equal(item.vid, 'guest_visitor-123');
  assert.equal(item.snapshot.currency, 'CAD');
  assert.equal(item.attempts, 0);
});

test('malformed optional request and pricing JSON cannot abort a paid transition', async () => {
  for (const request of [null, true, 42, 'bad', [], ['bad'],
    {attribution: null}, {attribution: []}, {attribution: 'bad'},
    {attribution: {trybe_vid: {}}}, {attribution: {trybe_vid: []}}]) {
    const id = await invoice({request_data: request});
    await pay(id);
    assert.equal((await db.query('select status from public.commerce_invoices where id=$1', [id])).rows[0].status, 'paid');
    assert.equal(await queued(id), undefined, 'unusable attribution is ignored');
  }
  for (const pricing of [null, true, 42, 'bad', [], {},
    {lines: null}, {lines: {}}, {lines: 'bad'},
    {lines: [null, true, 42, 'bad', [], {}, {id: {}, name: [], qty: 'two', line_total_cents: 'bad'}]}]) {
    const id = await invoice({pricing});
    await pay(id);
    assert.equal((await db.query('select status from public.commerce_invoices where id=$1', [id])).rows[0].status, 'paid');
    const item = await queued(id);
    assert.equal(item.state, 'queued');
    assert.ok(Array.isArray(item.snapshot.pricing.lines));
    if (!Array.isArray(pricing?.lines)) assert.deepEqual(item.snapshot.pricing.lines, []);
    // The dispatcher validates the immutable snapshot separately and holds an
    // unusable line for review; malformed analytics data never rejects payment.
  }
  for (const checkout of [null, true, 42, 'bad', []]) {
    const id = await invoice({request_data: {attribution: {trybe_vid: 'fixture_visitor_123'}, checkout}});
    await pay(id);
    assert.equal((await queued(id)).state, 'queued');
  }
});

test('snapshot excludes contact data and payment replays retain one immutable order', async () => {
  const id = await invoice();
  await pay(id);
  const first = await queued(id);
  assert.deepEqual(Object.keys(first.snapshot).sort(), ['currency', 'id', 'paid_at', 'pricing', 'total_cents']);
  assert.deepEqual(first.snapshot.pricing.lines, [{
    id: 'fixture-product', name: 'Fixture product', size: 'pack', qty: 2,
    unit_price_cents: 5000, gross_cents: 10000, discount_cents: 1000, line_total_cents: 9000,
  }]);
  assert.equal(JSON.stringify(first).includes('private@example.invalid'), false);
  assert.equal(JSON.stringify(first).includes('Private address'), false);
  assert.equal(JSON.stringify(first).includes('Private customer'), false);
  await db.query("update public.commerce_invoices set status='paid',total_cents=1234 where id=$1", [id]);
  await db.query("update public.commerce_invoices set status='processing' where id=$1", [id]);
  await pay(id);
  assert.deepEqual((await queued(id)).snapshot, first.snapshot);
  assert.equal((await db.query('select count(*)::int n from public.commerce_trybe_orders')).rows[0].n, 1);
});

test('claims are capped, leased once, and an expired claimant cannot finish another claim', async () => {
  for (let i = 0; i < 12; i++) await pay(await invoice());
  const first = await claim(100);
  assert.equal(first.length, 10);
  assert.equal(new Set(first.map(x => x.invoice_id)).size, 10);
  assert.ok(first.every(x => x.attempts === 1 && x.claim_token));
  assert.deepEqual(Object.keys(first[0]).sort(), ['attempts', 'claim_token', 'invoice_id', 'snapshot', 'vid']);
  const second = await claim();
  assert.equal(second.length, 2);
  assert.equal(await claim().then(x => x.length), 0);
  assert.equal(first.some(a => second.some(b => b.invoice_id === a.invoice_id)), false);
  const target = first[0];
  const lease = await queued(target.invoice_id);
  assert.ok(new Date(lease.lease_until).getTime() - Date.now() > 80000);
  await db.query("update public.commerce_trybe_orders set lease_until=now()-interval '1 second' where invoice_id=$1", [target.invoice_id]);
  assert.equal(await finish(target, 'accepted'), false, 'expired claim cannot acknowledge');
  const [again] = await claim();
  assert.equal(again.invoice_id, target.invoice_id);
  assert.equal(again.attempts, 2);
  assert.notEqual(again.claim_token, target.claim_token);
  assert.equal(await finish(target, 'accepted'), false, 'stale token cannot acknowledge renewed lease');
  assert.equal(await finish(again, 'accepted'), true);
  assert.equal((await queued(target.invoice_id)).state, 'accepted');
  assert.deepEqual(await claim(), []);
});

test('retry waits until the requested time and success is terminal and idempotent', async () => {
  const id = await invoice(); await pay(id);
  const [item] = await claim();
  const retryAt = new Date(Date.now() + 3600000).toISOString();
  assert.equal(await finish(item, 'retry', 'http_429', retryAt), true);
  const held = await queued(id);
  assert.equal(held.state, 'retry');
  assert.equal(held.last_error, 'http_429');
  assert.equal(new Date(held.next_attempt_at).getTime(), new Date(retryAt).getTime());
  assert.equal(held.claim_token, null);
  assert.equal(held.lease_until, null);
  assert.deepEqual(await claim(), []);
  await db.query("update public.commerce_trybe_orders set next_attempt_at=now()-interval '1 second' where invoice_id=$1", [id]);
  const [retry] = await claim();
  assert.equal(retry.attempts, 2);
  assert.equal(await finish(retry, 'accepted'), true);
  assert.equal(await finish(retry, 'retry', 'http_500'), false);
  assert.equal((await queued(id)).last_error, null);
  assert.deepEqual(await claim(), []);
});

test('refund and void skip never-sent orders and hold every possibly sent order for review', async () => {
  for (const status of ['refunded', 'void']) {
    const unsent = await invoice(); await pay(unsent);
    await db.query('update public.commerce_invoices set status=$2 where id=$1', [unsent, status]);
    const skipped = await queued(unsent);
    assert.equal(skipped.state, 'skipped');
    assert.equal(skipped.last_error, 'order_no_longer_paid');
    assert.deepEqual(await claim(), []);
    for (const outcome of ['sending', 'accepted', 'retry']) {
      const id = await invoice(); await pay(id);
      const [item] = await claim();
      if (outcome !== 'sending') await finish(item, outcome, outcome === 'retry' ? 'timeout' : null);
      await db.query('update public.commerce_invoices set status=$2 where id=$1', [id, status]);
      const held = await queued(id);
      assert.equal(held.state, 'needs_review', `${status}: ${outcome}`);
      assert.equal(held.last_error, 'refund_reversal_not_supported');
      assert.equal(held.claim_token, null);
      assert.equal(held.lease_until, null);
      assert.equal(await finish(item, 'accepted'), false);
      assert.deepEqual(await claim(), []);
    }
  }
});

test('worker rejects malformed outcomes and stores only bounded diagnostic codes', async () => {
  const id = await invoice(); await pay(id);
  const [item] = await claim();
  for (const outcome of ['queued', 'skipped', null]) {
    await assert.rejects(finish(item, outcome), /Invalid Trybe delivery result/);
  }
  for (const error of ['private@example.invalid', 'API key: secret', 'a'.repeat(101)]) {
    await assert.rejects(finish(item, 'retry', error), /Invalid Trybe delivery result/);
  }
  assert.equal((await queued(id)).state, 'sending');
  assert.equal(await finish(item, 'needs_review', 'invalid_snapshot'), true);
  assert.deepEqual(await claim(), []);
});

test('outbox and privileged RPCs are unavailable to browser roles', async () => {
  const grants = (await db.query(`select
    (select relrowsecurity from pg_class where oid='public.commerce_trybe_orders'::regclass) rls,
    has_table_privilege('anon','public.commerce_trybe_orders','SELECT') anon_read,
    has_table_privilege('authenticated','public.commerce_trybe_orders','SELECT') auth_read,
    has_table_privilege('service_role','public.commerce_trybe_orders','SELECT') service_read,
    has_table_privilege('service_role','public.commerce_trybe_orders','UPDATE') service_update,
    has_function_privilege('anon','public.commerce_claim_trybe_orders(integer)','EXECUTE') anon_claim,
    has_function_privilege('authenticated','public.commerce_claim_trybe_orders(integer)','EXECUTE') auth_claim,
    has_function_privilege('service_role','public.commerce_claim_trybe_orders(integer)','EXECUTE') service_claim,
    has_function_privilege('anon','public.commerce_finish_trybe_order(uuid,uuid,text,text,timestamptz)','EXECUTE') anon_finish,
    has_function_privilege('authenticated','public.commerce_finish_trybe_order(uuid,uuid,text,text,timestamptz)','EXECUTE') auth_finish,
    has_function_privilege('service_role','public.commerce_finish_trybe_order(uuid,uuid,text,text,timestamptz)','EXECUTE') service_finish
  `)).rows[0];
  assert.deepEqual(grants, {rls: true, anon_read: false, auth_read: false, service_read: true,
    service_update: false, anon_claim: false, auth_claim: false, service_claim: true,
    anon_finish: false, auth_finish: false, service_finish: true});
  for (const role of ['anon', 'authenticated']) {
    await db.exec('set role ' + role);
    try {
      await assert.rejects(claim(), /permission denied/);
      await assert.rejects(db.query('select * from public.commerce_trybe_orders'), /permission denied/);
    } finally { await db.exec('reset role'); }
  }
  await db.exec('set role service_role');
  try { assert.deepEqual(await claim(), []); } finally { await db.exec('reset role'); }
});

test('Trybe wakes the existing signed worker only when due, using no new cron or reusable credentials', async () => {
  assert.equal(await dispatch(), null);
  const id = await invoice(); await pay(id);
  assert.equal(await dispatch(), null, 'missing worker secret must not dispatch');
  await db.exec("insert into vault.decrypted_secrets values('altapure_invoice_worker',repeat('x',40))");
  assert.equal(await dispatch(), 1);
  const sent = (await db.query('select * from net.calls')).rows[0];
  assert.equal(sent.url, 'https://getpurelabs.com/api/customer-config?commerce=worker');
  assert.equal(sent.timeout_ms, 55000);
  assert.deepEqual(sent.body, {});
  assert.equal(sent.headers['x-commerce-job-signature'], 'a'.repeat(64));
  assert.match(sent.headers['x-commerce-job-time'], /^\d+$/);
  assert.match(sent.headers['x-commerce-job-nonce'], /^[a-f0-9-]{36}$/);
  assert.equal(JSON.stringify(sent).includes('x'.repeat(40)), false);
  assert.equal(JSON.stringify(sent).includes('private@example.invalid'), false);
  const [item] = await claim();
  assert.equal(await dispatch(), null, 'active lease does not repeatedly wake worker');
  await finish(item, 'retry', 'http_429', new Date(Date.now() + 3600000).toISOString());
  assert.equal(await dispatch(), null, 'future retry does not wake worker');
  assert.equal((await db.query('select count(*)::int n from net.calls')).rows[0].n, 1);
  assert.equal((await db.query("select to_regnamespace('cron') cron")).rows[0].cron, null);
});

test('existing email, supplier, and crypto work still wake the signed worker', async () => {
  await db.exec("insert into vault.decrypted_secrets values('altapure_invoice_worker',repeat('x',40))");
  await db.exec("insert into public.commerce_notifications values('failed',now())");
  assert.equal(await dispatch(), 1);
  await db.exec('truncate public.commerce_notifications');
  await db.exec("insert into public.commerce_supplier_jobs values('queued',now(),null)");
  assert.equal(await dispatch(), null, 'supplier remains disabled until verified');
  await db.exec('insert into public.commerce_supplier_settings values(true,now(),10000)');
  assert.equal(await dispatch(), 2);
  await db.exec('truncate public.commerce_supplier_jobs,public.commerce_supplier_settings');
  await db.exec("insert into public.commerce_polygon_usdc_intents values('submitted',now())");
  assert.equal(await dispatch(), null, 'existing crypto minimum age remains');
  await db.exec("update public.commerce_polygon_usdc_intents set updated_at=now()-interval '1 minute'");
  assert.equal(await dispatch(), 3);
});
