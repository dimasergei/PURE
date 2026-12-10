'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {JSDOM,VirtualConsole}=require('jsdom');
const views=require('../reference-ui-functions.cjs');
const catalog=require('../lib/catalog.json');
const display=require('../display-pricing.js');
const {priceLines,itemsFromCatalog}=require('../lib/manual-commerce.js');
const {bulkDiscountCents}=require('../quantity-pricing.js');
const read=file=>fs.readFileSync(file,'utf8');
const settle=()=>new Promise(resolve=>setTimeout(resolve,0));
const regional=(cents,currency)=>new Intl.NumberFormat(currency==='CAD'?'en-CA':'en-US',{style:'currency',currency,currencyDisplay:'narrowSymbol'}).format(cents/100);
function injected(file,scope,anchor){return read(file).replace(anchor,Object.entries(views[scope]).map(([name,fn])=>'\n '+name+' = '+fn.toString()+';\n').join('')+anchor);}
function expected(items,currency){
 const priced=priceLines(itemsFromCatalog(items,catalog,{bulk:true}),'member',currency,currency==='CAD'?1423800:1000000);
 const counts=new Map();for(const item of items)counts.set(item.id,(counts.get(item.id)||0)+item.qty);
 const discount=priced.lines.reduce((sum,line)=>sum+bulkDiscountCents(line.gross_cents,counts.get(line.id)),0);
 return {gross:priced.subtotal_cents,discount,net:priced.subtotal_cents-discount};
}
async function fixture(route,{country='CA',delayed=false}={}){
 const errors=[],requests=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
 const dom=new JSDOM(read('storefront-v2.html'),{url:'https://getpurelabs.com'+route,runScripts:'outside-only',virtualConsole:vc}),w=dom.window,d=w.document;
 w.localStorage.setItem('ap-age-verified','true');w.localStorage.setItem('pp-cart',JSON.stringify([{id:'bpc-157',size:'5mg',qty:2}]));
 w.matchMedia=()=>({matches:false});w.HTMLElement.prototype.scrollIntoView=()=>{};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
 let release;const countryWait=new Promise(resolve=>{release=resolve;});if(!delayed)release();
 w.fetch=async(url,options={})=>{requests.push([String(url),options.method||'GET']);if(String(url).includes('display_locale=country')){await countryWait;return {ok:true,json:async()=>({version:'display-locale-v1',base:'USD',country,suggested_currency:country==='US'?'USD':'CAD',supported_currencies:['CAD','USD']})};}return {ok:true,json:async()=>[]};};
 const scripts=['display-pricing.js','locale.js','products.js','product-images.js','quantity-pricing.js'].map(read);
 scripts.push(injected('storefront-v2.js','store',' window.AltaStore='));
 if(new URL(route,'https://getpurelabs.com').pathname==='/volume-pricing')scripts.push(injected('workspace-v2.js','workspace',' window.AltaWorkspace='));
 w.eval(scripts.join('\n'));for(let i=0;i<3;i++)await settle();
 return {w,d,release,requests,async close(){dom.window.close();assert.deepEqual(errors,[]);}};
}
function quantity(f,id,qty,size){
 const card=f.d.querySelector('[data-bulk-product="'+id+'"]');
 if(size)card.querySelector('[data-action="bulk-size"][data-size="'+size+'"]').click();
 const input=f.d.querySelector('[data-bulk-id="'+id+'"]');input.value=String(qty);input.dispatchEvent(new f.w.Event('input',{bubbles:true}));return input;
}
function summary(f,currency,items){
 const result=expected(items,currency);
 assert.equal(f.d.querySelector('.nl-bulk-estimate-total strong').textContent,regional(result.gross,currency));
 assert.equal(f.d.querySelector('.nl-bulk-net strong').textContent,regional(result.net,currency));
 assert.equal(f.d.querySelector('.nl-bulk-tier-savings strong').textContent,'−'+regional(result.discount,currency));
 assert.equal(f.d.querySelector('[data-action="bulk-checkout"]').textContent,'Checkout · '+regional(result.net,currency));
 return result;
}
for(const country of ['CA','US'])test('bulk builder '+country+' totals equal native checkout for ten, fifty and mixed strengths',async()=>{
 const f=await fixture('/volume-pricing',{country}),currency=country==='US'?'USD':'CAD';
 try{
  const cart=f.w.localStorage.getItem('pp-cart');
  quantity(f,'tirzepatide',10,'10mg');
  assert.equal(summary(f,currency,[{id:'tirzepatide',size:'10mg',qty:10}]).net,currency==='CAD'?35960:25255);
  quantity(f,'tirzepatide',50,'10mg');summary(f,currency,[{id:'tirzepatide',size:'10mg',qty:50}]);
  quantity(f,'tirzepatide',5,'10mg');quantity(f,'tirzepatide',5,'20mg');
  summary(f,currency,[{id:'tirzepatide',size:'10mg',qty:5},{id:'tirzepatide',size:'20mg',qty:5}]);
  quantity(f,'ghk-cu',10,'50mg');
  summary(f,currency,[{id:'tirzepatide',size:'10mg',qty:5},{id:'tirzepatide',size:'20mg',qty:5},{id:'ghk-cu',size:'50mg',qty:10}]);
  assert.equal(f.w.localStorage.getItem('pp-cart'),cart);assert.ok(f.requests.every(([,method])=>method==='GET'));
 }finally{await f.close();}
});
test('late Canadian location refresh updates initial USD bulk totals without changing inputs, search or saved selections',async()=>{
 const f=await fixture('/volume-pricing',{country:'CA',delayed:true});
 try{
  const input=quantity(f,'tirzepatide',10,'10mg'),search=f.d.getElementById('ap-bulk-query');search.value='Tirzepatide';search.dispatchEvent(new f.w.Event('input',{bubbles:true}));
  const visibleInput=f.d.querySelector('[data-bulk-id="tirzepatide"]'),draft=f.w.localStorage.getItem('ap-bulk-draft-v2'),cart=f.w.localStorage.getItem('pp-cart');
  summary(f,'USD',[{id:'tirzepatide',size:'10mg',qty:10}]);
  f.release();for(let i=0;i<4;i++)await settle();
  summary(f,'CAD',[{id:'tirzepatide',size:'10mg',qty:10}]);
  assert.equal(f.d.getElementById('ap-bulk-query'),search);assert.equal(search.value,'Tirzepatide');
  assert.equal(f.d.querySelector('[data-bulk-id="tirzepatide"]'),visibleInput);assert.equal(visibleInput.value,'10');
  assert.equal(f.w.localStorage.getItem('ap-bulk-draft-v2'),draft);assert.equal(f.w.localStorage.getItem('pp-cart'),cart);
 }finally{await f.close();}
});
for(const country of ['CA','US'])test('homepage '+country+' bulk estimate uses checkout unit rounding and retains selections',async()=>{
 const f=await fixture('/',{country,delayed:true});
 try{
  const compound=f.d.querySelector('[data-home-bulk-compound]'),strength=f.d.querySelector('[data-home-bulk-size]');
  compound.value='retatrutide';compound.dispatchEvent(new f.w.Event('change',{bubbles:true}));strength.value='10mg';strength.dispatchEvent(new f.w.Event('change',{bubbles:true}));
  const tier=f.d.querySelector('[data-home-bulk-tier][value="10"]');tier.checked=true;tier.dispatchEvent(new f.w.Event('change',{bubbles:true}));
  const item=[{id:'retatrutide',size:'10mg',qty:10}],cad=expected(item,'CAD');
  assert.equal(cad.gross,112410);assert.equal(cad.net,56205);
  assert.equal(f.d.querySelector('[data-home-bulk-estimate] del').textContent,regional(expected(item,'USD').gross,'USD'));
  f.release();for(let i=0;i<4;i++)await settle();
  const currency=country==='US'?'USD':'CAD',quote=expected(item,currency);
  assert.equal(f.d.querySelector('[data-home-bulk-estimate] del').textContent,regional(quote.gross,currency));
  assert.equal(f.d.querySelector('[data-home-bulk-estimate] strong').textContent,regional(quote.net,currency));
  assert.equal(f.d.querySelector('[data-home-bulk-compound]'),compound);assert.equal(f.d.querySelector('[data-home-bulk-size]'),strength);
  assert.equal(compound.value,'retatrutide');assert.equal(strength.value,'10mg');assert.equal(tier.checked,true);
 }finally{await f.close();}
});

