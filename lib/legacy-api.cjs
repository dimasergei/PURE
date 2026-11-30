'use strict';

// Explicit dispatch preserves the original handlers without dynamic filesystem
// imports. Keeping the raw routes unparsed preserves webhook signature bytes.
const routes = Object.freeze({
  'admin-notification-retry': () => require('../api/admin-notification-retry.js'),
  'admin-notifications': () => require('../api/admin-notifications.js'),
  'admin-orders': () => require('../api/admin-orders.js'),
  'admin-supplier-batch-pdf': () => require('../api/admin-supplier-batch-pdf.js'),
  'admin-supplier-batches': () => require('../api/admin-supplier-batches.js'),
  'admin-suppliers': () => require('../api/admin-suppliers.js'),
  'checkout-status': () => require('../api/checkout-status.js'),
  checkout: () => require('../api/checkout.js'),
  'customer-config': () => require('../api/customer-config.js'),
  'customer-orders': () => require('../api/customer-orders.js'),
  'order-status': () => require('../api/order-status.js'),
  'stripe-webhook': () => require('../api/stripe-webhook.js')
});
const rawRoutes = new Set(['checkout', 'stripe-webhook', 'admin-notification-retry']);
const retiredStudioActions = new Set([
  'chat', 'run_start', 'run_continue', 'run_approve', 'run_steer',
  'worker', 'schedule_tick', 'schedule_save', 'device_poll', 'device_result'
]);
const MAX_BODY_BYTES = 4 * 1024 * 1024;

async function parseLegacyBody(req) {
  if (req.body !== undefined || !['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return;
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) throw Object.assign(new Error('Request too large.'), { status: 413 });
  const parts = [];
  let length = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    length += buffer.length;
    if (length > MAX_BODY_BYTES) throw Object.assign(new Error('Request too large.'), { status: 413 });
    parts.push(buffer);
  }
  const raw = Buffer.concat(parts).toString('utf8');
  if (/^application\/(?:[\w.+-]+\+)?json(?:;|$)/i.test(req.headers['content-type'] || '')) {
    try { req.body = raw ? JSON.parse(raw) : {}; }
    catch { throw Object.assign(new Error('Invalid JSON.'), { status: 400 }); }
  } else req.body = raw;
}

async function handleLegacy(req, res, deps = {}) {
  const segments = req.query.legacy;
  const name = Array.isArray(segments) && segments.length === 1 ? segments[0] : null;
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (!name || !Object.hasOwn(routes, name)) return res.status(404).json({ error: 'Route not found.' });

  // Next's rewrites can supply query values absent from the original URL.
  // Keep those values while removing only this adapter's dynamic path key.
  const url = new URL(req.url || '/', 'https://legacy.internal');
  for (const [key, value] of Object.entries(req.query)) {
    if (key === 'legacy' || url.searchParams.has(key)) continue;
    for (const item of Array.isArray(value) ? value : [value]) if (typeof item === 'string') url.searchParams.append(key, item);
  }
  url.pathname = '/api/' + name;
  url.searchParams.delete('legacy');
  req.url = url.pathname + url.search;
  if (name === 'customer-config' && retiredStudioActions.has(url.searchParams.get('studio'))) {
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(410).json({ code: 'OPERATOR_ROUTE_REQUIRED', error: 'Use /api/run. Studio execution now uses job routing and the approval queue.' });
  }
  try {
    if (!rawRoutes.has(name)) await parseLegacyBody(req);
  } catch (error) {
    return res.status(error.status === 413 ? 413 : 400).json({ error: error.status === 413 ? 'Request too large.' : 'Invalid request body.' });
  }
  const handler = deps.handlers?.[name] || routes[name]();
  return handler(req, res);
}

module.exports = { handleLegacy, parseLegacyBody, rawRoutes, retiredStudioActions, MAX_BODY_BYTES };
