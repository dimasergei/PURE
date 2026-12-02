'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {JSDOM}=require('jsdom');
const config=require('../config/trybe.json'),{buildTrybe}=require('../trybe-build.cjs');
const source=fs.readFileSync(path.join(__dirname,'../trybe-attribution.js'),'utf8');
const plain=value=>JSON.parse(JSON.stringify(value));
const product={id:'fixture',name:'Fixture product',variants:[{size:'small',price:35},{size:'large',price:55}]};
function browser(url='https://getpurelabs.com/product/fixture?size=large',{optOut=false,ready=true}={}){
 const dom=new JSDOM('<head><script id="pure-trybe"></script></head><body></body>',{url,runScripts:'outside-only'}),w=dom.window,events=[];
 const owner=w.document.getElementById('pure-trybe');
 Object.assign(owner.dataset,config);Object.defineProperty(w.document,'currentScript',{value:owner});
 if(optOut)Object.defineProperty(w.navigator,'globalPrivacyControl',{value:true});
 w.AltaStore={product:id=>id===product.id?product:null,selections:{}};
 const sdk={productViewed:data=>events.push(['view',plain(data)]),addToCart:data=>events.push(['add',plain(data)]),checkout:()=>assert.fail('Browser must never confirm payment')};
 if(ready)w.trybe=sdk;
 w.eval(source);
 return{dom,w,events,sdk,close:()=>dom.window.close()};
}
test('public product views load async manual pixel with exact variant, then send only real cart events',()=>{
 const f=browser();
 try{
  const{w,events}=f,script=w.document.getElementById('pure-trybe-sdk');
  assert.equal(script.src,'https://track.getpurelabs.com/pixel.js');assert.equal(script.async,true);
  assert.equal(script.dataset.autoTracking,'false');assert.equal(script.dataset.storeId,config.storeId);
  assert.deepEqual(plain(w._trybe),config);
  assert.deepEqual(events,[['view',{productId:'fixture',productName:'Fixture product',price:55,currency:'USD'}]]);
  w.dispatchEvent(new w.CustomEvent('pure:storefront-view'));assert.equal(events.length,1);
  w.AltaStore.selections.fixture='small';w.dispatchEvent(new w.CustomEvent('pure:storefront-view'));
  assert.equal(events[1][1].price,35);
  w.dispatchEvent(new w.CustomEvent('pure:cart-added',{detail:[{id:'fixture',name:'Fixture product',price:35,qty:2,email:'private@example.test'}]}));
  assert.deepEqual(events[2],['add',{productId:'fixture',productName:'Fixture product',price:35,currency:'USD',quantity:2}]);
  w.dispatchEvent(new w.CustomEvent('pure:cart-added',{detail:[{id:'fixture',name:'Fixture product',price:35,qty:0}]}));
  assert.equal(events.length,3);
  w.history.pushState({},'','/account/purchases');
  w.dispatchEvent(new w.CustomEvent('pure:cart-added',{detail:[{id:'fixture',name:'Fixture product',price:35,qty:1}]}));
  assert.equal(events.length,3);
 }finally{f.close();}
});
test('SDK delay preserves queued view and cart data; SDK errors do not break the storefront',()=>{
 const f=browser(undefined,{ready:false});
 try{
  const{w}=f;w.dispatchEvent(new w.CustomEvent('pure:cart-added',{detail:[{id:'fixture',name:'Fixture product',price:55,qty:1}]}));
  assert.equal(f.events.length,0);w.trybe=f.sdk;
  w.document.getElementById('pure-trybe-sdk').dispatchEvent(new w.Event('load'));
  assert.deepEqual(f.events.map(event=>event[0]),['view','add']);
  w.trybe.addToCart=()=>{throw Error('SDK unavailable');};
  assert.doesNotThrow(()=>w.dispatchEvent(new w.CustomEvent('pure:cart-added',{detail:[{id:'fixture',name:'Fixture product',price:55,qty:1}]})));
 }finally{f.close();}
});
test('private, payment, admin, preview, and privacy-opt-out pages never load the pixel',()=>{
 for(const[url,optOut]of[['https://getpurelabs.com/account/partner',false],['https://getpurelabs.com/pay.html',false],['https://getpurelabs.com/admin-orders.html',false],['https://preview.example/product/fixture',false],['https://getpurelabs.com/shop',true]]){
  const f=browser(url,{optOut});try{assert.equal(f.w.document.getElementById('pure-trybe-sdk'),null,url);assert.equal(f.w._trybe,undefined);assert.equal(f.events.length,0);}finally{f.close();}
 }
});
test('real cart mutations emit canonical successful additions, never rejected or restored carts',async()=>{
 const f=browser();
 try{
  const{w}=f;w.fetch=async()=>({ok:true,json:async()=>[]});
  w.localStorage.setItem('pp-cart',JSON.stringify([{id:'fixture',size:'large',qty:1}]));
  w.eval('const CATALOG='+JSON.stringify([product])+';\n'+fs.readFileSync(path.join(__dirname,'../storefront-v2.js'),'utf8'));
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(f.events.filter(event=>event[0]==='add').length,0);
  w.AltaStore.addItems([{id:'fixture',size:'large',qty:2,price:0}]);
  assert.equal(w.AltaStore.cart[0].qty,3);
  assert.deepEqual(f.events.at(-1),['add',{productId:'fixture',productName:'Fixture product',price:55,currency:'USD',quantity:2}]);
  const count=f.events.length;
  assert.throws(()=>w.AltaStore.addItems([{id:'fixture',size:'missing',qty:1}]));
  assert.throws(()=>w.AltaStore.addItems([{id:'fixture',size:'large',qty:100}]));
  assert.equal(f.events.length,count);
  const control=w.document.createElement('button');
  Object.assign(control.dataset,{action:'cart-quantity',key:'fixture:large',step:'1'});w.document.body.appendChild(control);
  control.click();assert.equal(w.AltaStore.cart[0].qty,4);assert.equal(f.events.at(-1)[1].quantity,1);
  const increased=f.events.length;control.dataset.step='-1';control.click();assert.equal(w.AltaStore.cart[0].qty,3);assert.equal(f.events.length,increased);
  w.AltaStore.addItems([{id:'fixture',size:'large',qty:97}]);
  const capped=f.events.length;control.dataset.step='1';control.click();assert.equal(w.AltaStore.cart[0].qty,100);assert.equal(f.events.length,capped);
 }finally{f.close();}
});
test('build opt-in injects public HTML once, excludes private pages, and removes disabled tracking',()=>{
 const out=fs.mkdtempSync(path.join(os.tmpdir(),'pure-trybe-build-'));
 const publicFiles=['index.html','shop.html','cart.html','product/fixture.html'],privateFiles=['account.html','pay.html','admin-orders.html'];
 try{
  fs.mkdirSync(path.join(out,'product'));
  for(const file of[...publicFiles,...privateFiles])fs.writeFileSync(path.join(out,file),'<html><head></head><body></body></html>');
  const enabled={TRYBE_PIXEL_ENABLED:'true',VERCEL_ENV:'production'};
  buildTrybe(out,enabled);buildTrybe(out,enabled);
  for(const file of publicFiles)assert.equal(fs.readFileSync(path.join(out,file),'utf8').match(/id="pure-trybe"/g)?.length,1,file);
  for(const file of privateFiles)assert.doesNotMatch(fs.readFileSync(path.join(out,file),'utf8'),/trybe/i,file);
  assert.equal(fs.readFileSync(path.join(out,'trybe-attribution.js'),'utf8'),source);
  buildTrybe(out,{...enabled,VERCEL_ENV:'preview'});
  for(const file of publicFiles)assert.doesNotMatch(fs.readFileSync(path.join(out,file),'utf8'),/trybe/i,file);
  assert.equal(fs.existsSync(path.join(out,'trybe-attribution.js')),false);
 }finally{fs.rmSync(out,{recursive:true,force:true});}
});
