'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {JSDOM}=require('jsdom');
const manual=require('../lib/manual-commerce'),checkout=require('../lib/direct-checkout');
const review=require('../config/canadian-regular-pricing.json');
const baseline=require('./fixtures/catalog-price-baseline-20261208.json');
const config=require('../config/checkout.json');
const source=fs.readFileSync(require.resolve('../products.js'),'utf8');
const context={};vm.runInNewContext(source+';globalThis.catalog=CATALOG;',context);
const catalog=JSON.parse(JSON.stringify(context.catalog));
const variant=(id,size)=>catalog.find(p=>p.id===id)?.variants.find(v=>v.size===size);
const cents=n=>Math.round(n*100);
const uid='b0000000-0000-4000-8000-000000000001',mid='b0000000-0000-4000-8000-000000000002';
const user={id:uid,email:'pricing-fixture@example.test'};
const method={id:mid,active:true,kind:'hosted_link',native_provider:'rampex',rampex_provider:'hosted',version:1,currency:'USD',sale_scope:'goods'};
const body={id:'b0000000-0000-4000-8000-000000000003',kind:'goods',method_id:mid,checkout_version:config.version,consent:true,research_use:true,
 name:'Pricing Fixture',address:{line1:'100 Example Street',city:'Example City',region:'NY',postal_code:'10001',country:'US'},
 delivery:{shipping:'standard',extras:[]},items:[{id:'bpc-157',size:'10mg',qty:10,price:.01,bulk_price:.01}]};

test('all 84 bulk list prices match the complete pre-review Git catalogue snapshot',()=>{
 assert.match(baseline.git_commit,/^[0-9a-f]{40}$/);
 assert.equal(baseline.variants.length,84);
 assert.equal(catalog.reduce((n,p)=>n+p.variants.length,0),baseline.variants.length);
 for(const old of baseline.variants){
  const v=variant(old.id,old.size);assert.ok(v,old.id+':'+old.size);
  assert.equal(cents(v.bulk_price??v.price),old.usd_cents,old.id+':'+old.size);
  const normalized=manual.itemsFromCatalog([{id:old.id,size:old.size,qty:1,bulk_price:.01}],catalog,{bulk:true});
  assert.equal(normalized[0].unit_price_usd_cents,old.usd_cents,old.id+':'+old.size+' server bulk normalization');
 }
});

test('the 31 reviewed regular prices meet CAD targets within one cent and other variants keep their prices',()=>{
 assert.equal(review.reference_fx.rate_cad_per_usd,1.4262);
 assert.equal(review.canonical_currency,'USD');assert.equal(review.changes.length,31);
 const changed=new Set();
 for(const row of review.changes){
  const v=variant(row.id,row.size),key=row.id+':'+row.size;assert.ok(v,key);
  assert.equal(cents(v.price),row.regular_usd_cents,key);
  assert.ok(Math.abs(Math.round(cents(v.price)*1.4262)-row.target_cad_cents)<=1,key+' reference CAD cents');
  assert.equal(cents(v.bulk_price),row.bulk_list_usd_cents,key+' preserved bulk');
  changed.add(key);
 }
 for(const old of baseline.variants)if(!changed.has(old.id+':'+old.size))assert.equal(cents(variant(old.id,old.size).price),old.usd_cents);
 for(const key of ['retatrutide:15mg','semaglutide:20mg','semaglutide:30mg','ipamorelin:5mg','semax:5mg'])
  assert.equal(review.changes.find(row=>row.id+':'+row.size===key).basis,'catalogue_ladder_decision',key);
});

test('new regular and direct bulk requests normalize to the correct independent USD prices',async()=>{
 const regular=await checkout.normalize({},user,body,catalog);
 const bulk=await checkout.normalize({},user,{...body,bulk_order:true},catalog);
 assert.equal(regular.request.items[0].unit_price_usd_cents,3436);
 assert.equal(bulk.request.items[0].unit_price_usd_cents,6795);
 const retailQuote=checkout.price(regular,method,null,{points:0,credit_cents:0});
 const bulkQuote=checkout.price(bulk,method,null,{points:0,credit_cents:0});
 assert.equal(retailQuote.currency,'USD');assert.equal(retailQuote.subtotal_cents,34360);
 assert.equal(retailQuote.discount_cents,0);
 assert.equal(bulkQuote.currency,'USD');assert.equal(bulkQuote.subtotal_cents,67950);
 assert.equal(bulkQuote.discount_cents,33975);assert.equal(bulkQuote.pricing.lines[0].discount_bps,5000);
 let saved;
 await manual.requestInvoice({rpc:async(name,args)=>{saved=args.p_data;return{data:{}};}},user,{...body,bulk_order:true,terms_version:require('../config/launch-commercial-terms.json').version},catalog);
 assert.equal(saved.request.items[0].unit_price_usd_cents,3436,'legacy/manual requests cannot opt into direct bulk price using a client flag');
});

