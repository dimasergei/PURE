'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID,createHash}=require('node:crypto');
const {PGlite}=require('@electric-sql/pglite');
const fixture=require('./fixtures/cad-card-commerce-sql.cjs');
const checkout=require('../lib/direct-checkout'),config=require('../config/checkout.json');
const {defaults}=require('../lib/delivery-options'),fxModule=require('../lib/storefront-fx');
const cosmetics=require('../lib/cosmetics-catalog'),base=require('../lib/manual-commerce');
const env={CHECKOUT_RATE_LIMIT_SECRET:'catalog-price-test-secret-with-32-characters'};
const catalog=cosmetics.checkoutCatalog(),products=cosmetics.cosmeticsCatalog();
const basketItem=(p,qty=1)=>({id:p.id,size:p.variants[0].size,qty});
const amounts=[5800,3200,5800,5800,5800,4200,3200,3800,9900,5800,10900,11900];
const user=()=>({id:randomUUID(),email:'customer-'+randomUUID()+'@example.test'});
function body(method_id,items){
 return {id:randomUUID(),kind:'goods',method_id,checkout_version:config.version,consent:true,cosmetics_confirmed:true,
   name:'Fixture Shopper',items,address:{line1:'123 Fixture Street',city:'Waterloo',region:'ON',postal_code:'N2L 1A1',country:'CA'},
   delivery:{shipping:'standard',extras:[]}};
}
function digest(record){
 delete record.digest;
 record.digest=createHash('sha256').update(JSON.stringify(record)).digest('hex');
}
function samples(){
 return products.flatMap((p,index)=>[1,2,3,4,5,9,10,100].map(qty=>{
   const tier=qty<3?0:qty<5?1:qty<10?2:3;
   const cad=amounts[index]*(100-tier*([8,10,11].includes(index)?5:10))/100;
   const item={...basketItem(p,qty),cad_cents:1,unit_price_usd_cents:1};
   const [line]=base.itemsFromCatalog([item],catalog);
   return {line,cad};
 }));
}
test('The separate cosmetics catalog retains each exact CAD tier and ignores submitted prices',()=>{
 assert.equal(products.length,12);
 assert.equal(catalog.length,require('../lib/catalog.json').length+12);
 for(const {line,cad} of samples()){
  assert.equal(base.priceLines([line],'member','CAD',fxModule.FX_PPM).subtotal_cents,cad*line.qty);
  assert.equal(base.priceLines([line]).subtotal_cents,Math.round(cad*1e6/fxModule.FX_PPM)*line.qty);
  assert.throws(()=>base.priceLines([{...line,unit_price_usd_cents:1}]),/cosmetic price/);
 }
 const item=basketItem(products[0]);
 assert.throws(()=>base.itemsFromCatalog([item],catalog,{bulk:true}),/regular cart/);
 assert.throws(()=>base.itemsFromCatalog([item,item],catalog),/Duplicate/);
 assert.throws(()=>base.itemsFromCatalog([{...item,size:'wrong'}],catalog),/Unknown/);
});
test('Cosmetics require acknowledgement, mixed baskets require both consents and payment eligibility is enforced',async()=>{
 const normalize=b=>checkout.normalize({},user(),b,catalog);
 const b=body(randomUUID(),[basketItem(products[0])]);
 await assert.rejects(normalize({...b,cosmetics_confirmed:false}),/cosmetic order terms/);
 const record=await normalize(b);
 assert.equal(record.request.research_use_confirmed,undefined);
 assert.equal(record.request.cosmetics_confirmed,true);
 assert.throws(()=>checkout.price(record,{id:b.method_id,kind:'hosted_link',native_provider:'pure_gateway',currency:'CAD'}),/unavailable for cosmetics/);
 b.items.push(basketItem(catalog[0]));
 await assert.rejects(normalize(b),/research use/);
 assert.equal((await normalize({...b,research_use:true})).request.research_use_confirmed,true);
});
test('The SQL price proof accepts guest and account orders, rejects tampering and scopes consent to each basket',{timeout:120000},async()=>{
 const db=new PGlite();
 try{
  await fixture.current(db);
  for(const name of ['20261209234000_cad_card_checkout.sql','20261209182500_card_gateway_cad_currency.sql','20261209234200_cad_member_stack.sql','20261210084322_restore_usdc_goods_checkout.sql','20261210101500_cosmetic_price_schedule.sql'])await db.exec(fixture.read(name));
  const input=samples();
  const proof=await db.query('select commerce_internal.cosmetic_unit_cents(x,1423800) as amount from jsonb_array_elements($1::jsonb) x',[JSON.stringify(input.map(({line})=>line))]);
  assert.deepEqual(proof.rows.map(row=>row.amount),input.map(v=>v.cad));
  const method=(await db.query("insert into commerce_payment_methods(id,kind,provider_key,label,currency,payee,instructions,acceptance_reference,active,sale_scope) values($1,'interac','interac','Fixture Interac','CAD','Fixture business','Receiving fixture instructions','Isolated fixture',true,'goods') returning *",[randomUUID()])).rows[0];
  const fx=await fxModule.resolve({env});
  const place=order=>db.query('select commerce_place_interac_checkout($1::jsonb)',[JSON.stringify(order)]);
  for(const {guest,mixed,elite} of [{guest:true},{guest:false},{guest:false,mixed:true},{guest:false,elite:true}]){
   const b=body(method.id,[basketItem(products[0],3),basketItem(products[10],5)]);
   if(mixed){b.items.push(basketItem(catalog[0]));b.research_use=true;}
   if(elite)b.membership_addon={plan:'elite',period:'monthly'};
   const record=await checkout.normalize({},user(),b,catalog);
   Object.assign(record.request.checkout,{currency:'CAD',currency_country:'CA',...(guest?{guest:true}:{})});
   digest(record);
   record.request.checkout.input_digest=record.digest;
   record.request.preferred_payment={method_id:method.id,provider_key:'interac',label:method.label,currency:'CAD'};
   Object.assign(record.request.checkout,{payment_kind:'interac',payment_method_version:method.version});
   digest(record);
   const order={...record,...checkout.price(record,method,null,{points:0,credit_cents:0},null,defaults,fx,null,false,null,fx),checkout_version:checkout.INTERAC_VERSION};
   assert.equal(order.pricing.lines[0].unit_price_cents,5220);
   assert.equal(order.pricing.lines[1].unit_price_cents,9810);
   assert.equal(!!order.pricing.campaign_bac,!!mixed);
   assert.equal(!!order.pricing.bundled_items,!!mixed);
   assert.equal(order.pricing.membership_benefits.free_bac_water_3ml,false);
   if(!mixed){
    const forged=structuredClone(order);forged.pricing.campaign_bac=true;
    await assert.rejects(place(forged),/Unexpected research gift/);
   }
   const tampered=structuredClone(order);tampered.request.items[0].unit_price_usd_cents=1;
   await assert.rejects(place(tampered),/Cosmetic price changed/);
   const missing=structuredClone(order);delete missing.request[mixed?'research_use_confirmed':'cosmetics_confirmed'];
   await assert.rejects(place(missing));
   await place(order);
   const invoice=(await db.query('select * from commerce_invoices where id=$1',[order.id])).rows[0];
   assert.equal(invoice.currency,'CAD');
   assert.equal(invoice.total_cents,order.total_cents);
   // Trigger and fulfillment checks against only the in-memory fixture.
   const receipt={method_id:method.id,expected_version:invoice.version,receipt_id:randomUUID(),external_reference:'fixture-'+randomUUID(),confirm_funds_received:true};
   await db.query('select commerce_admin_record_bank_payment($1,$2::jsonb)',[order.id,JSON.stringify(receipt)]);
   await db.query('select commerce_internal.fulfillment_seed($1)',[order.id]);
   const after=(await db.query('select pricing from commerce_invoices where id=$1',[order.id])).rows[0].pricing;
   assert.equal(!!after.first_order_bac,!!mixed);
   const gifts=(await db.query("select * from commerce_fulfillment_items where invoice_id=$1 and variant_key='gift-bac-3|3 mL'",[order.id])).rows;
   assert.equal(gifts.length,mixed?1:0);
  }
  const provider='polygon_usdc',mid=randomUUID();
  const usdc=(await db.query("insert into commerce_payment_methods(id,kind,provider_key,label,currency,payee,instructions,allowed_host,acceptance_reference,active,sale_scope,native_provider) values($1,'hosted_link','custom','Fixture USDC','USD','Fixture business','Fixture checkout instructions','getpurelabs.com','Isolated fixture',true,'goods',$2) returning *",[mid,provider])).rows[0];
  await db.query("insert into commerce_gateway_accounts(method_id,provider,mode,account_tag,countries,polygon_recipient) values($1,$2,'live',$3,array['CA','US'],$4)",[mid,provider,'b'.repeat(64),'0x'+'a'.repeat(40)]);
  for(const guest of [true,false]){
   const record=await checkout.normalize({},user(),body(mid,[basketItem(products[11],10)]),catalog);
   Object.assign(record.request.checkout,{currency:'USD',currency_country:guest?'CA':'US',...(guest?{guest:true}:{})});
   digest(record);
   const order={...record,...checkout.price(record,usdc,null,{points:0,credit_cents:0},null,defaults,null,null,false,null,fx),checkout_version:config.version};
   const result=(await db.query('select commerce_place_checkout($1::jsonb) result',[JSON.stringify(order)])).rows[0].result;
   assert.equal(result.currency,'USD');
   assert.equal(order.pricing.lines[0].unit_price_cents,Math.round(10115*1e6/fxModule.FX_PPM));
  }
 }finally{await db.close();}
});

