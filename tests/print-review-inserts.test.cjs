'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {JSDOM} = require('jsdom');
const {sheet} = require('../scripts/print-review-inserts.cjs');

test('eight US Letter review inserts point only to the account-free form', t => {
  const dom = new JSDOM(sheet(), {contentType: 'image/svg+xml'});
  t.after(() => dom.window.close());
  const doc = dom.window.document;
  assert.equal(doc.documentElement.getAttribute('width'), '8.5in');
  assert.equal(doc.documentElement.getAttribute('height'), '11in');
  assert.equal(doc.querySelector('desc').textContent,
    'Each QR code opens https://getpurelabs.com/shop#write-review for guest feedback.');
  assert.equal(doc.querySelectorAll('script, image, a, foreignObject').length, 0);
  const cards = doc.querySelectorAll('svg > g');
  assert.equal(cards.length, 8);
  assert.equal(new Set([...cards].map(el => el.getAttribute('transform'))).size, 8);
  for (const card of cards) {
    const text = card.textContent.replace(/\s+/g, ' ');
    assert.match(text, /Seven days after your order is marked delivered/);
    assert.match(text, /Reviews are optional and may be published/);
    assert.match(text, /Laboratory research only\. Not for human or animal use\./);
    assert.match(text, /getpurelabs\.com\/shop#write-review /);
    assert.doesNotMatch(text, /reward|credit|discount|five.star|Google|purchases\?/i);
    // The exact vector below was independently decoded from each printed-size
    // card using ZBar. Pin the payload so a URL edit cannot silently orphan it.
    const path = card.querySelector('g > g > path').getAttribute('d');
    assert.equal(createHash('sha256').update(path).digest('hex'),
      'b316262236d087433bf431c6f6815a7411979f2a81a2f0b3b4c1143c9e7f40bc');
  }
});
