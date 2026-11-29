'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const stripe = require('../lib/studio-stripe'), tools = require('../lib/studio-tools');
const env = { STRIPE_SECRET_KEY: 'sk_test_syntheticStripeReadKey123' };
const actor = { method: 'session', role: 'ADMIN', actor_role: 'ADMIN', owner_hash: 'a'.repeat(64) };
function fixture(data, status = 200) {
  const calls = [];
  return { calls, ctx: { env, actor, store: { async getSettings() { return { value: {} }; } }, json: async (url, options) => { calls.push({ url, options }); return { status, data }; } } };
}
test('native Stripe tools are discoverable only with a supported server key and never advertise writes', async () => {
  for (const value of ['', 'pk_test_publicKey', 'sk_live_bad key', 'rk_live_short']) assert.equal(stripe.configured({ STRIPE_SECRET_KEY: value }), false);
  assert.equal(stripe.configured(env), true);
  const available = (await tools.list({ actor, env })).filter(item => item.id.startsWith('stripe_'));
  assert.equal(available.length, 4); assert.ok(available.every(item => item.read_only && item.cost_kind === 'free'));
  assert.equal((await tools.list({ actor, env: {} })).some(item => item.id.startsWith('stripe_')), false);
  assert.doesNotMatch(JSON.stringify(stripe.descriptor(env)), /syntheticStripe/);
});
test('selected official Stripe OAuth takes precedence without switching back to the server key after authorization expires', async () => {
  const id = '11111111-1111-4111-8111-111111111111', { ctx, calls } = fixture({ id: 'acct_native_must_not_run' }), reads = [];
  let value = { name: 'Renamed billing account', endpoint: 'https://mcp.stripe.com/', auth_type: 'oauth', state: 'connected', cost_kind: 'free', tool_count: 11 };
  const selected = { ...ctx, run: { connection_ids: [id] }, store: { ...ctx.store, recordGet: async query => { reads.push(query); return { key: id, value }; } } };
  assert.equal((await tools.list(selected)).filter(item => item.id.startsWith('stripe_')).length, 0);
  await assert.rejects(tools.execute({ ...selected, tool_id: 'stripe_account', args: {} }), { code: 'STRIPE_CONNECTION_PREFERRED' });
  for (const state of ['needs_authorization', 'error']) {
    value = { ...value, state, tool_count: 0 };
    assert.equal((await tools.list(selected)).some(item => item.id.startsWith('stripe_')), false);
    await assert.rejects(tools.execute({ ...selected, tool_id: 'stripe_balance', args: {} }), { code: 'STRIPE_CONNECTION_PREFERRED' });
  }
  assert.equal(calls.length, 0, 'Selecting OAuth must never probe or execute the legacy server key');
  assert.ok(reads.every(query => query.namespace === 'connection' && query.key === id));
  const count = reads.length;
  assert.equal((await tools.list({ ...selected, enabled_connection_ids: [] })).filter(item => item.id.startsWith('stripe_')).length, 4);
  assert.equal(reads.length, count, 'An explicit empty run selection is respected without reading other connections');
});
test('Stripe OAuth precedence uses the official endpoint and enabled owner record, never a connection name or lookalike', async () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const base = { name: 'Stripe', endpoint: 'https://mcp.stripe.com', auth_type: 'oauth', state: 'connected', cost_kind: 'free', tool_count: 11 };
  assert.equal(stripe.officialOAuth(base), true);
  for (const changes of [{ endpoint: 'https://mcp.stripe.com.attacker.test' }, { endpoint: 'https://mcp.stripe.com@attacker.test' }, { endpoint: 'https://user:secret@mcp.stripe.com' }, { endpoint: 'https://mcp.stripe.com/other' }, { endpoint: 'https://mcp.stripe.com/?token=secret' }, { endpoint: 'http://mcp.stripe.com' }, { endpoint: 'https://mcp.stripe.com:8443' }, { auth_type: 'none' }, { auth_type: 'bearer' }]) {
    const value = { ...base, ...changes };
    assert.equal(stripe.officialOAuth(value), false);
    const ctx = { actor, env, enabled_connection_ids: [id], store: { recordGet: async () => ({ key: id, value }) } };
    assert.equal((await tools.list(ctx)).filter(item => item.id.startsWith('stripe_')).length, 4);
  }
  assert.equal((await tools.list({ actor, env, enabled_connection_ids: [id], store: { recordGet: async () => null } })).filter(item => item.id.startsWith('stripe_')).length, 4);
});
test('account read is a fixed-origin GET and returns only account readiness, never external bank data', async () => {
  const { calls, ctx } = fixture({ id: 'acct_fixture', country: 'CA', charges_enabled: true, payouts_enabled: false, business_profile: { name: 'Fixture Company' }, external_accounts: { data: [{ account_number: 'secret-bank-number' }] }, api_key: 'never-return' });
  const result = await tools.execute({ ...ctx, tool_id: 'stripe_account', args: {} });
  assert.equal(result.side_effect, false); assert.equal(result.content.mode, 'test'); assert.equal(result.content.account.id, 'acct_fixture');
  assert.equal(calls.length, 1); assert.equal(calls[0].url, 'https://api.stripe.com/v1/account'); assert.equal(calls[0].options.method, 'GET');
  assert.equal(calls[0].options.headers['Stripe-Version'], stripe.API_VERSION); assert.equal(calls[0].options.headers.Authorization, 'Bearer ' + env.STRIPE_SECRET_KEY);
  assert.doesNotMatch(JSON.stringify(result), /secret-bank-number|never-return|syntheticStripe/);
});
test('native reads revalidate active owner state before any provider request', async () => {
  const { calls, ctx } = fixture({ id: 'acct_fixture' });
  for (const bad of [{ ...actor, role: 'TEAM' }, { ...actor, impersonating: { account_id: 'other' } }, { ...actor, method: 'header' }]) await assert.rejects(tools.execute({ ...ctx, actor: bad, tool_id: 'stripe_account', args: {} }), { code: 'ACCESS_DENIED' });
  await assert.rejects(tools.execute({ ...ctx, store: { async getSettings() { throw Object.assign(new Error('Inactive owner'), { code: 'ACCESS_DENIED' }); } }, tool_id: 'stripe_account', args: {} }), { code: 'ACCESS_DENIED' });
  assert.equal(calls.length, 0);
});
test('payment lists use bounded paging and preserve cursor without client secrets or expanded payment methods', async () => {
  const { calls, ctx } = fixture({ object: 'list', has_more: true, data: [{ id: 'pi_one', amount: 1200, currency: 'cad', customer: { id: 'cus_one', secret: 'private' }, client_secret: 'never-return', payment_method: { card: { number: 'never-return' } } }, { id: 'pi_two', status: 'succeeded' }] });
  const result = await stripe.execute('stripe_list', { resource: 'payment_intents', limit: 2, customer: 'cus_one', starting_after: 'pi_previous' }, ctx);
  const url = new URL(calls[0].url); assert.equal(url.pathname, '/v1/payment_intents'); assert.equal(url.searchParams.get('limit'), '2'); assert.equal(url.searchParams.get('customer'), 'cus_one'); assert.equal(url.searchParams.get('starting_after'), 'pi_previous');
  assert.equal(result.data[0].customer, 'cus_one'); assert.equal(result.next_starting_after, 'pi_two'); assert.equal(result.amounts_in_minor_units, true);
  assert.doesNotMatch(JSON.stringify(result), /never-return|client_secret|payment_method|private/);
});
test('exact customer lookup encodes query safely and invoice reads sanitize nested lines', async () => {
  const { calls, ctx } = fixture({ object: 'list', data: [], has_more: false });
  const listed = await stripe.execute('stripe_list', { resource: 'customers', email: 'owner+shop@example.test' }, ctx);
  assert.equal(new URL(calls[0].url).searchParams.get('email'), 'owner+shop@example.test'); assert.equal(listed.next_starting_after, null);
  const invoice = fixture({ id: 'in_one', amount_paid: 1000, lines: { has_more: true, data: [{ id: 'il_one', description: 'A fixture item', amount: 1000, client_secret: 'never-return' }] } });
  const result = await stripe.execute('stripe_retrieve', { resource: 'invoices', id: 'in_one' }, invoice.ctx);
  assert.equal(invoice.calls[0].url, 'https://api.stripe.com/v1/invoices/in_one'); assert.equal(result.record.more_lines, true); assert.equal(result.record.lines[0].amount, 1000); assert.doesNotMatch(JSON.stringify(result), /never-return/);
});
test('large Stripe pages remain complete JSON and keep a usable cursor for unconsumed records', async () => {
  const rows = Array.from({ length: 50 }, (_, i) => ({ id: 'cus_' + i, description: 'Fixture'.repeat(250), name: 'Customer'.repeat(250), email: 'fixture@example.test' }));
  const { ctx } = fixture({ object: 'list', data: rows, has_more: false });
  const result = await stripe.execute('stripe_list', { resource: 'customers', limit: 50 }, ctx);
  assert.ok(result.data.length > 0 && result.data.length < 50); assert.equal(result.has_more, true); assert.equal(result.next_starting_after, result.data.at(-1).id); assert.ok(Buffer.byteLength(JSON.stringify(result)) < 25000);
});
test('unsupported endpoints, mutation arguments, resource IDs and filters are rejected before network', async () => {
  const { calls, ctx } = fixture({});
  for (const [name, args] of [
    ['stripe_refund', { id: 'ch_one' }], ['stripe_account', { method: 'POST' }], ['stripe_list', { resource: 'accounts/acct_other/external_accounts' }],
    ['stripe_retrieve', { resource: 'customers', id: 'cus_one/../../balance' }], ['stripe_retrieve', { resource: 'customers', id: 'pi_wrong' }],
    ['stripe_list', { resource: 'customers', customer: 'cus_one' }], ['stripe_list', { resource: 'invoices', email: 'a@example.test' }],
    ['stripe_list', { resource: 'invoices', limit: 51 }], ['stripe_list', { resource: 'invoices', limit: 0 }], ['stripe_list', { resource: 'invoices', account: 'acct_other' }]
  ]) await assert.rejects(stripe.execute(name, args, ctx));
  assert.equal(calls.length, 0);
});
test('provider errors are actionable but never echo credentials or raw error details', async () => {
  for (const [status, code] of [[401, 'STRIPE_AUTH_REQUIRED'], [403, 'STRIPE_AUTH_REQUIRED'], [404, 'STRIPE_NOT_FOUND'], [429, 'STRIPE_RATE_LIMITED'], [500, 'STRIPE_UNAVAILABLE'], [302, 'STRIPE_UNAVAILABLE']]) {
    const { ctx } = fixture({ error: { message: env.STRIPE_SECRET_KEY } }, status);
    await assert.rejects(stripe.execute('stripe_account', {}, ctx), error => error.code === code && !error.message.includes(env.STRIPE_SECRET_KEY));
  }
  const failed = await stripe.status(fixture({ error: 'secret' }, 401).ctx); assert.equal(failed.configured, true); assert.equal(failed.connected, false);
  assert.equal((await stripe.status({ env: {} })).configured, false);
  const checked = await stripe.status(fixture({ id: 'acct_fixture' }).ctx); assert.deepEqual(checked, { id: 'stripe', name: 'Stripe', configured: true, access: 'read_only', tool_count: 4, connected: true, mode: 'test' });
});
