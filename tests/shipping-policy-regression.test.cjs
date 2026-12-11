"use strict";
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
const checkout=require('../config/checkout.json'),plans=require('../config/conversion.json').plans;
const holiday=require('../config/holiday-sale.json');
const zones=require('../config/shipping-zones.json');
const displayPricing=require('../display-pricing.js');
const {JSDOM}=require('jsdom');
function buildShippingPolicy(){
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'pure-shipping-policy-'));
 try{
  for(const file of ['shipping-policy.html','refund-policy.html'])fs.copyFileSync(file,path.join(temp,file));
  execFileSync(process.execPath,[path.resolve('manual-policy-build.cjs')],{cwd:temp});
  return fs.readFileSync(path.join(temp,'shipping-policy.html'),'utf8');
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
}
test('published shipping terms match current standard pricing and the after-coupon free-shipping threshold',()=>{
 const policy=buildShippingPolicy(),terms=fs.readFileSync('commercial-terms.html','utf8');
 assert.equal(checkout.free_shipping_threshold_cents,10000);
 assert.equal(checkout.legacy_unsigned_shipping_threshold_usd_cents,25000,'legacy invoices retain their USD shipping contract');
 assert.equal(checkout.free_shipping_threshold_cad_cents,15000);
 assert.equal(checkout.free_shipping_threshold_currency,'USD');
 for(const [name,text]of Object.entries({policy,terms})){
  assert.match(text,/US\$100 or CA\$150/,name);assert.doesNotMatch(text,/US\$250/,name);
  assert.doesNotMatch(text,/International checkout is unavailable|US delivery only|annual passes/i,name);
  assert.doesNotMatch(text,/buy.one.get.one|\bBOGO\b|(?:Christmas|Holiday) Sale|(?:15|30|40)% off (?:a merchandise subtotal of )?CA\$/i,name);
 }
 const dom=new JSDOM(policy);
 try{for(const country of ['US','CA'])for(const [service,cents] of Object.entries(zones[country])){
  const cell=dom.window.document.querySelector('[data-shipping-rate="'+country+'.'+service+'"]');
  assert.equal(cell.textContent,displayPricing.formatUsdCents(cents,{currency:'USD'})+' USD');
  assert.equal(cell.querySelector('[data-usd-cents]').dataset.usdCents,String(cents));
 }}finally{dom.window.close();}
 assert.match(policy,/Economy and standard shipping in the U\.S\. and Canada, plus U\.S\. express/);
 assert.match(policy,/after discounts, before points or store credit/);assert.match(terms,/after applicable discounts, before points or store credit/);
 assert.match(policy,/international rates/i);assert.match(policy,/After dispatch, check your shipment email for tracking details/);
 assert.doesNotMatch(terms,/black\s*friday|10% off the merchandise subtotal/i);
 assert.equal(checkout.promotions.bogo,false);
 assert.equal(checkout.promotions.christmas_bogo.enabled,false);
 assert.equal(holiday.enabled,false);
 assert.match(terms,/10–49 units of a product qualify for 50% off the bulk list price and 50 or more qualify for 60% off the bulk list price/);
 assert.match(terms,/Strengths of the same product count together\. Each product must qualify separately/);
 assert.match(terms,/The bulk tier is the only merchandise discount on a bulk order/);
 assert.match(terms,/US bulk orders include two-day express shipping after dispatch/);
 assert.match(terms,/PURE WHITE and PURE BLACK memberships include standard or express shipping to US addresses/);
 for(const key of ['vip','elite'])assert.ok(terms.includes(plans[key].name+' earns '+plans[key].points_per_dollar+' points per US$1'));
 assert.ok(terms.includes('PURE BLACK receives US$'+plans.elite.monthly_credit_cents/100+' store credit'));
 assert.ok(terms.includes('at least US$'+plans.elite.monthly_credit_min_order_cents/100+' in eligible merchandise after discounts and before points or credit redemptions'));
 assert.match(terms,/at most once per UTC calendar month/);assert.match(terms,/USD points and store credit cannot be redeemed against a CAD payment or a membership fee/);
 assert.doesNotMatch(terms,/New orders do not earn points|Store credit is issued explicitly by staff/);
});
