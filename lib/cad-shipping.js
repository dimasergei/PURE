'use strict';

const config = require('../config/checkout.json');
const VERSION = 'flat-shipping-2026-12-v2';
const minimums = Object.freeze({USD:config.free_shipping_threshold_cents,CAD:config.free_shipping_threshold_cad_cents});
const fail = () => { throw Object.assign(new Error('Refresh your shipping total before placing your order.'), {status: 409}); };

function toCad(cents, fx) {
  if (!Number.isSafeInteger(cents) || cents < 0 || !Number.isSafeInteger(fx?.fx_ppm) || fx.fx_ppm < 100000 || fx.fx_ppm > 10000000) fail();
  return Math.round(cents * fx.fx_ppm / 1000000);
}

function policy(pricing, currency, fx) {
  if (!Object.hasOwn(minimums,currency) || !(fx?.source === 'Bank of Canada' && fx.series === 'FXUSDCAD' || require('./storefront-fx').schedule(fx)) ||
      !fx.rate_date || !fx.quoted_at || !fx.expires_at || minimums.USD !== 10000 || minimums.CAD !== 15000) fail();
  const merchandise = pricing.subtotal_cents - pricing.discount_cents;
  if (!Number.isSafeInteger(merchandise) || merchandise < 0 || !Number.isSafeInteger(fx.fx_ppm) || fx.fx_ppm < 100000 || fx.fx_ppm > 10000000) fail();
  // Invoice currency controls both operands. The rate still authenticates the
  // catalog schedule and ancillary estimates, never the shipping threshold.
  return {version: VERSION, currency, threshold_cents: minimums[currency], merchandise_cents: merchandise,
    fx: {fx_ppm: fx.fx_ppm, source: fx.source, series: fx.series, rate_date: fx.rate_date,
      quoted_at: fx.quoted_at, expires_at: fx.expires_at}};
}

function quoteFields(pricing, currency, total, fx) {
  const snapshot = pricing.shipping_policy;
  if (!snapshot) return {};
  if (snapshot.currency !== currency || snapshot.threshold_cents !== minimums[currency]) fail();
  const remaining = Math.max(0, snapshot.threshold_cents - snapshot.merchandise_cents);
  return {free_shipping_threshold_currency: currency, free_shipping_threshold_cad_cents: minimums.CAD,
    free_shipping_remaining_cad_cents: currency === 'CAD' ? remaining : null,
    free_shipping_threshold_cents: snapshot.threshold_cents, free_shipping_remaining_cents: remaining,
    total_cad_cents: currency === 'CAD' ? total : toCad(total, fx), estimated_cad: currency !== 'CAD',
    ...(currency === 'USD' ? {shipping_fx_quote: fx.token} : {})};
}

module.exports = {VERSION, minimums, policy, quoteFields, toCad};
