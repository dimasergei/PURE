'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');
const catalog = require('../lib/catalog.json');
const pricing = require('../quantity-pricing.js');
const bulkDraft = [{id:'bpc-157',size:'5mg',qty:12}, {id:'retatrutide',size:'20mg',qty:10}];
const planDraft = [{id:'bpc-157',size:'5mg'}, {id:'retatrutide',size:'10mg'}, {id:'tirzepatide',size:'10mg'}, {id:'aod-9604',size:'5mg'}];

async function fixture(url) {
  const dom = new JSDOM(require('../obsidian/programs.cjs')(), {url:'https://pure.example'+url,runScripts:'outside-only'});
  const w = dom.window, writes = [], requests = [], workflows = [];
  const drafts = {'ap-bulk-draft-v2':bulkDraft, 'pure-subscribe-plan-v1':planDraft};
  w.AltaStore = {
    read:(key,fallback) => structuredClone(drafts[key] || fallback),
    write:(key,value) => {writes.push({key,value:JSON.parse(JSON.stringify(value))}); return true;},
    normalizeLines:rows => rows, product:id => catalog.find(product => product.id === id), priceMarkup:value => String(value),
  };
  w.PureQuantityPricing = pricing;
  w.fetch = async (url,options) => {
    requests.push({url,options});
    assert.equal(url, '/api/customer-config?repeat_orders=status');
    assert.equal(options.cache, 'no-store');
    return {ok:true,json:async () => ({available:true})};
  };
  w.addEventListener('pure:commerce', event => workflows.push(event.detail.url));
  w.eval(fs.readFileSync(require.resolve('../obsidian/programs.js'), 'utf8'));
  await new Promise(resolve => setImmediate(resolve));
  const form = w.document.querySelector('#pg-bulk-form');
  const bulk = () => ({id:form.elements.compound.value,size:form.elements.strength.value,qty:Number(form.elements.quantity.value)});
  const plan = () => Array.from(w.document.querySelectorAll('.pg-plan-line'), row => {
    const selects = row.querySelectorAll('select'); return {id:selects[0].value,size:selects[1].value};
  });
  return {dom,w,form,writes,requests,workflows,bulk,plan};
}

test('missing, invalid, and unrelated referral selections preserve both saved drafts', async () => {
  for (const url of ['/', '/?ref=LAB-A#bulk-orders', '/?product=unknown&size=5mg&ref=LAB-A#bulk-orders',
    '/?product=bpc-157&size=unknown#bulk-orders', '/?product=bpc-157&size=10mg#partner',
    '/?product=unknown&size=5mg#subscribe', '/?product=bpc-157&size=unknown#subscribe']) {
    const f = await fixture(url);
    try {
      assert.deepEqual(f.bulk(), bulkDraft[1], url);
      assert.deepEqual(f.plan(), planDraft, url);
      assert.deepEqual(f.writes, [], 'Loading the incoming link must not overwrite browser drafts');
      assert.equal(f.w.location.href, 'https://pure.example'+url);
      assert.equal(f.requests.length, 1);
    } finally {f.w.close();}
  }
});

test('bulk referral selects an existing SKU with its saved quantity and retains the other line', async () => {
  const f = await fixture('/?product=bpc-157&size=5mg&ref=LAB-A#bulk-orders');
  try {
    assert.deepEqual(f.bulk(), bulkDraft[0]);
    assert.deepEqual(f.plan(), planDraft);
    assert.deepEqual(f.writes, []);
    assert.match(f.w.document.querySelector('#pg-bulk-lines').textContent, /10 × Retatrutide · 20mg/);
    f.form.requestSubmit();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(f.writes, [{key:'ap-bulk-draft-v2',value:[bulkDraft[1],bulkDraft[0]]}]);
    assert.deepEqual(f.workflows, ['/bulk-orders/checkout']);
    assert.equal(new URL(f.w.location.href).searchParams.get('ref'), 'LAB-A');
  } finally {f.w.close();}
});

test('a valid new bulk strength starts at the minimum without dropping saved draft lines', async () => {
  const f = await fixture('/?product=bpc-157&size=10mg&ref=LAB-A#bulk-orders');
  try {
    const incoming = {id:'bpc-157',size:'10mg',qty:10};
    assert.deepEqual(f.bulk(), incoming);
    assert.equal(f.w.document.querySelectorAll('#pg-bulk-lines li').length, 2);
    f.form.requestSubmit();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(f.writes, [{key:'ap-bulk-draft-v2',value:[...bulkDraft,incoming]}]);
    assert.deepEqual(f.workflows, ['/bulk-orders/checkout']);
  } finally {f.w.close();}
});

test('subscribe referral fills the requested strength while retaining the other saved selections', async () => {
  const f = await fixture('/?product=bpc-157&size=10mg&ref=LAB-A#subscribe');
  try {
    const expected = [{id:'bpc-157',size:'10mg'}, ...planDraft.slice(1)];
    assert.deepEqual(f.plan(), expected);
    assert.deepEqual(f.bulk(), bulkDraft[1]);
    assert.deepEqual(f.writes, []);
    f.w.document.querySelector('#pg-plan').requestSubmit();
    assert.deepEqual(f.writes, [{key:'pure-subscribe-plan-v1',value:expected}]);
    assert.deepEqual(f.workflows, ['/subscribe-and-save/checkout']);
    assert.equal(new URL(f.w.location.href).searchParams.get('ref'), 'LAB-A');
    assert.deepEqual(JSON.parse(f.w.sessionStorage.getItem('pure-monthly-builder-order')), expected);
  } finally {f.w.close();}
});

test('an existing subscribe selection moves first without adding or losing plan units', async () => {
  const f = await fixture('/?product=tirzepatide&size=10mg#subscribe');
  try {
    assert.deepEqual(f.plan(), [planDraft[2],planDraft[0],planDraft[1],planDraft[3]]);
    assert.equal(f.plan().length, 4);
    assert.deepEqual(f.writes, []);
  } finally {f.w.close();}
});
