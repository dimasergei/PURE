'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const frame = require('../lib/storefront-frame.cjs');
const home = require('../lib/atlas-home.cjs');

test('desktop and mobile expose the same catalog, testing and ordering routes', () => {
  const dom = new JSDOM(frame.header + '<main>' + home() + '</main>' + frame.footer);
  try {
    const page = dom.window.document;
    for (const nav of ['#ap-nav', '#ap-mobile-menu .atlas-menu-primary']) {
      const links = [...page.querySelector(nav).querySelectorAll('a')];
      assert.deepEqual(links.map(a=>a.getAttribute('href')), ['/shop','/coas','/bulk-orders','/subscribe-and-save']);
    }
    assert.ok(page.querySelector('#pure-header [data-action="cart"]'));
    assert.ok(page.querySelector('#pure-header [data-action="search"]'));
    assert.ok(page.querySelector('#pure-header [aria-controls="ap-mobile-menu"]'));
    assert.ok(page.querySelector('#pure-footer a[href="/faq"]'));
  } finally {dom.window.close();}
});

test('the homepage offers a native keyboard-operable help disclosure and order tracking', () => {
  const dom = new JSDOM(home());
  try {
    const faq = dom.window.document.getElementById('faq');
    assert.ok(faq.querySelector('h3'));
    assert.equal(faq.querySelectorAll('details > summary').length, 2);
    assert.ok(faq.querySelector('a[href="/track-order"]'));
    assert.ok(faq.querySelector('a[href="/faq"]'));
  } finally {dom.window.close();}
});
