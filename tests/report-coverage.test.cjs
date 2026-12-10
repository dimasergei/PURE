'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const {reportCoverage} = require('../redesign/integration/report-coverage.cjs');
const {renderUSGuide} = require('../redesign/integration/market-publication.cjs');
const {refineReading} = require('../redesign/integration/reading-refinement.cjs');

test('coverage counts unique catalog pairs and ignores unrelated samples', () => {
  const catalog = [{id:'a',variants:[{size:'5mg'},{size:'10mg'}]}];
  const sample = {product_id:'a',size:'5mg'};
  const records = [sample,sample,{...sample,product_id:'b'},{...sample,size:'1mg'}];
  assert.deepEqual(reportCoverage(catalog, records), {variantCount:2,coveredVariantCount:1,reportCount:4});
});

test('US guide publishes current sample coverage and three links for checking a report', () => {
  const dom = new JSDOM('<meta name="description"><main id="view"></main>');
  const doc = dom.window.document;
  renderUSGuide(doc);
  refineReading(doc,'/buying-in-the-united-states');
  const main = doc.querySelector('main');
  const counts = reportCoverage(require('../lib/catalog.json'), require('../data/supplier-coas.json').reports);
  assert.ok(main.textContent.includes(counts.reportCount+' supplier reports covering '+counts.coveredVariantCount+' of '+counts.variantCount));
  assert.equal(main.dataset.readingLayout,'service');
  for (const slug of ['reading-a-coa','report-traceability','supplier-checklist']) {
    assert.ok(main.querySelector('a[href="/research-documentation/'+slug+'"]'));
  }
  dom.window.close();
});
