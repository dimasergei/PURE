'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const { buildHomeAnalytics, loadHomeAnalytics, parseParameters, readAll } = require('../lib/admin-home-analytics');
const NOW = Date.parse('2026-12-09T04:00:00Z'); // December 8, 11 pm Toronto.
const ID = n => '10000000-0000-4000-8000-' + String(n).padStart(12, '0');
const params = extra => new URLSearchParams({ range: 'custom', start: '2026-12-08', end: '2026-12-08', currency: 'USD', ...extra });
function invoice(n, extra = {}) {
  return { id: ID(n), customer_id: ID(n + 100), customer_email: `private-${n}@example.test`, customer_name: 'Private Customer Name',
    status: 'paid', kind: 'goods', created_at: '2026-12-07T12:00:00Z', paid_at: '2026-12-08T15:00:00Z', public_order_number: 'P00001000',
    currency: 'USD', subtotal_cents: 10000, discount_cents: 1000, shipping_cents: 1000, tax_cents: 500, total_cents: 10500,
    request_data: { checkout: { version: 'checkout-fixture' }, address: { line1: 'Private Customer Address' } },
    pricing: { currency: 'USD', lines: [{ id: 'bpc', name: 'BPC-157', size: '5 mg', qty: 2, gross_cents: 10000, discount_cents: 1000, line_total_cents: 9000 }] },
    ...extra };
}
function receipt(n, invoiceId, kind = 'payment', extra = {}) {
  return { id: ID(n), invoice_id: invoiceId, method_id: ID(800), kind, amount_cents: 10500, currency: 'USD',
    external_reference: 'private-provider-reference-' + n, created_at: '2026-12-08T15:00:00Z', ...extra };
}
function report(data, extra) { return buildHomeAnalytics({ store: [], commerce: [], receipts: [], attempts: [], methods: [], gifts: [], ...data }, params(extra), { now: NOW }); }

test('Toronto calendar boundaries and previous elapsed period survive daylight saving changes', () => {
  const spring = parseParameters(new URLSearchParams({ start: '2026-03-08', end: '2026-03-08' }), Date.parse('2026-03-10T16:00:00Z'));
  assert.equal(spring.current.start, Date.parse('2026-03-08T05:00:00Z'));
  assert.equal(spring.current.end, Date.parse('2026-03-09T04:00:00Z'));
  assert.equal(spring.current.end - spring.current.start, 23 * 3600000);
  const fall = parseParameters(new URLSearchParams({ start: '2026-11-01', end: '2026-11-01' }), NOW);
  assert.equal(fall.current.end - fall.current.start, 25 * 3600000);
  const current = parseParameters(new URLSearchParams({ range: 'today' }), Date.parse('2026-12-08T05:30:00Z'));
  assert.equal(current.publicRange.start, '2026-12-08');
  assert.equal(current.current.end - current.current.start, 30 * 60000);
  assert.equal(current.previous.end - current.previous.start, 30 * 60000);
  for (const query of [
    { start: '2026-02-30', end: '2026-03-01' }, { start: '2026-12-09', end: '2026-12-09' },
    { start: '2025-01-01', end: '2026-12-08' }, { range: 'forever' }, { currency: 'USDX' }, { transaction_page: '-1' }
  ]) assert.throws(() => parseParameters(new URLSearchParams(query), NOW), error => error.status === 400);
});

