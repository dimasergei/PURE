'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {JSDOM}=require('jsdom');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const source=read('locale.js');
const pricing=require('../display-pricing');
const displayFixture=require('./display-locale-fixture.cjs');
const supported=JSON.parse(read('config/display-currencies.json')).supported_currencies;
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
const defer=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
function country(overrides={}){return{version:'display-locale-v1',base:'USD',country:'CA',suggested_currency:'CAD',supported_currencies:supported,...overrides};}
function rates(overrides={}){
 const now=Date.now();
 return{version:'display-fx-v1',base:'USD',source:'European Central Bank',provider:'frankfurter-ecb-v2',status:'fresh',
  supported_currencies:supported,rates:{...Object.fromEntries(supported.map(code=>[code,1])),USD:1,CAD:1.4,EUR:.9,GBP:.8,AUD:1.5,JPY:150,KRW:1300},
  rate_date:new Date(now).toISOString().slice(0,10),fetched_at:new Date(now-1000).toISOString(),expires_at:new Date(now+3599000).toISOString(),...overrides};
}
const response=data=>({ok:true,status:200,json:async()=>data});
function generatedShells(){
 const files=new Map();
 const fakeFs={readFileSync:file=>files.get(String(file))??read(String(file)),writeFileSync:(file,value)=>files.set(String(file),String(value))};
 vm.runInNewContext(read('site-build.cjs'),{require:name=>name==='node:fs'?fakeFs:require('node:module').createRequire(require.resolve('../site-build.cjs'))(name),console:{log(){}}},{filename:'site-build.cjs',timeout:1000});
 return files;
}
const shells=generatedShells();
const defaultHTML='<!doctype html><html><head><title>Fixture product | PURE</title></head><body><main id="main"><h1>Fixture product</h1><input id="quantity" value="7"><div id="prices"></div><output id="checkout-usd">USD 119.99</output><output id="checkout-cad">CAD 168.42</output></main><label for="currency-select" data-currency-control-label>Display currency</label><select id="currency-select" data-currency-select><option value="auto">Automatic</option>'+supported.map(code=>'<option value="'+code+'">'+code+'</option>').join('')+'</select><p id="currency-display-status" data-currency-status role="status" aria-live="polite"></p><span id="currency-status" data-display-currency="note"></span></body></html>';
function page({html=defaultHTML,stored={},countryData=country(),rateData=rates(),fetcher,navigation=false,clock=false,published=true}={}){
 const dom=new JSDOM(html,{url:'https://pure.example/shop',runScripts:'outside-only',pretendToBeVisual:true});
 const w=dom.window,requests=[],timers=new Map();
 for(const[key,value]of Object.entries(stored))w.localStorage.setItem(key,value);
 let now=Date.now(),timerId=0;
 if(clock){
  const RealDate=w.Date;
  w.Date=class extends RealDate{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}};
  w.setTimeout=(callback,delay)=>{const id=++timerId;timers.set(id,{callback,delay});return id;};
  w.clearTimeout=id=>timers.delete(id);
 }
 w.fetch=async(url,options)=>{requests.push({url:String(url),options});if(fetcher)return fetcher(String(url),options);return response(String(url).endsWith('=country')?countryData:rateData);};
 w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
 Object.defineProperty(w.navigator,'geolocation',{get(){throw Error('Currency display must not ask for precise geolocation');}});
 const identities={html:w.document.documentElement,head:w.document.head,body:w.document.body,title:w.document.title,main:w.document.querySelector('main')};
 if(navigation)w.eval(read('storefront-navigation.js'));
 if(published)displayFixture.install(w);
 w.eval(source);
 return{dom,w,requests,identities,timers,advance:milliseconds=>{now+=milliseconds;}};
}
async function initialized(options){const env=page(options);await env.w.AltaLocale.ready;await tick();return env;}
function markup(env,cents=1999,options={}){
 const host=env.w.document.getElementById('prices');host.innerHTML=env.w.AltaLocale.price(cents,options)+env.w.AltaLocale.currencyCode()+env.w.AltaLocale.estimateNote();return host;
}
function assertDocumentIntact(env){
 for(const[name,element]of Object.entries(env.identities)){if(name==='title')assert.equal(env.w.document.title,element);else assert.strictEqual(name==='main'?env.w.document.querySelector('main'):env.w.document[name==='html'?'documentElement':name],element,name+' identity must survive display changes');}
 assert.ok(env.w.document.querySelector('h1'),'page content must survive the html display-currency attribute');
}