test('Guest checkout displays accurate consents for mixed baskets and cosmetics, then submits a cosmetic-only quote',async t=>{
 const fs=require('node:fs'),{JSDOM}=require('jsdom');
 const dom=new JSDOM('<main></main>',{url:'https://getpurelabs.com/checkout?wallet=apple',runScripts:'outside-only'});
 t.after(()=>dom.window.close());
 const w=dom.window,root=w.document.querySelector('main');
 w.eval(fs.readFileSync('direct-checkout-client.js','utf8'));
 const [p]=products;
 const item={...basketItem(p),key:p.id+':'+p.variants[0].size,name:p.name,price:p.variants[0].price,cad_cents:5800};
 const material={key:'other:sample',id:'other',name:'Laboratory reference',size:'sample',price:40,qty:1};
 w.AltaLocale={country:'CA',countryReady:Promise.resolve()};
 w.PureCosmetics=cosmetics;
 w.AltaStore={cart:[item,material],catalog:[],product:id=>id===p.id?p:material,image:()=>p.image,
  removeItem(key){this.cart=this.cart.filter(item=>item.key!==key);return true;}};
 const card={id:randomUUID(),native_provider:'pure_gateway',currency:'CAD',countries:['CA']};
 const interac={id:randomUUID(),kind:'interac',provider_key:'interac',currency:'CAD',countries:['CA']};
 const preview={currency:'CAD',total_cents:5800,total_cad_cents:5800,fx_quote:'fixture-cad-rate',pricing:{subtotal_cents:5800,fx_ppm:fxModule.FX_PPM,delivery:{shipping_cents:0},shipping_policy:{version:'cad-shipping-2026-12-v1'}}};
 const response=(data,status=200)=>({ok:status===200,status,json:async()=>data});
 let quote=null;
 w.fetch=async(url,init)=>{
  if(url.endsWith('checkout=public'))return response({config:{...config,currency:'CAD'},delivery_options:require('../config/delivery-options.json'),shipping_zones:require('../config/shipping-zones.json'),methods:[card,interac],guest_methods:[card.id,interac.id]});
  const data=JSON.parse(init.body);
  assert.equal(data.method_id,interac.id);
  if(url.endsWith('checkout=cart'))return response(preview);
  assert.equal(data.action,'quote');
  quote=data;
  return response({error:'Fixture stops before order submission'},409);
 };
 const idle=()=>new Promise(resolve=>setImmediate(resolve));
 w.eval(fs.readFileSync('checkout-reference.js','utf8'));
 await w.DirectCheckout.checkout(root,null,null);await idle();
 const form=root.querySelector('form');
 const fields={first_name:'Fixture',last_name:'Guest',email:'guest@example.test',phone:'4165550100',line1:'100 Main St',city:'Test City',region:'ON',postal_code:'N2L 3G1'};
 for(const [field,value] of Object.entries(fields))form.elements[field].value=value;
 root.querySelector('[data-nlx-next]').click();root.querySelector('[data-nlx-next]').click();await idle();
 const terms=()=>root.querySelector('.nlx-terms').textContent;
 assert.match(terms(),/laboratory research/);
 assert.match(terms(),/cosmetics/);
 assert.deepEqual([...root.querySelectorAll('[name=payment_choice]')].map(option=>option.value),['interac']);
 const accept=()=>{for(const key of ['ruo','responsibility']){form.elements[key].checked=true;form.elements[key].dispatchEvent(new w.Event('change'));}};
 accept();
 root.querySelector('[data-nlx-remove="other:sample"]').click();await idle();
 assert.equal(form.elements.ruo.checked,false);
 assert.doesNotMatch(terms(),/research|laboratory/i);
 assert.match(terms(),/cosmetics/);
 accept();root.querySelector('[data-nlx-place]').click();await idle();
 assert.equal(quote.cosmetics_confirmed,true);
 assert.equal(quote.research_use,false);
 assert.equal(quote.guest,true);
 assert.deepEqual(quote.items,[basketItem(p)]);
});

