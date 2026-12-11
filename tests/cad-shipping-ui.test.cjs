'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');

async function cartFixture(t,subtotal,{savedCountry,detectedCountry=null,quoteCurrency="CAD",discount=0}={}){
 const dom=new JSDOM('<main></main>',{url:'https://example.test/shop',runScripts:'outside-only'}),w=dom.window;
 t.after(()=>w.close());
 const root=w.document.querySelector('main'),listeners=new Set(),requests=[];
 const item={id:'fixture',size:'5 mg',name:'Fixture',key:'fixture:5mg',qty:1,price:subtotal/100};
 w.AltaStore={cart:[item],catalog:[],product:()=>item,image:()=>'/image.svg'};
 w.AltaLocale={effectiveCurrency:'CAD',country:detectedCountry,price:cents=>'$'+(cents/100).toFixed(2),
  onChange:callback=>{listeners.add(callback);return()=>listeners.delete(callback);}};
 if(savedCountry)w.localStorage.setItem('ap-shipping-country',savedCountry);
 const netCad=Math.round(subtotal*1.4);
 const quote={currency:quoteCurrency,subtotal_cents:netCad,discount_cents:discount,total_cents:netCad-discount,
  free_shipping_threshold_cents:15000,free_shipping_threshold_currency:'CAD',free_shipping_threshold_cad_cents:15000,
  free_shipping_remaining_cad_cents:Math.max(0,15000-netCad+discount),recon_solution_threshold_cents:null,
  pricing:{subtotal_cents:netCad,lines:[{id:item.id,size:item.size,qty:item.qty,gross_cents:netCad}],shipping_policy:{version:'flat-shipping-2026-12-v2',currency:'CAD',threshold_cents:15000,merchandise_cents:netCad-discount,fx:{fx_ppm:1400000}},delivery:{shipping_cents:0}}};
 w.fetch=async(url,options)=>{
  if(options?.body)requests.push(JSON.parse(options.body));
  return{ok:true,json:async()=>url.includes('checkout=public')?{methods:[],delivery_options:[]}:quote};
 };
 w.eval(fs.readFileSync('cart-reference.js','utf8'));
 await w.AltaCartNmi.offer(root);
 return {root,w,requests,setCurrency(code){w.AltaLocale.effectiveCurrency=code;for(const listener of listeners)listener();}};
}

test('cart renders the exact Canadian $150 goal and the final CAD cent without converting them twice',async t=>{
 const below=await cartFixture(t,10714,{discount:1});
 assert.equal(below.requests[0].country,'CA');
 assert.equal(below.root.querySelector('[data-nlc-unlock-copy]').textContent,'Add $0.01 for free standard shipping.');
 assert.equal(below.root.querySelector('.nlc-reward-tip').textContent,'$150.00+ · Free standard shipping');
 assert.equal(below.root.querySelector('.nlc-first-subtotal strong').textContent,'$150.00');
 const at=await cartFixture(t,10714);
 assert.equal(at.root.querySelector('[data-nlc-unlock-copy]').textContent,'Free standard shipping unlocked.');
 assert.equal(at.root.querySelector('.nlc-reward-trigger').dataset.reached,'true');
 assert.equal(at.root.querySelector('.nlc-first-subtotal strong').textContent,'$150.00');
});

test('legacy manual currency events cannot alter native Canadian cart totals',async t=>{
 const f=await cartFixture(t,10000);
 assert.equal(f.root.querySelector('.nlc-proceed').textContent,'Proceed to Checkout ($140.00 CAD)');
 const calls=f.requests.length;
 f.setCurrency('USD');
 assert.equal(f.root.querySelector('.nlc-proceed').textContent,'Proceed to Checkout ($140.00 CAD)');
 assert.equal(f.root.querySelector('[data-nlc-unlock-copy]').textContent,'Add $10.00 for free standard shipping.');
 assert.equal(f.root.querySelector('.nlc-reward-tip').textContent,'$150.00+ · Free standard shipping');
 f.setCurrency('CAD');
 assert.equal(f.root.querySelector('.nlc-proceed').textContent,'Proceed to Checkout ($140.00 CAD)');
 assert.equal(f.requests.length,calls);
 assert.equal(f.w.AltaStore.cart[0].price,100);
 assert.equal(f.w.AltaStore.cart[0].qty,1);
});

test('an explicit shipping destination takes priority over the location hint',async t=>{
 const f=await cartFixture(t,10000,{savedCountry:'GB',detectedCountry:'CA'});
 assert.equal(f.requests[0].country,'GB');
 assert.equal(f.root.querySelector('.nlc-rewards').hidden,true);
});

test('a stale foreign quote cannot become a Canadian cart payment total',async t=>{
 const f=await cartFixture(t,10000,{quoteCurrency:'USD'});
 assert.match(f.root.querySelector('[data-nlc-cart-totals]').textContent,/Shipping and total unavailable/);
 assert.doesNotMatch(f.root.querySelector('.nlc-proceed').textContent,/\$140\.00/);
});
