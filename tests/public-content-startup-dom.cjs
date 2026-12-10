'use strict';
// Exercise the final HTML and every published local script in parser/defer order.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {JSDOM,ResourceLoader,VirtualConsole}=require('jsdom');
const reports=require('../data/supplier-coas.json');
const output=path.resolve(process.env.PURE_PUBLIC_BUILD_DIR||'public-build');
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
const response=data=>({ok:true,status:200,json:async()=>data});
async function until(predicate,label){const deadline=Date.now()+5000;while(!predicate()){if(Date.now()>deadline)throw Error('Timed out: '+label);await tick();}}
function setup(route,country='US'){
 const errors=[],scripts=[],calls=[];let releaseCountry;
 const countryWait=new Promise(resolve=>{releaseCountry=resolve;});
 const vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
 class PublishedResources extends ResourceLoader{
  fetch(value){
   const url=new URL(value);
   if(url.hostname==='cdn.jsdelivr.net'&&url.pathname.includes('supabase'))return Promise.resolve(Buffer.from('window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}})}})};'));
   if(url.origin!=='https://getpurelabs.com')throw Error('Unexpected external resource: '+url.origin+url.pathname);
   if(!url.pathname.endsWith('.js'))return Promise.resolve(Buffer.from(''));
   scripts.push(url.pathname);return Promise.resolve(fs.readFileSync(path.join(output,url.pathname.slice(1))));
  }
 }
 const base=route.split(/[?#]/)[0];
 const dom=new JSDOM(fs.readFileSync(path.join(output,base.slice(1)+'.html'),'utf8'),{
  url:'https://getpurelabs.com'+route,runScripts:'dangerously',resources:new PublishedResources(),virtualConsole:vc,pretendToBeVisual:true,
  beforeParse(w){
   Object.defineProperty(w.navigator,'doNotTrack',{value:'1'});
   w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
   w.HTMLElement.prototype.scrollIntoView=function(){};
   w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
   w.localStorage.setItem('pp-cart',JSON.stringify([{id:'bpc-157',size:'5mg',qty:2}]));
   w.fetch=async(value,options={})=>{
    const url=new URL(value,w.location.href);calls.push({url:url.pathname+url.search,method:options.method||'GET'});
    if(url.searchParams.get('display_locale')==='country'){await countryWait;return response({version:'display-locale-v1',base:'USD',country,suggested_currency:country==='US'?'USD':'CAD',supported_currencies:['CAD','USD']});}
    if(url.searchParams.get('display_locale')==='rates')return response({});
    if(url.pathname==='/data/supplier-coas.json')return response(reports);
    if(url.pathname==='/data/verified-coas.json')return response([]);
    if(url.pathname==='/api/customer-config'&&url.searchParams.get('checkout')==='public')return response({methods:[],capabilities:{}});
    if(url.pathname==='/api/customer-config'&&!url.search)return response({supabaseUrl:'https://fixture.invalid',anonKey:'fixture-public-key'});
    if(url.pathname==='/api/customer-config'&&url.searchParams.get('repeat_orders')==='status')return response({available:false});
    throw Error('Unexpected request: '+url.pathname+url.search);
   };
  }
 });
 return {dom,w:dom.window,d:dom.window.document,errors,scripts,calls,releaseCountry};
}
function healthy(f){
 assert.deepEqual(f.errors,[]);
 for(const script of ['storefront-v2.js','workspace-v2.js','supplier-coas.js','reference-ui.js','conversion-ui.js','research-builder-client.js','research-checkout-client.js','program-pages.js'])assert.ok(f.scripts.includes('/'+script),script+' executed from the published page');
 assert.ok(f.calls.every(call=>call.method==='GET'),'hydration does not place an order or initiate a payment');
}
for(const [country,currency,tenUnitTotal,fiftyUnitTotal] of [
 ['US','USD','$252.55','$1,010.20'],
 ['CA','CAD','$359.60','$1,438.40']
]){
 test('published bulk page retains its price table and draft when the '+country+' market resolves',async()=>{
  const f=setup('/bulk-orders',country);
  try{
   await until(()=>f.d.readyState==='complete','all published scripts');
   const reference=f.d.querySelector('[data-workspace-reference]'),examples=f.d.getElementById('pure-bulk-price-examples');
   assert.ok(reference,'static bulk terms survive the storefront startup before the workspace loads');
   assert.ok(examples,'actual public comparison table survives hydration');assert.ok(reference.contains(examples));
   assert.ok(f.d.querySelector('.nl-bulk-hero'));assert.equal(f.d.querySelectorAll('#pure-bulk-price-examples').length,1);
   const price=(quantity=10)=>examples.querySelector('[data-bulk-example="tirzepatide:10mg"] [data-example-qty="'+quantity+'"] [data-example-total]').textContent;
   assert.equal(price(),'$252.55','the public table starts in USD while the destination is unresolved');
   const search=f.d.getElementById('ap-bulk-query');search.value='Tirzepatide';search.dispatchEvent(new f.w.Event('input',{bubbles:true}));
   const input=f.d.querySelector('[data-bulk-id="tirzepatide"]');input.value='10';input.dispatchEvent(new f.w.Event('input',{bubbles:true}));
   const draft=f.w.localStorage.getItem('ap-bulk-draft-v2'),cart=f.w.localStorage.getItem('pp-cart');
   f.releaseCountry();await f.w.AltaLocale.countryReady;await tick();
   assert.equal(f.w.AltaLocale.country,country);assert.equal(f.w.AltaLocale.effectiveCurrency,currency);
   assert.equal(f.d.querySelector('[data-workspace-reference]'),reference);assert.equal(f.d.getElementById('pure-bulk-price-examples'),examples);
   assert.equal(price(),tenUnitTotal);assert.equal(f.d.querySelector('.nl-bulk-net strong').textContent,tenUnitTotal);
   assert.equal(f.d.getElementById('ap-bulk-query'),search);assert.equal(search.value,'Tirzepatide');assert.equal(f.d.querySelector('[data-bulk-id="tirzepatide"]'),input);assert.equal(input.value,'10');
   assert.equal(f.w.localStorage.getItem('ap-bulk-draft-v2'),draft);assert.equal(f.w.localStorage.getItem('pp-cart'),cart);
   f.w.AltaStore.render();await tick();
   assert.equal(f.d.getElementById('pure-bulk-price-examples'),examples,'a later shared render preserves the same table node');
   assert.equal(f.d.querySelectorAll('#pure-bulk-price-examples').length,1);assert.equal(price(),tenUnitTotal);
   const quantity=f.d.querySelector('[data-bulk-id="tirzepatide"]');quantity.value='50';quantity.dispatchEvent(new f.w.Event('input',{bubbles:true}));
   assert.equal(price(50),fiftyUnitTotal);assert.equal(f.d.querySelector('.nl-bulk-net strong').textContent,fiftyUnitTotal);
   healthy(f);
  }finally{f.dom.window.close();}
 });
}
test('published COA page retains its initial report records through the full script sequence',async()=>{
 const f=setup('/coas','CA');
 try{
  await until(()=>f.d.readyState==='complete','all published scripts');
  const reference=f.d.querySelector('[data-coa-static]'),container=f.d.getElementById('ap-supplier-references');
  assert.ok(reference);assert.equal(container.querySelectorAll('[data-coa-report-id]').length,reports.reports.length,'published report buttons are retained, not replaced by a new placeholder');
  assert.equal(container.dataset.staticCoaCount,String(reports.reports.length));
  f.releaseCountry();await until(()=>f.w.AltaLocale.country==='CA','Canadian location');await tick();
  assert.equal(f.d.querySelector('[data-coa-static]'),reference);assert.equal(f.d.getElementById('ap-supplier-references'),container);
  healthy(f);
 }finally{f.dom.window.close();}
});