test('the actual cart-preview route agrees with regular and bulk checkout unit prices',async()=>{
 const shipping=require('./cad-shipping-fixture.cjs');
 const db={from(table){
  const data=table==='commerce_delivery_options'?require('../config/delivery-options.json'):[];
  const query={select(){return query;},eq(){return query;},in(){return query;},is(){return query;},lte(){return query;},gt(){return query;},order(){return query;},limit(){return query;},maybeSingle(){return query;},then(resolve,reject){return Promise.resolve({data}).then(resolve,reject);}};
  return query;
 },rpc(){throw Error('A cart preview must not write an order.');}};
 for(const [bulk,unit,gross,discount]of [[false,3436,34360,0],[true,6795,67950,33975]]){
  const res={status(code){this.code=code;return this;},json(body){this.body=body;return this;}};
  await checkout.cartPreview({headers:{},body:{items:body.items,country:'US',bulk_order:bulk,delivery:body.delivery}},res,db,{},
   {catalog,shippingFx:shipping.resolver,now:Date.parse('2026-11-26T23:59:59.999Z')});
  assert.equal(res.code,200);assert.equal(res.body.currency,'USD');
  assert.equal(res.body.pricing.lines[0].unit_price_cents,unit);
  assert.equal(res.body.subtotal_cents,gross);assert.equal(res.body.discount_cents,discount);
 }
});

test('bulk still requires ten units per compound and reaches the unchanged fifty-unit tier',async()=>{
 for(const items of [[{id:'bpc-157',size:'10mg',qty:9}],[{id:'bpc-157',size:'10mg',qty:6},{id:'tb-500',size:'10mg',qty:4}]]){
  const r=await checkout.normalize({},user,{...body,bulk_order:true,items},catalog);
  assert.throws(()=>checkout.price(r,method,null,{points:0,credit_cents:0}),/10 units of each compound/);
 }
 for(const [items,rate]of [
  [[{id:'bpc-157',size:'5mg',qty:4},{id:'bpc-157',size:'10mg',qty:6}],5000],
  [[{id:'bpc-157',size:'5mg',qty:20},{id:'bpc-157',size:'10mg',qty:30}],6000]
 ]){
  const r=await checkout.normalize({},user,{...body,bulk_order:true,items},catalog);
  const q=checkout.price(r,method,null,{points:0,credit_cents:0});
  assert.deepEqual(q.pricing.lines.map(l=>l.discount_bps),[rate,rate]);
  assert.deepEqual(q.pricing.lines.map(l=>l.unit_price_cents),[2995,6795]);
 }
});

test('historical invoice pricing uses recorded unit prices instead of a changed current catalogue',()=>{
 const old={id:'bpc-157',name:'BPC-157',size:'10mg',qty:2,unit_price_usd_cents:6795};
 const snapshot=structuredClone(old),priced=manual.priceLines([old]);
 assert.equal(priced.subtotal_cents,13590);assert.deepEqual(old,snapshot);
 assert.notEqual(priced.lines[0].unit_price_cents,cents(variant('bpc-157','10mg').price));
});

test('the live storefront exports converted CAD retail and bulk prices without changing their USD sources',()=>{
 const store=fs.readFileSync(require.resolve('../storefront-v2.js'),'utf8');
 const start=store.indexOf(' function normalizeLines('),end=store.indexOf('\n let cart=',start);
 const csvStart=store.indexOf(' function exportLines('),csvEnd=store.indexOf('\n function eligibleSizes(',csvStart);
 assert.ok(start>=0&&end>start&&csvStart>=0&&csvEnd>csvStart);
 const dom=new JSDOM('<body></body>',{url:'https://getpurelabs.com/bulk-orders',runScripts:'outside-only'});
 try{
  const w=dom.window;w.eval(source+';globalThis.fixtureCatalog=CATALOG;');
  w.eval(fs.readFileSync(require.resolve('../display-pricing.js'),'utf8'));
  w.eval('const product=id=>fixtureCatalog.find(p=>p.id===id);'+store.slice(start,end)+store.slice(csvStart,csvEnd)+';globalThis.fixtureNormalize=normalizeLines;globalThis.fixtureExport=exportLines;');
  const selected=[{id:'bpc-157',size:'10mg',qty:10,price:.01}];
  const selectedBefore=structuredClone(selected),catalogBefore=JSON.stringify(w.fixtureCatalog);
  const rate=require('../display-pricing.js').reference.usdToCad;
  const cadAmount=usdCents=>(Math.round(usdCents*rate)/100).toFixed(2);
  let blob;
  w.Blob=class{constructor(parts){blob=parts.join('');}};
  w.URL.createObjectURL=()=> 'blob:fixture';w.URL.revokeObjectURL=()=>{};
  w.HTMLAnchorElement.prototype.click=function(){};
  for(const [bulk,usdCents]of [[true,6795],[false,3436]]){
   assert.equal(cents(w.fixtureNormalize(selected,{bulk})[0].price),usdCents);
   w.fixtureExport(selected,'fixture.csv',{bulk});
   const rows=blob.replace(/^\ufeff/,'').split('\r\n');
   assert.equal(rows[0],'Product,Size,Quantity,Unit price CAD,Line total CAD');
   assert.equal(rows[1],'"BPC-157","10mg","10","'+cadAmount(usdCents)+'","'+cadAmount(usdCents*10)+'"');
   assert.equal(cents(w.fixtureNormalize(selected,{bulk})[0].price),usdCents,'exports retain canonical USD prices');
  }
  assert.deepEqual(selected,selectedBefore,'exports do not mutate the selected lines');
  assert.equal(JSON.stringify(w.fixtureCatalog),catalogBefore,'retail and bulk catalogue prices remain unchanged');
 }finally{dom.window.close();}
});
