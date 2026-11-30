'use strict';
// Disposable PostgreSQL only. No production database, account keys or provider calls.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const { PGlite } = require('@electric-sql/pglite');
const root = path.join(__dirname, '..');
const migration = '20261130220438_pure_studio_operator_release_one.sql';
const owner = 'a'.repeat(64), team = 'b'.repeat(64);
const hash = s => createHash('sha256').update(s).digest('hex');
let pg;

async function rpc(action, data = {}, actor = owner) {
  return (await pg.query('select public.pure_operator_rpc($1,$2,$3::jsonb) result', [actor, action, JSON.stringify(data)])).rows[0].result;
}
async function asPostgres(fn) {
  await pg.exec('reset role');
  try { return await fn(); } finally { await pg.exec('set role service_role'); }
}
async function makeRun(extra = {}) {
  const run = await rpc('run_start', { id: randomUUID(), jobId: 'stock-cover', tier: 'T0', model: 'fixture-model', personaVersion: 'test-v1', maxWrites: 1, snapshot: {}, ...extra });
  const claim = await rpc('run_claim', { id: run.id, workerId: randomUUID() });
  return { run: claim.run, leaseToken: claim.leaseToken };
}
async function makeStock(quantity = 20) {
  const id = randomUUID(), sku = 'FIXTURE-' + id.slice(0, 8).toUpperCase();
  await asPostgres(() => pg.query('insert into public.pure_stock_items(id,sku,product_name,quantity) values($1,$2,$3,$4)', [id, sku, 'Fixture research material', quantity]));
  return rpc('inventory_item', { id });
}
async function proposal({ item, state, change = { action: 'adjust', mode: 'remove', quantity: 2, reason: 'Count correction' }, afterOverride, key } = {}) {
  item ||= await makeStock(); state ||= await makeRun();
  const read = await rpc('step_record', { id: state.run.id, leaseToken: state.leaseToken, tool: 'inventory_read', args: { id: item.id }, result: item, ok: true, ms: 1, readTarget: 'inventory:' + item.id, readValue: item });
  const command = { ...change, id: item.id, expected_version: item.version };
  const after = { ...item };
  if (change.action === 'adjust') after.quantity = change.mode === 'set' ? change.quantity : item.quantity + (change.mode === 'add' ? change.quantity : -change.quantity);
  if (change.action === 'update') Object.assign(after, change.item);
  if (change.action === 'archive') after.archived = change.archived;
  const data = { runId: state.run.id, leaseToken: state.leaseToken, tool: 'inventory_' + change.action, target: 'inventory:' + item.id, before: item, after: afterOverride || after,
    payload: { command }, expectedEffect: 'Correct the recorded stock count from its verified count.', rollback: { kind: 'native_stock_restore', target: 'inventory:' + item.id, id: item.id, before: item }, idemKey: key || randomUUID(), readStepId: read.id };
  const approval = await rpc('approval_propose', data);
  return { item, state, read, data, approval };
}
async function approve(p, token = 'rollback-fixture') {
  const run = await rpc('run_get', { id: p.state.run.id });
  if (run.status === 'running') await rpc('run_checkpoint', { id: run.id, leaseToken: p.state.leaseToken, status: 'waiting_approval', output: 'Fixture review complete.' });
  return rpc('native_approve', { id: p.approval.id, decisionId: randomUUID(), rollbackTokenHash: hash(token) });
}