test('storefront and account shells publish an accessible USD/CAD currency selector without javascript-dependent navigation',()=>{
 for(const name of ['index.html','account.html']){
  const dom=new JSDOM(shells.get(name));
  try{
   const d=dom.window.document,select=d.querySelector('[data-currency-select]');
   assert.equal(select.getAttribute('aria-label'),'Display currency');
   assert.deepEqual([...select.options].map(option=>option.value),['auto','USD','CAD']);
   assert.ok(d.querySelector('a[href="/shop"]'));
   assert.equal(d.querySelector('[data-free-shipping-currency]').dataset.freeShippingCurrency,'CAD');
   const banner=d.querySelector('.pure-shipping-slide');
   assert.equal(banner.querySelector('.pure-offer-free').textContent,'USD $104.65+');
  }finally{dom.window.close();}
 }
});

test('new visitors start in USD and only explicit supported choices persist over lookup and reload',async t=>{
 for(const storedCurrency of ['', 'USD','CAD','EUR','GBP','JPY'])await t.test(storedCurrency||'new visit',async()=>{
  const pending=defer(),stored={'ap-currency':storedCurrency,'ap-currency-mode':'manual'};
  const env=page({stored,fetcher:url=>url.endsWith('=country')?pending.promise:response(rates())});
  try{
   const L=env.w.AltaLocale,host=markup(env),saved=['USD','CAD'].includes(storedCurrency);
   const initial=saved?storedCurrency:'USD';
   assert.equal(L.effectiveCurrency,initial);assert.equal(L.preference,saved?'manual':'auto');
   assert.equal(host.querySelector('.pure-price-value').textContent,pricing.formatUsdCents(1999,{currency:initial}));
   assert.equal(host.querySelector('[data-display-currency="code"]').textContent,initial);
   pending.resolve(response(country()));await L.ready;
   assert.equal(L.effectiveCurrency,saved?storedCurrency:'CAD');
   assert.equal(env.w.document.getElementById('currency-select').disabled,false);
   assert.equal(env.w.document.getElementById('currency-select').value,saved?storedCurrency:'auto');
   assertDocumentIntact(env);
  }finally{env.dom.window.close();}
 });
});

test('automatic currency follows Canadian hints and manual cross-tab choices outrank hints and shipping country',async t=>{
 for(const detected of ['CA','US','GB','AU',null])await t.test(String(detected),async()=>{
  const env=await initialized({stored:{'ap-shipping-country':'US','ap-currency':'GBP'},countryData:country({country:detected,suggested_currency:'USD'})});
  try{
   const expected=detected==='CA'?'CAD':'USD',L=env.w.AltaLocale;
   assert.equal(L.effectiveCurrency,expected);assert.equal(L.preference,'auto');
   assert.equal(L.formatMoney(100),pricing.formatUsdCents(10000,{currency:expected}));
   for(const code of ['USD','CAD']){await L.setCurrency(code);assert.equal(L.effectiveCurrency,code);assert.equal(L.preference,'manual');}
   for(const code of ['EUR','GBP','JPY']){await L.setCurrency(code);assert.equal(L.effectiveCurrency,'CAD');}
   env.w.localStorage.setItem('ap-currency','USD');
   env.w.dispatchEvent(new env.w.StorageEvent('storage',{key:'ap-currency'}));
   assert.equal(L.effectiveCurrency,'USD');assert.equal(L.preference,'manual');
   await L.setCurrency('auto');assert.equal(L.effectiveCurrency,expected);assert.equal(L.preference,'auto');
   assertDocumentIntact(env);
  }finally{env.dom.window.close();}
 });
});

