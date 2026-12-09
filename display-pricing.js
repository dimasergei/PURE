(function (root, factory) {
  'use strict';
  const pricing = factory();
  if (typeof module === 'object' && module.exports) module.exports = pricing;
  else root.PureDisplayPricing = pricing;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  // Published Canadian reference prices remain available during rate loading or
  // an outage. Live validated rates can replace this reference in the storefront;
  // payment quotes retain their separate, exact settlement amounts and currency.
  const reference = Object.freeze({
    source: 'European Central Bank',
    provider: 'frankfurter-ecb-v2',
    sourceUrl: 'https://api.frankfurter.dev/v2/providers/ecb/rates?base=usd&quotes=cad',
    rateDate: '2026-12-09',
    usdToCad: 1.4238
  });
  const currencyForCountry = country => country === 'US' ? 'USD' : 'CAD';
  function cadCents(usdCents) {
    const value = Number(usdCents);
    if (!Number.isFinite(value)) throw new TypeError('A finite price is required.');
    return Math.round(value * reference.usdToCad);
  }
  function formatCents(cents, currency, {trimWhole = false} = {}) {
    const value = Number(cents);
    if (!Number.isFinite(value)) throw new TypeError('A finite price is required.');
    return new Intl.NumberFormat(currency === 'CAD' ? 'en-CA' : 'en-US', {
      style: 'currency', currency, currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: trimWhole && value % 100 === 0 ? 0 : 2,
      maximumFractionDigits: 2
    }).format(value / 100);
  }
  const formatCadCents = (cents, options) => formatCents(cents, 'CAD', options);
  function formatUsdCents(cents, {currency = 'CAD', ...options} = {}) {
    return formatCents(currency === 'CAD' ? cadCents(cents) : cents, currency, options);
  }
  return Object.freeze({
    version: 'pure-display-pricing-v1', base: 'USD', defaultCurrency: 'CAD',
    reference, currencyForCountry, cadCents, formatCadCents, formatUsdCents
  });
});
