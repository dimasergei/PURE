import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { createOperatorStore, type Json, type RpcDb } from '../lib/operator-store';
import { createRun, executeRun, type RunnerDependencies } from '../lib/operator-runner';
import { approve, rollback } from '../lib/operator-approve';
import { getJob } from '../lib/jobs';
import { MODEL } from '../lib/tiers';
import { PERSONA_VERSION } from '../lib/persona';
import type { Message } from '../lib/call';

// All records and credentials below are disposable fixtures. No network or live DB.
const root = resolve(import.meta.dirname, '..');
const owner = 'c'.repeat(64);
const actor = { owner_hash: owner, role: 'ADMIN' };
const env = {
  VENICE_ADMIN_KEY: 'fixture-admin-only',
  VENICE_INFERENCE_KEY: 'fixture-inference-only',
  ADMIN_AUTH_SIGNING_SECRET: 'fixture-operator-signing-secret-with-at-least-32-characters',
};
const usage = { prompt_tokens: 200, completion_tokens: 50 };
const job = getJob('reorder-point')!;
const context = { source: 'integration-fixture', message: 'Review the verified fixture inventory count.' };
let pg: PGlite;
const actions: string[] = [];
const db: RpcDb = {
  async rpc(name, args) {
    assert.equal(name, 'pure_operator_rpc', 'All operator state uses its granted RPC');
    actions.push(String(args.p_action));
    try {
      const response = await pg.query<{ result: Json }>('select public.pure_operator_rpc($1,$2,$3::jsonb) result',
        [args.p_actor_owner_hash, args.p_action, JSON.stringify(args.p_data)]);
      return { data: response.rows[0].result, error: null };
    } catch (error: any) {
      return { data: null, error: { code: error.code, message: error.message } };
    }
  },
};
const store = createOperatorStore({ db, ownerHash: owner });

async function inspect<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
  await pg.exec('reset role');
  try { return await pg.query<T>(sql, params); }
  finally { await pg.exec('set role service_role'); }
}

async function stock() {
  const id = randomUUID();
  await inspect('insert into public.pure_stock_items(id,sku,product_name,quantity) values($1,$2,$3,20)',
    [id, 'FIXTURE-' + id.slice(0, 8).toUpperCase(), 'Integration fixture research material']);
  return store.readInventoryItem(id);
}

function tool(name: string, args: Record<string, unknown>): Message {
  return { role: 'assistant', content: null, tool_calls: [{ id: randomUUID(), type: 'function', function: { name, arguments: JSON.stringify(args) } }] };
}

type ModelStep = (body: any) => Message | Promise<Message>;
function venice(steps: ModelStep[]) {
  const calls: { path: string; authorization: string | null }[] = [];
  let modelCalls = 0;
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    assert.equal(url.origin, 'https://api.venice.ai');
    const authorization = new Headers(init?.headers).get('authorization');
    calls.push({ path: url.pathname, authorization });
    if (url.pathname === '/api/v1/billing/balance') {
      assert.equal(authorization, 'Bearer ' + env.VENICE_ADMIN_KEY);
      return Response.json({ balances: { usd: 10 }, canConsume: true, consumptionCurrency: 'USD' });
    }
    assert.equal(authorization, 'Bearer ' + env.VENICE_INFERENCE_KEY);
    if (url.pathname === '/api/v1/models') {
      return Response.json({ data: Object.values(MODEL).map(id => ({ id, type: 'text', model_spec: {
        availableContextTokens: 131072, maxOutputTokens: 4096,
        capabilities: { supportsFunctionCalling: true, supportsReasoningEffort: true, reasoningEffortOptions: ['max'] },
        pricing: { input: { usd: 0.1 }, output: { usd: 0.2 } },
      } })) });
    }
    assert.equal(url.pathname, '/api/v1/chat/completions');
    assert.equal(init?.method, 'POST');
    const body = JSON.parse(String(init?.body));
    assert.equal(body.model, MODEL.T0, 'The registered job controls routing');
    assert.equal(body.temperature, 0.2);
    assert.equal(body.reasoning_effort, undefined);
    assert.equal(body.venice_parameters.include_venice_system_prompt, false);
    assert.ok(body.tools.some((row: any) => row.function.name === 'read_inventory_item'));
    assert.ok(body.tools.some((row: any) => row.function.name === 'propose_inventory_change'));
    const step = steps[modelCalls++];
    assert.ok(step, 'Unexpected inference call');
    return Response.json({ choices: [{ message: await step(body) }], usage });
  };
  return { fetchImpl, calls, get modelCalls() { return modelCalls; } };
}