test('trusted server country markup starts a US page in USD while a later verified response can correct it',async()=>{
 const pending=defer(),env=page({html:defaultHTML.replace('<html>','<html data-pure-display-country="US">'),fetcher:url=>url.endsWith('=country')?pending.promise:response(rates())});
 try{
  assert.equal(env.w.AltaLocale.effectiveCurrency,'USD');assert.equal(env.w.AltaLocale.formatMoney(100),'$100.00');
  pending.resolve(response(country()));await env.w.AltaLocale.ready;
  assert.equal(env.w.AltaLocale.effectiveCurrency,'CAD');assert.equal(env.w.AltaLocale.formatMoney(100),pricing.formatUsdCents(10000,{currency:'CAD'}));
 }finally{env.dom.window.close();}
});

test('a manual choice during a pending location request survives the late response',async()=>{
 const pending=defer(),env=page({fetcher:url=>url.endsWith('=country')?pending.promise:response(rates())});
 try{
  await env.w.AltaLocale.setCurrency('CAD');assert.equal(env.w.AltaLocale.effectiveCurrency,'CAD');
  pending.resolve(response(country({country:'US'})));await env.w.AltaLocale.ready;
  assert.equal(env.w.AltaLocale.effectiveCurrency,'CAD');assert.equal(env.requests.length,1);
 }finally{env.dom.window.close();}
});

test('published Canadian prices stay identical before and after different live rates',async()=>{
 const env=await initialized({rateData:rates({rates:{...rates().rates,CAD:1.9}})});
 try{
  const host=markup(env);assert.equal(env.w.AltaLocale.formatMoney(19.99),pricing.formatUsdCents(1999,{currency:'CAD'}));
  assert.equal(host.querySelector('.pure-price-value').textContent,pricing.formatUsdCents(1999,{currency:'CAD'}));
  assert.equal(env.w.document.getElementById('currency-display-status').textContent,'Prices in CAD.');
  assert.match(host.textContent,/CAD/);
 }finally{env.dom.window.close();}
});

test('location and rate outages keep a verified USD basis for new visits',async()=>{
 const env=await initialized({stored:{'ap-currency':'USD'},fetcher:async()=>{throw Error('offline');}});
 try{
  const host=markup(env);assert.equal(env.w.AltaLocale.country,null);assert.equal(env.w.AltaLocale.effectiveCurrency,'USD');
  assert.equal(host.querySelector('.pure-price-value').textContent,pricing.formatUsdCents(1999,{currency:'USD'}));
  assert.equal(host.querySelector('.pure-price').dataset.usdCents,'1999');
  assert.equal(host.querySelector('[data-display-currency=code]').textContent,'USD');
 }finally{env.dom.window.close();}
});

test('a missing reference and unavailable live rates show unavailable prices instead of fake CAD',async()=>{
 const env=await initialized({published:false,stored:{'ap-currency-mode':'manual','ap-currency':'CAD'},fetcher:async()=>{throw Error('offline');}});
 try{
  const host=markup(env);assert.equal(host.querySelector('.pure-price-value').textContent,'—');
  assert.equal(env.w.AltaLocale.convertUsdCents(1999),null);assert.doesNotMatch(host.textContent,/19\.99|USD/);
  assert.match(host.querySelector('.pure-price').getAttribute('aria-label'),/prices are temporarily unavailable/);
  assert.equal(env.w.AltaLocale.formatCadMoney(149,{trimWhole:true}),'$149');
 }finally{env.dom.window.close();}
});

