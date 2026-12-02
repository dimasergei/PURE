'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const {footer} = require('../lib/storefront-frame.cjs');
const home = require('../lib/atlas-home.cjs');

test('account and home both link directly to FAQs and the home FAQ anchor stays usable', () => {
  const dom = new JSDOM(home() + footer);
  try {
    const page = dom.window.document;
    assert.ok(page.querySelector('footer a[href="/faq"]'));
    assert.ok(page.querySelector('#faq a[href="/faq"]'));
    assert.ok(page.querySelector('#faq details > summary'));
  } finally {dom.window.close();}
});
