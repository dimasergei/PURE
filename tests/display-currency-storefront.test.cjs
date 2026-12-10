'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM,VirtualConsole}=require('jsdom');
const currencyConfig=require('../config/display-currencies.json');
const checkoutConfig=require('../config/checkout.json');
const pricing=require('../display-pricing');
const coupon='LABPARTNER';
const couponBps=require('../config/conversion.json').partner.customer_discount_bps;
const views=require('../reference-ui-functions.cjs');
const read=file=>fs.readFileSync(file,'utf8');
const settle=()=>new Promise(resolve=>setTimeout(resolve,0));
const assertRegionalPrice=(price,currency)=>{
 assert.ok(price,'The catalogue amount is present');
 const cents=Number(price.dataset.usdCents);
 assert.ok(Number.isSafeInteger(cents)&&cents>0);
 const expected=new Intl.NumberFormat(currency==='CAD'?'en-CA':'en-US',{style:'currency',currency,currencyDisplay:'narrowSymbol'}).format((currency==='CAD'?pricing.cadCents(cents):cents)/100);
 assert.equal(price.textContent,expected);
 assert.doesNotMatch(price.textContent,/CA\$|C\$|USD/);
 assert.doesNotMatch(price.getAttribute('aria-label')||'',/USD/);
};

function displayRates(){
 const now=Date.now();
 return {version:'display-fx-v1',base:'USD',source:'European Central Bank',provider:'frankfurter-ecb-v2',status:'fresh',
  rates:Object.fromEntries(currencyConfig.supported_currencies.map(code=>[code,code==='CAD'?1.4:code==='JPY'?150:1])),
  rate_date:new Date(now).toISOString().slice(0,10),fetched_at:new Date(now).toISOString(),expires_at:new Date(now+3600000).toISOString(),
  supported_currencies:currencyConfig.supported_currencies};
}
function referenceSource(file,scope,anchor){
 return read(file).replace(anchor,Object.entries(views[scope]).map(([name,fn])=>'\n '+name+' = '+fn.toString()+';\n').join('')+anchor);
}
async function fixture(route,{workspace=false,cart=[],country='CA'}={}){
 const errors=[],requests=[],vc=new VirtualConsole();vc.on('jsdomError',error=>errors.push(error.message));
 const dom=new JSDOM(read('storefront-v2.html'),{url:'https://getpurelabs.com'+route,runScripts:'outside-only',virtualConsole:vc});
 const w=dom.window,d=w.document;
 w.localStorage.setItem('ap-age-verified','true');
 if(cart.length)w.localStorage.setItem('pp-cart',JSON.stringify(cart));
 w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
 w.HTMLElement.prototype.scrollIntoView=()=>{};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 w.HTMLDialogElement.prototype.close=function(){this.open=false;};
 w.fetch=async(url,options={})=>{
  const target=String(url);
  if(target.includes('display_locale=country'))return {ok:true,json:async()=>({version:'display-locale-v1',base:'USD',country,suggested_currency:country==='US'?'USD':'CAD',supported_currencies:currencyConfig.supported_currencies})};
  if(target.includes('display_locale=rates'))return {ok:true,json:async()=>displayRates()};
  if(target.includes('checkout=public'))return {ok:true,json:async()=>({methods:[],delivery_options:[]})};
  if(target.includes('checkout=cart')){
   const body=JSON.parse(options.body);requests.push(body);
   const currency=country==='US'?'USD':'CAD';
   const lines=body.items.map(line=>{const cents=Math.round(w.AltaStore.product(line.id).variants.find(v=>v.size===line.size).price*100);return {...line,gross_cents:(currency==='CAD'?pricing.cadCents(cents):cents)*line.qty};});
   const subtotal=lines.reduce((sum,line)=>sum+line.gross_cents,0);
   const appliedCoupon=body.coupon===coupon?coupon:'',discount=appliedCoupon?Math.round(subtotal*couponBps/10000):0;
   return {ok:true,json:async()=>({currency,subtotal_cents:subtotal,discount_cents:discount,total_cents:subtotal-discount,tax_cents:0,
    pricing:{lines,affiliate_code:appliedCoupon,coupon_discount_cents:discount,delivery:{shipping_cents:0,extras:[]}}})};
  }
  return {ok:true,json:async()=>[]};
 };
 const scripts=[read('display-pricing.js'),read('locale.js'),read('products.js'),read('product-images.js'),referenceSource('storefront-v2.js','store',' window.AltaStore=')];
 if(workspace)scripts.push(referenceSource('workspace-v2.js','workspace',' window.AltaWorkspace='));
 scripts.push(read('reference-ui.js'));
 w.eval(scripts.join('\n'));
 d.dispatchEvent(new w.Event('DOMContentLoaded'));
 for(let i=0;i<4;i++)await settle();
 return {w,d,requests,async close(){dom.window.close();assert.deepEqual(errors,[],route);}};
}