test('paid invoice/store histories deduplicate by payment identity; unpaid, test and subscription templates never become sales', () => {
  const real = invoice(1, { archived_at: '2026-12-08T18:00:00Z' });
  const original = { ...invoice(2), payment_status: 'paid', fulfillment_status: 'delivered', stripe_checkout_session_id: 'cs_live_fixture', stripe_payment_intent_id: 'pi_fixture',
    store_order_items: [{ product_id: 'bpc', product_name: 'BPC-157', variant_size: '5 mg', quantity: 2, unit_price_cents: 5000 }] };
  const data = {
    commerce: [real, invoice(3, { status: 'accepted', paid_at: null }), invoice(4, { currency: 'CAD', pricing: { currency: 'CAD', lines: [] } }),
      invoice(5, { pricing: { coupon_code: 'CARDTEST' } }), invoice(6, { is_test: true }), invoice(7, { source: 'research_subscription' })],
    store: [original], receipts: [receipt(20, real.id)],
    attempts: [{ id: ID(30), invoice_id: real.id, mode: 'live', provider: 'pure_gateway', state: 'paid', operation: 'sale', provider_session_id: 'pi_fixture' }]
  };
  const result = report(data);
  assert.equal(result.metrics.paid_orders.value, 1);
  assert.equal(result.metrics.total_sales.value, 10500);
  assert.equal(result.metrics.gross_sales.value, 10000);
  assert.equal(result.metrics.discounts.value, 1000);
  assert.equal(result.metrics.unfulfilled_orders.value, 0, 'archived is operationally hidden, financially retained');
  assert.equal(result.quality.excluded.duplicates, 1);
  assert.equal(result.quality.excluded.test, 2);
  assert.equal(result.quality.excluded.templates, 1);
  assert.equal(result.payment_methods[0].label, 'Stripe');
  assert.equal(report(data, { currency: 'CAD' }).metrics.paid_orders.value, 1);
  assert.equal(report(data, { currency: 'CAD' }).metrics.total_sales.value, 10500);
  const json = JSON.stringify(result);
  assert.doesNotMatch(json, /private-\d+@|Private Customer|Private Customer Address|private-provider-reference|payment_snapshot/);
  assert.match(result.transactions.items.find(row => row.type === 'payment').order_href, /^\/admin-orders\.html\?order=/);
});

test('a test marker on either linked ledger excludes the whole payment, while customer names never imply test mode', () => {
  const result = report({ commerce: [invoice(1), invoice(3, { customer_name: 'Test Researcher' })], store: [
    { ...invoice(2), payment_status: 'paid', is_test: true, commerce_invoice_id: ID(1), stripe_checkout_session_id: 'cs_live_marker' }
  ] });
  assert.equal(result.metrics.paid_orders.value, 1);
  assert.equal(result.metrics.total_sales.value, 10500);
  assert.equal(result.quality.excluded.test, 2);
});

test('sale, store credit tender, loyalty discounts and full refunds use their own dates and reconcile without double-counting gift funding', () => {
  const order = invoice(1, { status: 'refunded', paid_at: '2026-12-07T16:00:00Z', points_redeemed: 500, credit_redeemed_cents: 2000, total_cents: 8000 });
  const result = report({ commerce: [order], receipts: [
    receipt(20, order.id, 'payment', { created_at: '2026-12-07T16:00:00Z', amount_cents: 8000 }),
    receipt(21, order.id, 'refund', { created_at: '2026-12-08T16:00:00Z', amount_cents: 8000 })
  ], gifts: [{ id: ID(90), status: 'funded', funded_at: '2026-12-08T17:00:00Z', amount_cents: 2500 }] });
  assert.equal(result.metrics.paid_orders.value, 0);
  assert.equal(result.metrics.paid_orders.previous, 1);
  assert.equal(result.metrics.gross_sales.previous, 10000);
  assert.equal(result.metrics.discounts.previous, 1500);
  assert.equal(result.metrics.net_sales.previous, 8500);
  assert.equal(result.metrics.total_sales.previous, 10000, 'store credit is tender, not a sales discount');
  assert.equal(result.metrics.collections.previous, 8000);
  assert.equal(result.metrics.refunds.value, 8000);
  assert.equal(result.metrics.returns.value, 8500);
  assert.equal(result.metrics.net_sales.value, -8500);
  assert.equal(result.metrics.shipping.value, -1000);
  assert.equal(result.metrics.taxes.value, -500);
  assert.equal(result.metrics.total_sales.value, -10000);
  assert.equal(result.metrics.collections.value, -8000);
  assert.equal(result.metrics.gift_card_collections.value, 2500);
  assert.equal(result.daily[0].sales_cents, -10000);
  assert.equal(result.daily[0].previous_sales_cents, 10000);
  assert.equal(result.transactions.items.find(row => row.type === 'refund').amount_cents, -8000);
  assert.equal(result.transactions.items.find(row => row.type === 'gift_card_payment').amount_cents, 2500);
  assert.equal(result.channels[0].sales_cents, -10000);
});

