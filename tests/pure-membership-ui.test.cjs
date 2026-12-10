'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');
const source = fs.readFileSync('membership-experience.js','utf8');
const localeSource = fs.readFileSync('locale.js','utf8');
const displayLocaleResponse = require('./display-locale-fixture.cjs');
const displayPricing = require('../display-pricing');
const config = () => ({
  memberships_enabled:true,
  membership_shipping_label:'Free US 2-Day Express shipping',
  plans:{
    member:{monthly_cents:0,annual_cents:0,points_per_dollar:2.5},
    vip:{monthly_cents:1999,annual_cents:19190,points_per_dollar:5,discount_bps:500,free_shipping:true,early_access:true},
    elite:{monthly_cents:9999,annual_cents:95990,points_per_dollar:10,discount_bps:1000,free_shipping:true,early_access:true,priority_fulfillment:true,monthly_credit_cents:5000,free_bac_water_3ml:true}
  }
});
function setup(path='/memberships',data=config(),withLocale=false) {
  const dom = new JSDOM('<main id="ap-main"></main>',{url:'https://pure.example'+path,runScripts:'outside-only'});
  displayLocaleResponse.install(dom.window);
  if(withLocale){
    dom.window.fetch=async url=>{const response=displayLocaleResponse(url);assert.ok(response,'Only display locale requests are expected');return response;};
    dom.window.eval(localeSource);
  }
  dom.window.AltaConversionConfig = data;
  dom.window.eval(source);
  dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
  return dom;
}
test('PURE tier selection shows initial monthly and annual USD prices and retains keyboard focus',() => {
  const data = config(),original = JSON.stringify(data),dom = setup('/memberships',data),d = dom.window.document;
  assert.equal(d.querySelectorAll('.mx-card').length,3);
  assert.equal(d.querySelector('.mx-card-white .mx-price').textContent,'$19.99/ month');
  assert.equal(d.querySelector('.mx-card-black .mx-price').textContent,'$99.99/ month');
  assert.equal(d.querySelector('.mx-card-white .mx-choose').getAttribute('href'),'/checkout?plan=vip&period=monthly');
  d.querySelector('[data-mx-period="annual"]').click();
  assert.equal(d.querySelector('.mx-card-white .mx-price').textContent,'$191.90/ year');
  assert.equal(d.querySelector('.mx-card-black .mx-price').textContent,'$959.90/ year');
  assert.doesNotMatch(d.querySelector('.mx-card-white .mx-price').textContent,/CA\$|C\$|USD/);
  assert.equal(d.querySelector('.mx-plan-currency').textContent,'Plan prices in USD');
  assert.match(d.querySelector('[data-mx-period="annual"]').textContent,/Save 20%/);
  assert.doesNotMatch(d.querySelector('.mx-comparison').textContent,/≈|CAD \/ year/);
  assert.equal(d.querySelector('.mx-card-black .mx-choose').getAttribute('href'),'/checkout?plan=elite&period=annual');
  assert.equal(d.activeElement.dataset.mxPeriod,'annual');
  assert.equal(d.activeElement.getAttribute('aria-pressed'),'true');
  assert.equal(d.querySelector('[data-mx-period="monthly"]').getAttribute('aria-pressed'),'false');
  assert.doesNotMatch(d.body.textContent,/GOLD|PLATINUM|BOGO/);
  assert.equal(JSON.stringify(data),original,'Display conversion never changes the configured USD billing amounts');
  dom.window.close();
});
test('benefits are sourced from configuration, with credit qualification disclosed only on BLACK',() => {
  const dom = setup(),d = dom.window.document;
  const white = d.querySelector('.mx-card-white'),black = d.querySelector('.mx-card-black');
  assert.match(white.textContent,/5% off eligible merchandise/);
  assert.match(white.textContent,/Points on eligible orders/);
  assert.match(white.textContent,/Free US 2-Day Express shipping/);
  assert.doesNotMatch(white.textContent,/monthly credit|Reconstitution Solution 3mL with each eligible product order/);
  assert.doesNotMatch(white.textContent+black.textContent,/Member Stack/);
  assert.ok(white.querySelector('.mx-feature-groups'));
  assert.match(black.textContent,/Monthly account credit after a qualifying order/);
  assert.doesNotMatch(black.textContent,/\$50|\$150|USD|CAD/);
  assert.doesNotMatch(d.querySelector('[data-mx-credit-faq]').textContent,/\$50|\$150|USD|CAD/);
  assert.doesNotMatch(black.textContent,/Issued once per UTC calendar month|threshold uses eligible merchandise|before points or store credit/);
  const creditTerms=black.querySelector('.mx-benefit-footnote');
  assert.equal(creditTerms.textContent,'†');
  assert.equal(creditTerms.getAttribute('href'),'/membership-terms.html#pure-black-credit');
  assert.equal(creditTerms.getAttribute('aria-label'),'Read the PURE BLACK monthly credit terms');
  assert.equal(white.querySelector('.mx-benefit-footnote'),null);
  assert.match(black.textContent,/Reconstitution Solution 3mL with each eligible product order/);
  dom.window.close();
});
test('disabled enrollment never creates a paid membership checkout link',() => {
  const c = config();c.memberships_enabled = false;
  const dom = setup('/memberships',c),d = dom.window.document;
  assert.equal(d.querySelectorAll('a[href^="/checkout?plan="]').length,0);
  assert.equal(d.querySelectorAll('.mx-choose:disabled').length,2);
  assert.ok(d.querySelector('a[href="/account/signup"]'));
  dom.window.close();
});
test('automatic renewal is never implied by a single unverified flag',() => {
  const c = config();c.automatic_renewal = true;c.billing_mode = 'automatic_recurring';
  const dom = setup('/memberships',c),d = dom.window.document;
  assert.equal(d.querySelector('.mx-terms').textContent.trim(),'See full terms.');
  assert.match(d.querySelector('.mx-card-white .mx-billing-note').textContent,/Monthly access/);
  assert.doesNotMatch(d.querySelector('.mx-card-white').textContent,/Renews monthly/);
  dom.window.close();
});
test('account comparison prevents duplicate paid memberships while current tier is active',() => {
  const dom = setup('/account/membership'),w = dom.window,root = w.document.getElementById('ap-main');
  w.PureMemberships.mount(root,config(),{active:{plan:'vip'},context:'account'});
  assert.equal(root.querySelectorAll('a[href^="/checkout?plan="]').length,0);
  assert.match(root.querySelector('.mx-card-white').textContent,/YOUR CURRENT TIER/);
  assert.match(root.querySelector('.mx-card-black').textContent,/after your current paid term ends/);
  assert.ok(root.querySelector('a[href="/shop"]'));
  dom.window.close();
});
test('configuration labels are escaped before rendering',() => {
  const c = config();c.membership_shipping_label = '<img src=x onerror="alert(1)">';
  const dom = setup('/memberships',c),d = dom.window.document;
  assert.equal(d.querySelectorAll('.mx-features img').length,0);
  assert.match(d.querySelector('.mx-card-white').textContent,/<img src=x/);
  dom.window.close();
});

