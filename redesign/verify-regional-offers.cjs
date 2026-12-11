'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const pricing = require('../display-pricing');
const {skuKey} = require('../lib/commerce-eligibility');
const {storefrontStock, stockText} = require('../lib/product-availability.cjs');

function verifyRegionalOffers(out, catalog, rewrites, origin, add) {
  let checked = 0;
  for (const product of catalog) {
    for (const currency of ['USD', 'CAD']) {
      const canonical = origin + (currency === 'CAD' ? '/ca' : '') + '/product/' + product.id;
      const rules = rewrites.filter(rule => rule.source === new URL(canonical).pathname);
      for (const variant of product.variants) {
        const offerURL = product.variants.length === 1 ? canonical : canonical + '?size=' + encodeURIComponent(variant.size);
        const usd = Math.round(variant.price * 100);
        const cents = currency === 'CAD' ? pricing.cadCents(usd) : usd;
        let dom;
        try {
          const rule = rules.find(rule => !rule.has || rule.has.every(condition =>
            condition.type === 'query' && condition.key === 'size' && new RegExp('^(?:' + condition.value + ')$').test(variant.size)));
          assert.ok(rule,'directly loadable static variant rewrite');
          dom = new JSDOM(fs.readFileSync(path.join(out, rule.destination),'utf8'),{url:offerURL});
          const d = dom.window.document;
          assert.equal(d.documentElement.dataset.offerCurrency, currency);
          assert.equal(d.querySelector('link[rel=canonical]').href, canonical);
          assert.equal(d.querySelector('#detail-size').value, variant.size);
          const sizes=d.querySelectorAll('input[type=radio][data-size-choice]:checked');
          assert.equal(sizes.length,1,'one size radio preselected');
          assert.equal(sizes[0].value, variant.size);
          assert.equal(d.querySelector('.retail-currency [data-pure-currency-label]').textContent, currency);
          assert.equal(d.querySelector('#detail-price .pure-price-value').textContent, pricing.formatUsdCents(usd, {currency}));
          const stock = storefrontStock(product.id, variant).stock;
          assert.ok(d.querySelector('[data-variant-availability]').textContent.startsWith(stockText(stock)));
          const graph = [...d.querySelectorAll('script[type="application/ld+json"]')].flatMap(node => JSON.parse(node.textContent)['@graph'] || []);
          const productNode = graph.find(node => ['ProductGroup','Product'].includes(node['@type']));
          const item = (productNode.hasVariant || [productNode]).find(node => node.size === variant.size);
          assert.equal(item.sku, skuKey(product.id,variant.size));
          assert.equal(item.image, d.querySelector('.detail-image img').src);
          assert.equal(item.url, offerURL);
          if (['in_stock','out_of_stock'].includes(stock)) {
            assert.equal(item.offers.url, offerURL);
            assert.equal(item.offers.priceCurrency, currency);
            assert.equal(item.offers.price, (cents / 100).toFixed(2));
            assert.equal(item.offers.availability,'https://schema.org/' + (stock === 'in_stock' ? 'InStock' : 'OutOfStock'));
          } else assert.equal(item.offers, undefined);
          if (currency === 'CAD') {
            for (const link of d.querySelectorAll('a[href^="/product/"]:not([data-market-offer])')) {
              const id=new URL(link.href).pathname.slice('/product/'.length);
              assert.ok(!catalog.some(product=>product.id===id),'An internal product link switches the Canadian market: '+link.href);
            }
          }
          const links = [...d.querySelectorAll('[data-market-offer]')];
          assert.equal(links.length,2);
          for(const link of links){
            const expected=origin+(link.dataset.marketOffer==='CAD'?'/ca':'')+'/product/'+product.id;
            assert.equal(link.href,variant.size === product.variants[0].size ? expected : expected+'?size='+encodeURIComponent(variant.size));
          }
          checked++;
        } catch (error) {
          add('regional-variant-offer',offerURL,error.message);
        } finally {
          dom?.window.close();
        }
      }
    }
  }
  return checked;
}
module.exports = {verifyRegionalOffers};
