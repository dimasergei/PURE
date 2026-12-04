'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const config=require('../config/checkout.json'),policy=require('../lib/new-purchase-policy');
const payment=require('../lib/pure-payment-policy'),{checkoutCampaign}=require('../lib/campaign-window');

test('new checkout publishes regular prices and no code, free units, promotional rates or second-unit availability',async()=>{
 assert.equal(config.promotions.paused,true);
 const publicConfig=policy.publicCheckoutConfig(),terms=policy.publicConversion();
 assert.equal(publicConfig.promotions.coupon,'');assert.equal(publicConfig.payments.crypto_discount_bps,0);
 assert.equal(terms.plans.elite.discount_bps,0);assert.equal(terms.partner.customer_discount_bps,0);
 assert.equal(terms.partner.first_order_bps,require('../config/conversion.json').partner.first_order_bps);
 assert.equal(terms.plans.elite.points_per_dollar,require('../config/conversion.json').plans.elite.points_per_dollar);
 assert.equal(payment.choices([]).find(m=>m.key==='crypto').discount_policy,'');
 const tiers=require('../quantity-pricing');
 assert.deepEqual(tiers.TIERS.filter(t=>t.min>1).map(t=>[t.min,t.bps]),[[50,0],[10,0]]);
 assert.equal(tiers.bulkDiscountCents(10000,50),0);
 const active={BOGO_ENABLED:'true',BOGO_STARTS_AT:'2026-12-01',BOGO_ENDS_AT:'2026-12-25',BOGO_VARIANTS:'catalog'};
 assert.deepEqual(checkoutCampaign(active,Date.parse('2026-12-04')).eligible_variants,[]);
 assert.deepEqual(await require('../lib/second-unit-offer').available(),{discount_bps:0,eligible_variants:[]});
});

test('configured prize entry closes during the pause and performs no redemption write',async()=>{
 const spin=require('../lib/spin-save'),response=()=>({setHeader(){},status(n){this.code=n;return this;},json(value){this.value=value;return this;}});
 const deps={env:{PURE_SPIN_CAMPAIGN:'live-promo'},db:{rpc(){assert.fail('closed prize entry must not write');}}};
 const availability=await spin.handle({method:'GET'},response(),deps);
 assert.equal(availability.code,200);assert.deepEqual(availability.value,{active:false});
 const entry=await spin.handle({method:'POST'},response(),deps);
 assert.equal(entry.code,404);
});