test('a manual CAD display overrides US geolocation and retains billing terms, monetary units and annual selection',async()=>{
  const data=config(),original=JSON.stringify(data),dom=setup('/memberships',data,true),w=dom.window,d=w.document;
  try{
    await w.AltaLocale.ready;
    assert.equal(w.AltaLocale.effectiveCurrency,'USD','The US fixture starts in USD');
    d.querySelector('[data-mx-period="annual"]').click();
    const annual=d.querySelector('[data-mx-period="annual"]'),white=d.querySelector('.mx-card-white'),black=d.querySelector('.mx-card-black'),footnote=black.querySelector('.mx-benefit-footnote');
    assert.equal(d.activeElement,annual);
    await w.AltaLocale.setCurrency('CAD');
    assert.equal(d.querySelector('.mx-plan-currency').textContent,'Plan prices in CAD');
    assert.equal(d.querySelector('[data-mx-period="annual"]'),annual);assert.equal(d.activeElement,annual);assert.equal(annual.getAttribute('aria-pressed'),'true');
    assert.equal(d.querySelector('.mx-card-white'),white);assert.equal(d.querySelector('.mx-card-black'),black);
    assert.equal(white.querySelector('.mx-price [data-usd-cents]').dataset.usdCents,'19190');
    assert.equal(black.querySelector('.mx-price [data-usd-cents]').dataset.usdCents,'95990');
    assert.equal(white.querySelector('.mx-price .pure-price-value').textContent,displayPricing.formatUsdCents(data.plans.vip.annual_cents,{currency:'CAD'}));
    assert.equal(black.querySelector('.mx-price .pure-price-value').textContent,displayPricing.formatUsdCents(data.plans.elite.annual_cents,{currency:'CAD'}));
    assert.equal(white.querySelector('.mx-price-period').textContent,'/ year');
    assert.equal(black.querySelector('.mx-choose').getAttribute('href'),'/checkout?plan=elite&period=annual');
    assert.match(white.querySelector('.mx-features').textContent,/5 points per eligible US\$1/);
    assert.match(black.querySelector('.mx-features').textContent,/US\$50 monthly credit after a qualifying US\$150\+ order/);
    assert.equal(black.querySelector('.mx-features [data-usd-cents]'),null);
    assert.equal(black.querySelector('.mx-benefit-footnote'),footnote);assert.equal(footnote.getAttribute('href'),'/membership-terms.html#pure-black-credit');
    assert.equal(footnote.getAttribute('aria-label'),'Read the PURE BLACK monthly credit terms');
    assert.match(black.querySelector('.mx-billing-note').textContent,/12-month access/);assert.equal(d.querySelector('.mx-terms').textContent.trim(),'See full terms.');
    await w.AltaLocale.setCurrency('USD');
    assert.equal(d.querySelector('.mx-plan-currency').textContent,'Plan prices in USD');
    assert.equal(d.querySelector('[data-mx-period="annual"]'),annual);assert.match(white.querySelector('.mx-price').textContent,/191\.90/);assert.equal(white.querySelector('.mx-price-period').textContent,'/ year');
    d.querySelector('[data-mx-period="monthly"]').click();
    await w.AltaLocale.setCurrency('CAD');
    assert.equal(d.querySelector('.mx-card-white .pure-price-value').textContent,'$28.46');
    assert.equal(d.querySelector('.mx-card-black .pure-price-value').textContent,'$142.37');
    await w.AltaLocale.setCurrency('USD');
    d.querySelector('[data-mx-period="annual"]').click();
    assert.equal(d.querySelector('.mx-card-white .pure-price-value').textContent,'$191.90');
    assert.equal(JSON.stringify(data),original);
  }finally{dom.window.close();}
});
