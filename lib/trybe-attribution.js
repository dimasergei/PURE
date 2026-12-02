'use strict';

const {storeId} = require('../config/trybe.json');
const ORDERS_URL = 'https://jointrybe.com/attribution/v1/orders';
const VID = /^[A-Za-z0-9_-]{8,200}$/;
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const cents = value => Number.isSafeInteger(value) && value >= 0 && value <= 100000000;
const enabled = env => env.TRYBE_ORDERS_ENABLED === 'true' && (!env.VERCEL_ENV || env.VERCEL_ENV === 'production');
const configured = env => enabled(env) && typeof env.TRYBE_API_KEY === 'string' && env.TRYBE_API_KEY.trim().length > 0;

function visitorId(headers = {}) {
  if (headers.dnt === '1' || headers['sec-gpc'] === '1') return null;
  const cookies = new Map();
  for (const entry of String(headers.cookie || '').split(';')) {
    const at = entry.indexOf('=');
    if (at < 0) continue;
    const name = entry.slice(0, at).trim();
    if (name !== 'ugc_vid_' + storeId && name !== 'ugc_vid') continue;
    cookies.set(name, null);
    try { cookies.set(name, decodeURIComponent(entry.slice(at + 1).trim())); } catch {}
  }
  // A malformed store-scoped cookie must not silently select another store's VID.
  const value = cookies.has('ugc_vid_' + storeId) ? cookies.get('ugc_vid_' + storeId) : cookies.get('ugc_vid');
  return typeof value === 'string' && VID.test(value) ? value : null;
}

function checkoutAttribution(req, record, env = process.env) {
  if (!enabled(env) || record.kind !== 'goods' || record.request?.checkout?.coupon === 'CARDTEST') return null;
  const vid = visitorId(req.headers);
  return vid ? {trybe_vid: vid} : null;
}

function orderPayload(row) {
  const snapshot = row?.snapshot;
  const lines = snapshot?.pricing?.lines;
  if (!UUID.test(row?.invoice_id || '') || !VID.test(row?.vid || '') ||
      snapshot?.id !== row.invoice_id || !['USD', 'CAD'].includes(snapshot.currency) ||
      !cents(snapshot.total_cents) || snapshot.total_cents <= 0 ||
      !Number.isFinite(Date.parse(snapshot.paid_at)) || !Array.isArray(lines) ||
      lines.length < 1 || lines.length > 60) return null;
  const items = [];
  for (const line of lines) {
    if (typeof line?.id !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,99}$/i.test(line.id) ||
        typeof line.name !== 'string' || !line.name.trim() || line.name.length > 200 || /[\u0000-\u001f]/.test(line.name) ||
        !Number.isSafeInteger(line.qty) || line.qty < 1 || line.qty > 100 || !cents(line.line_total_cents)) return null;
    items.push({productId: line.id, productName: line.name, quantity: line.qty,
      price: Number((line.line_total_cents / line.qty / 100).toFixed(6))});
  }
  return {orderId: row.invoice_id, value: snapshot.total_cents / 100, currency: snapshot.currency,
    vid: row.vid, orderTime: new Date(snapshot.paid_at).toISOString(), items};
}

function retryAt(retryAfter, attempts, now = Date.now()) {
  let delay;
  if (typeof retryAfter === 'string' && /^\s*\d+(?:\.\d+)?\s*$/.test(retryAfter)) delay = Number(retryAfter) * 1000;
  else if (typeof retryAfter === 'string') delay = Date.parse(retryAfter) - now;
  if (!Number.isFinite(delay) || delay < 1000 || !Number.isFinite(new Date(now + delay).getTime()))
    delay = Math.min(3600000, 60000 * 2 ** Math.min(6, Math.max(0, Number(attempts) - 1 || 0)));
  return new Date(now + delay).toISOString();
}

async function dispatch(db, {env = process.env, fetchImpl = fetch, limit = 4, now = Date.now} = {}) {
  const summary = {configured: configured(env), attempted: 0, accepted: 0, duplicates: 0, retry: 0, review: 0, held: 0};
  if (!summary.configured) return summary;
  const claimed = await db.rpc('commerce_claim_trybe_orders', {p_limit: Math.max(1, Math.min(10, Math.trunc(limit) || 4))});
  if (claimed.error || !Array.isArray(claimed.data)) throw Error('Trybe order queue unavailable.');
  await Promise.all(claimed.data.map(async row => {
    let outcome = 'needs_review', error = 'invalid_order_snapshot', nextAttempt = null;
    const payload = orderPayload(row);
    if (payload) {
      summary.attempted++;
      outcome = 'retry';
      error = 'transport_uncertain';
      nextAttempt = retryAt(null, row.attempts, now());
      try {
        const response = await fetchImpl(ORDERS_URL, {method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({apiKey: env.TRYBE_API_KEY, ...payload}), signal: AbortSignal.timeout(5000)});
        if (response.status === 200 || response.status === 409) {
          outcome = 'accepted'; error = null; nextAttempt = null;
          if (response.status === 409) summary.duplicates++;
        } else if ([408, 429].includes(response.status) || response.status >= 500) {
          error = 'provider_http_' + response.status;
          nextAttempt = retryAt(response.headers?.get?.('Retry-After'), row.attempts, now());
        } else {
          outcome = 'needs_review'; error = 'provider_http_' + response.status; nextAttempt = null;
        }
      } catch { /* The stable order ID makes an uncertain retry safe. Never log request bodies or keys. */ }
    }
    try {
      const finished = await db.rpc('commerce_finish_trybe_order', {p_invoice: row.invoice_id, p_claim: row.claim_token,
        p_outcome: outcome, p_error: error, p_next_attempt_at: nextAttempt});
      if (finished.error || finished.data !== true) summary.held++;
      else summary[outcome === 'needs_review' ? 'review' : outcome]++;
    } catch { summary.held++; }
  }));
  return summary;
}

module.exports = {enabled, configured, visitorId, checkoutAttribution, orderPayload, retryAt, dispatch};
