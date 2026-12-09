'use strict';

const config = require('../config/holiday-sale.json');
const {toCad} = require('./cad-shipping');
const fail = (status, message) => {throw Object.assign(Error(message), {status});};
const active = (now = Date.now()) => config.enabled === true && Date.parse(config.starts_at) <= now && now < Date.parse(config.ends_at);
const isCode = value => typeof value === 'string' && value.trim().toUpperCase() === config.promo_code;

function snapshot(pricing, request, fx, now = Date.now()) {
  if (!isCode(request.checkout.coupon)) return null;
  if (!active(now)) fail(409, 'The Holiday Sale is not active. Remove the code and review your order.');
  if (request.bulk_order || request.research_builder_mode || request.subscription || request.research_builder)
    fail(400, 'Holiday Sale codes apply to regular merchandise orders and cannot combine with bulk or subscription pricing.');
  if (fx?.source !== 'Bank of Canada' || fx.series !== 'FXUSDCAD' || !fx.rate_date || !fx.quoted_at || !fx.expires_at)
    fail(409, 'Refresh the CAD Holiday Sale estimate before placing your order.');
  const converted = toCad(pricing.subtotal_cents, fx);
  const subtotal = pricing.currency === 'CAD' ? pricing.subtotal_cents : converted;
  const tier = [...config.tiers].reverse().find(item => subtotal >= item.minimum_cents);
  if (!tier) fail(400, 'Holiday Sale codes require at least CA$100 in merchandise before discounts.');
  const partner = request.checkout.holiday_activation;
  const activation = partner
    ? {type:'partner', code:partner.code, partner_id:partner.partner_id}
    : {type:'promo', code:config.promo_code};
  return {version:config.version, currency:'CAD', subtotal_cents:subtotal,
    minimum_cents:tier.minimum_cents, discount_bps:tier.discount_bps,
    starts_at:config.starts_at, ends_at:config.ends_at, activation,
    fx:{fx_ppm:fx.fx_ppm,source:fx.source,series:fx.series,rate_date:fx.rate_date,
      quoted_at:fx.quoted_at,expires_at:fx.expires_at}};
}

module.exports = {config, active, isCode, snapshot};
