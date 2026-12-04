'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');
const products = require('../lib/catalog.json');

function fixture() {
  const dom = new JSDOM('<!doctype html><body>' + require('../obsidian/catalog.cjs')() + require('../obsidian/commerce.cjs')() +
    '<dialog id="ap-cart-dialog"><div id="ap-cart-content"></div></dialog>', {url:'https://pure.example/',runScripts:'outside-only'});
  const w = dom.window, d = w.document, added = [];
  w.matchMedia = () => ({matches:true,addEventListener(){}});
  w.HTMLDialogElement.prototype.showModal = function(){this.open = true;};
  w.HTMLDialogElement.prototype.close = function(){this.open = false;};
  w.AltaStore = {cart:[], product:id => products.find(p => p.id === id), image:() => '/vial.svg',
    money:value => '$' + value.toFixed(2), priceMarkup:value => '$' + value.toFixed(2),
    addItems:items => added.push(...JSON.parse(JSON.stringify(items)))};
  w.eval(fs.readFileSync(require.resolve('../obsidian/catalog.js'),'utf8'));
  w.eval(fs.readFileSync(require.resolve('../obsidian/commerce.js'),'utf8'));
  d.dispatchEvent(new w.Event('DOMContentLoaded'));
  const root = d.querySelector('#catalog'), grid = root.querySelector('.oc-grid');
  function pointer(type,x,y) {
    const event = new w.MouseEvent(type,{bubbles:true,cancelable:true,clientX:x,clientY:y,button:0});
    Object.defineProperties(event,{pointerId:{value:1},isPrimary:{value:true},pointerType:{value:'touch'}});
    grid.dispatchEvent(event); return event;
  }
  return {w,d,root,grid,added,pointer,close:() => w.close()};
}

test('every real catalog product is reachable with five or fewer visible fallback objects', () => {
  const f = fixture();
  try {
    const seen = new Set();
    const next = f.root.querySelector('[data-oc-next]');
    for (let i = 0; i < products.length; i++) {
      const current = f.root.querySelector('[data-oc-selected="true"]:not([hidden])');
      assert.ok(current);
      seen.add(current.dataset.ocId);
      assert.ok(f.root.querySelectorAll('.oc-item:not([hidden])').length <= 5);
      assert.ok(f.root.pureSpatialCatalog.items.length <= 5);
      assert.ok(!f.root.hasAttribute('data-spatial-catalog-ready'),'Photographs stay visible without a successful WebGL draw');
      next.click();
    }
    assert.deepEqual([...seen].sort(),products.map(p => p.id).sort());
    assert.equal(f.root.pureSpatialCatalog.selectedIndex,0,'Navigation wraps after the last actual product');
  } finally { f.close(); }
});

test('search, category filtering and selected variant still use the actual inventory and purchase data', () => {
  const f = fixture();
  try {
    const search = f.root.querySelector('[data-oc-search]');
    search.value = 'BPC-157 10mg'; search.dispatchEvent(new f.w.Event('input'));
    assert.equal(f.root.pureSpatialCatalog.total,1);
    assert.equal(f.root.pureSpatialCatalog.items[0].id,'bpc-157');
    f.root.querySelector('[data-oc-selected="true"] [data-oc-view]').click();
    f.root.querySelector('[data-oc-variants] [data-size="10mg"]').click();
    assert.equal(f.root.pureSpatialCatalog.items[0].size,'10mg');
    assert.equal(f.root.querySelector('[data-oc-id="bpc-157"] [data-oc-price]').dataset.usdCents,
      String(Math.round(products.find(p => p.id === 'bpc-157').variants.find(v => v.size === '10mg').price * 100)));
    f.root.querySelector('[data-oc-detail-add]').click();
    assert.deepEqual(f.added,[{id:'bpc-157',size:'10mg',qty:1}]);
    search.value = ''; search.dispatchEvent(new f.w.Event('input'));
    f.root.querySelector('[data-oc-filter="supplies"]').click();
    assert.equal(f.root.pureSpatialCatalog.total,products.filter(p => p.category === 'supplies').length);
    search.value = 'no-such-material'; search.dispatchEvent(new f.w.Event('input'));
    assert.equal(f.root.pureSpatialCatalog.total,0);
    assert.equal(f.root.querySelector('[data-oc-empty]').hidden,false);
    assert.equal(f.root.querySelector('.oc-spatial-stage').hidden,true);
  } finally { f.close(); }
});

test('vertical touch motion remains native while horizontal swipes and keyboard move the spatial selection', () => {
  const f = fixture();
  try {
    f.pointer('pointerdown',250,200);
    const vertical = f.pointer('pointermove',252,260);
    f.pointer('pointerup',252,260);
    assert.equal(vertical.defaultPrevented,false);
    assert.equal(f.root.pureSpatialCatalog.selectedIndex,0);
    f.pointer('pointerdown',250,200);
    const horizontal = f.pointer('pointermove',130,202);
    f.pointer('pointerup',130,202);
    assert.equal(horizontal.defaultPrevented,true);
    assert.equal(f.root.pureSpatialCatalog.selectedIndex,1);
    f.grid.dispatchEvent(new f.w.KeyboardEvent('keydown',{key:'End',bubbles:true,cancelable:true}));
    assert.equal(f.root.pureSpatialCatalog.selectedIndex,products.length - 1);
    f.grid.dispatchEvent(new f.w.KeyboardEvent('keydown',{key:'Home',bubbles:true,cancelable:true}));
    assert.equal(f.root.pureSpatialCatalog.selectedIndex,0);
  } finally { f.close(); }
});

test('neighbor selection and swipe release resolve before commerce captures product links', () => {
  const f = fixture();
  try {
    const neighbor = f.root.querySelector('[data-oc-id="nad"] [data-oc-view]');
    neighbor.click();
    assert.equal(f.root.pureSpatialCatalog.selectedIndex,1);
    assert.equal(f.root.querySelector('#oc-detail').open,false,'A receding vial first moves into focus');
    neighbor.click();
    assert.equal(f.root.querySelector('#oc-detail').open,true,'The centered vial opens actual product options');
    f.root.querySelector('#oc-detail').close();
    f.pointer('pointerdown',250,200); f.pointer('pointermove',130,202); f.pointer('pointerup',130,202);
    f.root.querySelector('[data-oc-selected="true"] [data-oc-view]').click();
    assert.equal(f.root.querySelector('#oc-detail').open,false,'A synthetic click after dragging cannot open commerce');
  } finally { f.close(); }
});
