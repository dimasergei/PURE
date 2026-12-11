'use strict';

const {site} = require('../config/site.ts');
const {formatUsdCents} = require('../display-pricing.js');

function shippingGoalMarkup() {
  const {freeThresholdCents, freeThresholdUsdCents} = site.shipping;
  const amount = formatUsdCents(freeThresholdUsdCents, {currency:'USD', trimWhole:true});
  return '<span data-display-currency="code">USD</span> <span data-cad-cents="' + freeThresholdCents
    + '" data-shipping-usd-cents="' + freeThresholdUsdCents + '" data-price-trim-whole="true">' + amount + '</span>';
}

module.exports = {shippingGoalMarkup};
