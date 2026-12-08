'use strict';

// Read-only business reporting. Order ledgers describe sales; they are not a
// substitute for processor settlement, payout, traffic, or advertising data.
const { shortOrder } = require('./order-display');
const TIMEZONE = 'America/Toronto';
const DAY = 86400000;
const PAGE_SIZE = 500;
const MAX_ROWS = 10000;
const PAID = new Set(['paid', 'processing', 'shipped', 'delivered', 'refunded', 'partially_refunded']);
const formatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
});

function problem(status, message) { return Object.assign(new Error(message), { status }); }
function cents(value) { return Number.isSafeInteger(value) && value >= 0 ? value : null; }
function text(value, max = 160) { return typeof value === 'string' ? value.trim().slice(0, max) : ''; }
function currency(value) { const code = typeof value === 'string' ? value.trim().toUpperCase() : ''; return /^[A-Z]{3}$/.test(code) ? code : null; }
function timestamp(value) { const n = typeof value === 'string' ? Date.parse(value) : NaN; return Number.isFinite(n) ? n : null; }
function parts(value) { return Object.fromEntries(formatter.formatToParts(new Date(value)).filter(x => x.type !== 'literal').map(x => [x.type, x.value])); }
function dateKey(value) { const p = parts(value); return `${p.year}-${p.month}-${p.day}`; }
function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value + 'T00:00:00Z')) && new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value;
}
function shiftDate(value, days) { return new Date(Date.parse(value + 'T12:00:00Z') + days * DAY).toISOString().slice(0, 10); }
function localTime(value, time = '00:00:00') {
  const target = Date.parse(value + 'T' + time + 'Z');
  let result = target;
  for (let i = 0; i < 4; i++) {
    const p = parts(result);
    const observed = Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`);
    const difference = target - observed;
    result += difference;
    if (!difference) break;
  }
  return result;
}
function positiveInteger(value, fallback, maximum) {
  if (value === null || value === '') return fallback;
  if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > maximum) throw problem(400, 'Invalid transaction page.');
  return Number(value);
}
function parseParameters(params = new URLSearchParams(), now = Date.now()) {
  if (!Number.isFinite(now)) throw problem(400, 'Invalid reporting time.');
  const today = dateKey(now);
  const requestedStart = params.get('start') || params.get('from');
  const requestedEnd = params.get('end') || params.get('to');
  const preset = requestedStart || requestedEnd ? 'custom' : params.get('range') || '30d';
  let start, end = today;
  if (preset === 'today') start = today;
  else if (preset === 'yesterday') start = end = shiftDate(today, -1);
  else if (['7d', '30d', '90d'].includes(preset)) start = shiftDate(today, 1 - Number(preset.slice(0, -1)));
  else if (preset === 'month') start = today.slice(0, 7) + '-01';
  else if (preset === 'year') start = today.slice(0, 4) + '-01-01';
  else if (preset === 'custom') { start = requestedStart; end = requestedEnd; }
  else throw problem(400, 'Choose a supported reporting range.');
  if (!validDate(start) || !validDate(end) || start > end || end > today || start < '2000-01-01') {
    throw problem(400, 'Choose valid start and end dates, no later than today in Toronto.');
  }
  const days = Math.round((Date.parse(end + 'T12:00:00Z') - Date.parse(start + 'T12:00:00Z')) / DAY) + 1;
  if (days > 366) throw problem(400, 'Choose a reporting range of 366 days or fewer.');
  const requestedCurrency = params.get('currency');
  if (requestedCurrency && !/^[A-Za-z]{3}$/.test(requestedCurrency)) throw problem(400, 'Choose a three-letter currency.');
  const previousStart = shiftDate(start, -days), previousEnd = shiftDate(start, -1);
  const currentEnd = Math.min(localTime(shiftDate(end, 1)), now);
  const p = parts(now);
  const previousCutoff = end === today ? localTime(previousEnd, `${p.hour}:${p.minute}:${p.second}`) + now % 1000 : localTime(shiftDate(previousEnd, 1));
  return {
    currency: requestedCurrency?.toUpperCase() || 'USD', days,
    current: { start: localTime(start), end: currentEnd }, previous: { start: localTime(previousStart), end: previousCutoff },
    transactionPage: positiveInteger(params.get('transaction_page'), 1, 100000), transactionPageSize: 25,
    publicRange: {
      start, end, previous_start: previousStart, previous_end: previousEnd,
      label: start === end ? start : `${start} – ${end}`, preset,
      end_exclusive: new Date(currentEnd).toISOString(), previous_end_exclusive: new Date(previousCutoff).toISOString(),
      comparison: 'Previous equal calendar-day period; today is compared through the same Toronto local time.'
    }
  };
}

async function readAll(db, table, select = '*', maximum = MAX_ROWS) {
  const rows = [];
  // The extra page proves whether an exact multiple is complete. Never silently
  // treat the first 10,000 records as the whole business.
  for (let offset = 0; offset <= maximum; offset += PAGE_SIZE) {
    const size = Math.min(PAGE_SIZE, maximum - offset + 1);
    const result = await db.from(table).select(select).order('created_at', { ascending: true }).order('id', { ascending: true }).range(offset, offset + size - 1);
    if (result.error || !Array.isArray(result.data)) throw problem(503, `${table} could not be read completely. Refresh the report.`);
    rows.push(...result.data);
    if (rows.length > maximum) throw problem(503, `${table} exceeds the reporting limit. Totals were not calculated from an incomplete history.`);
    if (result.data.length < size) return rows;
  }
  throw problem(503, `${table} could not be read completely.`);
}

async function loadHomeAnalytics(db, params, dependencies = {}) {
  const now = dependencies.now ?? Date.now();
  const options = parseParameters(params, now);
  const definitions = [
    ['store', 'store_orders', '*,store_order_items(*)', true],
    ['commerce', 'commerce_invoices', '*', true],
    ['receipts', 'commerce_receipts', 'id,invoice_id,kind,method_id,external_reference,amount_cents,currency,created_at', true],
    ['attempts', 'commerce_gateway_attempts', '*', false],
    ['methods', 'commerce_payment_methods', 'id,kind,label,currency,provider_key,native_provider,created_at', false],
    ['gifts', 'pure_gift_orders', 'id,status,amount_cents,method_id,payment_reference,refund_reference,funded_at,refunded_at,created_at', false]
  ];
  const results = await Promise.allSettled([
    ...definitions.map(([, table, select]) => readAll(db, table, select, dependencies.maximumRows ?? MAX_ROWS)),
    require('./admin-home-settlements').readHomeSettlements({ env: dependencies.env || process.env, json: dependencies.stripeJson, timeoutMs: dependencies.settlementTimeoutMs, now })
  ]);
  const data = {}, sources = [];
  for (let i = 0; i < definitions.length; i++) {
    const [key, table, , required] = definitions[i], result = results[i];
    if (result.status === 'rejected' && required) throw result.reason;
    data[key] = result.status === 'fulfilled' ? result.value : [];
    sources.push({ id: table, status: result.status === 'fulfilled' ? 'available' : 'unavailable', rows: result.status === 'fulfilled' ? result.value.length : null });
  }
  const report = buildHomeAnalytics(data, options, { now, sources });
  const settlements = results[definitions.length];
  if (settlements.status === 'fulfilled') report.settlements = settlements.value;
  return report;
}

function groupBy(rows, key) {
  const groups = new Map();
  for (const row of rows) { const id = row[key]; if (id) groups.set(id, [...(groups.get(id) || []), row]); }
  return groups;
}
function testRecord(row, attempts = []) {
  const objects = [row, row.metadata, row.request_data, row.pricing, row.payment_snapshot].filter(Boolean);
  if (objects.some(item => item.is_test === true || item.test_mode === true || item.livemode === false || ['test', 'sandbox'].includes(item.mode))) return true;
  if (/^cs_test_/.test(row.stripe_checkout_session_id || '')) return true;
  if ([row.pricing?.coupon_code, row.request_data?.checkout?.coupon].some(code => String(code || '').toUpperCase() === 'CARDTEST')) return true;
  const paidAttempts = attempts.filter(attempt => ['paid', 'refunded'].includes(attempt.state));
  return paidAttempts.length > 0 && paidAttempts.every(attempt => ['test', 'sandbox'].includes(attempt.mode));
}
function providerFor(row, methods, attempts) {
  const method = methods.get(row.method_id) || {};
  const attempt = attempts.find(x => ['paid', 'refunded'].includes(x.state)) || attempts[0];
  const recordedKey = text(attempt?.provider || method.native_provider || method.provider_key || row.payment_snapshot?.kind || row.payment_provider || (row.stripe_payment_intent_id || row.stripe_checkout_session_id ? 'stripe' : ''), 80) || 'unrecorded';
  const key = recordedKey === 'pure_gateway' ? 'stripe' : recordedKey;
  const labels = { pure_gateway: 'Stripe', stripe: 'Stripe', interac: 'Interac e-Transfer', bank_transfer: 'Bank transfer', polygon_usdc: 'USDC · Polygon', base_usdc: 'USDC · Base', ethereum_usdc: 'USDC · Ethereum', rampex: 'Rampex', unrecorded: 'Not recorded' };
  return { id: key, label: labels[key] || text(row.payment_snapshot?.label || method.label, 100) || key };
}
function channelFor(row, source) {
  if (source === 'store') return { id: 'legacy_checkout', label: 'Earlier website checkout' };
  if (row.request_data?.repeat_plan_id || row.request_data?.repeat_cycle) return { id: 'monthly_invoice', label: 'Monthly invoice' };
  if (row.checkout_version || row.request_data?.checkout?.version) return { id: 'website_checkout', label: 'Website checkout' };
  return { id: 'invoice', label: 'Invoice · origin not recorded' };
}
function orderComponents(row, source) {
  const gross = cents(row.subtotal_cents), shipping = cents(row.shipping_cents), taxes = cents(row.tax_cents), due = cents(row.total_cents);
  const points = cents(row.points_redeemed ?? row.pricing?.redeemed_points ?? 0);
  const credit = cents(row.credit_redeemed_cents ?? row.pricing?.credit_cents ?? 0);
  let discount = cents(row.discount_cents);
  // Older store rows had no discount column; only derive it when every part of
  // the saved equation is present and no unrecorded tender has to be assumed.
  if (source === 'store' && discount === null && [gross, shipping, taxes, due, points, credit].every(n => n !== null)) {
    discount = cents(gross + shipping + taxes - due - points - credit);
  }
  const complete = [gross, shipping, taxes, due, points, credit, discount].every(n => n !== null);
  const valid = complete && gross - discount - points + shipping + taxes - credit === due && discount + points <= gross;
  return { gross, discount: discount === null || points === null ? null : discount + points, points, credit, shipping, taxes, due,
    net: valid ? gross - discount - points : null, total: valid ? due + credit : null, valid };
}
function recordedSettlement(row) {
  // Same saved per-invoice payment-choice contract as unified-admin-actions.
  // A USD sale may settle in CAD; never translate it using today's exchange rate.
  const snapshot = row.payment_snapshot;
  if (currency(row.currency) === 'USD' && row.request_data?.payment_choice === 'per_invoice' &&
      snapshot?.kind === 'interac' && currency(snapshot.currency) === 'CAD' && cents(snapshot.settlement_cents) > 0) {
    return { currency: 'CAD', amount: snapshot.settlement_cents };
  }
  return { currency: currency(row.currency), amount: cents(row.total_cents) };
}
function refundsFor(order) {
  const receipts = order.receipts.filter(receipt => receipt.kind === 'refund');
  let unknown = 0;
  if (!receipts.length && ['refunded', 'partially_refunded'].includes(order.status)) {
    const amount = cents(order.row.refunded_cents ?? order.row.refund_amount_cents);
    if (timestamp(order.row.refunded_at) !== null && amount !== null) {
      receipts.push({ id: order.source + ':refund:' + order.id, amount_cents: amount,
        currency: order.row.refund_currency || order.cash.currency, created_at: order.row.refunded_at });
    } else unknown++;
  }
  const rows = [];
  for (const receipt of receipts) {
    const at = timestamp(receipt.created_at), value = cents(receipt.amount_cents), code = currency(receipt.currency);
    if (at === null || value === null || code !== order.cash.currency) { unknown++; continue; }
    rows.push({ id: receipt.id, at, value, currency: code,
      full: receipts.length === 1 && value === order.cash.amount && order.components.valid && !order.receiptConflict });
  }
  return { rows, unknown };
}
function linesFor(row, source, components) {
  let lines = source === 'store' ? row.store_order_items : row.pricing?.lines;
  const priceCurrency = currency(row.pricing?.currency);
  if (!Array.isArray(lines) || !lines.length) lines = source === 'store' ? [] : row.request_data?.items || [];
  const result = lines.map((line, index) => {
    const quantity = line.quantity ?? line.qty;
    let amount = cents(line.line_total_cents);
    if (amount === null && source === 'store' && cents(line.unit_price_cents) !== null && Number.isSafeInteger(quantity)) amount = cents(line.unit_price_cents * quantity);
    if (amount === null && cents(line.gross_cents) !== null && cents(line.discount_cents) !== null) amount = cents(line.gross_cents - line.discount_cents);
    if (source !== 'store' && priceCurrency !== currency(row.currency)) amount = null;
    if (components.points > 0 || !components.valid) amount = null;
    return { id: text(line.product_id || line.id, 100) || 'line-' + index,
      name: text(line.product_name || line.name, 180) || 'Unnamed recorded item', variant: text(line.variant_size || line.size, 80),
      units: Number.isSafeInteger(quantity) && quantity > 0 ? quantity : null, sales_cents: amount };
  });
  const addon = row.pricing?.membership_addon;
  if (addon && cents(addon.fee_cents) !== null && currency(addon.currency) === currency(row.currency)) {
    result.push({ id: 'membership-' + text(addon.plan, 30), name: text(addon.name, 100) || 'Membership', variant: text(addon.period, 30), units: 1, sales_cents: components.valid ? addon.fee_cents : null });
  }
  if (result.length && result.every(line => line.sales_cents !== null) && result.reduce((sum, line) => sum + line.sales_cents, 0) !== components.net) {
    for (const line of result) line.sales_cents = null;
  }
  return result;
}
function anchorsFor(row, source, receipts, attempts) {
  const values = new Set([source + ':' + row.id]);
  if (source === 'store' && row.commerce_invoice_id) values.add('commerce:' + row.commerce_invoice_id);
  if (source === 'commerce' && row.store_order_id) values.add('store:' + row.store_order_id);
  const ids = [row.stripe_payment_intent_id, row.stripe_checkout_session_id, row.payment_intent_id,
    ...attempts.flatMap(x => [x.provider === 'pure_gateway' || x.provider === 'stripe' ? x.provider_session_id : null,
      x.provider === 'pure_gateway' || x.provider === 'stripe' ? x.provider_transaction_id : null])];
  for (const value of ids) if (/^(?:pi|ch|py|cs_live|cs_test)_[A-Za-z0-9_]+$/.test(value || '')) values.add('stripe:' + value);
  for (const receipt of receipts) {
    if (receipt.kind !== 'payment') continue;
    const reference = text(receipt.external_reference, 220);
    if (receipt.method_id && reference) values.add('receipt:' + receipt.method_id + ':' + reference.toLowerCase());
    const id = reference.match(/(?:^|:)((?:pi|ch|py)_[A-Za-z0-9_]+)$/)?.[1];
    if (id && /^(?:pure_gateway|stripe):/.test(reference)) values.add('stripe:' + id);
  }
  return [...values];
}
function receiptKey(receipt) {
  const reference = text(receipt.external_reference, 220);
  const processorId = reference.match(/^(?:pure_gateway|stripe):(?:sale|refund):((?:ch|py|pi|re)_[A-Za-z0-9_]+)$/)?.[1];
  if (processorId) return 'stripe:' + receipt.kind + ':' + processorId;
  if (receipt.method_id && reference) return 'reference:' + receipt.kind + ':' + receipt.method_id + ':' + reference.toLowerCase();
  return 'id:' + receipt.id;
}
function normalizeOrders(data, notes, excluded) {
  const receipts = groupBy(data.receipts || [], 'invoice_id'), attempts = groupBy(data.attempts || [], 'invoice_id');
  const methods = new Map((data.methods || []).map(row => [row.id, row]));
  const candidates = [];
  for (const [source, rows] of [['commerce', data.commerce || []], ['store', data.store || []]]) {
    for (const row of rows) {
      if (!row?.id) { excluded.invalid++; continue; }
      const orderAttempts = source === 'commerce' ? attempts.get(row.id) || [] : [];
      if (row.kind === 'research_subscription' || row.source === 'research_subscription' || row.is_template === true) { excluded.templates++; continue; }
      const isTest = testRecord(row, orderAttempts);
      const orderReceipts = source === 'commerce' ? receipts.get(row.id) || [] : [];
      const payments = orderReceipts.filter(receipt => receipt.kind === 'payment');
      const status = text(source === 'store' ? row.payment_status : row.status, 40);
      const paid = PAID.has(status) || payments.length > 0;
      const code = currency(row.currency);
      if (!code) {
        if (isTest) excluded.test++;
        else if (!paid) {
          excluded.unpaid++; excluded.unpriced_pending++;
          notes.add('Unpriced invoice requests have no committed currency and are excluded from currency-specific sales and backlog figures.');
        } else {
          excluded.invalid++;
          notes.add('Some paid orders have no valid recorded currency. Financial totals are unavailable until those records are reconciled.');
        }
        continue;
      }
      if (!paid) excluded.unpaid++;
      const paidAt = timestamp(row.paid_at) ?? payments.map(x => timestamp(x.created_at)).filter(n => n !== null).sort((a, b) => a - b)[0] ?? null;
      const components = orderComponents(row, source);
      const cash = recordedSettlement(row);
      const receiptConflict = payments.some(payment => currency(payment.currency) !== cash.currency || cents(payment.amount_cents) !== cash.amount);
      if (receiptConflict) notes.add('A saved payment receipt disagrees with its invoice. Affected financial totals need reconciliation.');
      const explicitLive = row.livemode === true || /^cs_live_/.test(row.stripe_checkout_session_id || '') || orderAttempts.some(attempt => attempt.mode === 'live' && ['paid', 'refunded'].includes(attempt.state));
      const modeUnknown = source === 'store' && paid && !explicitLive;
      if (modeUnknown) notes.add('Some earlier store orders do not record live/test mode. Explicit test flags, test checkout sessions, sandbox attempts and CARDTEST orders are excluded; unmarked historical orders need review.');
      const identity = text(row.customer_email, 254).toLowerCase() || (row.customer_id ? 'id:' + row.customer_id : null);
      candidates.push({ source, id: row.id, row, currency: code, status, paid, paidAt, isTest,
        createdAt: timestamp(row.created_at), components, cash, receiptConflict, modeUnknown, identity,
        receipts: orderReceipts, attempts: orderAttempts, provider: providerFor(row, methods, orderAttempts), channel: channelFor(row, source),
        lines: linesFor(row, source, components), anchors: anchorsFor(row, source, orderReceipts, orderAttempts),
        order_number: source === 'commerce' ? shortOrder(row.id, row.public_order_number) : text(row.order_number, 100) || shortOrder(row.id),
        order_href: '/admin-orders.html?' + new URLSearchParams({ order: row.id, source }).toString() });
    }
  }
  // Connected components make deduplication independent of arrival order, even
  // when a third record links a checkout session to a charge and an invoice.
  const parent = candidates.map((_, index) => index), known = new Map();
  const root = index => { while (parent[index] !== index) { parent[index] = parent[parent[index]]; index = parent[index]; } return index; };
  candidates.forEach((order, index) => order.anchors.forEach(anchor => {
    if (known.has(anchor)) parent[root(index)] = root(known.get(anchor)); else known.set(anchor, index);
  }));
  const groups = new Map();
  candidates.forEach((order, index) => { const key = root(index); groups.set(key, [...(groups.get(key) || []), order]); });
  return [...groups.values()].filter(group => {
    if (group.some(order => order.isTest)) { excluded.test += group.length; return false; }
    return true;
  }).map(group => {
    group.sort((a, b) => Number(b.paid) - Number(a.paid) || Number(b.source === 'commerce') - Number(a.source === 'commerce'));
    const selected = group[0];
    excluded.duplicates += group.length - 1;
    if (group.some(order => order.currency !== selected.currency || (order.paid && selected.paid && order.components.due !== selected.components.due))) {
      selected.receiptConflict = true;
      notes.add('Linked order records disagree on amount or currency. They are counted once and their financial totals are unavailable.');
    }
    selected.modeUnknown = group.every(order => order.modeUnknown);
    selected.paidAt ??= group.map(order => order.paidAt).filter(value => value !== null).sort((a, b) => a - b)[0] ?? null;
    const uniqueReceipts = new Map();
    for (const receipt of group.flatMap(order => order.receipts)) {
      const key = receiptKey(receipt), previous = uniqueReceipts.get(key);
      if (previous && (previous.amount_cents !== receipt.amount_cents || currency(previous.currency) !== currency(receipt.currency))) {
        selected.receiptConflict = true;
        notes.add('Duplicate receipt references disagree on amount or currency. Affected financial totals need reconciliation.');
      }
      if (!previous) uniqueReceipts.set(key, receipt);
    }
    selected.receipts = [...uniqueReceipts.values()];
    if (group.some(order => ['refunded', 'partially_refunded'].includes(order.status)) && !['refunded', 'partially_refunded'].includes(selected.status)) {
      selected.status = group.find(order => ['refunded', 'partially_refunded'].includes(order.status)).status;
    }
    return selected;
  });
}

function emptyTotals() {
  return { gross_sales: 0, discounts: 0, returns: 0, net_sales: 0, shipping: 0, taxes: 0, total_sales: 0, refunds: 0,
    collections: 0, store_credit_redemptions: 0, loyalty_redemptions: 0, paid_orders: 0, customers: 0,
    new_customers: 0, returning_customers: 0, units_sold: 0, gift_card_collections: 0, gift_card_refunds: 0,
    errors: new Set(), buyers: new Set() };
}
function add(target, key, amount) {
  if (amount === null || !Number.isSafeInteger(amount) || !Number.isSafeInteger(target[key] + amount)) target.errors.add(key);
  else target[key] += amount;
}
function inPeriod(time, period) { return time !== null && time >= period.start && time < period.end; }
function metric(value, previous, unit = 'cents', reason = '') {
  const available = value !== null;
  return { value, previous, change_percent: available && previous !== null && previous !== 0 ? Math.round((value - previous) / Math.abs(previous) * 10000) / 100 : null,
    unit, status: available ? 'available' : 'unavailable', ...(reason ? { reason } : {}) };
}
function unavailable(reason, unit = 'count') { return metric(null, null, unit, reason); }
function breakdown(map, record, order, amount) {
  const row = map.get(record.id) || { ...record, orders: 0, sales_cents: 0, status: 'available' };
  row.orders++;
  if (amount === null) { row.sales_cents = null; row.status = 'unavailable'; }
  else if (row.sales_cents !== null) row.sales_cents += amount;
  map.set(record.id, row);
}
function refundBreakdown(map, record, amount) {
  const row = map.get(record.id) || { ...record, orders: 0, sales_cents: 0, status: 'available' };
  if (amount === null) { row.sales_cents = null; row.status = 'unavailable'; }
  else if (row.sales_cents !== null) row.sales_cents -= amount;
  map.set(record.id, row);
}
function transaction(order, type, at, amount, id, status) {
  return { id, source: order.source, order_number: order.order_number, occurred_at: at === null ? null : new Date(at).toISOString(),
    type, status: status || (type === 'refund' ? 'refunded' : order.status), provider: order.provider.label,
    currency: order.currency, amount_cents: amount, order_href: order.order_href };
}

function buildHomeAnalytics(data, optionsOrParams = new URLSearchParams(), context = {}) {
  const now = context.now ?? Date.now(), options = optionsOrParams.publicRange ? optionsOrParams : parseParameters(optionsOrParams, now);
  const notes = new Set(), excluded = { test: 0, unpaid: 0, templates: 0, duplicates: 0, invalid: 0, unpriced_pending: 0 };
  const orders = normalizeOrders(data, notes, excluded);
  for (const order of orders) order.refundInfo = refundsFor(order);
  const selected = orders.filter(order => order.currency === options.currency);
  const periods = [options.current, options.previous], totals = [emptyTotals(), emptyTotals()];
  const daily = new Map(), products = new Map(), channels = new Map(), methods = new Map(), statuses = new Map(), ledger = [];
  const firstPurchase = new Map();
  for (const order of selected) if (order.paid && order.paidAt !== null && order.identity) firstPurchase.set(order.identity, Math.min(firstPurchase.get(order.identity) ?? Infinity, order.paidAt));
  const sources = context.sources || [];
  const unavailableSources = new Set(sources.filter(source => source.status !== 'available').map(source => source.id));
  for (const source of unavailableSources) notes.add(`${source} is unavailable. Related figures are incomplete.`);
  const getDay = at => {
    const key = dateKey(at);
    if (!daily.has(key)) daily.set(key, { sales_cents: 0, orders: 0, error: false });
    return daily.get(key);
  };
  const productChange = (order, direction) => {
    for (const line of order.lines) {
      const key = line.id + '|' + line.variant;
      const row = products.get(key) || { id: line.id, name: line.name, variant: line.variant, units: 0, sales_cents: 0, status: 'available' };
      if (line.units === null) { row.units = null; row.status = 'partial'; }
      else if (row.units !== null) row.units += direction * line.units;
      if (line.sales_cents === null) { row.sales_cents = null; row.status = 'unavailable'; }
      else if (row.sales_cents !== null) row.sales_cents += direction * line.sales_cents;
      products.set(key, row);
    }
  };
  const invalidateProducts = order => {
    for (const line of order.lines) {
      const key = line.id + '|' + line.variant;
      const row = products.get(key) || { id: line.id, name: line.name, variant: line.variant };
      products.set(key, { ...row, units: null, sales_cents: null, status: 'unavailable' });
    }
  };
  let pending = 0, unfulfilled = 0, canceled = 0, unclassifiedDates = 0, unknownRefunds = 0, unknownBuyers = false;
  for (const order of selected) {
    const { row, components: c } = order;
    const fulfillment = order.source === 'store' ? row.fulfillment_status : ['processing', 'shipped', 'delivered'].includes(order.status) ? order.status : order.status === 'void' ? 'canceled' : 'unfulfilled';
    const archived = row.archived === true || Boolean(row.archived_at);
    if (!archived && !order.paid && !['void', 'expired', 'failed', 'canceled'].includes(order.status)) pending++;
    if (!archived && order.paid && !['refunded'].includes(order.status) && row.kind !== 'membership' && ['unfulfilled', 'processing', 'awaiting_supplier', 'partially_shipped'].includes(fulfillment)) unfulfilled++;
    if (['void', 'canceled'].includes(order.status) || fulfillment === 'canceled') canceled++;
    const statusBucket = ['refunded', 'partially_refunded'].includes(order.status) ? order.status :
      ['void', 'expired', 'failed', 'canceled'].includes(order.status) ? order.status : !order.paid ? 'payment_pending' : fulfillment || 'unrecorded';
    if (!archived) statuses.set(statusBucket, (statuses.get(statusBucket) || 0) + 1);
    if (!order.paid) {
      if (inPeriod(order.createdAt, options.current)) ledger.push(transaction(order, 'order', order.createdAt, c.due, order.source + ':pending:' + order.id));
      continue;
    }
    if (order.paidAt === null) unclassifiedDates++;
    const amount = order.receiptConflict ? null : c.total;
    periods.forEach((period, index) => {
      if (!inPeriod(order.paidAt, period)) return;
      const total = totals[index];
      total.paid_orders++;
      for (const [key, value] of [['gross_sales', c.gross], ['discounts', c.discount], ['net_sales', c.net], ['shipping', c.shipping], ['taxes', c.taxes], ['total_sales', amount], ['store_credit_redemptions', c.credit], ['loyalty_redemptions', c.points]]) add(total, key, order.receiptConflict ? null : value);
      if (order.identity) total.buyers.add(order.identity); else unknownBuyers = true;
      if (!order.lines.length || order.lines.some(line => line.units === null)) total.errors.add('units_sold');
      else add(total, 'units_sold', order.lines.reduce((sum, line) => sum + line.units, 0));
      const day = getDay(order.paidAt); day.orders++;
      if (amount === null) day.error = true; else day.sales_cents += amount;
      if (index === 0) {
        breakdown(channels, order.channel, order, amount); breakdown(methods, order.provider, order, amount);
        productChange(order, 1);
      }
    });
    unknownRefunds += order.refundInfo.unknown;
    for (const refund of order.refundInfo.rows) {
      const { at, full } = refund;
      periods.forEach((period, index) => {
        if (!inPeriod(at, period)) return;
        const total = totals[index];
        if (full) {
          add(total, 'returns', c.net); add(total, 'net_sales', -c.net); add(total, 'shipping', -c.shipping); add(total, 'taxes', -c.taxes); add(total, 'total_sales', -c.total);
          if (order.lines.length && order.lines.every(line => line.units !== null)) add(total, 'units_sold', -order.lines.reduce((sum, line) => sum + line.units, 0));
          else total.errors.add('units_sold');
        } else {
          for (const key of ['returns', 'net_sales', 'shipping', 'taxes', 'total_sales', 'units_sold']) total.errors.add(key);
          notes.add('A partial or inconsistent refund has no recorded merchandise/tax/shipping allocation. Cash refunds are shown; affected net sales components are unavailable.');
        }
        const day = getDay(at); if (full) day.sales_cents -= c.total; else day.error = true;
        if (index === 0) {
          if (full) productChange(order, -1);
          else invalidateProducts(order);
          refundBreakdown(channels, order.channel, full ? c.total : null);
          refundBreakdown(methods, order.provider, full ? c.total : null);
        }
      });
    }
  }
  // Cash movements are grouped by the RECEIPT currency independently from the
  // invoice currency used above. The same USD invoice never becomes CAD sales.
  for (const order of orders) {
    for (const attempt of order.attempts) {
      const at = timestamp(attempt.created_at), code = currency(attempt.currency);
      if (attempt.mode === 'live' && code === options.currency && !['paid', 'refunded'].includes(attempt.state) && inPeriod(at, options.current)) {
        ledger.push(transaction({ ...order, currency: code }, 'payment_attempt', at, cents(attempt.amount_cents), 'attempt:' + attempt.id, text(attempt.state, 40) || 'unknown'));
      }
    }
    if (order.paid && order.currency !== order.cash.currency && [order.currency, order.cash.currency].includes(options.currency)) notes.add('Some invoices have a different recorded settlement currency. Sales follow invoice currency; collections and payment/refund transactions follow the saved settlement currency, with no new conversion.');
    if (!order.paid || order.cash.currency !== options.currency) continue;
    const cashOrder = { ...order, currency: order.cash.currency };
    if (order.paidAt === null) for (const total of totals) total.errors.add('collections');
    periods.forEach((period, index) => {
      if (!inPeriod(order.paidAt, period)) return;
      add(totals[index], 'collections', order.receiptConflict ? null : order.cash.amount);
      if (index === 0) ledger.push(transaction(cashOrder, 'payment', order.paidAt, order.receiptConflict ? null : order.cash.amount, order.source + ':payment:' + order.id, 'paid'));
    });
    if (order.refundInfo.unknown) for (const total of totals) { total.errors.add('refunds'); total.errors.add('collections'); }
    for (const refund of order.refundInfo.rows) periods.forEach((period, index) => {
      if (!inPeriod(refund.at, period)) return;
      add(totals[index], 'refunds', refund.value); add(totals[index], 'collections', -refund.value);
      if (index === 0) ledger.push(transaction(cashOrder, 'refund', refund.at, -refund.value, 'receipt:' + refund.id));
    });
  }
  for (const gift of data.gifts || []) {
    if (options.currency !== 'USD' || testRecord(gift)) continue;
    const value = cents(gift.amount_cents), giftOrder = { source: 'gift', order_number: 'GIFT-' + text(gift.id, 8).toUpperCase(), currency: 'USD',
      provider: { label: 'Bank transfer' }, status: gift.status, order_href: '/admin-payments.html' };
    for (const [key, field, type, sign] of [['gift_card_collections', 'funded_at', 'gift_card_payment', 1], ['gift_card_refunds', 'refunded_at', 'gift_card_refund', -1]]) {
      const at = timestamp(gift[field]);
      if (at === null) {
        if (field === 'funded_at' && ['funded', 'claimed', 'refund_pending', 'refunded'].includes(gift.status) || field === 'refunded_at' && gift.status === 'refunded') {
          for (const total of totals) total.errors.add(key);
          notes.add('A gift-card cash movement has no recorded date. Gift-card period figures need reconciliation.');
        }
        continue;
      }
      periods.forEach((period, index) => { if (inPeriod(at, period)) add(totals[index], key, value); });
      if (inPeriod(at, options.current)) ledger.push(transaction(giftOrder, type, at, value === null ? null : value * sign, 'gift:' + type + ':' + gift.id));
    }
  }
  for (let index = 0; index < totals.length; index++) {
    const total = totals[index];
    total.customers = total.buyers.size;
    total.returning_customers = [...total.buyers].filter(id => firstPurchase.get(id) < periods[index].start).length;
    total.new_customers = total.customers - total.returning_customers;
    total.returning_customer_rate = total.customers ? Math.round(total.returning_customers / total.customers * 10000) / 100 : null;
    total.average_order_value = total.paid_orders && !total.errors.has('gross_sales') && !total.errors.has('discounts') ? Math.round((total.gross_sales - total.discounts) / total.paid_orders) : null;
    if (unknownBuyers) for (const key of ['customers', 'new_customers', 'returning_customers', 'returning_customer_rate']) total.errors.add(key);
    if (unknownRefunds) for (const key of ['returns', 'net_sales', 'shipping', 'taxes', 'total_sales', 'units_sold']) total.errors.add(key);
    if (unclassifiedDates) for (const key of Object.keys(total).filter(key => !['errors', 'buyers', 'collections', 'refunds', 'gift_card_collections', 'gift_card_refunds'].includes(key))) total.errors.add(key);
    if (excluded.invalid) for (const key of Object.keys(total).filter(key => !['errors', 'buyers', 'gift_card_collections', 'gift_card_refunds'].includes(key))) total.errors.add(key);
    if (unavailableSources.has('pure_gift_orders')) { total.errors.add('gift_card_collections'); total.errors.add('gift_card_refunds'); }
  }
  if (unknownRefunds) notes.add(`${unknownRefunds} refunded order or receipt has no usable refund date/amount. Period refund and net figures are unavailable until reconciled.`);
  if (unclassifiedDates) notes.add(`${unclassifiedDates} paid order has no recorded payment date. Period totals are unavailable rather than assigning the order creation date.`);
  if (unknownRefunds || unclassifiedDates || excluded.invalid || selected.some(order => order.receiptConflict)) {
    for (const row of products.values()) { row.sales_cents = null; row.units = null; row.status = 'unavailable'; }
    for (const map of [channels, methods]) for (const row of map.values()) { row.sales_cents = null; row.status = 'unavailable'; }
  }
  const metrics = {};
  const countMetrics = new Set(['paid_orders', 'customers', 'new_customers', 'returning_customers', 'units_sold']);
  for (const key of Object.keys(totals[0]).filter(key => !['errors', 'buyers'].includes(key))) {
    const current = totals[0].errors.has(key) ? null : totals[0][key], previous = totals[1].errors.has(key) ? null : totals[1][key];
    const unit = key === 'returning_customer_rate' ? 'percent' : countMetrics.has(key) ? 'count' : 'cents';
    metrics[key] = metric(current, previous, unit, current === null ? totals[0].errors.has(key) ? 'Recorded history is incomplete or cannot be allocated reliably; see data notes.' : 'No eligible paid orders in this period.' : '');
    if (current !== null && (selected.some(order => order.modeUnknown) || unavailableSources.has('commerce_gateway_attempts') || excluded.invalid)) {
      metrics[key].status = 'partial'; metrics[key].reason = 'Known recorded values; historical test-mode coverage or source data needs review.';
    }
  }
  metrics.pending_orders = metric(pending, null, 'count', 'Current unarchived unpaid order backlog; historical backlog is not recorded.');
  metrics.unfulfilled_orders = metric(unfulfilled, null, 'count', 'Current unarchived paid goods awaiting fulfillment; historical backlog is not recorded.');
  metrics.cancelled_orders = metric(canceled, null, 'count', 'Recorded canceled orders across the selected currency; not a refund count.');
  metrics.sessions = unavailable('No server-side traffic analytics source is connected to this report.');
  metrics.conversion_rate = unavailable('A trustworthy session denominator and purchase attribution are not available.', 'percent');
  const dailyRows = Array.from({ length: options.days }, (_, index) => {
    const date = shiftDate(options.publicRange.start, index), previousDate = shiftDate(options.publicRange.previous_start, index);
    const current = daily.get(date) || { sales_cents: 0, orders: 0 }, previous = daily.get(previousDate) || { sales_cents: 0, orders: 0 };
    return { date, sales_cents: current.error || unknownRefunds || unclassifiedDates ? null : current.sales_cents,
      orders: unclassifiedDates ? null : current.orders, previous_date: previousDate,
      previous_sales_cents: previous.error || unknownRefunds || unclassifiedDates ? null : previous.sales_cents,
      previous_orders: unclassifiedDates ? null : previous.orders };
  });
  ledger.sort((a, b) => String(b.occurred_at).localeCompare(String(a.occurred_at)) || a.id.localeCompare(b.id));
  const offset = (options.transactionPage - 1) * options.transactionPageSize;
  notes.add('Sales use recorded payment dates; refunds use recorded refund dates. Archived paid orders remain in historical totals. Currency amounts are never converted or combined.');
  notes.add('Total sales includes store-credit tender; collections is payment value less recorded cash refunds. Gift-card funding is separate from product sales.');
  notes.add('New and returning customers are grouped by the first recorded paid order before the period. Average order value is merchandise after discounts before returns, excluding shipping and tax.');
  notes.add('Channels describe recorded order origins, not marketing attribution. Subscription templates are excluded; paid monthly invoice cycles are included.');
  notes.add('The transaction list is the recorded order/payment ledger, not processor settlement history. Unpaid orders are labeled and excluded from sales.');
  return {
    version: 1, generated_at: new Date(now).toISOString(), timezone: TIMEZONE, range: options.publicRange,
    currency: options.currency, currencies: [...new Set(['CAD', 'USD', ...orders.map(order => order.currency)])].sort(), metrics, daily: dailyRows,
    products: [...products.values()].sort((a, b) => (b.sales_cents ?? -Infinity) - (a.sales_cents ?? -Infinity) || a.name.localeCompare(b.name)).slice(0, 20),
    channels: [...channels.values()].sort((a, b) => b.orders - a.orders), payment_methods: [...methods.values()].sort((a, b) => b.orders - a.orders),
    order_status: [...statuses].map(([id, count]) => ({ id, label: id.replace(/_/g, ' '), count })),
    transactions: { items: ledger.slice(offset, offset + options.transactionPageSize), page: options.transactionPage, page_size: options.transactionPageSize,
      total: ledger.length, has_next: offset + options.transactionPageSize < ledger.length },
    quality: { complete: !unavailableSources.size && !totals[0].errors.size && !totals[1].errors.size && !unclassifiedDates && !unknownRefunds && !excluded.invalid && !selected.some(order => order.modeUnknown || order.receiptConflict),
      sources, notes: [...notes], excluded, payment_date_unknown: unclassifiedDates, refund_detail_unknown: unknownRefunds },
    settlements: { status: 'unavailable', reason: 'Processor fees, balances, settlements and payouts are not synchronized with this order report.', href: '/admin-payments.html' }
  };
}

module.exports = { loadHomeAnalytics, buildHomeAnalytics, parseParameters, readAll, TIMEZONE };
