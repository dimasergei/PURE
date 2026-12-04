'use strict';

const fs = require('node:fs');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { JSDOM, VirtualConsole } = require('jsdom');
const planner = fs.readFileSync('subscribe-and-save.js', 'utf8');
const publicPage = fs.readFileSync('public-build/subscribe-and-save.html', 'utf8');
const planKey = 'pure-subscribe-plan-v1';

function openPlanner(path = '', draft = [], initialCart = [], monthly = false) {
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', error => {
    if (!error.message.includes('Not implemented: navigation')) throw error;
  });
  const dom = new JSDOM(publicPage, { url: 'https://getpurelabs.com/subscribe-and-save' + path, runScripts: 'outside-only', virtualConsole });
  const { window } = dom;
  const { document } = window;
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new window.Event('close')); };
  const catalog = ['alpha', 'beta', 'gamma', 'delta', 'epsilon'].map((id, index) => ({
    id, name: 'Fixture ' + id, category: 'injectables', group: 'Fixture group',
    variants: [{ size: '5mg', price: 10 + index }, { size: '10mg', price: 20 + index }]
  }));
  catalog.push({ id: 'supply', name: 'Supply', category: 'supplies', variants: [{ size: '10mL', price: 50 }] });
  catalog.push({ id: 'bac-3', name: 'Reconstitution Solution', category: 'supplies', variants: [{ size: '3 mL', price: 14.95 }] });
  const cart = [...initialCart];
  const added = [];
  const esc = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  window.fetch = async url => ({ ok: true, json: async () => ({ available: monthly && url.endsWith('repeat_orders=status') }) });
  window.AltaStore = {
    catalog, cart, esc,
    addItems: items => added.push(...items),
    product: id => catalog.find(product => product.id === id),
    image: product => product?.id === 'bac-3' ? '/assets/fixture-gift.webp' : '/assets/fixture.webp',
    priceMarkup: amount => '$' + amount.toFixed(2),
    read: key => JSON.parse(window.localStorage.getItem(key)),
    write: (key, value) => {
      window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    }
  };
  window.localStorage.setItem(planKey, JSON.stringify(draft));
  let opened = 0;
  document.querySelector('#oc-native-cart').addEventListener('click', () => { opened += 1; });
  window.eval(planner);
  document.dispatchEvent(new window.Event('DOMContentLoaded'));
  const get = selector => document.querySelector(selector);
  const card = id => get('[data-pss-product="' + id + '"]');
  return {
    window, added, get, card, opened: () => opened,
    pick: id => card(id).querySelector('[data-pss-pick]').click(),
    saved: () => JSON.parse(window.localStorage.getItem(planKey)),
    close: () => dom.window.close()
  };
}

test('preselects the exact linked strength and preserves the locally saved plan', () => {
  const view = openPlanner('?product=alpha&size=10mg', [{id:'beta',size:'5mg'},{id:'supply',size:'10mL'}]);
  try {
    assert.equal(view.get('h1').textContent,'Build your monthly delivery');
    assert.equal(view.get('[data-pss-count]').textContent,'2 / 4');
    assert.equal(view.get('[data-pss-selection]').querySelectorAll('[data-pss-choose]').length,2);
    assert.equal(view.card('alpha').querySelector('[data-pss-size][aria-pressed="true"]').dataset.pssSize,'10mg');
    assert.equal(view.card('supply'),null);
    assert.deepEqual(view.saved(),[{id:'beta',size:'5mg'},{id:'alpha',size:'10mg'}]);
    assert.equal(view.get('[data-pss-cart],.pss-benefits'),null);
    assert.equal(view.get('[data-pss-monthly]').disabled,true);
    assert.equal(view.window.location.search,'');
  } finally {view.close();}
});

