'use strict';

const fs = require('node:fs');
const path = require('node:path');
const source = require('../data/pure-cosmetics.json');
const {FX_PPM} = require('./storefront-fx');

// The signed CAD price is the basis for the published tier, including SKUs
// whose CAD cent cannot be reached by converting a whole number of US cents.
// This same factory runs in the store and in the server's trusted catalog.
function createCatalog(rows, rate) {
  if (!Number.isSafeInteger(rate) || rate < 1) throw Error('Invalid cosmetic price schedule.');
  const products = new Map();
  function unit(product, variant, qty = 1) {
    if (!Number.isInteger(qty) || qty < 1 || qty > 100) throw RangeError('Invalid cosmetic quantity.');
    const tier = qty >= 10 ? 3 : qty >= 5 ? 2 : qty >= 3 ? 1 : 0;
    const discount_bps = tier * (product.bundle ? 500 : 1000);
    const cad_cents = Math.round(variant.cad_cents * (10000 - discount_bps) / 10000);
    const usd_cents = Math.round(cad_cents * 1000000 / rate);
    return {cad_cents, usd_cents, discount_bps};
  }
  for (const row of rows) {
    if (!row || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(row.id) || products.has(row.id) ||
        row.category !== 'cosmetics' || typeof row.bundle !== 'boolean' || !row.name?.trim() ||
        !Array.isArray(row.variants) || row.variants.length !== 1) throw Error('Invalid cosmetic product.');
    const variants = row.variants.map(variant => {
      if (!variant.size?.trim() || !Number.isSafeInteger(variant.cad_cents) ||
          variant.cad_cents < 1 || variant.cad_cents > 1000000) throw Error('Invalid cosmetic size or amount.');
      return Object.freeze({...variant, price: unit(row, variant).usd_cents / 100});
    });
    products.set(row.id, Object.freeze({...row, variants:Object.freeze(variants)}));
  }
  return Object.freeze({product:id=>products.get(id), unit, products:Object.freeze([...products.values()])});
}

const registry = createCatalog(source, FX_PPM);
function cosmeticsCatalog() { return registry.products; }
function checkoutCatalog() {
  const research = require('./catalog.json');
  if (research.some(p => registry.product(p.id))) throw Error('Duplicate catalog product ID.');
  return research.concat(cosmeticsCatalog());
}
function basket(items) {
  if (!Array.isArray(items)) return {cosmetics:false, research:false};
  return {
    cosmetics:items.some(x=>registry.product(x?.id)),
    research:items.some(x=>!registry.product(x?.id))
  };
}
function checkedUnit(line, currency, fxPpm) {
  const product = registry.product(line.id);
  if (!product) return null;
  const variant = product.variants.find(v=>v.size === line.size);
  const expected = variant && registry.unit(product, variant, line.qty);
  if (!expected || product.name !== line.name || expected.usd_cents !== line.unit_price_usd_cents ||
      (currency === 'CAD' ? fxPpm !== FX_PPM : currency !== 'USD' || fxPpm !== 1000000)) {
    throw Object.assign(Error('Review the current cosmetic price and quantity.'), {status:409});
  }
  return currency === 'CAD' ? expected.cad_cents : expected.usd_cents;
}

// Keep cosmetics out of the research feed, reports, subscriptions and bulk
// list. Native cart hydration sees this registry before it reads local storage.
function publishCosmetics(out) {
  const file = path.join(out, 'products.js');
  const marker = '\n/* PURE cosmetic catalog */\n';
  const original = fs.readFileSync(file, 'utf8').split(marker)[0];
  const script = 'if(typeof window!=="undefined")window.PureCosmetics = (' + createCatalog.toString() + ')(' +
    JSON.stringify(source).replace(/</g,'\\u003c') + ',' + FX_PPM + ');\n';
  fs.writeFileSync(file, original + marker + script);
}

module.exports = {cosmeticsCatalog, checkoutCatalog, unit:registry.unit, product:registry.product, basket, checkedUnit, publishCosmetics};
