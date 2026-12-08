'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { readHomeSettlements } = require('../lib/admin-home-settlements');
const { loadHomeAnalytics } = require('../lib/admin-home-analytics');
const { API_VERSION } = require('../lib/studio-stripe');
// These values exist only in tests with an injected HTTP transport. Generate
// them at runtime rather than storing anything shaped like an API credential.
const fixtureKey = mode => ['rk', mode, randomBytes(24).toString('hex')].join('_');
const env = { STRIPE_SECRET_KEY: fixtureKey('live') };
const now = Date.parse('2026-12-08T17:00:00Z');
function fixture(overrides = {}) {
  const calls = [];
  const values = {
    account: { status: 200, data: { id: 'acct_fixture', country: 'CA', default_currency: 'cad', payouts_enabled: true,
      business_profile: { name: 'PURE Fixture' }, external_accounts: { data: [{ id: 'ba_private', account_number: 'private-bank-number' }] }, email: 'private-owner@example.test' } },
    balance: { status: 200, data: { livemode: true, available: [{ currency: 'cad', amount: 12000 }, { currency: 'usd', amount: -500 }], pending: [{ currency: 'cad', amount: 900 }] } },
    payouts: { status: 200, data: { object: 'list', has_more: true, data: [{ id: 'po_fixture', livemode: true, amount: 10000, currency: 'cad', status: 'in_transit',
      created: 1796662800, arrival_date: 1796860800, destination: 'ba_private', failure_message: 'private-bank-details', balance_transaction: 'txn_private' }] } },
    ...overrides
  };
  return { calls, dependencies: { env, now, async json(url, options) {
    calls.push({ url, options });
    const name = new URL(url).pathname.split('/').at(-1);
    const result = values[name];
    if (result instanceof Error) throw result;
    if (typeof result === 'function') return result(options);
    return result;
  } } };
}

test('absent, malformed and test keys never initiate a live Stripe request', async () => {
  let calls = 0;
  for (const key of [undefined, '', 'pk_live_public123', 'sk_live_bad key', fixtureKey('test')]) {
    const result = await readHomeSettlements({ env: { STRIPE_SECRET_KEY: key }, json() { calls++; throw Error('must not request'); } });
    assert.equal(result.status, 'unavailable'); assert.equal(result.account, null);
    assert.equal(result.balances.status, 'unavailable'); assert.equal(result.payouts.status, 'unavailable');
  }
  assert.equal(calls, 0);
});

test('live snapshot uses only three fixed GETs, preserves currencies and negative balances, and excludes private bank/customer details', async () => {
  const f = fixture(), result = await readHomeSettlements(f.dependencies);
  assert.equal(result.status, 'available'); assert.equal(result.source, 'Stripe'); assert.equal(result.mode, 'live');
  assert.equal(result.account.id, 'acct_fixture'); assert.equal(result.account.business_name, 'PURE Fixture');
  assert.deepEqual(result.balances.available, [{ currency: 'CAD', amount_cents: 12000 }, { currency: 'USD', amount_cents: -500 }]);
  assert.deepEqual(result.balances.pending, [{ currency: 'CAD', amount_cents: 900 }]);
  assert.equal(result.payouts.items[0].currency, 'CAD'); assert.equal(result.payouts.items[0].amount_cents, 10000);
  assert.match(result.payouts.items[0].arrival_date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(result.payouts.has_more, true); assert.equal(result.payouts.limit, 25);
  assert.match(result.reason, /independent of the selected sales period/);
  assert.deepEqual(f.calls.map(call => call.url).sort(), ['https://api.stripe.com/v1/account', 'https://api.stripe.com/v1/balance', 'https://api.stripe.com/v1/payouts?limit=25']);
  for (const { options } of f.calls) {
    assert.equal(options.method, 'GET'); assert.equal(options.headers.Authorization, 'Bearer ' + env.STRIPE_SECRET_KEY);
    assert.equal(options.headers['Stripe-Version'], API_VERSION); assert.equal(options.body, undefined);
    assert.ok(options.timeoutMs <= 5000); assert.ok(options.signal instanceof AbortSignal);
  }
  assert.doesNotMatch(JSON.stringify(result), /ba_private|private-bank|private-owner|txn_private|destination|account_number|syntheticSnapshot/);
});

test('source-specific permission errors are partial without poisoning successful sources or echoing Stripe errors', async () => {
  const f = fixture({ balance: { status: 403, data: { error: { message: 'SECRET ' + env.STRIPE_SECRET_KEY } } } });
  const result = await readHomeSettlements(f.dependencies);
  assert.equal(result.status, 'partial'); assert.equal(result.balances.status, 'unavailable');
  assert.match(result.balances.reason, /read permission/); assert.equal(result.payouts.status, 'available');
  assert.doesNotMatch(JSON.stringify(result), /SECRET|syntheticSnapshot/);
  const unidentified = await readHomeSettlements(fixture({ account: { status: 403, data: { error: {} } } }).dependencies);
  assert.equal(unidentified.status, 'unavailable'); assert.equal(unidentified.account, null);
  assert.deepEqual(unidentified.payouts.items, [], 'cannot present unidentified account values as store funds');
});

test('a live key cannot surface test-mode balances or payouts, and malformed money is unavailable rather than coerced', async () => {
  const balance = await readHomeSettlements(fixture({ balance: { status: 200, data: { livemode: false, available: [], pending: [] } } }).dependencies);
  assert.equal(balance.balances.status, 'unavailable'); assert.match(balance.balances.reason, /live data/);
  const payouts = await readHomeSettlements(fixture({ payouts: { status: 200, data: { object: 'list', has_more: false, data: [{ id: 'po_test', livemode: false }] } } }).dependencies);
  assert.equal(payouts.payouts.status, 'unavailable');
  const malformed = await readHomeSettlements(fixture({ balance: { status: 200, data: { livemode: true, available: [{ amount: '1200', currency: 'usd' }], pending: [] } } }).dependencies);
  assert.equal(malformed.balances.status, 'unavailable'); assert.deepEqual(malformed.balances.available, []);
});

test('snapshot has one bounded payout page and a hard overall deadline while retaining completed account identity', async () => {
  const f = fixture({ balance: () => new Promise(() => {}), payouts: () => new Promise(() => {}) });
  const start = Date.now();
  const result = await readHomeSettlements({ ...f.dependencies, timeoutMs: 20 });
  assert.ok(Date.now() - start < 500, 'optional source must not block the order report');
  assert.equal(result.account.id, 'acct_fixture'); assert.equal(result.status, 'unavailable');
  assert.match(result.balances.reason, /time limit/); assert.match(result.payouts.reason, /time limit/);
  assert.equal(f.calls.length, 3); assert.ok(f.calls.every(call => call.options.signal.aborted));
});

test('optional Stripe failures leave valid order metrics intact and no provider balance is added to sales', async () => {
  const f = fixture({ balance: { status: 403, data: { error: {} } } });
  const db = { from() { return { select() { return this; }, order() { return this; }, async range() { return { data: [] }; } }; } };
  const report = await loadHomeAnalytics(db, new URLSearchParams({ range: '30d', currency: 'CAD' }), { now, env, stripeJson: f.dependencies.json });
  assert.equal(report.metrics.total_sales.value, 0); assert.equal(report.metrics.collections.value, 0);
  assert.equal(report.settlements.status, 'partial'); assert.equal(report.settlements.payouts.items[0].amount_cents, 10000);
  assert.equal(report.transactions.total, 0, 'processor payouts are never inserted into the order transaction list');
});
