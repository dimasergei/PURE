'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const {addTrustStrip} = require('../obsidian/build.cjs');
const {site} = require('../config/site.ts');

test('the trust strip follows the breakpoint without replacing focused links or product cards', t => {
  const dom = new JSDOM('<main id="ob-main"><section id="hero"></section><section id="products"><article></article></section><section id="catalog"></section></main>', {runScripts:'outside-only'});
  t.after(() => dom.window.close());
  const {document} = dom.window;
  addTrustStrip(document);
  const featured = document.getElementById('products');
  const card = featured.firstElementChild;
  const strip = featured.previousElementSibling;
  const fallback = featured.nextElementSibling;
  assert.equal(fallback.querySelector('.ob-trust').outerHTML, strip.outerHTML);
  assert.deepEqual([...strip.children].map(node => node.textContent), [
    site.testing.reportCount + ' third-party reports', 'Fulfilled-lot COAs on request',
    'Free shipping from ' + site.shipping.freeThresholdLabel.replace(/^US/, ''), site.minimumAge + '+ research use'
  ]);
  const shippingLink = strip.querySelector('a');
  assert.equal(shippingLink.getAttribute('href'), '/shipping-policy.html');
  const media = {matches:false, addEventListener(type, handler) { this.update = handler; }};
  dom.window.matchMedia = query => { assert.equal(query, '(min-width: 768px)'); return media; };
  dom.window.eval(document.querySelector('#catalog > script').textContent);
  assert.equal(featured.nextElementSibling, strip);
  assert.equal(strip.nextElementSibling.id, 'catalog');
  assert.equal(document.querySelectorAll('.ob-trust').length, 1);
  shippingLink.focus();
  media.matches = true;
  media.update();
  assert.equal(strip.previousElementSibling.id, 'hero');
  assert.equal(strip.nextElementSibling, featured);
  assert.equal(document.activeElement, shippingLink);
  media.matches = false;
  media.update();
  assert.equal(featured.nextElementSibling, strip);
  assert.equal(featured.firstElementChild, card);
  assert.equal(document.activeElement, shippingLink);
});
