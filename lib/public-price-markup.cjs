'use strict';

const pricing = require('../display-pricing.js');

function publicPriceMarkup(usdCents, {currency = pricing.defaultCurrency, divisor = 1, trimWhole = false} = {}) {
  if (!Number.isSafeInteger(usdCents) || !Number.isFinite(divisor) || divisor <= 0) throw new TypeError('A valid catalog price is required.');
  if (!['CAD', 'USD'].includes(currency)) throw new TypeError('Static catalog prices support CAD and USD.');
  const displayCents = (currency === 'CAD' ? pricing.cadCents(usdCents) : usdCents) / divisor;
  const value = currency === 'CAD'
    ? pricing.formatCadCents(displayCents, {trimWhole})
    : pricing.formatUsdCents(displayCents, {currency: 'USD', trimWhole});
  return '<span class="pure-price" data-usd-cents="' + usdCents + '" data-price-code="false" data-price-base="false" data-price-trim-whole="' + trimWhole + '"'
    + (divisor === 1 ? '' : ' data-price-divisor="' + divisor + '"')
    + ' aria-label="' + value + ' ' + currency + '"><span class="pure-price-value">' + value + '</span></span>';
}

module.exports = {publicPriceMarkup};
