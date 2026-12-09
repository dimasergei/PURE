'use strict';
const {randomUUID}=require('node:crypto');
const checkout=require('../lib/direct-checkout');
const holiday=require('../lib/holiday-sale');
const config=require('../config/checkout.json');
const delivery=require('../lib/delivery-options');
const fixedNow=Date.parse('2026-12-10T17:00:00.000Z');
// Exercise the retained historical contract without enabling the retired offer
// in production or changing the default configuration in other test files.
function enableHistoricalSale(t){
 const enabled=holiday.config.enabled;
 holiday.config.enabled=true;
 t.after(()=>{holiday.config.enabled=enabled;});
}
const methods={
 card:{id:randomUUID(),kind:'hosted_link',native_provider:'pure_gateway',currency:'USD',sale_scope:'goods',version:1},
 crypto:{id:randomUUID(),kind:'hosted_link',native_provider:'polygon_usdc',currency:'USD',sale_scope:'goods',version:1},
 interac:{id:randomUUID(),kind:'interac',provider_key:'interac',native_provider:null,currency:'CAD',sale_scope:'goods',version:1}
};
function fxQuote(rate=1000000){const now=Date.now();return {fx_ppm:rate,source:'Bank of Canada',series:'FXUSDCAD',
 rate_date:new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now)),
 quoted_at:new Date(now).toISOString(),expires_at:new Date(now+1800000).toISOString(),token:'holiday-test-signed-rate'};}
async function order({cents=10000,route='card',rate=1000000,qty=1,coupon='HOLIDAY',bulk=false,now=fixedNow,partner=null,member=null,credit=0,campaign=null}={}){
 const method=methods[route],fx=fxQuote(rate),user={id:randomUUID(),email:'fixture@example.test'};
 const body={id:randomUUID(),kind:'goods',method_id:method.id,checkout_version:config.version,consent:true,research_use:true,
  name:'Isolated fixture',coupon,items:[{id:'holiday-fixture',size:'5mg',qty}],points:0,credit_cents:credit,
  address:{line1:'123 Fixture Street',city:'Waterloo',region:'ON',postal_code:'N2L 1A1',country:'CA'},delivery:{shipping:'standard',extras:[]},...(bulk?{bulk_order:true}:{})};
 const record=await checkout.normalize({},user,body,[{id:'holiday-fixture',name:'Holiday fixture',category:'injectables',variants:[{size:'5mg',price:cents/100}]}]);
 if(partner)record.request.checkout.holiday_activation=partner;
 if(route==='interac'){
  record.request.checkout.input_digest=record.digest;
  record.request.preferred_payment={method_id:method.id,provider_key:'interac',currency:'CAD'};
  record.request.checkout.payment_kind='interac';record.request.checkout.payment_method_version=method.version;
 }
 const priced=checkout.price(record,method,member,{points:0,credit_cents:credit},null,delivery.defaults,route==='interac'?fx:null,null,false,campaign,fx,now);
 return {...record,...priced,checkout_version:route==='interac'?checkout.INTERAC_VERSION:config.version};
}

module.exports={order,methods,fxQuote,fixedNow,enableHistoricalSale};