test.before(async () => {
  pg = new PGlite();
  await pg.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema pure_admin;
    create table pure_admin.accounts(owner_hash text primary key, role text not null, active boolean not null);
    insert into pure_admin.accounts values('${owner}','ADMIN',true),('${team}','TEAM',true);
    create table public.commerce_invoices(id uuid primary key, customer_id uuid, public_order_number text, status text, currency text, total_cents int, shipping_cents int, tax_cents int, created_at timestamptz default now(), updated_at timestamptz default now(), expires_at timestamptz, paid_at timestamptz);
    create table public.commerce_fulfillment_items(invoice_id uuid, variant_key text, item jsonb);
    create table public.store_orders(id uuid primary key,payment_status text,paid_at timestamptz,currency text,total_cents int,shipping_cents int,tax_cents int);
    create table public.store_order_items(order_id uuid,product_id text,variant_size text,quantity int);
    alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;`);
  await pg.exec(fs.readFileSync(path.join(root, 'supabase/migrations/20261118024600_pure_standalone_inventory.sql'), 'utf8'));
  await pg.exec(fs.readFileSync(path.join(root, 'supabase/migrations', migration), 'utf8'));
  await pg.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({ role: 'service_role' })]);
  await pg.exec('set role service_role');
  await rpc('persona_ensure', { version: 'test-v1', rules: 'Fixture operator rules.' });
});
test.after(async () => { await pg?.close(); });

test('operator app has only RPC grants; anonymous and TEAM execution is denied', async () => {
  for (const table of ['personas', 'agent_runs', 'agent_steps', 'approvals', 'tool_audit', 'queue_state', 'webhook_receipts', 'stock_variant_links', 'v_stock_cover']) {
    await assert.rejects(pg.query('select * from pure_operator.' + table), e => e.code === '42501');
  }
  const policies = await asPostgres(() => pg.query("select relname,relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='pure_operator' and relkind='r'"));
  assert.equal(policies.rows.length, 8);
  assert.ok(policies.rows.every(r => r.relrowsecurity));
  await assert.rejects(rpc('run_list', {}, team), e => e.code === '42501');
  await pg.exec('reset role; set role anon');
  await assert.rejects(rpc('queue_get'), e => e.code === '42501');
  await pg.exec('reset role; set role service_role');
});

test('persona versions are immutable and active selection is unique', async () => {
  const p = await rpc('persona_get'); assert.equal(p.version, 'test-v1');
  await assert.rejects(rpc('persona_ensure', { version: 'test-v1', rules: 'Changed rules.' }), e => e.code === '40001');
  assert.equal((await rpc('persona_get')).rules, 'Fixture operator rules.');
});

test('full snapshot persists before inference, preserves context and freezes before the first model hop', async () => {
  const input = { id: randomUUID(), jobId: 'stock-cover', tier: 'T0', model: null, personaVersion: 'test-v1', maxWrites: 1,
    snapshot: { context: { message: 'Check verified stock.' }, job: { id: 'stock-cover', tier: 'T0', max_writes: 1 }, data: null } };
  const run = await rpc('run_start', input), claim = await rpc('run_claim', { id: run.id, workerId: randomUUID() });
  const snapshot = { ...input.snapshot, data: { stock_cover: { data: [], coverage_days: null } }, balance: { usd: 3, checked_at: '2026-11-30T22:00:00Z' }, catalog_checked_at: '2026-11-30T22:00:00Z' };
  await assert.rejects(rpc('run_checkpoint', { id: run.id, leaseToken: claim.leaseToken, status: 'running', snapshot: { ...snapshot, context: { message: 'Changed request' } } }), e => e.code === '40001');
  await rpc('run_checkpoint', { id: run.id, leaseToken: claim.leaseToken, status: 'running', snapshot });
  assert.deepEqual((await rpc('run_get', { id: run.id })).snapshot_json, snapshot);
  assert.equal((await rpc('run_start', input)).id, run.id, 'Initial request stays idempotent after the runtime snapshot is filled');
  await assert.rejects(rpc('run_checkpoint', { id: run.id, leaseToken: claim.leaseToken, status: 'running', snapshot: { ...snapshot, data: { altered: true } } }), e => e.code === '40001');
  await rpc('hop_reserve', { id: run.id, leaseToken: claim.leaseToken, maxCostUsd: 0 });
  await assert.rejects(rpc('run_checkpoint', { id: run.id, leaseToken: claim.leaseToken, status: 'running', snapshot }), e => e.code === '40001');
});

test('thread history is filtered before the global row limit', async () => {
  const thread = randomUUID();
  const saved = await makeRun({ snapshot: { context: { thread_id: thread }, data: null } });
  await makeRun({ snapshot: { context: { thread_id: randomUUID() }, data: null } });
  const rows = await rpc('run_list', { threadId: thread, limit: 1 });
  assert.deepEqual(rows.map(r => r.id), [saved.run.id]);
});

test('reservations count against the cost cap; confirmed usage refunds the unused reserve exactly once', async () => {
  const { run, leaseToken } = await makeRun();
  const step = await rpc('hop_reserve', { id: run.id, leaseToken, tool: 'model', kind: 'model', args: {}, maxCostUsd: 0.3 });
  assert.equal(step.remainingCostUsd, 0.05);
  const receipt = { id: run.id, leaseToken, stepId: step.stepId, ok: true, result: { text: 'Fixture result' }, actualCostUsd: 0.1, usage: { prompt_tokens: 500, completion_tokens: 200 }, ms: 2 };
  assert.equal((await rpc('hop_finish', receipt)).cost_usd, 0.1);
  assert.equal((await rpc('hop_finish', receipt)).cost_usd, 0.1);
  const usage = await asPostgres(() => pg.query('select usage_json from pure_operator.agent_steps where id=$1', [step.stepId]));
  assert.deepEqual(usage.rows[0].usage_json, receipt.usage);
  const capped = await rpc('hop_reserve', { id: run.id, leaseToken, maxCostUsd: 0.3 });
  assert.equal(capped.capped, true);
  const final = await rpc('run_get', { id: run.id });
  assert.equal(final.status, 'capped'); assert.equal(final.cost_usd, 0.1); assert.equal(final.reserved_usd, 0);
});

test('hop 9 is capped and a stale worker cannot replay its reserved model call', async () => {
  const state = await makeRun();
  for (let i = 0; i < 8; i++) {
    await rpc('step_record', { id: state.run.id, leaseToken: state.leaseToken, tool: 'fixture_read', args: {}, result: {}, ok: true, ms: 0 });
    assert.equal((await rpc('run_get', { id: state.run.id })).hops, i, 'Tool logs do not consume model hops');
    const step = await rpc('hop_reserve', { id: state.run.id, leaseToken: state.leaseToken, kind: 'model', maxCostUsd: 0 });
    await rpc('hop_finish', { id: state.run.id, leaseToken: state.leaseToken, stepId: step.stepId, ok: true, result: {}, actualCostUsd: 0 });
  }
  assert.equal((await rpc('hop_reserve', { id: state.run.id, leaseToken: state.leaseToken, maxCostUsd: 0 })).capped, true);
  const stale = await makeRun();
  await rpc('hop_reserve', { id: stale.run.id, leaseToken: stale.leaseToken, maxCostUsd: 0.2 });
  await asPostgres(() => pg.query("update pure_operator.agent_runs set lease_until=now()-interval '1 second' where id=$1", [stale.run.id]));
  const recovered = await rpc('run_claim', { id: stale.run.id, workerId: randomUUID() });
  assert.equal(recovered.claimed, false); assert.equal(recovered.run.status, 'capped');
  assert.equal(recovered.run.cost_usd, 0.2); assert.equal(recovered.run.cost_basis, 'reservation');
});

test('approval binds the exact successful read in this run, idempotency content and write cap', async () => {
  const p = await proposal();
  assert.equal((await rpc('approval_propose', p.data)).id, p.approval.id);
  await assert.rejects(rpc('approval_propose', { ...p.data, expectedEffect: 'Different effect' }), e => e.code === '23505');
  await assert.rejects(rpc('approval_propose', { ...p.data, idemKey: randomUUID(), before: { ...p.item, quantity: 99 } }), e => e.code === '40001');
  await assert.rejects(rpc('approval_propose', { ...p.data, idemKey: randomUUID() }), e => e.code === '54000');
  const other = await makeRun();
  await assert.rejects(rpc('approval_propose', { ...p.data, runId: other.run.id, leaseToken: other.leaseToken, idemKey: randomUUID() }), e => e.code === '40001');
  assert.equal((await rpc('inventory_item', { id: p.item.id })).quantity, p.item.quantity);
});

test('cancelling a run leaves proposed inventory writes unapplied', async () => {
  const p = await proposal();
  await rpc('run_cancel', { id: p.state.run.id });
  await assert.rejects(approve(p), e => ['40001', '57014'].includes(e.code));
  assert.equal((await rpc('inventory_item', { id: p.item.id })).quantity, p.item.quantity);
  assert.equal((await rpc('approval_get', { id: p.approval.id })).status, 'cancelled');
});

test('every stopped terminal checkpoint cancels pending approvals and removes them from the actionable Queue', async () => {
  const baseline = (await rpc('queue_get')).pending_count;
  for (const status of ['failed', 'capped', 'lint_dead', 'cancelled']) {
    const p = await proposal();
    assert.equal((await rpc('queue_get')).pending_count, baseline + 1);
    await rpc('run_checkpoint', { id: p.state.run.id, leaseToken: p.state.leaseToken, status, reason: 'Fixture terminal condition.' });
    assert.equal((await rpc('approval_get', { id: p.approval.id })).status, 'cancelled', status);
    assert.equal((await rpc('queue_get')).pending_count, baseline, status);
    assert.equal((await rpc('inventory_item', { id: p.item.id })).quantity, p.item.quantity, status);
  }
});

test('a reported charge above the cost cap settles the receipt and cancels pending approvals atomically', async () => {
  const baseline = (await rpc('queue_get')).pending_count;
  const p = await proposal();
  const hop = await rpc('hop_reserve', { id: p.state.run.id, leaseToken: p.state.leaseToken, maxCostUsd: 0.1 });
  const run = await rpc('hop_finish', { id: p.state.run.id, leaseToken: p.state.leaseToken, stepId: hop.stepId, ok: true, result: {}, actualCostUsd: 0.36 });
  assert.equal(run.status, 'capped'); assert.equal(run.cost_usd, 0.36); assert.equal(run.reserved_usd, 0); assert.ok(run.finished_at);
  assert.equal((await rpc('approval_get', { id: p.approval.id })).status, 'cancelled');
  assert.equal((await rpc('queue_get')).pending_count, baseline);
  assert.equal((await rpc('inventory_item', { id: p.item.id })).quantity, p.item.quantity);
});

test('running and failed runs cannot execute proposals; completed evidence unlocks approval', async () => {
  const p = await proposal();
  const args = { id: p.approval.id, decisionId: randomUUID(), rollbackTokenHash: hash('rollback-fixture') };
  await assert.rejects(rpc('native_approve', args), e => e.code === '40001');
  await assert.rejects(rpc('approval_claim', { id: p.approval.id, decisionId: randomUUID() }), e => e.code === '40001');
  await rpc('run_checkpoint', { id: p.state.run.id, leaseToken: p.state.leaseToken, status: 'failed', reason: 'Verification failed.' });
  await assert.rejects(rpc('native_approve', args), e => e.code === '40001');
  assert.equal((await rpc('approval_get', { id: p.approval.id })).status, 'cancelled');
  assert.equal((await rpc('inventory_item', { id: p.item.id })).quantity, 20);
  const complete = await proposal();
  await rpc('run_checkpoint', { id: complete.state.run.id, leaseToken: complete.state.leaseToken, status: 'completed', output: 'Verified result.' });
  assert.equal((await approve(complete)).approval.status, 'approved');
});

test('native approval, inventory event and audit commit once; rollback restores state and also deduplicates', async () => {
  const p = await proposal();
  const first = await approve(p); assert.equal(first.alreadyApplied, false); assert.equal(first.result.item.quantity, 18);
  assert.equal((await approve(p)).alreadyApplied, true);
  const run = await rpc('run_get', { id: p.state.run.id }); assert.equal(run.write_count, 1); assert.equal(run.status, 'completed');
  const rollback = await rpc('native_rollback', { id: p.approval.id, tokenHash: hash('rollback-fixture') });
  assert.equal(rollback.result.item.quantity, 20); assert.equal(rollback.result.item.version, 3);
  assert.equal((await rpc('native_rollback', { id: p.approval.id, tokenHash: hash('rollback-fixture') })).alreadyApplied, true);
  const audit = await asPostgres(() => pg.query('select phase,expected_effect,rollback_json,idem_key from pure_operator.tool_audit where approval_id=$1 order by created_at', [p.approval.id]));
  assert.equal(audit.rows.length, 2); assert.deepEqual(new Set(audit.rows.map(x => x.phase)), new Set(['execute', 'rollback']));
  assert.ok(audit.rows.every(x => x.expected_effect && x.rollback_json && x.idem_key));
});

test('only the final resolved decision completes a waiting run; rejection closes work without reopening stopped runs', async () => {
  const state = await makeRun({ maxWrites: 2 });
  const first = await proposal({ state }), second = await proposal({ state });
  await rpc('run_checkpoint', { id: state.run.id, leaseToken: state.leaseToken, status: 'waiting_approval' });
  await rpc('approval_reject', { id: first.approval.id, note: 'Declined fixture correction.' });
  assert.equal((await rpc('run_get', { id: state.run.id })).status, 'waiting_approval');
  await approve(second);
  assert.equal((await rpc('run_get', { id: state.run.id })).status, 'completed');
  assert.equal((await rpc('inventory_item', { id: first.item.id })).quantity, first.item.quantity);

  const rejected = await proposal();
  await rpc('run_checkpoint', { id: rejected.state.run.id, leaseToken: rejected.state.leaseToken, status: 'waiting_approval' });
  await rpc('approval_reject', { id: rejected.approval.id, note: 'No change authorized.' });
  assert.equal((await rpc('run_get', { id: rejected.state.run.id })).status, 'completed');
  assert.equal((await rpc('inventory_item', { id: rejected.item.id })).quantity, rejected.item.quantity);

  for (const status of ['failed', 'capped', 'lint_dead', 'cancelled']) {
    const stopped = await makeRun();
    await rpc('run_checkpoint', { id: stopped.run.id, leaseToken: stopped.leaseToken, status });
    await asPostgres(() => pg.query('select pure_operator.complete_decided_run($1)', [stopped.run.id]));
    assert.equal((await rpc('run_get', { id: stopped.run.id })).status, status);
  }
});

test('an invalid post-state rolls back stock, stock receipts and operator audit in the same transaction', async () => {
  const item = await makeStock(); const p = await proposal({ item, afterOverride: { ...item, quantity: 99 } });
  await assert.rejects(approve(p), e => e.code === '40001');
  assert.deepEqual(await rpc('inventory_item', { id: item.id }), item);
  assert.equal((await rpc('approval_get', { id: p.approval.id })).status, 'pending');
  const rows = await asPostgres(() => pg.query('select (select count(*) from public.pure_stock_requests where request_id=$1) receipts,(select count(*) from pure_operator.tool_audit where approval_id=$1) audits', [p.approval.id]));
  assert.equal(Number(rows.rows[0].receipts), 0); assert.equal(Number(rows.rows[0].audits), 0);
});

test('explicit transaction cancellation after executing native work leaves no partial write', async () => {
  const p = await proposal();
  await pg.exec('begin');
  await approve(p);
  await pg.exec('rollback');
  assert.deepEqual(await rpc('inventory_item', { id: p.item.id }), p.item);
  assert.equal((await rpc('approval_get', { id: p.approval.id })).status, 'pending');
  assert.equal((await rpc('run_get', { id: p.state.run.id })).write_count, 0);
});

test('rollback refuses wrong tokens and changes made after approval', async () => {
  const p = await proposal(); await approve(p);
  await assert.rejects(rpc('native_rollback', { id: p.approval.id, tokenHash: hash('wrong') }), e => e.code === '42501');
  await asPostgres(() => pg.query('update public.pure_stock_items set quantity=quantity+1,version=version+1 where id=$1', [p.item.id]));
  await assert.rejects(rpc('native_rollback', { id: p.approval.id, tokenHash: hash('rollback-fixture') }), e => e.code === '40001');
  assert.equal((await rpc('inventory_item', { id: p.item.id })).quantity, 19);
  assert.equal((await rpc('approval_get', { id: p.approval.id })).status, 'approved');
});

test('native updates and archive actions restore the fields actually changed', async () => {
  for (const change of [{ action: 'update', item: { minimum: 8, notes: 'Counted locally' }, reason: 'Change reorder threshold' }, { action: 'archive', archived: true, reason: 'Archive an inactive stock row' }]) {
    const p = await proposal({ change }); await approve(p);
    const rollback = await rpc('native_rollback', { id: p.approval.id, tokenHash: hash('rollback-fixture') });
    const { version: ignored, updated_at: ignoredTime, ...restored } = rollback.result.item;
    const { version: originalVersion, updated_at: originalTime, ...original } = p.item;
    assert.deepEqual(restored, original);
  }
});

test('external claims are single-dispatch and expired execution remains uncertain', async () => {
  const p = await proposal();
  await rpc('run_checkpoint', { id: p.state.run.id, leaseToken: p.state.leaseToken, status: 'waiting_approval' });
  const one = await rpc('approval_claim', { id: p.approval.id, decisionId: randomUUID() });
  assert.equal(one.claimed, true); assert.ok(one.claimToken);
  const two = await rpc('approval_claim', { id: p.approval.id, decisionId: randomUUID() });
  assert.equal(two.claimed, false); assert.equal(two.claimToken, null);
  await asPostgres(() => pg.query("update pure_operator.approvals set claimed_at=now()-interval '6 minutes' where id=$1", [p.approval.id]));
  const three = await rpc('approval_claim', { id: p.approval.id, decisionId: randomUUID() });
  assert.equal(three.claimed, false); assert.equal(three.approval.status, 'uncertain');
  assert.equal((await rpc('inventory_item', { id: p.item.id })).quantity, 20);
});

test('stock cover leaves unmapped demand null and counts paid physical units, including BOGO, over 14 days', async () => {
  const item = await makeStock(28);
  const unknown = await asPostgres(() => pg.query('select avg_daily_units_14d from pure_operator.v_stock_cover where id=$1', [item.id]));
  assert.equal(unknown.rows[0].avg_daily_units_14d, null);
  await asPostgres(async () => {
    await pg.query('insert into pure_operator.stock_variant_links(stock_item_id,variant_key,confirmed_by) values($1,$2,$3)', [item.id, 'fixture-id|5 mg', owner]);
    for (const [days, status, qty] of [[1, 'paid', 14], [4, 'shipped', 14], [20, 'paid', 100], [1, 'accepted', 100]]) {
      const invoice = randomUUID();
      await pg.query("insert into public.commerce_invoices(id,status,paid_at,currency,total_cents,shipping_cents,tax_cents) values($1,$2,now()-($3||' days')::interval,'USD',1000,0,0)", [invoice, status, String(days)]);
      await pg.query('insert into public.commerce_fulfillment_items values($1,$2,$3::jsonb)', [invoice, 'fixture-id|5 mg', JSON.stringify({ qty, bogo_free_qty: qty / 2 })]);
    }
  });
  const snapshot = await rpc('snapshot', { names: ['stock_cover', 'margin_14d', 'catalog_prices'] });
  const stock = snapshot.stock_cover.data.find(r => r.id === item.id);
  assert.equal(stock.avg_daily_units_14d, 2); assert.equal(stock.stock_cover_days, 14);
  assert.equal(snapshot.margin_14d.data.contribution_usd, null);
  assert.equal(snapshot.catalog_prices.data, null); assert.equal(snapshot.catalog_prices.source, null);
});

test('stock snapshots expose the 20-row rank and omitted scope while zero and unknown demand remain distinct', async () => {
  const zero = await makeStock(12);
  await asPostgres(() => pg.query('insert into pure_operator.stock_variant_links(stock_item_id,variant_key,confirmed_by) values($1,$2,$3)', [zero.id, 'fixture-zero|5 mg', owner]));
  const unknown = await makeStock(12);
  for (let index = 0; index < 25; index++) {
    const item = await makeStock(index + 1), invoice = randomUUID(), variant = 'fixture-ranked-' + index + '|5 mg';
    await asPostgres(async () => {
      await pg.query('insert into pure_operator.stock_variant_links(stock_item_id,variant_key,confirmed_by) values($1,$2,$3)', [item.id, variant, owner]);
      await pg.query("insert into public.commerce_invoices(id,status,paid_at,currency,total_cents,shipping_cents,tax_cents) values($1,'paid',now()-interval '1 day','USD',1000,0,0)", [invoice]);
      await pg.query('insert into public.commerce_fulfillment_items values($1,$2,$3::jsonb)', [invoice, variant, JSON.stringify({ qty: 14 })]);
    });
  }
  const block = (await rpc('snapshot', { names: ['stock_cover'] })).stock_cover;
  const expected = await asPostgres(() => pg.query('select id from pure_operator.v_stock_cover order by stock_cover_days asc nulls last,id limit 20'));
  const counted = await asPostgres(() => pg.query('select count(*)::int total from public.pure_stock_items where not archived'));
  assert.equal(block.row_limit, 20); assert.equal(block.data.length, 20); assert.equal(block.truncated, true);
  assert.equal(block.total_rows, counted.rows[0].total);
  assert.deepEqual(block.data.map(row => row.id), expected.rows.map(row => row.id));
  assert.match(block.units_basis, /item\.qty including complimentary units/);
  assert.match(block.rank_by, /stock_cover_days asc nulls last/);
  const distinction = await asPostgres(() => pg.query('select id,avg_daily_units_14d,stock_cover_days from pure_operator.v_stock_cover where id=any($1::uuid[])', [[zero.id, unknown.id]]));
  assert.equal(Number(distinction.rows.find(row => row.id === zero.id).avg_daily_units_14d), 0);
  assert.equal(distinction.rows.find(row => row.id === unknown.id).avg_daily_units_14d, null);
  assert.ok(distinction.rows.every(row => row.stock_cover_days === null));
});

test('queue halt persists and never auto-resumes; write audit rejects null metadata and modification', async () => {
  await rpc('queue_halt', { reason: 'Balance is below the configured floor.' });
  assert.equal((await rpc('queue_get')).halted, true);
  const capped = await rpc('run_start', { id: randomUUID(), jobId: 'daily-brief', tier: 'T0', model: null, snapshot: {} });
  assert.equal(capped.status, 'capped'); assert.equal(capped.cost_usd, 0);
  await assert.rejects(rpc('queue_resume', { reason: 'Balance recovered.' }), e => e.code === '22023');
  await rpc('queue_resume', { decisionId: randomUUID(), reason: 'ADMIN explicitly resumed the queue after funding.' });
  assert.equal((await rpc('queue_get')).halted, false);
  const p = await proposal(); await approve(p);
  await asPostgres(async () => {
    await assert.rejects(pg.query("insert into pure_operator.tool_audit(run_id,approval_id,tool,write,phase) values($1,$2,'fixture',true,'rollback')", [p.state.run.id, p.approval.id]), e => e.code === '23514');
    await assert.rejects(pg.query('update pure_operator.tool_audit set tool=$1 where approval_id=$2', ['tamper', p.approval.id]), e => e.code === '42501');
  });
});

test('verified webhook receipts deduplicate by provider and reject event content drift without order mutation', async () => {
  const receipt = { provider: 'stripe', eventId: 'evt_fixture', digest: hash('signed fixture body'), payload: { type: 'fixture.test', id: 'evt_fixture' } };
  const first = await rpc('webhook_record', receipt);
  assert.equal(first.received, true); assert.equal(first.duplicate, false);
  const duplicate = await rpc('webhook_record', receipt);
  assert.equal(duplicate.id, first.id); assert.equal(duplicate.duplicate, true);
  await assert.rejects(rpc('webhook_record', { ...receipt, digest: hash('different signed body') }), e => e.code === '23505');
  assert.equal((await rpc('webhook_record', { ...receipt, provider: 'shippo' })).duplicate, false);
});

test('uncertain rollback never becomes a second dispatch on a retry', async () => {
  const p = await proposal(); await approve(p);
  const claim = await rpc('rollback_claim', { id: p.approval.id, tokenHash: hash('rollback-fixture') });
  assert.equal(claim.claimed, true);
  const uncertain = await rpc('rollback_uncertain', { id: p.approval.id, claimToken: claim.claimToken, reason: 'Provider acknowledgement missing.' });
  assert.equal(uncertain.status, 'rollback_uncertain');
  const repeated = await rpc('rollback_claim', { id: p.approval.id, tokenHash: hash('rollback-fixture') });
  assert.equal(repeated.claimed, false); assert.equal(repeated.claimToken, null);
});
