'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const {handle} = require('../lib/public-catalog-view.cjs');
const pricing = require('../display-pricing.js');
const product = require('../lib/catalog.json').find(item => item.id === 'bpc-157');
const variant = product.variants.find(item => item.size === '5mg');
const usdCents = Math.round(variant.price * 100);
const cadCents = Math.round(usdCents * pricing.reference.usdToCad);
const supported = require('../config/display-currencies.json').supported_currencies;

function browse(country, extra = '') {
  const result = {headers: {}, code: 0, html: '',
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    status(code) { this.code = code; return this; },
    end(html) { this.html = html; return this; }
  };
  handle({method: 'GET', headers: {'x-vercel-ip-country': country}}, result,
    new URLSearchParams('catalog_view=shop&q=BPC-157&size=5mg' + extra));
  const dom = new JSDOM(result.html);
  return {...result, dom, doc: dom.window.document};
}

test('catalog search serves the correct USD or CAD amount, link and filter before JavaScript', () => {
  for (const country of [undefined, null, '', 'CA', 'ca', 'GB', 'AU', 'US', 'us', 'USA', ['US']]) {
    const result = browse(country);
    try {
      const currency = country === 'CA' || country === 'ca' ? 'CAD' : 'USD';
      const expected = new Intl.NumberFormat(currency === 'CAD' ? 'en-CA' : 'en-US', {
        style: 'currency', currency, currencyDisplay: 'narrowSymbol'
      }).format((currency === 'CAD' ? cadCents : usdCents) / 100);
      assert.equal(result.code, 200);
      assert.equal(result.headers['cache-control'], 'private, no-store');
      const expectedCountry = typeof country === 'string' && ['CA', 'GB', 'AU', 'US'].includes(country.toUpperCase()) ? country.toUpperCase() : undefined;
      assert.equal(result.doc.documentElement.dataset.pureDisplayCountry, expectedCountry);
      const card = result.doc.querySelector('[data-id="bpc-157"]').closest('.pc-card');
      assert.equal(card.querySelector('.pure-price').textContent, expected);
      assert.equal(card.querySelector('.pure-price').dataset.usdCents, String(usdCents));
      assert.doesNotMatch(card.querySelector('strong').textContent, /CA\$/);
      assert.ok(result.doc.querySelector('.pc-result-count').textContent.includes('Prices in '+currency));
      assert.equal(card.querySelector('.ap-product-image').getAttribute('href'),(currency === 'CAD' ? '/ca' : '')+'/product/bpc-157?size=5mg');
      assert.equal(result.doc.querySelector('[name="max"]').closest('label').textContent, 'Maximum price ('+currency+')');
    } finally { result.dom.window.close(); }
  }
});

function initializeLocale(html, fetcher) {
  const dom = new JSDOM(html, {url: 'https://getpurelabs.com/shop/browse', runScripts: 'outside-only'});
  dom.window.fetch = fetcher;
  for (const file of ['display-pricing.js', 'locale.js']) dom.window.eval(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'));
  return dom;
}

function countryResponse(country) {
  return {version: 'display-locale-v1', base: 'USD', country, suggested_currency: country === 'CA' ? 'CAD' : 'USD', supported_currencies: supported};
}

test('a trusted US server render stays in USD while the browser country request is pending', async () => {
  const response = browse('US');
  let resolveCountry;
  const pending = new Promise(resolve => { resolveCountry = resolve; });
  const dom = initializeLocale(response.html, async () => ({ok: true, json: async () => pending}));
  response.dom.window.close();
  try {
    const price = () => dom.window.document.querySelector('[data-id="bpc-157"]').closest('.pc-card').querySelector('.pure-price').textContent;
    const expected = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD'}).format(usdCents / 100);
    assert.equal(price(), expected);
    assert.equal(dom.window.AltaLocale.effectiveCurrency, 'USD');
    resolveCountry(countryResponse('US'));
    await dom.window.AltaLocale.ready;
    assert.equal(price(), expected);
  } finally { dom.window.close(); }
});

test('a divergent live CAD rate cannot invalidate the published maximum-price filter', async () => {
  const maximum = ((cadCents + 1) / 100).toFixed(2);
  const response = browse('CA', '&max=' + maximum);
  const now = Date.now();
  const rateResponse = {version: 'display-fx-v1', base: 'USD', source: 'European Central Bank', provider: 'frankfurter-ecb-v2', status: 'fresh',
    rates: Object.fromEntries(supported.map(code => [code, code === 'CAD' ? 1.5 : 1])),
    rate_date: new Date(now).toISOString().slice(0, 10), fetched_at: new Date(now).toISOString(), expires_at: new Date(now + 3600000).toISOString(), supported_currencies: supported};
  const dom = initializeLocale(response.html, async url => ({ok: true, json: async () => String(url).includes('=country') ? countryResponse('CA') : rateResponse}));
  response.dom.window.close();
  try {
    await dom.window.AltaLocale.ready;
    const card = dom.window.document.querySelector('[data-id="bpc-157"]').closest('.pc-card');
    const displayed = Number(card.querySelector('.pure-price').textContent.replace(/[^\d.]/g, ''));
    assert.equal(displayed, cadCents / 100);
    assert.ok(displayed <= Number(maximum));
    assert.equal(dom.window.document.querySelector('[name="max"]').value, maximum);
  } finally { dom.window.close(); }
});

test('catalog maximum-price filtering uses the displayed rounded currency amount', () => {
  for (const [country, cents] of [['CA', cadCents], [undefined, usdCents], ['US', usdCents]]) {
    for (const [maximum, included] of [[cents - 1, false], [cents, true]]) {
      const result = browse(country, '&max=' + (maximum / 100).toFixed(2));
      try {
        assert.equal(Boolean(result.doc.querySelector('[data-id="bpc-157"]')), included);
      } finally { result.dom.window.close(); }
    }
  }
});

test('an explicit local offer currency keeps no-JS search filters and regional links in the same market',()=>{
  for(const [country,currency,cents] of [['CA','USD',usdCents],['US','CAD',cadCents]]){
    const result=browse(country,'&currency='+currency+'&max='+((cents+1)/100).toFixed(2));
    try{
      const card=result.doc.querySelector('.pc-card[data-product="bpc-157"]');
      assert.equal(result.doc.querySelector('input[name="currency"]').value,currency);
      assert.equal(result.doc.querySelector('.pc-result-count [data-display-currency]').textContent,currency);
      assert.equal(card.querySelector('.pure-price-value').textContent,pricing.formatUsdCents(usdCents,{currency}));
      assert.equal(card.querySelector('.product-image').getAttribute('href'),(currency==='CAD'?'/ca':'')+'/product/bpc-157?size=5mg');
    }finally{result.dom.window.close();}
  }
});
