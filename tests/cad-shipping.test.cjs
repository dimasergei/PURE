'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const shipping=require('../lib/cad-shipping');
const checkout=require('../lib/direct-checkout');
const {fx}=require('./cad-shipping-fixture.cjs');
const method={id:'10000000-0000-4000-8000-000000000001',kind:'hosted_link',native_provider:'rampex',currency:'USD',sale_scope:'goods',version:1};
function quote(cents,{currency='USD',rate=1000000,country='CA',points=0,credit=0,bulk=false,qty=1}={}){
 const exchange={...fx,fx_ppm:rate};
 const record={kind:'goods',request:{items:[{id:'sample',name:'Sample',size:'5mg',qty,unit_price_usd_cents:cents}],address:{country},bulk_order:bulk,checkout:{coupon:'',points,credit_cents:credit,delivery:{shipping:'standard',extras:[]}}}};
 const payment=currency==='CAD'?{...method,kind:'interac',provider_key:'interac',native_provider:null,currency:'CAD'}:method;
 return checkout.price(record,payment,null,{points,credit_cents:credit},null,undefined,currency==='CAD'?exchange:null,null,false,null,exchange);
}
test('CA$149 shipping boundary is exact for USD and actual CAD invoice merchandise',()=>{
 for(const currency of ['USD','CAD'])for(const net of [14899,14900,14901]){
  const q=quote(net,{currency});
  assert.equal(q.pricing.shipping_policy.currency,'CAD');
  assert.equal(q.pricing.shipping_policy.merchandise_cents,net);
  assert.equal(q.free_shipping_threshold_cad_cents,14900);
  assert.equal(q.free_shipping_remaining_cad_cents,Math.max(0,14900-net));
  assert.equal(q.shipping_cents,net<14900?2495:0);
 }
});
test('USD equivalent uses the verified CAD rate and exposes the same minimum used by eligibility',()=>{
 const rate=1426200,minimum=Math.ceil((14900*1000000-500000)/rate);
 const below=quote(minimum-1,{rate}),at=quote(minimum,{rate});
 assert.equal(below.shipping_cents,2495);assert.equal(at.shipping_cents,0);
 assert.equal(at.free_shipping_threshold_cents,minimum);
 assert.equal(at.free_shipping_remaining_cents,0);assert.equal(below.free_shipping_remaining_cents,1);
 assert.equal(at.currency,'USD');assert.equal(at.estimated_cad,true);assert.equal(at.shipping_fx_quote,fx.token);
 assert.equal(at.total_cad_cents,Math.round(at.total_cents*rate/1000000));
 assert.equal(at.pricing.fx_ppm,1000000,'CAD shipping must not relabel the USD payment');
});
test('the signed catalog schedule uses exact post-discount cents on either side of the shipping boundary',()=>{
 const signed=require('../lib/storefront-fx');
 const exchange={...fx,fx_ppm:signed.FX_PPM,source:signed.SOURCE,series:signed.SERIES,rate_date:require('../display-pricing').reference.rateDate};
 for(const [currency,minimum] of [['USD',10465],['CAD',14900]])for(const delta of [-1,0,1]){
  const merchandise=minimum+delta;
  const pricing={subtotal_cents:merchandise+2000,discount_cents:2000};
  pricing.shipping_policy=shipping.policy(pricing,currency,exchange);
  const fields=shipping.quoteFields(pricing,currency,merchandise,exchange);
  assert.equal(fields.free_shipping_threshold_cents,minimum);
  assert.equal(fields.free_shipping_remaining_cents,Math.max(0,-delta));
  assert.equal(pricing.shipping_policy.merchandise_cents>=14900,delta>=0);
 }
});
test('redemptions do not reduce merchandise shipping eligibility and extras remain paid',()=>{
 const q=quote(14900,{points:100,credit:500});
 assert.equal(q.shipping_cents,0);assert.equal(q.total_cents,14300);
 assert.equal(q.pricing.shipping_policy.merchandise_cents,14900);
});
test('CAD shipping preserves eligible services, overseas delivery and bulk discounts',()=>{
 assert.equal(quote(20000,{country:'GB'}).shipping_cents,4995);
 const q=quote(1000,{bulk:true,qty:10,country:'US'});
 assert.equal(q.discount_cents,5000);assert.equal(q.pricing.lines[0].discount_reason,'bulk_10');
});
test('invalid CAD rate metadata cannot create a shipping policy',()=>{
 for(const bad of [{...fx,fx_ppm:0},{...fx,source:'unverified'},{...fx,series:'other'}])
  assert.throws(()=>shipping.policy({subtotal_cents:14900,discount_cents:0},'USD',bad),e=>e.status===409);
});
