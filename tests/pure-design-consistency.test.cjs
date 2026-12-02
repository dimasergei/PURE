'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const views=require('../reference-ui-functions.cjs');
const read=file=>fs.readFileSync(file,'utf8');

test('membership pages and embedded home tiers omit redundant note, approximation and currency suffix',()=>{
 const member=read('membership-experience.js'),fx=read('config/conversion.json');
 assert.match(member,/Save 20%/);
 assert.doesNotMatch(member,/Save ≈20%|mx-currency-note|currencyCode\(\)\} \/ /);
 assert.match(member,/mx-price-period/);
 assert.ok(JSON.parse(fx).plans.elite.annual_cents===Math.round(JSON.parse(fx).plans.elite.monthly_cents*12*.8));
 assert.ok(JSON.parse(fx).plans.vip.annual_cents===Math.round(JSON.parse(fx).plans.vip.monthly_cents*12*.8));
});
test('sign-in Google artwork is the existing clean payment G with no inline outline',()=>{
 const js=read('account.js'),asset=read('assets/payment-brands/google-g-clean.svg');
 assert.match(js,/google-g-clean\.svg/);
 assert.match(js,/class="pure-google-mark"/);
 assert.doesNotMatch(js,/<svg viewBox="0 0 48 48"/);
 assert.doesNotMatch(asset,/(?:stroke|stroke-width)="black"/);
});
test('account tabs use the same underline active and hover behavior as the storefront',()=>{
 const brand=read('pure-brand.css'),palette=read('unified-palette.css');
 assert.match(brand,/nav\.account-nav a\[aria-current=page\]::after/);
 assert.match(brand,/nav\.account-nav :is\(a,\.account-nav-logout\):hover::after/);
 assert.match(brand,/background:transparent!important/);
 assert.doesNotMatch(palette,/\.account-nav a\[aria-current=page\]/);
 assert.match(brand,/\.cv-program-primary,\.ap-subscriptions-empty a\.ap-button/);
 assert.match(brand,/-webkit-text-fill-color:#fff!important/);
});
test('Partner and COA preserve original form, report and navigation integration',()=>{
 const partner=views.workspace.partnerPage.toString(),coa=read('workspace-v2.js'),styling=read('pure-coa.css');
 assert.match(partner,/pure-partner-hero/);
 assert.match(partner,/pure-partner-inquiry/);
 assert.match(partner,/inquiryForm\('partner'\)/);
 assert.match(partner,/href="\/account\/partner"/);
 assert.match(coa,/id="ap-coa-query"/);
 assert.match(coa,/id="ap-supplier-references"/);
 assert.match(coa,/PURE \/ CERTIFICATES OF ANALYSIS/);
 assert.match(styling,/\.pure-coa-page \.ap-coa-card/);
});

test('only the terms link remains below membership cards on both routes',()=>{
 const src=read('membership-experience.js');
 assert.match(src,/class="mx-terms"><a href="\/membership-terms\.html">See full terms\.<\/a>/);
 assert.doesNotMatch(src,/class="mx-terms">\$\{esc\(terms\(config\)\)\}/);
});
test('rewards and credit remain on the account overview after the menu is simplified',()=>{
 const nav=read('account-experience-build.cjs'),ui=read('readiness-ui.js');
 assert.doesNotMatch(nav,/\['Points','\/account\/points'\],\['Store Credit'/);
 assert.match(nav,/includes\(location\.pathname\)\)return go\('\/account#rewards-and-credit'\)/);
 assert.match(ui,/id="rewards-and-credit"/);
 assert.match(ui,/rd-balance-pair/);
 assert.doesNotMatch(ui,/href="\/account\/points">View points/);
});
test('the homepage shows the supplier scope and original sample identity alongside the Testing and FAQ links',()=>{
 const {JSDOM}=require('jsdom');
 const dom=new JSDOM(require('../lib/atlas-home.cjs')());
 try{
  const page=dom.window.document,record=page.querySelector('.ah-record');
  const sample=require('../data/supplier-coas.json').reports.find(r=>r.product_id==='bpc-157'&&r.size==='5mg');
  assert.equal(sample.scope,'supplier_reference');
  assert.equal(sample.inventory_lot_linked,false);
  for(const field of ['lab_name','report_id','lot','size']) assert.ok(record.textContent.includes(sample[field]));
  assert.equal(record.querySelector('a').getAttribute('href'),'/coas/search?product=bpc-157&size=5mg');
  assert.match(page.querySelector('.ah-doc-copy').textContent,/supplier sample/i);
  assert.ok(page.querySelector('#faq summary'));
  assert.equal(page.querySelector('#faq a.ah-text-link').getAttribute('href'),'/faq');
 } finally{dom.window.close();}
});