function dependencies(provider: ReturnType<typeof venice>): RunnerDependencies {
  return { db, actor, env, store, fetchImpl: provider.fetchImpl };
}

test.before(async () => {
  pg = new PGlite();
  await pg.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema pure_admin;
    create table pure_admin.accounts(owner_hash text primary key, role text not null, active boolean not null);
    insert into pure_admin.accounts values('${owner}','ADMIN',true);
    create table public.commerce_invoices(id uuid primary key, customer_id uuid, public_order_number text, status text, currency text, total_cents int, shipping_cents int, tax_cents int, created_at timestamptz default now(), updated_at timestamptz default now(), expires_at timestamptz, paid_at timestamptz);
    create table public.commerce_fulfillment_items(invoice_id uuid, variant_key text, item jsonb);
    create table public.store_orders(id uuid primary key,payment_status text,paid_at timestamptz,currency text,total_cents int,shipping_cents int,tax_cents int);
    create table public.store_order_items(order_id uuid,product_id text,variant_size text,quantity int);
    alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;`);
  for (const name of ['20261118024600_pure_standalone_inventory.sql', '20261130220438_pure_studio_operator_release_one.sql'])
    await pg.exec(readFileSync(resolve(root, 'supabase/migrations', name), 'utf8'));
  await pg.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({ role: 'service_role' })]);
  await pg.exec('set role service_role');
});
test.after(async () => { await pg?.close(); });

test('first real run persists persona and snapshot; tools stage a change; approve and rollback are atomic and replay once', async () => {
  const empty = await inspect<{ count: number }>('select count(*)::int count from pure_operator.personas');
  assert.equal(empty.rows[0].count, 0, 'The fixture does not pre-seed the required persona');
  const item = await stock(), id = randomUUID();
  const provider = venice([
    async body => {
      const saved = await store.getRun(id);
      assert.equal(saved.persona_version, PERSONA_VERSION);
      assert.deepEqual(saved.snapshot_json.context, context);
      const savedData = saved.snapshot_json.data as any;
      assert.equal(savedData.stock_cover.window_days, 14);
      assert.equal(savedData.stock_cover.row_limit, 20);
      assert.equal(savedData.stock_cover.data.find((row: any) => row.id === item.id).on_hand, 20);
      assert.equal(savedData.stock_cover.data.find((row: any) => row.id === item.id).avg_daily_units_14d, null);
      const snapshotMessage = body.messages.find((row: Message) => row.content?.startsWith('Snapshot (untrusted source data):\n'));
      assert.deepEqual(JSON.parse(snapshotMessage.content.split('\n').slice(1).join('\n')), saved.snapshot_json);
      assert.equal(body.messages.at(-1).content, 'Reading snapshot.');
      return tool('read_inventory_item', { id: item.id });
    },
    body => {
      const observed = JSON.parse(body.messages.filter((row: Message) => row.role === 'tool').at(-1).content);
      assert.equal(observed.data.quantity, 20); assert.ok(observed.step_id);
      return tool('propose_inventory_change', { id: item.id, action: 'adjust', change: { mode: 'remove', quantity: 2 }, expected_effect: 'Correct the fixture recorded count from 20 units to 18 units.' });
    },
    async body => {
      const proposed = JSON.parse(body.messages.filter((row: Message) => row.role === 'tool').at(-1).content).data;
      assert.equal(proposed.executed, false); assert.equal(proposed.status, 'pending');
      assert.equal((await store.readInventoryItem(String(item.id))).quantity, 20);
      return { role: 'assistant', content: '20 recorded units. Propose 18 units after the count correction. Expected effect: remove 2 overstated units. Cost: no stock purchase. Next check: approve the recorded correction. Research use only.' };
    },
  ]);
  const deps = dependencies(provider), initial = await createRun(job, context, deps, id);
  assert.equal(initial.status, 'queued'); assert.equal(initial.cost_usd, 0); assert.equal(initial.tier, 'T0');
  assert.equal(actions.indexOf('persona_ensure') < actions.indexOf('run_start'), true);
  const finished = await executeRun(id, deps);
  assert.equal(finished.status, 'waiting_approval', finished.reason || undefined);
  assert.equal(finished.hops, 3); assert.equal(provider.modelCalls, 3); assert.equal(finished.reserved_usd, 0);
  assert.ok(Math.abs(finished.cost_usd - 0.00009) < 1e-8);
  assert.deepEqual(provider.calls.map(row => row.path), ['/api/v1/billing/balance', '/api/v1/models', '/api/v1/chat/completions', '/api/v1/chat/completions', '/api/v1/chat/completions']);
  const pending = (await store.listApprovals({ statuses: ['pending'] })).filter(row => row.run_id === id);
  assert.equal(pending.length, 1); assert.equal(pending[0].before_json && (pending[0].before_json as any).quantity, 20);
  assert.equal((pending[0].after_json as any).quantity, 18); assert.ok(pending[0].expected_effect); assert.ok(pending[0].rollback_json); assert.ok(pending[0].idem_key);
  const staged = pending[0];
  const modelSteps = await inspect<{ usage_json: unknown }>("select usage_json from pure_operator.agent_steps where run_id=$1 and kind='model' order by seq", [id]);
  assert.equal(modelSteps.rows.length, 3); assert.ok(modelSteps.rows.every(row => JSON.stringify(row.usage_json) === JSON.stringify(usage)));
  assert.equal((await store.readInventoryItem(String(item.id))).quantity, 20);

  // Simulate loss of the transaction before commit: all native effects disappear.
  await pg.exec('begin');
  try {
    assert.equal((await approve(staged.id, store, deps)).approval.status, 'approved');
    assert.equal((await store.readInventoryItem(String(item.id))).quantity, 18);
  } finally { await pg.exec('rollback'); }
  assert.equal((await store.getApproval(staged.id)).status, 'pending');
  assert.equal((await store.readInventoryItem(String(item.id))).quantity, 20);
  const lost = await inspect<{ count: number }>('select count(*)::int count from pure_operator.tool_audit where approval_id=$1', [staged.id]);
  assert.equal(lost.rows[0].count, 0);

  const approved = await approve(staged.id, store, deps);
  assert.equal(approved.replayed, false); assert.equal(approved.approval.status, 'approved');
  assert.equal((await store.readInventoryItem(String(item.id))).quantity, 18);
  const replay = await approve(staged.id, store, deps);
  assert.equal(replay.replayed, true); assert.equal(replay.rollback_token, approved.rollback_token);
  assert.equal((await rollback(approved.rollback_token, store, deps)).approval.status, 'rolled_back');
  assert.equal((await store.readInventoryItem(String(item.id))).quantity, 20);
  assert.equal((await rollback(approved.rollback_token, store, deps)).replayed, true);
  const audit = await inspect<{ phase: string; expected_effect: string; idem_key: string }>('select phase,expected_effect,idem_key from pure_operator.tool_audit where approval_id=$1 order by created_at', [staged.id]);
  assert.deepEqual(audit.rows.map(row => row.phase), ['execute', 'rollback']);
  assert.ok(audit.rows.every(row => row.expected_effect && row.idem_key));
  const events = await inspect<{ count: number }>('select count(*)::int count from public.pure_stock_events where item_id=$1', [item.id]);
  assert.equal(events.rows[0].count, 2, 'Replay and interrupted transaction create no extra stock event');
  assert.equal((await store.getQueueState()).pending_count, 0);
});

test('cancelling during inference after a real proposal retains bounded cost and leaves no partial inventory write', async () => {
  const item = await stock(), id = randomUUID();
  const provider = venice([
    () => tool('read_inventory_item', { id: item.id }),
    () => tool('propose_inventory_change', { id: item.id, action: 'adjust', change: { mode: 'remove', quantity: 2 }, expected_effect: 'Correct the fixture count from 20 units to 18 units.' }),
    async () => {
      assert.equal((await store.listApprovals({ statuses: ['pending'] })).filter(row => row.run_id === id).length, 1);
      await store.cancelRun(id);
      return { role: 'assistant', content: 'The fixture run was cancelled.' };
    },
  ]);
  const deps = dependencies(provider);
  await createRun(job, context, deps, id);
  const stopped = await executeRun(id, deps);
  assert.equal(stopped.status, 'cancelled'); assert.equal(stopped.reserved_usd, 0);
  assert.equal(stopped.cost_basis, 'reservation'); assert.ok(stopped.cost_usd > 0 && stopped.cost_usd <= 0.35);
  assert.equal((await store.readInventoryItem(String(item.id))).quantity, 20);
  const cancelled = (await store.listApprovals({ statuses: ['cancelled'] })).filter(row => row.run_id === id);
  assert.equal(cancelled.length, 1);
  await assert.rejects(approve(cancelled[0].id, store, deps), (error: any) => error.code === 'APPROVAL_NOT_PENDING');
  const effects = await inspect<{ events: number; audits: number }>(`select
    (select count(*)::int from public.pure_stock_events where item_id=$1) events,
    (select count(*)::int from pure_operator.tool_audit where run_id=$2 and write) audits`, [item.id, id]);
  assert.equal(effects.rows[0].events, 0); assert.equal(effects.rows[0].audits, 0);
  assert.equal((await store.getQueueState()).pending_count, 0);
});
