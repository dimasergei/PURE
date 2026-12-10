'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {JSDOM}=require('jsdom');
const {site}=require('../config/site.ts');
const {buildBulkExamples}=require('../scripts/bulk-pricing-examples-build.cjs');
const pricing=require('../display-pricing.js');

test('bulk examples preserve exact regional line rounding and update when the visitor country changes',async t=>{
  const out=fs.mkdtempSync(path.join(os.tmpdir(),'pure-bulk-example-'));t.after(()=>fs.rmSync(out,{recursive:true,force:true}));
  fs.writeFileSync(path.join(out,'bulk-orders.html'),'<!doctype html><html><head></head><body><main id="ap-main"><section data-workspace-reference><h2>Terms</h2></section></main></body></html>');
  buildBulkExamples(out,site);const first=fs.readFileSync(path.join(out,'bulk-orders.html'),'utf8');buildBulkExamples(out,site);assert.equal(fs.readFileSync(path.join(out,'bulk-orders.html'),'utf8'),first);
  const dom=new JSDOM(first,{runScripts:'outside-only'});t.after(()=>dom.window.close());const w=dom.window,d=w.document;
  let currency='CAD',changed;
  w.PureQuantityPricing=require('../quantity-pricing.js');
  w.AltaLocale={get effectiveCurrency(){return currency;},convertUsdCents:c=>currency==='CAD'?pricing.cadCents(c):c,onChange:fn=>{changed=fn;}};
  w.eval(fs.readFileSync(path.join(out,'bulk-price-examples.js'),'utf8'));
  d.dispatchEvent(new w.Event('DOMContentLoaded'));await Promise.resolve();
  const ghk=d.querySelector('[data-bulk-example="ghk-cu:50mg"]');
  assert.equal(ghk.querySelector('[data-example-qty="1"] [data-example-total]').textContent,'$30.00');
  assert.equal(ghk.querySelector('[data-example-qty="10"] [data-example-total]').textContent,'$250.00');
  assert.equal(ghk.querySelector('[data-example-qty="50"] [data-example-total]').textContent,'$1,000.00');
  assert.equal(ghk.querySelector('[data-example-qty="10"] [data-example-unit]').textContent,'$25.00/vial');
  assert.doesNotMatch(d.querySelector('#pure-bulk-price-examples').textContent,/CA\$|USD|CAD/);
  currency='USD';changed();
  assert.equal(ghk.querySelector('[data-example-qty="10"] [data-example-total]').textContent,'$175.60');
  assert.equal(ghk.querySelector('[data-example-qty="50"] [data-example-total]').textContent,'$702.40');
  assert.equal(d.querySelectorAll('#pure-bulk-price-examples').length,1);assert.equal(d.querySelectorAll('script[src="/bulk-price-examples.js"]').length,1);
});
