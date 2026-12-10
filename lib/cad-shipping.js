'use strict';

const config = require('../config/checkout.json');
const VERSION = 'cad-shipping-2026-12-v1';
const THRESHOLD_CENTS = config.free_shipping_threshold_cad_cents;
const fail = () => { throw Object.assign(new Error('Refresh your shipping total before placing your order.'), {status: 409}); };

function toCad(cents, fx) {
  if (!Number.isSafeInteger(cents) || cents < 0 || !Number.isSafeInteger(fx?.fx_ppm) || fx.fx_ppm < 100000 || fx.fx_ppm > 10000000) fail();
  return Math.round(cents * fx.fx_ppm / 1000000);
}

function policy(pricing, currency, fx) {
  if (!['USD', 'CAD'].includes(currency) || !(fx?.source === 'Bank of Canada' && fx.series === 'FXUSDCAD' || require('./storefront-fx').schedule(fx)) ||
      !fx.rate_date || !fx.quoted_at || !fx.expires_at || THRESHOLD_CENTS !== 14900) fail();
  const merchandise = pricing.subtotal_cents - pricing.discount_cents;
  // CAD invoice line rounding is authoritative for Interac. USD checkouts use
  // their signed rate snapshot; account balances never lower the merchandise basis.
  const converted = toCad(merchandise, fx);
  return {version: VERSION, currency: 'CAD', threshold_cents: THRESHOLD_CENTS,
    merchandise_cents: currency === 'CAD' ? merchandise : converted,
    fx: {fx_ppm: fx.fx_ppm, source: fx.source, series: fx.series, rate_date: fx.rate_date,
      quoted_at: fx.quoted_at, expires_at: fx.expires_at}};
}

// Lowest whole USD cent whose rounded CAD equivalent reaches the threshold.
function usdThresholdCents(fxPpm) {
  return Math.ceil((THRESHOLD_CENTS * 1000000 - 500000) / fxPpm);
}

function quoteFields(pricing, currency, total, fx) {
  const snapshot = pricing.shipping_policy;
  if (!snapshot) return {};
  const remaining = Math.max(0, THRESHOLD_CENTS - snapshot.merchandise_cents);
  const threshold = currency === 'CAD' ? THRESHOLD_CENTS : usdThresholdCents(fx.fx_ppm);
  const net = pricing.subtotal_cents - pricing.discount_cents;
  return {free_shipping_threshold_currency: 'CAD', free_shipping_threshold_cad_cents: THRESHOLD_CENTS,
    free_shipping_remaining_cad_cents: remaining, free_shipping_threshold_cents: threshold,
    free_shipping_remaining_cents: remaining === 0 ? 0 : Math.max(0, threshold - net),
    total_cad_cents: currency === 'CAD' ? total : toCad(total, fx), estimated_cad: currency !== 'CAD',
    ...(currency === 'USD' ? {shipping_fx_quote: fx.token} : {})};
}

module.exports = {VERSION, THRESHOLD_CENTS, usdThresholdCents, policy, quoteFields, toCad};
