'use strict';

// Studio has a deliberately bounded, read-only view of the Stripe account
// already configured on the server. Checkout configuration and payment writes
// are separate; no model-selected URL, method, account header or API key is used.
const network = require('./studio-network');
const API_VERSION = '2026-11-18.endive';
const RESOURCES = Object.freeze({
  payment_intents: ['pi', 'amount amount_received amount_capturable currency status customer created description latest_charge cancellation_reason'],
  charges: ['ch|py', 'amount amount_refunded currency status customer created description paid captured refunded payment_intent failure_code failure_message'],
  customers: ['cus', 'name email phone created description currency balance delinquent'],
  invoices: ['in', 'number status currency customer customer_name customer_email created description amount_due amount_paid amount_remaining subtotal total due_date period_start period_end hosted_invoice_url invoice_pdf'],
  refunds: ['re', 'amount currency status charge payment_intent created reason failure_reason'],
  subscriptions: ['sub', 'status customer created currency cancel_at cancel_at_period_end canceled_at ended_at trial_start trial_end latest_invoice'],
  products: ['prod', 'name description active created updated default_price'],
  prices: ['price', 'active currency unit_amount unit_amount_decimal product type created billing_scheme']
});
const TOOLS = ['stripe_account', 'stripe_balance', 'stripe_list', 'stripe_retrieve'];
function credential(env = process.env) {
  const key = env.STRIPE_SECRET_KEY;
  return typeof key === 'string' && !/[^A-Za-z0-9_]/.test(key) && /^(?:sk|rk)_(?:live|test)_[A-Za-z0-9_]{8,240}$/.test(key) ? key : null;
}
function configured(env) { return Boolean(credential(env)); }
function officialOAuth(value) {
  if (!value || value.auth_type !== 'oauth') return false;
  try {
    const url = new URL(value.endpoint);
    return url.origin === 'https://mcp.stripe.com' && url.pathname === '/' && !url.username && !url.password && !url.search && !url.hash;
  } catch { return false; }
}
function descriptor(env = process.env) { return { id: 'stripe', name: 'Stripe', configured: configured(env), access: 'read_only', tool_count: 4 }; }
function identifier(value, resource) {
  if (typeof value !== 'string' || /[^A-Za-z0-9_]/.test(value) || !new RegExp('^(?:' + RESOURCES[resource][0] + ')_[A-Za-z0-9]{1,200}$').test(value)) throw network.problem('INVALID_STRIPE_ID', 'Use a Stripe record ID returned by the matching list tool.');
  return value;
}
function pick(row, fields) {
  const result = {};
  for (const key of fields.split(' ')) {
    const value = row?.[key];
    if (value === null || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) result[key] = value;
    else if (typeof value === 'string') result[key] = value.slice(0, 1200);
    else if (value && typeof value === 'object' && typeof value.id === 'string') result[key] = value.id.slice(0, 240);
  }
  return result;
}
function record(row, resource, detail = true) {
  const value = pick(row, 'id object livemode deleted ' + RESOURCES[resource][1]);
  if (resource === 'prices' && row?.recurring) value.recurring = pick(row.recurring, 'interval interval_count usage_type');
  if (detail && resource === 'invoices' && Array.isArray(row?.lines?.data)) {
    value.lines = row.lines.data.slice(0, 10).map(line => pick(line, 'id description amount currency quantity'));
    value.more_lines = row.lines.has_more === true || row.lines.data.length > 10;
  }
  if (detail && resource === 'subscriptions' && Array.isArray(row?.items?.data)) {
    value.items = row.items.data.slice(0, 10).map(item => ({ ...pick(item, 'id quantity current_period_start current_period_end'), price: pick(item.price, 'id currency unit_amount product') }));
    value.more_items = row.items.has_more === true || row.items.data.length > 10;
  }
  return value;
}
async function get(path, deps = {}) {
  const key = credential(deps.env || process.env);
  if (!key) throw network.problem('STRIPE_NOT_CONFIGURED', 'Stripe read access needs the server’s Stripe secret or restricted API key.', 409);
  const response = await (deps.json || network.json)('https://api.stripe.com/v1/' + path, {
    method: 'GET', headers: { Authorization: 'Bearer ' + key, 'Stripe-Version': API_VERSION },
    signal: deps.signal, timeoutMs: 20000, maxBytes: 1048576
  }, deps);
  if ([401, 403].includes(response.status)) throw network.problem('STRIPE_AUTH_REQUIRED', 'Stripe rejected this server key or its read permissions. Connect Stripe with OAuth or update the configured key.', 409);
  if (response.status === 404) throw network.problem('STRIPE_NOT_FOUND', 'This Stripe record was not found in the configured account and mode.', 404);
  if (response.status === 429) throw network.problem('STRIPE_RATE_LIMITED', 'Stripe is temporarily rate limited. Try again shortly.', 429);
  if (response.status < 200 || response.status >= 300 || !response.data || typeof response.data !== 'object' || Array.isArray(response.data) || response.data.error) throw network.problem('STRIPE_UNAVAILABLE', 'Stripe could not complete this read request. Check the record ID and filters, then retry.', 502);
  return { data: response.data, mode: key.includes('_live_') ? 'live' : 'test' };
}
async function execute(name, args = {}, deps = {}) {
  if (!TOOLS.includes(name)) throw network.problem('TOOL_NOT_FOUND', 'This Stripe action is unavailable.', 404);
  if (!args || typeof args !== 'object' || Array.isArray(args)) throw network.problem('INVALID_REQUEST', 'Provide valid Stripe read options.');
  const allowed = name === 'stripe_list' ? ['resource', 'limit', 'starting_after', 'customer', 'email'] : name === 'stripe_retrieve' ? ['resource', 'id'] : [];
  if (Object.keys(args).some(key => !allowed.includes(key))) throw network.problem('INVALID_REQUEST', 'This Stripe read contains unsupported options.');
  if (name === 'stripe_account') {
    const result = await get('account', deps);
    if (typeof result.data.id !== 'string' || !/^acct_[A-Za-z0-9]+$/.test(result.data.id)) throw network.problem('STRIPE_UNAVAILABLE', 'Stripe did not return an account identity.', 502);
    return { mode: result.mode, account: { ...pick(result.data, 'id country default_currency charges_enabled payouts_enabled details_submitted business_type'), business_name: typeof result.data.business_profile?.name === 'string' ? result.data.business_profile.name.slice(0, 300) : null }, access: 'read_only' };
  }
  if (name === 'stripe_balance') {
    const result = await get('balance', deps), balances = key => (Array.isArray(result.data[key]) ? result.data[key] : []).slice(0, 100).map(row => pick(row, 'amount currency'));
    return { mode: result.mode, available: balances('available'), pending: balances('pending'), amounts_in_minor_units: true };
  }
  const resource = args.resource;
  if (!Object.hasOwn(RESOURCES, resource)) throw network.problem('INVALID_STRIPE_RESOURCE', 'Choose a supported Stripe record type.');
  if (name === 'stripe_retrieve') {
    const result = await get(resource + '/' + identifier(args.id, resource), deps);
    return { mode: result.mode, resource, record: record(result.data, resource), amounts_in_minor_units: true };
  }
  const limit = args.limit ?? 20;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) throw network.problem('INVALID_REQUEST', 'Choose between 1 and 50 Stripe records per page.');
  const query = new URLSearchParams({ limit: String(limit) });
  if (args.starting_after !== undefined) query.set('starting_after', identifier(args.starting_after, resource));
  if (args.customer !== undefined) {
    if (!['payment_intents', 'charges', 'invoices', 'subscriptions'].includes(resource)) throw network.problem('INVALID_REQUEST', 'Customer filtering is available for payments, charges, invoices and subscriptions.');
    query.set('customer', identifier(args.customer, 'customers'));
  }
  if (args.email !== undefined) {
    if (resource !== 'customers' || typeof args.email !== 'string' || args.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(args.email)) throw network.problem('INVALID_REQUEST', 'Use an exact email address when listing Stripe customers.');
    query.set('email', args.email);
  }
  const result = await get(resource + '?' + query, deps);
  if (!Array.isArray(result.data.data) || result.data.object !== 'list') throw network.problem('STRIPE_UNAVAILABLE', 'Stripe did not return a record list.', 502);
  const data = []; let bytes = 0;
  for (const row of result.data.data.slice(0, limit)) {
    const summary = record(row, resource, false), size = Buffer.byteLength(JSON.stringify(summary));
    if (data.length && bytes + size > 24000) break;
    data.push(summary); bytes += size;
  }
  const hasMore = result.data.has_more === true || data.length < result.data.data.length;
  return { mode: result.mode, resource, data, has_more: hasMore, next_starting_after: hasMore ? data.at(-1)?.id || null : null, amounts_in_minor_units: true };
}
async function status(deps = {}) {
  const result = descriptor(deps.env || process.env);
  if (!result.configured) return { ...result, connected: false, error: 'Stripe read access is not configured on this server.' };
  try { const checked = await execute('stripe_account', {}, deps); return { ...result, connected: true, mode: checked.mode }; }
  catch (error) { return { ...result, connected: false, error: error.studioSafe ? error.message : 'Stripe access could not be verified.' }; }
}
module.exports = { API_VERSION, RESOURCES, TOOLS, configured, officialOAuth, descriptor, execute, status };
