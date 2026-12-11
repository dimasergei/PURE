'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const holiday=require('../lib/holiday-sale');
const {order,enableHistoricalSale}=require('./holiday-sale-fixture.cjs');
test('the retired Holiday Sale rejects new activations while retaining its reserved code',async()=>{
 assert.equal(holiday.config.enabled,false);
 assert.equal(holiday.active(Date.parse('2026-12-10T17:00:00.000Z')),false);
 for(const route of ['card','crypto','interac'])await assert.rejects(order({route}),/not active/);
 assert.equal(require('../lib/partner-program').isReferralCode('HOLIDAY'),false);
});
test('the historical Holiday Sale selects the inclusive CAD tier from the pre-discount merchandise subtotal',async t=>{
 enableHistoricalSale(t);
 for(const route of ['card','crypto','interac']){
  await assert.rejects(order({route,cents:9999}),/at least CA\$100/);
  for(const [cents,rate] of [[10000,1500],[19999,1500],[20000,3000],[34999,3000],[35000,4000],[70000,4000]]){
   const q=await order({route,cents});
   assert.equal(q.pricing.holiday_sale.discount_bps,rate);
   const sale=Math.round(cents*rate/10000);
   assert.equal(q.pricing.coupon_discount_cents,sale);
   assert.equal(q.pricing.crypto_discount_cents,route==='crypto'?Math.round((cents-sale)*.05):0);
   assert.equal(q.currency,route==='interac'?'CAD':'USD');
   assert.equal(q.pricing.bogo_campaign,undefined);
   assert.equal(q.pricing.campaign_bac,undefined);
   assert.equal(q.pricing.lines[0].qty,1);
  }
 }
});
test('USD thresholds use verified FX while CAD Interac uses actual unit-rounded CAD invoice lines',async t=>{
 enableHistoricalSale(t);
 for(const threshold of [10000,20000,35000]){
  const usd=Math.ceil((threshold*1000000-500000)/1426200);
  const at=await order({cents:usd,rate:1426200});
  assert.ok(at.pricing.holiday_sale.subtotal_cents>=threshold);
  if(threshold===10000)await assert.rejects(order({cents:usd-1,rate:1426200}),/at least CA\$100/);
  else assert.ok((await order({cents:usd-1,rate:1426200})).pricing.holiday_sale.minimum_cents<threshold);
 }
 const cad=await order({route:'interac',cents:3333,qty:2,rate:1500000});
 assert.equal(cad.subtotal_cents,10000);assert.equal(cad.pricing.holiday_sale.discount_bps,1500);
 await assert.rejects(order({cents:3333,qty:2,rate:1500000}),/at least CA\$100/);
});
test('free shipping uses the discounted invoice total and the holiday offer does not stack with bulk or memberships',async t=>{
 enableHistoricalSale(t);
 const at200=await order({cents:20000});
 assert.equal(at200.pricing.shipping_policy.merchandise_cents,14000);
 assert.equal(at200.shipping_cents,0);
 assert.equal((await order({route:'interac',cents:20000})).shipping_cents,2495);
 const at350=await order({cents:35000});
 assert.equal(at350.pricing.shipping_policy.merchandise_cents,21000);assert.equal(at350.shipping_cents,0);
 const member=await order({cents:20000,member:{plan:'elite',invoice_id:randomUUID()}});
 assert.equal(member.discount_cents,6000);assert.equal(member.pricing.membership_discount_cents,0);
 await assert.rejects(order({bulk:true,qty:10}),/cannot be combined|cannot combine/);
 const unchanged=await order({bulk:true,qty:10,coupon:''});
 assert.equal(unchanged.discount_cents,50000);assert.equal(unchanged.pricing.holiday_sale,undefined);
});
test('the historical holiday window ends at midnight after December 18 in Toronto',async t=>{
 enableHistoricalSale(t);
 const start=Date.parse(holiday.config.starts_at),end=Date.parse(holiday.config.ends_at);
 await assert.rejects(order({now:start-1}),/not active/);
 assert.equal((await order({now:start})).pricing.holiday_sale.discount_bps,1500);
 assert.equal((await order({now:end-1})).pricing.holiday_sale.discount_bps,1500);
 await assert.rejects(order({now:end}),/not active/);
 assert.equal((await order({now:end,coupon:''})).discount_cents,0);
 assert.equal(require('../lib/partner-program').isReferralCode('HOLIDAY'),false);
 assert.throws(()=>require('../lib/checkout-promotions').normalizeCoupon('MADE-UP-OFFER'),/not available/);
});