test('Cosmetic cart retains exact CAD line prices and shipping progress without displaying research gifts or wallet shortcuts',async t=>{
 const {JSDOM}=require('jsdom');
 const dom=new JSDOM('<main></main>',{url:'https://getpurelabs.com/cart',runScripts:'outside-only'});
 t.after(()=>dom.window.close());
 const w=dom.window,root=w.document.querySelector('main'),p=products[0];
 const item={...basketItem(p),key:p.id+':'+p.variants[0].size,name:p.name,price:p.variants[0].price,cad_cents:5800};
 w.AltaStore={cart:[item],catalog:[],product:()=>p,image:()=>p.image};
 w.AltaLocale={country:'CA'};
 w.PureCosmetics=cosmetics;w.PureDisplayPricing=require('../display-pricing');
 w.fetch=async url=>({ok:true,json:async()=>url.endsWith('checkout=public')
  ?{methods:[{native_provider:'rampex',rampex_provider:'hosted',countries:['CA']}],delivery_options:[]}
  :{currency:'CAD',subtotal_cents:5800,discount_cents:0,total_cents:5800,free_shipping_threshold_cents:25000,
    recon_solution_threshold_cents:29900,pricing:{subtotal_cents:5800,delivery:{shipping_cents:0}}}});
 w.eval(require('node:fs').readFileSync('cart-reference.js','utf8'));
 await w.AltaCartNmi.offer(root);
 assert.equal(root.querySelector('[data-nlc-line-total]').textContent,'$58.00');
 assert.equal(root.querySelector('.nlc-product-title a').pathname,'/assortment/'+p.id);
 assert.equal(root.querySelector('.nlc-express').hidden,true);
 assert.match(root.textContent,/free standard shipping/i);
 assert.doesNotMatch(root.textContent,/recon solution|RUO Agreement|research use only/i);
});

