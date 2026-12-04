'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM, VirtualConsole} = require('jsdom');
const products = require('../lib/catalog.json');
const supported = require('../config/display-currencies.json').supported_currencies;
const read = path => fs.readFileSync(require.resolve('../' + path), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

async function fixture() {
  const source = '<!doctype html><html><body><main id="ob-main">' + require('../obsidian/catalog.cjs')() + '</main>' +
    require('../obsidian/commerce.cjs')() + '<dialog id="ap-cart-dialog"><div id="ap-cart-content"></div></dialog></body></html>';
  const errors = [], added = [], requests = [], vc = new VirtualConsole();
  vc.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM(source, {url:'https://pure.example/',runScripts:'outside-only',virtualConsole:vc});
  const w = dom.window, d = w.document;
  w.matchMedia = () => ({matches:true,addEventListener(){},removeEventListener(){}});
  w.requestAnimationFrame = callback => {callback(); return 1;};
  w.HTMLElement.prototype.scrollIntoView = function(){};
  w.HTMLDialogElement.prototype.showModal = function(){this.open = true;};
  w.HTMLDialogElement.prototype.close = function(){this.open = false; this.dispatchEvent(new w.Event('close'));};
  w.fetch = async url => {
    requests.push(String(url));
    if (String(url).includes('=country')) return {ok:true,json:async()=>({version:'display-locale-v1',base:'USD',country:'US',suggested_currency:'USD',supported_currencies:supported})};
    assert.ok(String(url).includes('=rates'), 'Only display-rate reads are needed');
    const now = Date.now();
    return {ok:true,json:async()=>({version:'display-fx-v1',base:'USD',source:'European Central Bank',provider:'frankfurter-ecb-v2',status:'fresh',
      rates:Object.fromEntries(supported.map(code => [code,code === 'CAD' ? 1.4 : code === 'JPY' ? 150 : 1])),
      rate_date:new Date(now).toISOString().slice(0,10),fetched_at:new Date(now).toISOString(),expires_at:new Date(now + 3600000).toISOString(),supported_currencies:supported})};
  };
  w.eval(read('locale.js'));
  w.AltaStore = {
    cart:[], product:id => products.find(p => p.id === id), image:() => '/vial.svg',
    money:value => '$' + value.toFixed(2),
    priceMarkup:(value,options) => w.AltaLocale.price(Math.round(value * 100),options),
    addItems:items => added.push(...JSON.parse(JSON.stringify(items))),
  };
  w.eval(read('obsidian/catalog.js'));
  w.eval(read('obsidian/commerce.js'));
  d.dispatchEvent(new w.Event('DOMContentLoaded'));
  await w.AltaLocale.ready; await tick();
  function open(id, size) {
    w.dispatchEvent(new w.CustomEvent('pure:quick-view',{cancelable:true,detail:{id,size}}));
  }
  return {w,d,added,requests,open,close(){dom.window.close();assert.deepEqual(errors,[]);}};
}

test('catalog and quick-view labels follow real display FX without changing selected size or purchase data', async () => {
  const f = await fixture();
  try {
    const {w,d} = f;
    assert.equal(d.querySelector('[data-oc-id="bpc-157"] .oc-price-currency').textContent,'USD');
    f.open('bpc-157','10mg');
    const add = d.querySelector('[data-oc-detail-add]');
    add.focus();
    const cents = d.querySelector('[data-oc-detail-price] [data-usd-cents]').dataset.usdCents;
    await w.AltaLocale.setCurrency('CAD'); await tick();
    assert.equal(d.querySelector('.oc-detail-price .oc-price-currency').textContent,'CAD estimate');
    assert.equal(d.querySelector('[data-oc-id="bpc-157"] .oc-price-currency').textContent,'CAD estimate');
    assert.equal(d.querySelector('[data-oc-detail-price] [data-usd-cents]').dataset.usdCents,cents);
    assert.equal(d.querySelector('[data-oc-variants] [aria-pressed="true"]').dataset.size,'10mg');
    assert.equal(d.activeElement,add);
    add.click();
    assert.deepEqual(f.added,[{id:'bpc-157',size:'10mg',qty:1}]);
    await w.AltaLocale.setCurrency('USD'); await tick();
    assert.equal(d.querySelector('.oc-detail-price .oc-price-currency').textContent,'USD');
    assert.equal(d.querySelectorAll('.oc-detail-price .oc-price-currency').length,1);
  } finally {f.close();}
});

test('quick-view retains blend strengths and purchase controls without the removed copy', async () => {
  const f = await fixture();
  try {
    const {d} = f;
    const blend = products.find(p => p.variants.some(v => v.size.includes('/')));
    const size = blend.variants.find(v => v.size.includes('/')).size;
    f.open(blend.id,size);
    const dialog = d.querySelector('#oc-detail');
    assert.equal(dialog.open,true);
    assert.equal(dialog.querySelector('[data-oc-detail-sku]').textContent,blend.sku_code);
    assert.equal(dialog.querySelector('[data-oc-variants] [aria-pressed="true"]').dataset.size,size);
    assert.doesNotMatch(dialog.textContent,/Full product details|Testing & documentation|pickup|Not for human or veterinary use|buy one, get one/i);
    dialog.querySelector('[data-oc-detail-add]').click();
    assert.deepEqual(f.added,[{id:blend.id,size,qty:1}]);
    dialog.querySelector('[data-oc-close]').click();
    assert.equal(dialog.open,false);
  } finally {f.close();}
});

test('Show all products reveals every matching item in one activation and keeps keyboard focus in the catalog', async () => {
  const f = await fixture();
  try {
    const {d} = f;
    const cards = [...d.querySelectorAll('[data-oc-id]')];
    const more = d.querySelector('[data-oc-more]');
    assert.equal(cards.filter(card => !card.hidden).length,4);
    assert.equal(more.textContent.trim(),'Show all products');
    more.click();
    assert.equal(cards.filter(card => !card.hidden).length,products.length);
    assert.equal(d.activeElement.closest('[data-oc-id]'),cards[4]);
    assert.equal(more.parentElement.hidden,true);
    d.querySelector('[data-oc-filter="injectables"]').click();
    more.click();
    const visible = cards.filter(card => !card.hidden).map(card => card.dataset.ocId).sort();
    assert.deepEqual(visible,products.filter(p => p.category === 'injectables').map(p => p.id).sort());
    assert.equal(more.parentElement.hidden,true);
  } finally {f.close();}
});

test('cart currency disclosure survives quote rerenders while keeping amounts, inputs and wallet destinations intact', async () => {
  const f = await fixture();
  try {
    const {w,d} = f;
    const root = d.querySelector('#ap-cart-content');
    const quoted = () => '<details class="nlc-breakdown"><summary>Order summary</summary><div data-nlc-cart-totals>' +
      w.AltaLocale.price(2995) + '</div></details><input name="nlc_coupon" value="SAVED10">' +
      '<div class="nlc-cart-checkout"><a class="nlc-proceed" href="/checkout"><span>Proceed to Checkout</span><span class="nlc-amount">' +
      w.AltaLocale.price(3495) + '</span></a><a href="/checkout?wallet=apple" data-nlc-wallet="apple">Apple Pay</a></div>';
    root.innerHTML = quoted(); await tick();
    const input = root.querySelector('input'); input.focus();
    await w.AltaLocale.setCurrency('CAD'); await tick();
    assert.equal(root.querySelector('.oc-cart-currency').textContent,' · CAD estimate');
    assert.match(root.querySelector('.oc-cart-currency-note').textContent,/CAD estimates.*payment currency at checkout/);
    assert.equal(root.querySelector('.oc-cart-amount-currency').textContent,'CAD');
    assert.equal(root.querySelector('.nlc-proceed [data-usd-cents]').dataset.usdCents,'3495');
    assert.equal(root.querySelector('.nlc-proceed .pure-price-value').textContent,'$48.93');
    assert.equal(root.querySelector('input'),input); assert.equal(input.value,'SAVED10'); assert.equal(d.activeElement,input);
    assert.equal(root.querySelector('[data-nlc-wallet]').getAttribute('href'),'/checkout?wallet=apple');
    root.innerHTML = quoted(); await tick();
    assert.equal(root.querySelectorAll('.oc-cart-currency-note').length,1);
    assert.equal(root.querySelectorAll('.oc-cart-amount-currency').length,1);
    await w.AltaLocale.setCurrency('USD'); await tick();
    assert.equal(root.querySelector('.oc-cart-currency').textContent,' · USD');
    assert.equal(root.querySelector('.oc-cart-amount-currency').textContent,'USD');
    assert.equal(root.querySelector('.nlc-proceed [data-usd-cents]').dataset.usdCents,'3495');
    assert.equal(root.querySelector('.nlc-proceed').getAttribute('href'),'/checkout');
    assert.ok(f.requests.every(url => url.includes('display_locale=')));
  } finally {f.close();}
});