test('partial refunds retain provable cash movement and never fabricate merchandise, tax, shipping or net sales allocation', () => {
  const order = invoice(1, { status: 'partially_refunded' });
  const result = report({ commerce: [order], receipts: [receipt(21, order.id, 'refund', { amount_cents: 2000 })] });
  assert.equal(result.metrics.refunds.value, 2000);
  assert.equal(result.metrics.collections.value, 8500);
  assert.equal(result.metrics.gross_sales.value, 10000);
  for (const key of ['total_sales', 'net_sales', 'returns', 'shipping', 'taxes']) {
    assert.equal(result.metrics[key].value, null, key);
    assert.equal(result.metrics[key].status, 'unavailable', key);
  }
  assert.equal(result.daily[0].sales_cents, null);
  assert.equal(result.products[0].sales_cents, null);
  assert.equal(result.products[0].units, null);
  assert.equal(result.quality.complete, false);
});

test('USD monthly invoice sales and their saved CAD Interac cash settlements stay in separate currency ledgers', () => {
  const order = invoice(1, { status: 'refunded', paid_at: '2026-12-07T16:00:00Z',
    request_data: { payment_choice: 'per_invoice', repeat_plan_id: ID(90) },
    payment_snapshot: { kind: 'interac', currency: 'CAD', settlement_cents: 14500 } });
  const data = { commerce: [order], receipts: [
    receipt(20, order.id, 'payment', { created_at: '2026-12-07T16:00:00Z', currency: 'CAD', amount_cents: 14500 }),
    receipt(21, order.id, 'refund', { created_at: '2026-12-08T16:00:00Z', currency: 'CAD', amount_cents: 14500 })
  ] };
  const usd = report(data), cad = report(data, { currency: 'CAD' });
  assert.equal(usd.metrics.total_sales.previous, 10500);
  assert.equal(usd.metrics.total_sales.value, -10500);
  assert.equal(usd.metrics.collections.previous, 0);
  assert.equal(usd.metrics.collections.value, 0);
  assert.equal(usd.metrics.refunds.value, 0);
  assert.equal(usd.transactions.total, 0);
  assert.equal(cad.metrics.total_sales.value, 0);
  assert.equal(cad.metrics.paid_orders.previous, 0);
  assert.equal(cad.metrics.collections.previous, 14500);
  assert.equal(cad.metrics.collections.value, -14500);
  assert.equal(cad.metrics.refunds.value, 14500);
  assert.equal(cad.transactions.items[0].currency, 'CAD');
  assert.equal(cad.transactions.items[0].amount_cents, -14500);
});

test('missing paid/refund dates and contradictory receipts are unavailable, never zero or order-created-date estimates', () => {
  const missingPaidDate = report({ commerce: [invoice(1, { paid_at: null })] });
  assert.equal(missingPaidDate.metrics.total_sales.value, null);
  assert.equal(missingPaidDate.metrics.paid_orders.value, null);
  assert.equal(missingPaidDate.quality.payment_date_unknown, 1);
  const missingRefund = report({ commerce: [invoice(1, { status: 'refunded' })] });
  assert.equal(missingRefund.metrics.refunds.value, null);
  assert.equal(missingRefund.metrics.total_sales.value, null);
  assert.equal(missingRefund.metrics.gross_sales.value, 10000);
  const conflict = report({ commerce: [invoice(1)], receipts: [receipt(20, ID(1), 'payment', { currency: 'CAD' })] });
  assert.equal(conflict.metrics.total_sales.value, null);
  assert.equal(conflict.metrics.collections.value, null);
  const invalidCurrency = report({ commerce: [invoice(1, { currency: 'USDX' })] });
  assert.equal(invalidCurrency.quality.excluded.invalid, 1);
  assert.equal(invalidCurrency.metrics.total_sales.value, null);
  const unpriced = report({ commerce: [invoice(1), invoice(2, { currency: null, status: 'requested', paid_at: null, total_cents: null })] });
  assert.equal(unpriced.metrics.total_sales.value, 10500, 'normal unpriced requests do not invalidate confirmed paid sales');
  assert.equal(unpriced.quality.excluded.unpriced_pending, 1);
});

