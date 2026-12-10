'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),{JSDOM}=require('jsdom');
const displayLocaleResponse=require('./display-locale-fixture.cjs');
const source=fs.readFileSync('cart-reference.js','utf8');
const wait=()=>new Promise(resolve=>setTimeout(resolve,25));
function fixture(authorized=false,country='US'){
 const dom=new JSDOM('<div id="cart"><p>Old cart</p></div>',{url:'https://altapurelabs.com/shop',runScripts:'outside-only'}),w=dom.window,requests=[];
 let cart=[{id:'compound',key:'compound:5mg',name:'Research compound',size:'5mg',qty:2,price:50}];
 const catalog=[{id:'compound',category:'injectables',name:'Research compound',variants:[{size:'5mg',price:50}]},{id:'bac-3',category:'supplies',name:'Reconstitution Solution',variants:[{size:'3 mL',price:14.95}]}];
 w.AltaStore={get cart(){return cart},catalog,product:id=>catalog.find(p=>p.id===id),image:()=>'/fixture.webp'};
 w.AltaCartNmi={open(){}};w.localStorage.setItem('ap-shipping-country',country);
 w.fetch=async(url,options={})=>{
  const localeResponse=displayLocaleResponse(url);if(localeResponse)return localeResponse;
  requests.push({url,body:options.body?JSON.parse(options.body):undefined});
  if(String(url).includes('checkout=public'))return{ok:true,json:async()=>({methods:authorized?[{id:'method-1',native_provider:'nmi',kind:'card'}]:[{id:'rampex-1',native_provider:'rampex',rampex_provider:'hosted',countries:['US','CA'],kind:'hosted_link'}],delivery_options:[{id:'protection',kind:'extra',enabled:true,price_cents:500}],nmi:authorized?{ready:true,method_id:'method-1',wallets:{apple:true,google:true}}:null})};
  const b=JSON.parse(options.body);
  const protectedFee=b.delivery.extras.includes('protection')?500:0;
  return{ok:true,json:async()=>({currency:'USD',subtotal_cents:10000,discount_cents:b.coupon==='FIXTURE15'?1500:0,total_cents:11495+protectedFee-(b.coupon==='FIXTURE15'?1500:0),free_shipping_threshold_cents:15000,free_shipping_remaining_cents:5000+(b.coupon==='FIXTURE15'?1500:0),pricing:{lines:[{id:'compound',size:'5mg',qty:2,gross_cents:10000}],coupon_code:b.coupon==='FIXTURE15'?'FIXTURE15':null,coupon_discount_cents:b.coupon==='FIXTURE15'?1500:0,delivery:{shipping_cents:1495,extras:protectedFee?[{id:'protection',label:'Shipping Protection',amount_cents:500}]:[]}}})};
 };
 // Layout cases represent a detected US visitor; shipping eligibility remains independent.
 displayLocaleResponse.install(w);
 w.document.documentElement.dataset.pureDisplayCountry='US';
 w.eval(fs.readFileSync('locale.js','utf8'));
 w.eval(source);
 return{dom,w,cart:dom.window.document.getElementById('cart'),requests};
}
test('cart has editable rows, coupon, protection and wallet shortcuts to reviewed hosted checkout',async()=>{
 const f=fixture();try{
  await f.w.AltaCartNmi.offer(f.cart);await wait();
  assert.match(f.cart.textContent,/Research compound/);
  assert.match(f.cart.textContent,/Optional add-on/);
  assert.ok(f.cart.querySelector('[data-action="add"][data-id="bac-3"]'));
  assert.ok(f.cart.querySelector('[data-action="cart-quantity"]'));
  const scrollArea=f.cart.querySelector('[data-testid=cart-product-scroll]');
  const fixedFooter=f.cart.querySelector('[data-testid=cart-fixed-footer]');
  assert.equal(scrollArea.firstElementChild.className,'nlc-cart-lines','the items are shown first');
  assert.ok(scrollArea.querySelector('[name=nlc_coupon]'),'coupons scroll with the cart extras');
  assert.ok(fixedFooter.querySelector('a.nlc-proceed[href="/checkout"]'),'checkout remains in the fixed footer');
  assert.equal(f.cart.querySelector('[name=nlc_protection]'),null,'No shipping protection checkbox or removal action');
  assert.ok(f.cart.querySelector('.nlc-protection-static'),'Shipping protection must appear as a fixed line item');
  assert.doesNotMatch(f.cart.textContent,/OR PAY INSTANTLY/);
  assert.equal(f.cart.querySelector('.nlc-express').hidden,false);
  assert.match(f.cart.querySelector('[data-nlc-cart-totals]').textContent,/Domestic shipping estimate/);
  assert.equal(f.cart.querySelector('[data-nlc-wallet-note]'),null);
  assert.match(f.cart.textContent,/Shipping Protection/);
  assert.match(f.cart.textContent,/Proceed to Checkout/);
  assert.equal(f.cart.querySelectorAll('[data-nlc-wallet]').length,2);
  for(const wallet of ['apple','google']){const link=f.cart.querySelector('[data-nlc-wallet='+wallet+']');assert.equal(link.getAttribute('href'),'/checkout?wallet='+wallet);assert.equal(link.getAttribute('aria-disabled'),'false');}
  assert.ok(f.cart.textContent.includes('$119.95'));
  assert.equal(f.cart.querySelector('.nlc-proceed [data-cart-quote-currency]').dataset.cartQuoteCurrency,'USD');
  assert.doesNotMatch(f.cart.querySelector('[data-nlc-cart-totals]').textContent,/Calculating|unavailable/);
  assert.equal(f.requests.find(x=>String(x.url).includes('checkout=cart')).body.method_id,null);
  f.cart.querySelector('[name=nlc_coupon]').value='FIXTURE15';
  f.cart.querySelector('[data-nlc-apply]').click();await wait();
  assert.equal(f.w.localStorage.getItem('ap-checkout-coupon'),'FIXTURE15');
  await f.w.AltaCartNmi.offer(f.cart);
  assert.equal(f.cart.querySelector('.nlc-coupon').open,false);
  assert.match(f.cart.querySelector('.nlc-coupon summary').textContent,/FIXTURE15/);
 }finally{f.dom.window.close();}
});
test('legacy NMI configuration cannot add a retired payment option to the new cart',async()=>{
 const f=fixture(true);try{
  await f.w.AltaCartNmi.offer(f.cart);await wait();
  assert.equal(f.cart.querySelectorAll('[data-nlc-wallet]').length,2);
  assert.ok([...f.cart.querySelectorAll('[data-nlc-wallet]')].every(link=>link.getAttribute('aria-disabled')==='true'&&!link.hasAttribute('href')));
  assert.equal(f.requests.find(x=>String(x.url).includes('checkout=cart')).body.method_id,null);
 }finally{f.dom.window.close();}
});