for(const country of ['CA','US'])test('automatic '+country+' display refresh preserves strength, quantity and canonical cart values',async()=>{
 const currency=country==='US'?'USD':'CAD',f=await fixture('/product/bpc-157?size=10mg',{country});
 try{
  const {w,d}=f,input=d.getElementById('ap-detail-quantity'),heading=d.querySelector('h1');
  input.value='7';input.dispatchEvent(new w.Event('input',{bubbles:true}));
  const unit=w.AltaStore.product('bpc-157').variants.find(v=>v.size==='10mg').price;
  await w.AltaLocale.setCurrency('auto');await settle();
  assert.equal(d.getElementById('ap-detail-quantity'),input);
  assert.equal(input.value,'7');assert.equal(d.querySelector('h1'),heading);
  assert.equal(w.AltaStore.selections['bpc-157'],'10mg');
  assert.equal(w.AltaLocale.effectiveCurrency,currency);
  assertRegionalPrice(d.querySelector('.ap-detail-price .pure-price'),currency);
  assert.equal(d.querySelector('[data-mobile-total] [data-usd-cents]').getAttribute('data-usd-cents'),String(Math.round(unit*100)*7));
  await w.AltaLocale.setCurrency('JPY');await settle();
  assert.equal(input.value,'7');assert.equal(w.AltaLocale.effectiveCurrency,currency,'Legacy manual currency cannot override detected location');
  assertRegionalPrice(d.querySelector('.ap-detail-price .pure-price'),currency);
  d.querySelector('.nl-purchase [data-action="detail-add"]').click();
  assert.deepEqual(JSON.parse(JSON.stringify(w.AltaStore.cart)).map(({id,size,qty,price})=>({id,size,qty,price})),[{id:'bpc-157',size:'10mg',qty:7,price:unit}]);
  assert.equal(w.localStorage.getItem('ap-shipping-country'),null);
 }finally{await f.close();}
});

for(const country of ['CA','US'])test('automatic '+country+' display refresh preserves bulk quantities, search and draft contents',async()=>{
 const currency=country==='US'?'USD':'CAD',f=await fixture('/bulk-orders',{workspace:true,country});
 try{
  const {w,d}=f,search=d.getElementById('ap-bulk-query');
  search.value='BPC';search.dispatchEvent(new w.Event('input',{bubbles:true}));
  const input=d.querySelector('[data-bulk-id="bpc-157"]');
  assert.ok(input);input.value='10';input.dispatchEvent(new w.Event('input',{bubbles:true}));
  const before=w.localStorage.getItem('ap-bulk-draft-v2');
  const variant=w.AltaStore.product('bpc-157').variants.find(v=>v.size===input.dataset.bulkSize);
  const usd=Math.round((variant.bulk_price??variant.price)*100);
  const assertBulkPrice=currency=>{
   const expected=(currency==='CAD'?pricing.cadCents(usd):usd)*10;
   const price=d.querySelector('.nl-bulk-estimate-total [data-bulk-cents]');
   assert.equal(Number(price.dataset.bulkCents),expected);assert.equal(price.dataset.bulkCurrency,currency);
   assert.equal(price.textContent,new Intl.NumberFormat(currency==='CAD'?'en-CA':'en-US',{style:'currency',currency,currencyDisplay:'narrowSymbol'}).format(expected/100));
   assert.equal(price.querySelector('[data-usd-cents]'),null,'Native bulk amount is not converted twice');
  };
  await w.AltaLocale.setCurrency('auto');await settle();
  assert.equal(d.getElementById('ap-bulk-query'),search);assert.equal(search.value,'BPC');
  assert.equal(d.querySelector('[data-bulk-id="bpc-157"]'),input);assert.equal(input.value,'10');
  assert.equal(w.localStorage.getItem('ap-bulk-draft-v2'),before);
  assertBulkPrice(currency);
  const override=currency==='USD'?'CAD':'USD';
  await w.AltaLocale.setCurrency(override);await settle();
  assert.equal(w.AltaLocale.effectiveCurrency,override);
  assertBulkPrice(override);
  assert.equal(input.value,'10');assert.equal(w.localStorage.getItem('ap-bulk-draft-v2'),before);
  assert.equal(w.AltaLocale.preference,'manual');
 }finally{await f.close();}
});

