'use strict';

// Optional, read-only snapshot of the account selected by the server key.
// It does not assert that this is the active checkout gateway account, does not
// change configuration, and never combines processor funds with order sales.
const network = require('./studio-network');
const { API_VERSION } = require('./studio-stripe');
const LIMIT = 25;
const PATHS = Object.freeze({ account: 'account', balances: 'balance', payouts: 'payouts?limit=25' });
const NOTES = 'Current snapshot of the configured Stripe account; balances and the latest 25 payouts are independent of the selected sales period and are not order-revenue totals.';

function absent(reason, mode = null) {
  return { status: 'unavailable', source: 'Stripe', mode, reason, account: null,
    balances: { status: 'unavailable', available: [], pending: [], reason },
    payouts: { status: 'unavailable', items: [], has_more: false, limit: LIMIT, reason }, href: '/admin-payments.html' };
}
function issue(code) { return Object.assign(new Error('Stripe snapshot unavailable.'), { code }); }
function safeText(value, length = 200) { return typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, length) || null : null; }
function code(value) { return typeof value === 'string' && /^[A-Za-z]{3}$/.test(value) ? value.toUpperCase() : null; }
function instant(value) {
  if (!Number.isSafeInteger(value) || value < 0) return null;
  const date = new Date(value * 1000);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}
function accountDetails(value) {
  if (!value || typeof value.id !== 'string' || !/^acct_[A-Za-z0-9]{1,200}$/.test(value.id)) throw issue('INVALID_RESPONSE');
  return { id: value.id, business_name: safeText(value.business_profile?.name || value.settings?.dashboard?.display_name),
    country: typeof value.country === 'string' && /^[A-Z]{2}$/.test(value.country) ? value.country : null,
    default_currency: code(value.default_currency), payouts_enabled: typeof value.payouts_enabled === 'boolean' ? value.payouts_enabled : null };
}
function balanceDetails(value) {
  if (!value || value.livemode !== true) throw issue('LIVE_MODE_UNVERIFIED');
  const balances = name => {
    if (!Array.isArray(value[name]) || value[name].length > 100) throw issue('INVALID_RESPONSE');
    const seen = new Set();
    return value[name].map(row => {
      const currency = code(row?.currency);
      if (!currency || !Number.isSafeInteger(row.amount) || seen.has(currency)) throw issue('INVALID_RESPONSE');
      seen.add(currency);
      return { currency, amount_cents: row.amount };
    });
  };
  return { status: 'available', available: balances('available'), pending: balances('pending') };
}
function payoutDetails(value) {
  if (!value || value.object !== 'list' || !Array.isArray(value.data) || typeof value.has_more !== 'boolean') throw issue('INVALID_RESPONSE');
  const seen = new Set();
  const items = value.data.slice(0, LIMIT).map(row => {
    const currency = code(row?.currency), created = instant(row?.created), arrival = instant(row?.arrival_date);
    if (!row || row.livemode !== true) throw issue('LIVE_MODE_UNVERIFIED');
    if (typeof row.id !== 'string' || !/^po_[A-Za-z0-9]{1,200}$/.test(row.id) || seen.has(row.id) ||
        !currency || !Number.isSafeInteger(row.amount) || row.amount < 0 || !created || !arrival ||
        !['pending', 'in_transit', 'paid', 'failed', 'canceled'].includes(row.status)) throw issue('INVALID_RESPONSE');
    seen.add(row.id);
    return { id: row.id, currency, amount_cents: row.amount, status: row.status, created_at: created, arrival_date: arrival.slice(0, 10) };
  });
  return { status: 'available', items, has_more: value.has_more || value.data.length > LIMIT, limit: LIMIT };
}
function reasonFor(error, name) {
  const label = name === 'balances' ? 'balances' : name === 'payouts' ? 'payouts' : 'account identity';
  if (error?.code === 'PERMISSION_REQUIRED') return `Stripe ${label} read permission is unavailable for the configured server key.`;
  if (error?.code === 'RATE_LIMITED') return `Stripe ${label} is temporarily rate limited. Refresh later.`;
  if (['DEADLINE', 'CONNECTION_TIMEOUT', 'STOPPED'].includes(error?.code)) return `Stripe ${label} did not respond within the snapshot time limit. Refresh later.`;
  if (error?.code === 'LIVE_MODE_UNVERIFIED') return `Stripe ${label} could not be verified as live data.`;
  return `Stripe ${label} is unavailable. The recorded order report is unaffected.`;
}

async function readHomeSettlements(dependencies = {}) {
  const env = dependencies.env || process.env, key = env.STRIPE_SECRET_KEY;
  if (typeof key !== 'string' || !/^(?:sk|rk)_(?:live|test)_[A-Za-z0-9_]{8,240}$/.test(key)) {
    return absent('Live Stripe balance and payout access is not configured on this server.');
  }
  if (!/^(?:sk|rk)_live_/.test(key)) return absent('Only a test Stripe key is configured. Live balances and payouts are unavailable.', 'test');
  const controller = new AbortController();
  const timeoutMs = Math.max(1, Math.min(Number(dependencies.timeoutMs) || 4500, 5000));
  const settled = {}, names = Object.keys(PATHS);
  let timer;
  const request = async name => {
    const response = await (dependencies.json || network.json)('https://api.stripe.com/v1/' + PATHS[name], {
      method: 'GET', headers: { Authorization: 'Bearer ' + key, 'Stripe-Version': API_VERSION },
      signal: controller.signal, timeoutMs, maxBytes: 262144
    });
    if ([401, 403].includes(response?.status)) throw issue('PERMISSION_REQUIRED');
    if (response?.status === 429) throw issue('RATE_LIMITED');
    if (!response || response.status < 200 || response.status >= 300 || typeof response.status !== 'number' || !response.data || response.data.error) throw issue('INVALID_RESPONSE');
    return name === 'account' ? accountDetails(response.data) : name === 'balances' ? balanceDetails(response.data) : payoutDetails(response.data);
  };
  const work = Promise.allSettled(names.map(name => request(name).then(
    value => { settled[name] = { status: 'fulfilled', value }; },
    error => { settled[name] = { status: 'rejected', reason: error }; }
  )));
  const deadline = new Promise(resolve => {
    timer = setTimeout(() => { controller.abort(); resolve(); }, timeoutMs);
  });
  try { await Promise.race([work, deadline]); }
  finally { clearTimeout(timer); controller.abort(); }
  const result = name => settled[name] || { status: 'rejected', reason: issue('DEADLINE') };
  const identity = result('account');
  // No unidentified account values are presented as the storefront's funds.
  if (identity.status !== 'fulfilled') return absent(reasonFor(identity.reason, 'account'), 'live');
  const balances = result('balances'), payouts = result('payouts');
  const balanceData = balances.status === 'fulfilled' ? balances.value : { status: 'unavailable', available: [], pending: [], reason: reasonFor(balances.reason, 'balances') };
  const payoutData = payouts.status === 'fulfilled' ? payouts.value : { status: 'unavailable', items: [], has_more: false, limit: LIMIT, reason: reasonFor(payouts.reason, 'payouts') };
  return {
    status: balances.status === 'fulfilled' && payouts.status === 'fulfilled' ? 'available' : balances.status === 'fulfilled' || payouts.status === 'fulfilled' ? 'partial' : 'unavailable',
    source: 'Stripe', mode: 'live', reason: NOTES, as_of: new Date(dependencies.now ?? Date.now()).toISOString(), account: identity.value,
    balances: balanceData, payouts: payoutData, href: '/admin-payments.html'
  };
}

module.exports = { readHomeSettlements };
