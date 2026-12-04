'use strict';

const checkout = require('../config/checkout.json');
const conversion = require('../config/conversion.json');

function rejectPausedCode(value) {
  if (checkout.promotions.paused && value != null && String(value).trim()) {
    throw Object.assign(Error('Promotional codes are currently unavailable. Review your total before placing the order.'), {status: 400});
  }
}

function publicCheckoutConfig() {
  if (!checkout.promotions.paused) return checkout;
  return {...checkout, promotions: {paused: true, version: checkout.promotions.version, bogo: false,
    coupon: '', coupon_discount_bps: 0, second_unit: {enabled: false, discount_bps: 0}},
    payments: {...checkout.payments, crypto_discount_bps: 0}};
}

function publicConversion() {
  if (!checkout.promotions.paused) return conversion;
  return {...conversion, plans: Object.fromEntries(Object.entries(conversion.plans).map(([id, plan]) => [id, {...plan, discount_bps: 0}])),
    annual_saving_percent: 0, discount_stacking: '', partner: {...conversion.partner, customer_discount_bps: 0}};
}

module.exports = {rejectPausedCode, publicCheckoutConfig, publicConversion};