test('live CAD conversion can recover an absent reference for an explicitly labelled Canadian estimate',async()=>{
 const env=await initialized({published:false});
 try{
  assert.equal(env.w.AltaLocale.formatMoney(19.99),'$27.99');
  assert.match(markup(env).textContent,/CAD/);
 }finally{env.dom.window.close();}
});

test('invalid or unavailable rates cannot replace published Canadian prices',async t=>{
 const now=Date.now();
 const cases={
  'wrong base':{base:'EUR'},'wrong version':{version:'display-fx-v0'},'wrong provider':{provider:'unknown'},'wrong source':{source:'unknown'},
  expired:{expires_at:new Date(now-1000).toISOString()},'future fetch':{fetched_at:new Date(now+120000).toISOString()},'old fetch':{fetched_at:new Date(now-86401000).toISOString()},
  'old observation':{rate_date:new Date(now-8*86400000).toISOString().slice(0,10)},'invalid observation':{rate_date:'2026-02-30'},'future observation':{rate_date:new Date(now+86400000).toISOString().slice(0,10)},
  'negative rate':{rates:{...rates().rates,CAD:-1}},'zero rate':{rates:{...rates().rates,CAD:0}},'non-finite rate':{rates:{...rates().rates,CAD:NaN}},'missing rate':{rates:{USD:1}},'incorrect USD':{rates:{...rates().rates,USD:2}},
  unavailable:{status:'unavailable',rates:{USD:1},rate_date:null,fetched_at:null,expires_at:null}
 };
 for(const[name,overrides]of Object.entries(cases))await t.test(name,async()=>{
  const env=await initialized({rateData:rates(overrides)});
  try{const host=markup(env);assert.equal(env.w.AltaLocale.effectiveCurrency,'CAD');assert.equal(host.querySelector('.pure-price-value').textContent,pricing.formatUsdCents(1999,{currency:'CAD'}));assert.equal(host.querySelector('[data-display-currency=code]').textContent,'CAD');assertDocumentIntact(env);}
  finally{env.dom.window.close();}
 });
});

test('dynamic prices keep their original amount basis while updating in place',async()=>{
 const env=await initialized();
 try{
  const {w}=env,host=markup(env),priceNode=host.querySelector('.pure-price');
  priceNode.dataset.usdCents='12345';await tick();assert.equal(priceNode.textContent,pricing.formatUsdCents(12345,{currency:'CAD'}));
  const dynamic=w.document.createElement('div');dynamic.innerHTML='<span data-usd-cents="10000">USD 100.00</span>';w.document.querySelector('main').append(dynamic);await tick();assert.equal(dynamic.textContent,pricing.formatUsdCents(10000,{currency:'CAD'}));
  assert.strictEqual(host.querySelector('.pure-price'),priceNode);assert.equal(host.querySelector('.pure-currency-code').textContent,'CAD');
  assert.equal(w.document.getElementById('checkout-usd').textContent,'USD 119.99');assert.equal(w.document.getElementById('checkout-cad').textContent,'CAD 168.42');
  assertDocumentIntact(env);
 }finally{env.dom.window.close();}
});

test('CAD thresholds, fractional unit prices and escaped price markup use the verified visit currency',async t=>{
 for(const detected of ['CA','US'])await t.test(detected,async()=>{
  const env=await initialized({countryData:country({country:detected})});
  try{
   const L=env.w.AltaLocale,host=env.w.document.getElementById('prices');
   host.innerHTML=L.priceFromCad(14900,{trimWhole:true})+L.price(1999,{divisor:5,className:'" onmouseover="bad'});
   assert.equal(host.querySelector('[data-cad-cents]').textContent,detected==='US'?'$104.65':'$149');
   assert.equal(host.querySelector('[data-price-divisor]').textContent,detected==='US'?'$4.00':'$5.69');
   assert.equal(host.querySelector('[onmouseover]'),null);assert.equal(L.price(1.5),'—');assert.equal(L.price(Infinity),'—');
   assert.equal(host.querySelector('[data-usd-cents]').dataset.usdCents,'1999');
   const per=host.querySelector('[data-price-divisor]');per.dataset.priceDivisor='10';await tick();assert.equal(per.textContent,detected==='US'?'$2.00':'$2.85');
  }finally{env.dom.window.close();}
 });
});

