'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {JSDOM} = require('jsdom');
const read = file => readFileSync(file, 'utf8');
const home = require('../reference-ui-functions.cjs').store.home.toString();
const storefront = read('storefront-v2.js');

test('primary navigation and mobile catalog tiles use shipping-only routes and direct volume pricing', () => {
  const files = new Map();
  const fs = {
    readFileSync: file => files.get(file) ?? read(file),
    writeFileSync: (file, value) => files.set(file, value)
  };
  require('node:vm').runInNewContext(read('site-build.cjs'), {
    require: name => name === 'node:fs' ? fs : require('node:module').createRequire(require.resolve('../site-build.cjs'))(name),
    console: {log() {}}
  }, {filename: 'site-build.cjs', timeout: 1000});
  const dom = new JSDOM(files.get('index.html'));
  try {
    const {document} = dom.window;
    const header = document.querySelector('.ap-header-main');
    assert.deepEqual([...header.children].map(node => node.className), ['ap-header-start', 'ap-brand', 'ap-header-actions']);
    assert.equal(header.querySelectorAll('[data-action="search"]').length,1);
    assert.equal(header.querySelector('.ap-header-actions > [data-action="search"]').getAttribute('aria-label'), 'Search compounds and pages');
    assert.ok(header.querySelector('.ap-header-start > [aria-controls="ap-mobile-menu"]'));
    assert.ok(header.querySelector('.ap-header-actions a[href="/my-account"]'));
    assert.ok(header.querySelector('.ap-header-actions > [data-action="cart"]'));
    assert.deepEqual([...document.querySelectorAll('#ap-nav a')].map(a=>a.textContent), ['Products','Testing','Resources','Shipping','Volume Pricing']);
    const sheet=document.getElementById('ap-mobile-menu');
    assert.deepEqual([...sheet.querySelectorAll('.pure-shop-sheet-grid a')].map(a=>a.textContent),
      ['Recovery','Metabolic & Endocrine','Longevity','Cellular Repair','Neurobiology','Reconstitution Solution','Best Sellers','Research Blends']);
    for (const image of sheet.querySelectorAll('img')) assert.ok(require('node:fs').existsSync('.'+image.getAttribute('src')));
    for (const url of ['/shop','/coas','/volume-pricing','/gift-cards','/shipping-policy','/my-account','/research-documentation','/subscribe-and-save']) assert.ok(sheet.querySelector('a[href="'+url+'"]'),url);
    assert.equal(sheet.querySelector('[target="_blank"],[href^="/collections/finished-cosmetics"],[href^="/bulk-orders"]'),null);
    assert.equal(document.querySelector('#ap-more-menu'), null);
    assert.equal(document.querySelector('.ap-footer a[href="/faq"]')?.textContent, 'FAQ');
    assert.deepEqual([...document.querySelectorAll('.ap-footer-grid > .pure-footer-links summary')].map(node=>node.textContent),['Popular','Useful Links','Connect']);
    assert.ok(document.querySelector('.ap-footer .pure-footer-links a[href="/about"]'));
    for(const destination of ['/research-documentation','/contact','/partner-program']){
      assert.ok(document.querySelector('#ap-mobile-menu nav a[href="'+destination+'"]'));
      assert.ok(document.querySelector('.ap-footer a[href="'+destination+'"]'));
    }
    assert.equal(document.querySelector('.ap-footer').lastElementChild.className,'ap-container pure-footer-contact');
    assert.match(document.querySelector('.pure-footer-contact').innerHTML,/business-contact/);
    assert.equal(document.querySelector('.ap-footer-grid .pure-business-contact'),null);
    assert.match(home, /\$\{homeFAQ\(\)\}/);
    assert.match(storefront, /<section [^>]*class="[^"]*pure-faq-section[^"]*" id="faq">/);
  } finally {
    dom.window.close();
  }
});

test('the homepage FAQ heading leads directly into the accordion', () => {
  assert.match(storefront, /id="faq">\s*<h2 id="pure-home-faq-title">FAQs<\/h2>\s*<div class="ap-faq pure-faq-list">/);
  assert.match(storefront, /<a href="\/track-order">Track Order/);
});

test('opening the mobile sheet batches state before native autofocus and preserves a clean reopen', () => {
  const {shopSheet} = require('../shop-navigation.cjs');
  const dom = new JSDOM('<button aria-controls="ap-mobile-menu">Menu</button>' + shopSheet('ap-mobile-menu'), {
    runScripts: 'outside-only'
  });
  try {
    const {document} = dom.window;
    const sheet = document.getElementById('ap-mobile-menu');
    const toggle = document.querySelector('[aria-controls="ap-mobile-menu"]');
    const close = sheet.querySelector('[data-mobile-menu-close]');
    const area = sheet.querySelector('.pure-shop-sheet-scroll');
    const nativeFocus = close.focus.bind(close);
    let focusCalls = 0;
    close.focus = () => { focusCalls++; nativeFocus(); };
    sheet.showModal = () => {
      assert.equal(toggle.getAttribute('aria-expanded'), 'true');
      assert.ok(document.documentElement.classList.contains('pure-sheet-open'));
      sheet.open = true;
      close.focus();
    };
    sheet.close = () => { sheet.open = false; toggle.focus(); };
    dom.window.eval(read('storefront-navigation.js'));

    toggle.click();
    assert.equal(document.activeElement, close);
    assert.equal(focusCalls, 1);
    area.scrollTop = 350;
    close.click();
    assert.equal(document.activeElement, toggle);
    assert.equal(toggle.getAttribute('aria-expanded'), 'false');
    toggle.click();
    assert.equal(area.scrollTop, 0);
    assert.equal(focusCalls, 2);
  } finally {
    dom.window.close();
  }
});
