'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');
const products = require('../lib/catalog.json');
const renderCatalog = require('../obsidian/catalog.cjs');
const client = fs.readFileSync(require.resolve('../obsidian/catalog.js'), 'utf8');
const product = id => products.find(p => p.id === id);

function fixture(t, eligible, end = '2099-01-01T00:00:00Z') {
  const cards = renderCatalog.featuredCards(eligible);
  const row = '<section id="products" class="oc-catalog oc-featured" data-campaign-end="' + end +
    '"><div class="oc-grid">' + cards + '</div></section>';
  const dom = new JSDOM(row + renderCatalog(), {runScripts:'outside-only', url:'https://pure.example/'});
  const w = dom.window;
  const d = w.document;
  const added = [];
  t.after(() => w.close());
  w.AltaStore = {
    product, cart:[], image:(p,size) => '/vials/' + p.id + '/' + size,
    money:price => price.toFixed(2), priceMarkup:price => price.toFixed(2),
    addItems:lines => added.push(...JSON.parse(JSON.stringify(lines)))
  };
  w.HTMLDialogElement.prototype.showModal = function() { this.open = true; };
  w.HTMLDialogElement.prototype.close = function() { this.open = false; this.dispatchEvent(new w.Event('close')); };
  w.eval(client);
  d.dispatchEvent(new w.Event('DOMContentLoaded'));
  function publish(campaign) {
    w.PureCampaign = campaign;
    w.dispatchEvent(new w.Event('pure:campaign'));
  }
  return {d, added, publish, section:d.querySelector('#products')};
}

test('featured markup renders up to three distinct eligible products at their matching strengths and prices', () => {
  const eligible = ['retatrutide:40mg', 'ghk-cu:100mg', 'nad:500mg', 'bpc-157:10mg', 'nad:1000mg'];
  const root = JSDOM.fragment(renderCatalog.featuredCards(eligible));
  const cards = [...root.querySelectorAll('[data-oc-id]')];
  const ids = cards.map(card => card.dataset.ocId);
  assert.equal(cards.length, 3);
  assert.equal(new Set(ids).size, 3);
  for (const card of cards) {
    const p = product(card.dataset.ocId);
    const size = card.querySelector('.oc-size').textContent;
    const variant = p.variants.find(v => v.size === size);
    assert.ok(eligible.includes(p.id + ':' + size));
    assert.equal(card.querySelector('h3').textContent, p.name);
    assert.equal(card.querySelector('[data-oc-price]').dataset.usdCents, String(Math.round(variant.price * 100)));
    assert.equal(card.querySelector('.oc-photo').getAttribute('href'), '/product/' + p.id + '?size=' + encodeURIComponent(size));
  }
  assert.equal(renderCatalog.featuredCards(['unknown:1mg']), '');
  assert.equal(renderCatalog.featuredCards([]), '');
});

test('changing strength from the featured row updates both copies and their cart actions', t => {
  const {d, section, added} = fixture(t, ['ghk-cu:50mg']);
  section.querySelector('button[data-oc-view]').click();
  const dialog = d.querySelector('#oc-detail');
  assert.ok(dialog.open);
  dialog.querySelector('[data-size="100mg"]').click();
  dialog.querySelector('[data-oc-close]').click();
  const cards = [...d.querySelectorAll('[data-oc-id="ghk-cu"]')];
  assert.equal(cards.length, 2);
  for (const card of cards) {
    assert.equal(card.querySelector('.oc-size').textContent, '100mg');
    assert.equal(card.querySelector('.oc-photo').getAttribute('href'), '/product/ghk-cu?size=100mg');
    card.querySelector('[data-oc-add]').click();
  }
  assert.deepEqual(added, Array(2).fill({id:'ghk-cu', size:'100mg', qty:1}));
});

test('the live campaign can replace featured products while a different catalog category is selected', t => {
  const {d, section, publish, added} = fixture(t, ['nad:500mg']);
  d.querySelector('[data-oc-filter="supplies"]').click();
  publish({status:'active', discountPercent:25, eligible:(id,size) => id === 'bpc-157' && size === '10mg'});
  const cards = [...section.querySelectorAll('[data-oc-id]')];
  assert.deepEqual(cards.map(card => card.dataset.ocId), ['bpc-157']);
  assert.equal(cards[0].hidden, false);
  assert.equal(cards[0].querySelector('.oc-offer').textContent, 'Second unit 25% off');
  assert.equal(d.querySelector('#catalog [data-oc-id="bpc-157"]').hidden, true);
  assert.equal(d.querySelectorAll('[id="oc-detail"]').length, 1);
  cards[0].querySelector('[data-oc-add]').click();
  assert.deepEqual(added, [{id:'bpc-157',size:'10mg',qty:1}]);
  publish({status:'inactive'});
  assert.equal(section.hidden, true);
  assert.equal(section.querySelectorAll('[data-oc-id]').length, 0);
});

test('an expired build-time featured row stays hidden while campaign data is unavailable', t => {
  const {section, publish} = fixture(t, ['nad:500mg'], '2000-01-01T00:00:00Z');
  assert.equal(section.hidden, true);
  publish({status:'unavailable'});
  assert.equal(section.hidden, true);
  publish({status:'active', holiday:{eligibleVariants:['nad:1000mg']}});
  assert.equal(section.hidden, false);
  assert.equal(section.querySelector('.oc-size').textContent, '1000mg');
  assert.equal(section.querySelector('.oc-offer').textContent, 'Buy one, get one free');
});
