'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const pricing = require('../display-pricing.js');

// Exercise the published export function without starting the storefront router.
const source = fs.readFileSync(path.join(__dirname, '..', 'storefront-v2.js'), 'utf8');
const start = source.indexOf(' function exportLines(');
const end = source.indexOf('\n function eligibleSizes(', start);
assert.ok(start >= 0 && end > start, 'The storefront export function is present');
const exportSource = source.slice(start, end);

function exportList(locale, helper = pricing) {
  const files = [], notices = [], clicks = [];
  const context = {
    window: {AltaLocale: locale, PureDisplayPricing: helper},
    normalizeLines: lines => lines,
    toast: message => notices.push(message),
    Blob: class { constructor(parts, options) { this.text = parts.join(''); this.type = options.type; } },
    URL: {
      createObjectURL(blob) { files.push(blob); return 'blob:export-fixture'; },
      revokeObjectURL() {}
    },
    document: {createElement() { return {click() { clicks.push({href: this.href, download: this.download}); }}; }},
    setTimeout() {}
  };
  vm.runInNewContext(exportSource + ';exportLines([{name:"Example",size:"5mg",qty:2,price:24.54}]);', context);
  return {files, notices, clicks};
}

test('CSV export defaults to converted CAD amounts with matching currency columns', () => {
  const result = exportList(undefined);
  assert.equal(result.files.length, 1);
  assert.equal(result.clicks.length, 1);
  assert.equal(result.notices.length, 0);
  assert.match(result.files[0].text, /Unit price CAD,Line total CAD/);
  assert.match(result.files[0].text, /"Example","5mg","2","34\.94","69\.88"/);
  assert.doesNotMatch(result.files[0].text, /USD|NaN/);
});

test('unavailable non-CAD rates block export rather than labeling Canadian amounts as another currency', () => {
  for (const unavailable of [null, undefined, NaN, Infinity]) {
    const result = exportList({effectiveCurrency: 'EUR', country: 'CA', convertUsdCents: () => unavailable});
    assert.equal(result.files.length, 0);
    assert.equal(result.clicks.length, 0);
    assert.equal(result.notices.length, 1);
    assert.equal(result.notices[0], 'Prices are temporarily unavailable. Please try again shortly.');
  }
});

test('available selected-currency exports preserve the converter amounts and matching headers', () => {
  const result = exportList({effectiveCurrency: 'EUR', country: 'CA', convertUsdCents: cents => Math.round(cents * 0.92)});
  assert.equal(result.files.length, 1);
  assert.equal(result.notices.length, 0);
  assert.match(result.files[0].text, /Unit price EUR,Line total EUR/);
  assert.match(result.files[0].text, /"Example","5mg","2","22\.58","45\.15"/);
  assert.doesNotMatch(result.files[0].text, /34\.94|CAD|USD/);
});

test('USD source fallback is available only for a detected US visitor', () => {
  const result = exportList({effectiveCurrency: 'USD', country: 'US'});
  assert.equal(result.files.length, 1);
  assert.match(result.files[0].text, /Unit price USD,Line total USD/);
  assert.match(result.files[0].text, /"Example","5mg","2","24\.54","49\.08"/);
  for (const country of ['CA', 'GB', null, undefined]) {
    const blocked = exportList({effectiveCurrency: 'USD', country, convertUsdCents: () => null});
    assert.equal(blocked.files.length, 0);
    assert.equal(blocked.clicks.length, 0);
    assert.equal(blocked.notices.length, 1);
  }
});

test('missing Canadian reference blocks export instead of producing numeric placeholders', () => {
  const result = exportList(undefined, null);
  assert.equal(result.files.length, 0);
  assert.equal(result.clicks.length, 0);
  assert.equal(result.notices.length, 1);
});