test('The existing USD balance checkout retains credit and accurate cosmetic consent',async t=>{
 const {JSDOM}=require('jsdom');
 const dom=new JSDOM('<main></main>',{url:'https://getpurelabs.com/checkout?balance=1',runScripts:'outside-only'});
 t.after(()=>dom.window.close());
 const w=dom.window,root=w.document.querySelector('main'),p=products[1];
 Object.defineProperty(w,'crypto',{value:require('node:crypto').webcrypto});w.TextEncoder=TextEncoder;
 w.HTMLElement.prototype.scrollIntoView=()=>{};
 const item={...basketItem(p),key:p.id+':'+p.variants[0].size,name:p.name,price:p.variants[0].price,cad_cents:3200};
 w.AltaStore={cart:[item],catalog:[],product:()=>p,image:()=>p.image};
 w.AltaLocale={country:'US',effectiveCurrency:'USD',countryReady:Promise.resolve()};
 w.PureCosmetics=cosmetics;
 const method={id:randomUUID(),kind:'hosted_link',native_provider:'polygon_usdc',currency:'USD',countries:['US'],sale_scope:'goods',version:1};
 const card={...method,id:randomUUID(),native_provider:'pure_gateway'};
 const auth={auth:{getSession:async()=>({data:{session:{access_token:'isolated-client-fixture'}}})}};
 const profile={email:'account@example.test',user_metadata:{full_name:'Fixture Customer',alta_profile:{shipping:{name:'Fixture Customer',line1:'123 Test Street',city:'Test City',region:'NY',postal_code:'10001',country:'US',phone:'3055550157'}}}};
 const data={config,delivery_options:require('../config/delivery-options.json'),shipping_zones:require('../config/shipping-zones.json'),methods:[card,method],balances:{points:0,credit_cents:500},events:[]};
 let quote=null;
 w.fetch=async(url,init={})=>{
  if(!init.body)return {ok:true,json:async()=>data};
  const payload=JSON.parse(init.body);
  if(payload.action==='quote'){quote=payload;return {ok:false,status:409,json:async()=>({error:'Stop before order submission'})};}
  const record={kind:'goods',request:{items:base.itemsFromCatalog(payload.items,catalog),address:{country:'US'},checkout:{points:0,credit_cents:0,delivery:{shipping:'standard',extras:[]}}}};
  return {ok:true,json:async()=>checkout.price(record,method,null,data.balances,null,defaults)};
 };
 for(const file of ['display-pricing.js','readiness-ui.js','direct-checkout-client.js','checkout-reference.js'])w.eval(require('node:fs').readFileSync(file,'utf8'));
 await w.DirectCheckout.checkout(root,auth,profile);
 const form=root.querySelector('form');
 for(let n=0;n<100&&form.dataset.couponPending==='true';n++)await new Promise(resolve=>setTimeout(resolve,25));
 assert.notEqual(form.dataset.couponPending,'true');
 assert.equal(root.querySelector('[data-payment-kind=card]'),null);
 assert.equal(root.querySelector('[data-payment-kind=crypto]').value,method.id);
 assert.doesNotMatch(form.elements.research_use.closest('label').textContent,/laboratory/);
 form.querySelector('[data-step-next="0"]').click();form.querySelector('[data-step-next="1"]').click();
 form.elements.research_use.checked=true;form.elements.consent.checked=true;form.elements.credit.value='1.00';
 await form.onsubmit({preventDefault(){}});
 assert.equal(quote?.method_id,method.id);
 assert.equal(quote.credit_cents,100);
 assert.equal(quote.research_use,false);assert.equal(quote.cosmetics_confirmed,true);
});