test('an unavailable monthly service keeps the full draft and the regular cart intact', async () => {
  const draft = ['alpha','beta','gamma','delta'].map(id=>({id,size:'5mg'}));
  const view = openPlanner('?product=epsilon&size=10mg',draft,[{key:'alpha:5mg',qty:100}]);
  try {
    assert.match(view.get('[data-pss-status]').textContent,/plan is full/);
    await new Promise(resolve=>setTimeout(resolve,0));
    assert.deepEqual(view.saved(),draft);
    assert.match(view.get('[data-pss-status]').textContent,/currently unavailable/);
    assert.equal(view.get('[data-pss-monthly]').disabled,true);
    view.get('[data-pss-mobile-continue]').click();
    assert.deepEqual(view.added,[]);
    assert.equal(view.window.sessionStorage.getItem('pure-monthly-builder'),null);
  } finally {view.close();}
});

test('monthly totals and checkout retain exact strengths and repeated variants in a restored larger draft',async()=>{
  const draft = Array.from({length:4},()=>({id:'alpha',size:'5mg'}));
  draft.push({id:'alpha',size:'10mg'});
  const view = openPlanner('',draft,[],true);
  try {
    assert.equal(view.get('[data-pss-count]').textContent,'5 / 8');
    assert.equal(view.get('[data-pss-monthly]').disabled,true);
    await new Promise(resolve=>setTimeout(resolve,0));
    for(let i=0;i<3;i++)view.pick('beta');
    assert.equal(view.get('[data-pss-subtotal]').textContent,'$93.00');
    assert.equal(view.get('[data-pss-monthly]').disabled,false);
    assert.equal(view.get('[data-pss-monthly]').textContent,'Continue · $93.00/mo');
    assert.equal(view.card('beta').querySelector('.pss-card-price').textContent,'$11.00 /mo');
    assert.equal(view.get('[data-pss-planner] del,[data-pss-savings]'),null);
    assert.deepEqual([...view.get('[data-pss-timeline]').children].map(node=>node.textContent),['Month 1','Month 2','Month 3']);
    view.get('[data-pss-mobile-continue]').click();
    assert.deepEqual(JSON.parse(view.window.sessionStorage.getItem('pure-monthly-builder')),[{id:'alpha',size:'5mg',qty:4},{id:'alpha',size:'10mg',qty:1},{id:'beta',size:'5mg',qty:3}]);
    assert.deepEqual(JSON.parse(view.window.sessionStorage.getItem('pure-monthly-builder-order')),view.saved());
    assert.deepEqual(view.added,[]);
    view.get('[data-pss-remove="0"]').click();
    assert.equal(view.get('[data-pss-monthly]').disabled,true);
  } finally {view.close();}
});

test('mobile plan review exposes the shared summary and returns to product selection', () => {
  const view = openPlanner();
  try {
    view.get('[data-pss-mobile-review]').click();
    assert.equal(view.get('[data-pss-drawer]').open, true);
    assert.ok(view.get('[data-pss-drawer] #pss-plan'));
    assert.equal(view.get('[data-pss-selection]').querySelectorAll('[data-pss-choose]').length, 4);
    view.get('[data-pss-choose]').click();
    assert.equal(view.get('[data-pss-drawer]').open, false);
    assert.equal(view.get('[data-pss-drawer] #pss-plan'), null);
    assert.equal(view.window.document.activeElement, view.get('[data-pss-search]'));
  } finally { view.close(); }
});

test('the published storefront router leaves the dedicated plan page mounted', async () => {
  const dom = new JSDOM(publicPage, { url: 'https://getpurelabs.com/subscribe-and-save', runScripts: 'outside-only' });
  const { window } = dom;
  try {
    window.matchMedia = () => ({ matches: false });
    window.fetch = async () => ({ ok: true, json: async () => [] });
    window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    window.HTMLDialogElement.prototype.close = function () { this.open = false; };
    for (const script of ['products.js', 'product-images.js', 'storefront-v2.js']) {
      window.eval(fs.readFileSync('public-build/' + script, 'utf8'));
    }
    await new Promise(resolve => setTimeout(resolve, 0));
    window.AltaStore.render();
    assert.ok(window.document.querySelector('#subscribe-and-save-main [data-pss-planner]'));
    assert.equal(window.document.querySelector('a.ob-skip').getAttribute('href'), '#subscribe-and-save-main');
  } finally {
    window.close();
  }
});