test('mirrored processor refund references count once even if two invoice ledgers used different receipt IDs', () => {
  const first = invoice(1, { status: 'refunded' }), second = invoice(2, { status: 'refunded' });
  const result = report({ commerce: [first, second],
    attempts: [first, second].map((row, index) => ({ id: ID(30 + index), invoice_id: row.id, provider: 'pure_gateway', mode: 'live', state: 'refunded', provider_session_id: 'pi_same_payment' })),
    receipts: [first, second].map((row, index) => receipt(40 + index, row.id, 'refund', { external_reference: 'pure_gateway:refund:re_same_refund' }))
  });
  assert.equal(result.metrics.paid_orders.value, 1);
  assert.equal(result.metrics.refunds.value, 10500);
  assert.equal(result.metrics.total_sales.value, 0);
  assert.equal(result.transactions.items.filter(row => row.type === 'refund').length, 1);
});

test('customer cohorts use paid dates across history and never expose identity; absent traffic cannot become zero conversion', () => {
  const result = report({ commerce: [
    invoice(1, { customer_email: 'REPEAT@example.test', paid_at: '2026-11-01T15:00:00Z' }),
    invoice(2, { customer_email: 'repeat@example.test' }), invoice(3),
    invoice(4, { customer_email: 'repeat@example.test', paid_at: '2026-12-08T20:00:00Z' })
  ] });
  assert.equal(result.metrics.paid_orders.value, 3);
  assert.equal(result.metrics.customers.value, 2);
  assert.equal(result.metrics.new_customers.value, 1);
  assert.equal(result.metrics.returning_customers.value, 1);
  assert.equal(result.metrics.returning_customer_rate.value, 50);
  assert.equal(result.metrics.average_order_value.value, 9000);
  assert.equal(result.metrics.sessions.value, null);
  assert.equal(result.metrics.conversion_rate.value, null);
  assert.equal(result.settlements.status, 'unavailable');
  assert.equal(result.products[0].units, 6);
  assert.equal(result.products[0].sales_cents, 27000);
  assert.doesNotMatch(JSON.stringify(result), /repeat@example|customer_email|customer_id/);
});

test('empty confirmed histories show real zero counts, and no orders produce no fabricated AOV or returning rate', () => {
  const result = report({});
  assert.equal(result.metrics.total_sales.value, 0);
  assert.equal(result.metrics.paid_orders.value, 0);
  assert.equal(result.metrics.average_order_value.value, null);
  assert.equal(result.metrics.returning_customer_rate.value, null);
  assert.equal(result.daily[0].sales_cents, 0);
  assert.equal(result.transactions.total, 0);
});

function database(tables = {}, failures = new Set()) {
  const calls = [];
  return { calls, from(table) {
    const call = { table, order: [] }; calls.push(call);
    return { select(value) { call.select = value; return this; }, order(column) { call.order.push(column); return this; },
      range(start, end) { call.start = start; call.end = end; return Promise.resolve(failures.has(table) ? { error: { message: 'private storage failure' } } : { data: (tables[table] || []).slice(start, end + 1) }); } };
  } };
}
test('pagination verifies the terminal page; source errors and row caps never return understated totals', async () => {
  const db = database({ store_orders: Array.from({ length: 500 }, (_, n) => ({ id: ID(n) })) });
  assert.equal((await readAll(db, 'store_orders', '*', 500)).length, 500);
  assert.equal(db.calls.length, 2);
  assert.deepEqual(db.calls[0].order, ['created_at', 'id']);
  await assert.rejects(readAll(database({ store_orders: Array.from({ length: 501 }, (_, n) => ({ id: ID(n) })) }), 'store_orders', '*', 500), error => error.status === 503 && /incomplete history/.test(error.message));
  await assert.rejects(loadHomeAnalytics(database({}, new Set(['commerce_receipts'])), params(), { now: NOW, env: {} }), error => error.status === 503);
  const partial = await loadHomeAnalytics(database({}, new Set(['pure_gift_orders'])), params(), { now: NOW, env: {} });
  assert.equal(partial.metrics.gift_card_collections.value, null);
  assert.equal(partial.metrics.total_sales.value, 0);
  assert.equal(partial.quality.complete, false);
  assert.doesNotMatch(JSON.stringify(partial), /private storage failure/);
});