test('Volume Pricing restores a draft on browser back and preselects a linked product and strength',async()=>{
 const f=await fixture('/volume-pricing?product=bpc-157&size=10mg');
 try{
  const {w,d}=f, item={id:'bpc-157',size:'10mg',qty:10};
  assert.equal(d.querySelector('#ap-bulk-query').value,'BPC-157');
  assert.equal(d.querySelector('[data-action="bulk-size"][aria-pressed="true"]').dataset.size,item.size);
  quantity(f,item.id,9,item.size);
  assert.equal(d.querySelector('[data-action="bulk-checkout"]').disabled,true);
  quantity(f,item.id,10,item.size);
  assert.equal(d.querySelector('[data-action="bulk-checkout"]').disabled,false);
  const back=()=>w.dispatchEvent(new w.PageTransitionEvent('pageshow',{persisted:true}));
  d.querySelector('[data-action="bulk-checkout"]').disabled=true;
  back();
  assert.equal(d.querySelector('[data-action="bulk-checkout"]').disabled,false);
  assert.equal(d.querySelector('[data-bulk-id="bpc-157"]').value,'10');
  w.localStorage.removeItem('ap-bulk-draft-v2');
  back();
  assert.equal(d.querySelector('[data-bulk-id="bpc-157"]').value,'0');
  assert.equal(d.querySelector('[data-action="bulk-checkout"]').disabled,true);
 }finally{await f.close();}
});
