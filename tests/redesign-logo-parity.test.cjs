'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');
const {installShell} = require('../redesign/integration/shell.cjs');

test('shared logo uses the original transformation and all three bars on storefront and account routes',()=>{
  const master = new JSDOM(fs.readFileSync('assets/pure-studio-mark.svg','utf8')).window.document;
  function geometry(svg) {
    return [svg.querySelector('g').getAttribute('transform'),...[...svg.querySelectorAll('rect')].map(rect=>
      ['x','y','width','height'].map(name=>rect.getAttribute(name)))];
  }
  for (const [route,section] of [['/',null],['/product/bpc-157','/shop'],['/shop/neuroscience-research','/shop/research-peptides'],['/collections/solution-formats','/shop'],['/my-account',null]]) {
    const dom = new JSDOM('<!doctype html><main id="view"></main>');
    const document = dom.window.document;
    installShell(document,route,{native:route==='/my-account'});
    const brand = document.querySelector('.pure-site-header .pure-site-brand');
    assert.equal(brand.getAttribute('aria-label'),'PURE Labs home');
    const icon = brand.querySelector('svg.pure-site-mark');
    assert.deepEqual(geometry(icon),geometry(master));
    assert.equal(icon.getAttribute('viewBox'),'6 7 20 18');
    assert.equal(icon.querySelector('g').getAttribute('fill'),'currentColor');
    assert.equal(brand.querySelector('img').alt,'PURE Labs');
    if (section) assert.equal(document.querySelector('.pure-site-header .pure-site-nav a[aria-current="location"]')?.getAttribute('href'),section);
    dom.window.close();
  }
  master.defaultView.close();
});

test('the full catalog remains discoverable on the shop page', t => {
  const dom = new JSDOM(fs.readFileSync('public-build/__pure_design/pages/shop/index.html','utf8'));
  t.after(() => dom.window.close());
  const doc = dom.window.document;
  const products = require('../lib/catalog.json');
  const cards = [...doc.querySelectorAll('#catalog-results [data-shop-card]')];
  assert.deepEqual(cards.map(card => card.dataset.shopCard).sort(), products.map(product => product.id).sort());
  for (const card of cards) {
    assert.ok(card.querySelector('a[href="/product/' + card.dataset.shopCard + '"]'), card.dataset.shopCard);
  }
  assert.equal(doc.querySelector('#cosmetic-grid, [data-cosmetic-product]'), null);
});