test('ADMIN-only endpoint denies TEAM and anonymous direct requests before any financial source is read', async () => {
  const password = 'home-analytics-auth-fixture-secret-32-characters';
  const token = 'a'.repeat(43), email = 'owner@example.test';
  const signingKey = createHmac('sha256', password).update('PURE admin authentication v1').digest();
  const digest = createHmac('sha256', signingKey).update('session-v2\n' + token).digest('hex');
  const owner = createHmac('sha256', signingKey).update('owner\n' + email).digest('hex');
  const keys = ['ADMIN_ORDERS_PASSWORD', 'ADMIN_AUTH_SIGNING_SECRET', 'ADMIN_AUTH_EMAIL', 'SITE_URL', 'STRIPE_SECRET_KEY'];
  const previousEnv = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const saved = new Map();
  const replace = (name, exports) => { const id = require.resolve(name); saved.set(id, require.cache[id]); require.cache[id] = { id, filename: id, loaded: true, exports }; };
  const db = database(); let role = 'TEAM', clientCalls = 0;
  replace('../lib/backend', { clients() { clientCalls++; return { db }; }, checked(result) { if (result.error) throw result.error; return result.data; } });
  replace('../lib/inventory-db', { inventoryDb() { return { async rpc(name, args) {
    assert.equal(name, 'pure_admin_resolve_workspace_session');
    return { data: args.p_session_hash === digest ? [{ owner_hash: role === 'ADMIN' ? owner : 'b'.repeat(64), username: 'fixture', role, expires_at: new Date(Date.now() + 60000).toISOString() }] : [] };
  } }; } });
  const handlerId = require.resolve('../api/admin-orders'); saved.set(handlerId, require.cache[handlerId]); delete require.cache[handlerId];
  const authId = require.resolve('../lib/admin-auth'); saved.set(authId, require.cache[authId]); delete require.cache[authId];
  Object.assign(process.env, { ADMIN_ORDERS_PASSWORD: password, ADMIN_AUTH_SIGNING_SECRET: password, ADMIN_AUTH_EMAIL: email, SITE_URL: 'https://getpurelabs.com', STRIPE_SECRET_KEY: '' });
  const handler = require(handlerId);
  const request = async (authenticated, extraHeaders = {}) => {
    const res = { code: 200, headers: {}, setHeader(key, value) { this.headers[key] = value; }, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
    await handler({ method: 'GET', url: '/api/admin-orders?view=home-analytics&range=30d', headers: { ...(authenticated ? { cookie: '__Host-pure_admin=' + token } : {}), ...extraHeaders } }, res);
    return res;
  };
  try {
    assert.equal((await request(true)).code, 403);
    assert.equal((await request(false)).code, 401);
    assert.equal((await request(true, { 'x-admin-password': password })).code, 403, 'legacy header never elevates a TEAM browser session');
    assert.equal(clientCalls, 0); assert.equal(db.calls.length, 0);
    role = 'ADMIN';
    const result = await request(true);
    assert.equal(result.code, 200);
    assert.equal(result.body.version, 1);
    assert.equal(result.headers['Cache-Control'], 'private, no-store, max-age=0');
    assert.equal(result.headers.Vary, 'Cookie');
    assert.equal(db.calls.length, 6);
  } finally {
    for (const [id, entry] of saved) { if (entry) require.cache[id] = entry; else delete require.cache[id]; }
    for (const [key, value] of Object.entries(previousEnv)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }
});
