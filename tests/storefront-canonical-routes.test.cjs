'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');
const routes = require('../vercel.json');

const retired = {
  '/shop': '/#products',
  '/bulk-orders': '/#bulk-orders',
  '/subscribe-and-save': '/#subscribe',
  '/partner-program': '/#partner',
  '/contact': '/#contact',
  '/track-order': '/account/purchases?view=tracking',
};

test('retired landing pages and their HTML URLs redirect directly to current destinations', () => {
  for (const [from, destination] of Object.entries(retired)) {
    for (const suffix of ['', '.html']) {
      const source = from + suffix;
      const matches = routes.redirects.filter(rule => rule.source === source);
      assert.equal(matches.length, 1, source + ' has one explicit redirect');
      assert.deepEqual(matches[0], {source, destination, permanent:true});
    }
    assert.equal(routes.rewrites.some(rule => rule.source === from), false, from + ' cannot serve its retired page');
  }
  for (const [source, destination] of [
    ['/offers', '/#products'], ['/offers.html', '/#products'],
    ['/research-builder', '/#subscribe'], ['/research-builder.html', '/#subscribe'],
    ['/research-subscriptions', '/#subscribe'],
  ]) {
    assert.equal(routes.redirects.find(rule => rule.source === source)?.destination, destination);
  }
});

test('landing-page redirects leave transaction, API, account, product and policy routing intact', () => {
  const retained = {
    '/checkout': '/account.html',
    '/bulk-orders/checkout': '/account.html',
    '/subscribe-and-save/checkout': '/monthly-orders.html',
    '/account/:path*': '/account.html',
    '/my-account/:path*': '/account.html',
    '/product/:slug': '/product/:slug.html',
    '/shop/browse': '/api/customer-config?catalog_view=shop',
    '/coas/search': '/api/customer-config?catalog_view=coas',
    '/api/instagram/callback': '/api/customer-config?instagram=callback',
  };
  for (const [source, destination] of Object.entries(retained)) {
    assert.equal(routes.rewrites.find(rule => rule.source === source)?.destination, destination);
    assert.equal(routes.redirects.some(rule => rule.source === source), false);
  }
  assert.ok(routes.rewrites.some(rule => rule.source.startsWith('/:policy(') && rule.destination === '/:policy.html'));
  // Exact landing-page matches must not become prefix wildcards that capture a checkout or search endpoint.
  assert.equal(routes.redirects.some(rule => Object.keys(retired).some(path => rule.source.startsWith(path + '/'))), false);
});

test('referral builder emits canonical catalog/bulk links with referral and variant queries before the fragment', async () => {
  const dom = new JSDOM('<main></main>', {url:'https://pure.example/account/partner', runScripts:'outside-only'});
  const w = dom.window, root = w.document.querySelector('main'), calls = [];
  try {
    const products = [{id:'ghk-cu', name:'GHK-Cu', variants:[{size:'50mg', price:44.95}, {size:'100mg', price:50.95}]}];
    w.AltaStore = {catalog:products};
    w.AltaWorkspace = {bulkCatalog:products};
    w.fetch = async (url, options) => {
      calls.push({url, options});
      assert.equal(options.method, 'GET');
      return {ok:true, json:async () => ({partner:{code:'LAB-A', status:'active'}, codes:[{code:'LAB-A'}, {code:'LAB-B'}],
        events:[], summary:{}, terms:require('../config/conversion.json').partner})};
    };
    w.eval(fs.readFileSync(require.resolve('../conversion-ui.js'), 'utf8'));
    await w.ConversionUI.partner(root, {auth:{getSession:async () => ({data:{session:{access_token:'fixture-only-session-token'}}})}});
    const destination = root.querySelector('[data-link-destination]');
    const bulk = root.querySelector('[data-bulk-link-variant]');
    const code = root.querySelector('[data-link-code]');
    const selected = () => new URL(root.querySelector('[data-referral-url]').value);
    function change(input, value) {input.value=value; input.dispatchEvent(new w.Event('change'));}
    assert.ok(destination, root.textContent);
    change(destination, '/#products');
    assert.equal(selected().pathname, '/');
    assert.equal(selected().hash, '#products');
    assert.equal(selected().searchParams.get('ref'), 'LAB-A');
    change(destination, '/#bulk-orders');
    change(bulk, '/?product=ghk-cu&size=100mg#bulk-orders');
    change(code, 'LAB-B');
    assert.equal(selected().pathname, '/');
    assert.equal(selected().hash, '#bulk-orders');
    assert.deepEqual(Object.fromEntries(selected().searchParams), {product:'ghk-cu', size:'100mg', ref:'LAB-B'});
    assert.match(root.querySelector('[data-referral-caption]').value, /qualifying purchases.*\n[\s\S]*bulk pricing for GHK-Cu · 100mg/);
    change(destination, '/product/ghk-cu?size=50mg');
    assert.equal(selected().pathname, '/product/ghk-cu');
    assert.equal(selected().hash, '');
    assert.deepEqual(Object.fromEntries(selected().searchParams), {size:'50mg', ref:'LAB-B'});
    assert.equal(calls.length, 1, 'Selecting and copying destinations does not create a backend action');
    for (const option of destination.options) assert.equal(Object.hasOwn(retired, new URL(option.value, w.location.origin).pathname), false);
  } finally {w.close();}
});

test('native form recovery links return to the current storefront or account tracking', async () => {
  for (const [kind, destination] of [['contact','/#contact'], ['bulk','/#bulk-orders'], ['tracking','/account/purchases?view=tracking']]) {
    const res = {setHeader(){}, status(code){this.code=code; return this;}, send(body){this.body=body; return this;}};
    await require('../lib/commerce-form').handle({method:'GET'}, res, kind);
    assert.equal(res.code, 405);
    const dom = new JSDOM(res.body);
    assert.equal(dom.window.document.querySelector('main a:last-child').getAttribute('href'), destination);
    dom.window.close();
  }
});
