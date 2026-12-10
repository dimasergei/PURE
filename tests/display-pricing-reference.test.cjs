'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const pricing = require('../display-pricing.js');

test('published CAD amounts convert the USD basis and use a plain dollar sign', () => {
  assert.equal(pricing.reference.rateDate, '2026-12-09');
  assert.equal(pricing.cadCents(2454), 3494);
  assert.equal(pricing.formatUsdCents(2454,{currency:'CAD'}), '$34.94');
  assert.equal(pricing.formatCadCents(14900, {trimWhole:true}), '$149');
  assert.equal(pricing.formatUsdCents(2454, {currency:'USD'}), '$24.54');
  assert.throws(() => pricing.cadCents(NaN), TypeError);
});

test('USD is the public fallback and Canada selects the published schedule', () => {
  for (const country of ['US','GB','AU',null,undefined,'','ZZ']) assert.equal(pricing.currencyForCountry(country),'USD');
  assert.equal(pricing.currencyForCountry('CA'),'CAD');
});

test('browser and static builders share the same published Canadian conversion', () => {
  const context = {Intl};
  vm.runInNewContext(fs.readFileSync('display-pricing.js','utf8'),context);
  assert.equal(context.PureDisplayPricing.formatUsdCents(2454),pricing.formatUsdCents(2454));
  assert.equal(context.PureDisplayPricing.cadCents(2995),pricing.cadCents(2995));
});