for(const country of ['CA','US'])test('automatic '+country+' cart display preserves the coupon and exact native quote without initiating payment',async()=>{
 const currency=country==='US'?'USD':'CAD',f=await fixture('/shop',{country,cart:[{id:'bpc-157',size:'10mg',qty:2}]});
 try{
  const {w,d,requests}=f,root=d.getElementById('ap-cart-content');
  w.eval(read('cart-reference.js'));await w.AltaCartNmi.offer(root);
  const couponInput=root.querySelector('[name="nlc_coupon"]');couponInput.value=coupon;root.querySelector('[data-nlc-apply]').click();
  for(let i=0;i<4;i++)await settle();
  assert.equal(requests.length,2);assert.equal(requests[1].coupon,coupon);
  const before=JSON.stringify(requests),savedCart=w.localStorage.getItem('pp-cart');
  await w.AltaLocale.setCurrency('auto');await settle();
  assert.equal(root.querySelector('[name="nlc_coupon"]'),couponInput);assert.equal(couponInput.value,coupon);
  const total=root.querySelector('.nlc-proceed [data-cart-quote-cents]');
  assert.equal(total.dataset.cartQuoteCurrency,currency);
  const unit=Math.round(w.AltaStore.product('bpc-157').variants.find(v=>v.size==='10mg').price*100);
  const subtotal=(currency==='CAD'?pricing.cadCents(unit):unit)*2,expected=subtotal-Math.round(subtotal*couponBps/10000);
  assert.equal(Number(total.dataset.cartQuoteCents),expected);
  assert.equal(total.textContent,new Intl.NumberFormat(currency==='CAD'?'en-CA':'en-US',{style:'currency',currency,currencyDisplay:'narrowSymbol'}).format(expected/100));
  assert.equal(total.querySelector('[data-usd-cents]'),null,'Native quote is never converted a second time');
  await w.AltaLocale.setCurrency('JPY');await settle();
  assert.equal(JSON.stringify(requests),before);assert.equal(w.localStorage.getItem('pp-cart'),savedCart);
  assert.equal(w.AltaLocale.effectiveCurrency,currency);
  assert.ok(requests.every(body=>body.country===country&&body.method_id===null&&!('currency' in body)&&!('display_currency' in body)));
  assert.equal(root.querySelector('.nlc-proceed').getAttribute('href'),'/checkout');
  assert.equal(root.querySelector('[data-nlc-coupon-status]').textContent,coupon+' applied.');
 }finally{await f.close();}
});

for(const country of ['CA','US'])test('homepage preserves the fixed CAD shipping threshold for an automatic '+country+' visit',async()=>{
 const currency=country==='US'?'USD':'CAD',f=await fixture('/',{country});
 try{
  const {w,d}=f,trust=d.querySelector('.nl-trust');
  const cadCents=checkoutConfig.free_shipping_threshold_cad_cents;
  const threshold=trust.querySelector('[data-cad-cents]');assert.ok(threshold);
  assert.equal(threshold.dataset.cadCents,String(cadCents));
  const expected=currency==='CAD'?'$'+cadCents/100:new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(Math.round(cadCents/pricing.reference.usdToCad)/100);
  assert.equal(threshold.textContent,expected);
  await w.AltaLocale.setCurrency('auto');await settle();
  assert.equal(threshold.textContent,expected);
  assert.doesNotMatch(trust.textContent,/≈|US shipping|CA\$|C\$/);
  const override=currency==='USD'?'CAD':'USD';
  await w.AltaLocale.setCurrency(override);await settle();
  assert.equal(w.AltaLocale.effectiveCurrency,override);
  assert.equal(threshold.textContent,override==='CAD'?'$149':'$104.65');
  assert.equal(trust.querySelector('[data-display-currency="code"]').textContent,override);
  assert.equal(threshold.dataset.cadCents,String(cadCents));
 }finally{await f.close();}
});