test('currency refresh preserves inputs, focus, saved cart and full document identity',async()=>{
 const env=await initialized();
 try{
  const {w}=env;markup(env);const input=w.document.getElementById('quantity');input.value='12';input.focus();w.localStorage.setItem('ap-cart','[{"id":"fixture","price":19.99,"qty":12}]');const saved=w.localStorage.getItem('ap-cart'),events=[];
  const unsubscribe=w.AltaLocale.onChange(event=>events.push(event));await w.AltaLocale.setCurrency('auto');w.AltaLocale.refreshPrices(w.document.documentElement);
  assert.strictEqual(w.document.getElementById('quantity'),input);assert.equal(input.value,'12');assert.strictEqual(w.document.activeElement,input);assert.equal(w.localStorage.getItem('ap-cart'),saved);assert.equal(events.at(-1).effectiveCurrency,'CAD');
  unsubscribe();const count=events.length;await w.AltaLocale.setCurrency('USD');assert.equal(events.length,count);assertDocumentIntact(env);
 }finally{env.dom.window.close();}
});

test('English, French, and Spanish language updates stay independent of currency',async()=>{
 const env=await initialized({html:defaultHTML.replace('</main>','<p data-i18n="researchCatalog"></p><input id="search" data-i18n-placeholder="searchPlaceholder"><button data-i18n-aria="openCart"></button><select id="language-select"><option value="en">English</option><option value="fr">Français</option><option value="es">Español</option></select></main>')});
 try{
  const {w}=env;const events=[];w.AltaLocale.onChange(event=>events.push(event));
  for(const language of ['en','fr','es']){
   w.AltaLocale.setLanguage(language);assert.equal(w.document.documentElement.lang,language);assert.equal(w.AltaLocale.currency,'CAD');assert.equal(events.at(-1).reason,'language');assert.equal(w.document.getElementById('language-select').value,language);
   for(const key of ['researchCatalog','cartEmpty','subtotal','placeRequest','ageVerificationTitle','ageGateCopy','spotlightDescription','policyDescription','faqHeading','faqCtaDescription'])assert.notEqual(w.AltaLocale.t(key),key);
   for(let i=1;i<=20;i++){const n=String(i).padStart(2,'0');for(const key of ['faqQ'+n,'faqA'+n])assert.notEqual(w.AltaLocale.t(key),key);}
  }
  assert.equal(w.localStorage.getItem('ap-language'),'es');assert.match(w.document.getElementById('search').placeholder,/Buscar/);assertDocumentIntact(env);
 }finally{env.dom.window.close();}
});

test('a Canadian offer keeps its signed server unit schedule if the helper is unavailable and the location hint disagrees',async()=>{
 const html=defaultHTML.replace('<html>','<html data-offer-currency="CAD" data-offer-cad-ppm="1423800" data-offer-rate-date="2026-12-09">');
 const env=await initialized({html,published:false,countryData:country({country:'US'}),stored:{'ap-currency-mode':'manual','ap-currency':'USD'}});
 try{
  assert.equal(env.w.AltaLocale.effectiveCurrency,'CAD');
  assert.equal(env.w.AltaLocale.convertUsdCents(3436),4892);
  assert.equal(env.w.AltaLocale.formatMoney(34.36),'$48.92');
  assert.ok(env.requests.every(request=>!request.url.endsWith('=rates')));
  assert.equal(env.w.localStorage.getItem('ap-currency'),'USD','direct offer URLs preserve the general catalog preference');
 }finally{env.dom.window.close();}
});
