/* Keep structured offers aligned with the displayed regional prices. */
(() => {
  'use strict';
  function connect() {
    const locale = window.AltaLocale;
    if (!locale || typeof locale.convertUsdCents !== 'function') return;
    const records = [...document.querySelectorAll('script[type="application/ld+json"][data-pure-offer-source-usd]')].map(node => {
      try {
        const sources = JSON.parse(node.dataset.pureOfferSourceUsd);
        const schema = JSON.parse(node.textContent);
        return {node, sources, schema};
      } catch { return null; }
    }).filter(Boolean);
    function update() {
      const currency = locale.effectiveCurrency || locale.currency;
      if (!/^[A-Z]{3}$/.test(currency || '')) return;
      for (const {node, sources, schema} of records) {
        const current = JSON.parse(JSON.stringify(schema));
        const updateOffer = offer => {
          if (!offer || !Object.hasOwn(sources, offer.url)) return offer;
          const cents = locale.convertUsdCents(sources[offer.url]);
          if (!Number.isSafeInteger(cents) || cents < 0) return null;
          offer.price = (cents / 100).toFixed(2);
          offer.priceCurrency = currency;
          return offer;
        };
        const visit = item => {
          if (!item || typeof item !== 'object') return;
          if (item.offers) {
            const offers = Array.isArray(item.offers) ? item.offers.map(updateOffer).filter(Boolean) : updateOffer(item.offers);
            if (offers && (!Array.isArray(offers) || offers.length)) item.offers = offers;
            else delete item.offers;
          }
          Object.values(item).forEach(value => Array.isArray(value) ? value.forEach(visit) : visit(value));
        };
        visit(current);
        const serialized = JSON.stringify(current).replace(/</g, '\\u003c');
        if (node.textContent !== serialized) node.textContent = serialized;
      }
    }
    update();
    locale.onChange?.(update);
    Promise.resolve(locale.ready).then(update).catch(() => {});
  }
  if (window.AltaLocale) connect();
  else if (document.readyState !== 'complete') document.addEventListener('DOMContentLoaded', connect, {once: true});
})();