test('an already-open cart follows a checkout protection opt-out on its next quote',async()=>{
 const f=fixture();try{
  await f.w.AltaCartNmi.offer(f.cart);await wait();
  assert.ok(f.cart.querySelector('.nlc-protection-static'));
  f.w.sessionStorage.setItem('ap-checkout-protection','false');
  f.cart.querySelector('[name=nlc_coupon]').value='FIXTURE15';
  f.cart.querySelector('[data-nlc-apply]').click();await wait();
  assert.deepEqual(f.requests.at(-1).body.delivery.extras,[]);
  assert.equal(f.cart.querySelector('.nlc-protection-static'),null);
  f.w.sessionStorage.setItem('ap-checkout-protection','true');
  f.cart.querySelector('[data-nlc-remove-coupon]').click();await wait();
  assert.deepEqual(f.requests.at(-1).body.delivery.extras,['protection']);
  assert.ok(f.cart.querySelector('.nlc-protection-static'));
  assert.equal(f.cart.querySelector('.nlc-proceed [data-cart-quote-currency]').dataset.cartQuoteCurrency,'USD','delivery country does not override the detected visitor currency');
 }finally{f.dom.window.close();}
});

test('an old international cart without a protection control receives the new default',async()=>{
 const f=fixture();try{
  f.w.localStorage.setItem('ap-shipping-country','CA');
  f.w.sessionStorage.setItem('ap-v2-cart-extras:'+JSON.stringify([{id:'compound',size:'5mg',qty:2}]),'[]');
  await f.w.AltaCartNmi.offer(f.cart);await wait();
  assert.equal(f.requests.at(-1).body.country,'CA');
  assert.deepEqual(f.requests.at(-1).body.delivery.extras,['protection']);
  assert.ok(f.cart.querySelector('.nlc-protection-static'));
 }finally{f.dom.window.close();}
});

test('final storefront build selects the new cart and never invokes the retired duplicate coupon panel',()=>{
 const src=fs.readFileSync('conversion-build.cjs','utf8');
 const storefront=fs.readFileSync('storefront-v2.js','utf8');
 assert.doesNotMatch(src,/renderCart=/);
 assert.doesNotMatch(src,/window\.ConversionUI\.cart\(root,cart\)/);
 assert.match(storefront,/window\.AltaCartNmi\?\.offer\(root\)/);
});

test('cart wallet shortcuts stay unavailable outside the hosted Card destinations',async()=>{
 const f=fixture(false,'GB');try{
  await f.w.AltaCartNmi.offer(f.cart);await wait();
  assert.ok([...f.cart.querySelectorAll('[data-nlc-wallet]')].every(link=>link.getAttribute('aria-disabled')==='true'&&!link.hasAttribute('href')));
  assert.equal(f.cart.querySelector('.nlc-express').hidden,true);
 }finally{f.dom.window.close();}
});
