'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {randomUUID,createHash,randomBytes}=require('node:crypto');
const {PGlite}=require('@electric-sql/pglite');
const fixture=require('./fixtures/cad-card-commerce-sql.cjs');
const checkout=require('../lib/direct-checkout'),config=require('../config/checkout.json');
const delivery=require('../lib/delivery-options'),fxModule=require('../lib/storefront-fx');
const env={CHECKOUT_RATE_LIMIT_SECRET:'crypto-checkout-fixture-only-32-characters'};
const migration=require('node:fs').readdirSync(require('node:path').join(__dirname,'../supabase/migrations'))
 .find(file=>/^\d{14}_restore_usdc_goods_checkout\.sql$/.test(file));

test('USD native crypto invoices and wallet authorizations on CAD storefronts',{timeout:120000},async t=>{
 const db=new PGlite(),recipient='0x'+'a'.repeat(40),payer='0x'+'b'.repeat(40);
 const rpc=async(name,...args)=>(await db.query('select '+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') result',args.map(v=>typeof v==='object'&&v!==null?JSON.stringify(v):v))).rows[0].result;
 const place=p=>rpc('commerce_place_checkout',p);
 const methods={};
 try{
  await fixture.current(db);
  for(const file of ['20261209234000_cad_card_checkout.sql','20261209182500_card_gateway_cad_currency.sql','20261209234200_cad_member_stack.sql'])await db.exec(fixture.read(file));
  for(const provider of ['polygon_usdc','base_usdc','ethereum_usdc','pure_gateway']){
   const id=randomUUID(),tag=randomBytes(32).toString('hex');
   const method=(await db.query("insert into commerce_payment_methods(id,kind,provider_key,label,currency,payee,instructions,allowed_host,acceptance_reference,active,sale_scope,native_provider) values($1,'hosted_link','custom','Fixture method','USD','Fixture business','Fixture checkout instruction','getpurelabs.com','Isolated fixture',true,'goods',$2) returning *",[id,provider])).rows[0];
   await db.query("insert into commerce_gateway_accounts(method_id,provider,mode,account_tag,countries,polygon_recipient,base_usdc_recipient,ethereum_usdc_recipient) values($1,$2,'live',$3,array['CA','US'],$4,$5,$6)",[id,provider,tag,...['polygon_usdc','base_usdc','ethereum_usdc'].map(key=>key===provider?recipient:null)]);
   methods[provider]={method,tag};
  }
  async function make({provider='polygon_usdc',country='CA',guest=false}={}){
   const user={id:randomUUID(),email:'fixture-'+randomUUID()+'@example.test'};
   const catalog=[{id:'fixture',name:'Fixture',category:'injectables',variants:[{size:'5mg',price:19.99}]}];
   const {method}=methods[provider];
   const b={id:randomUUID(),kind:'goods',method_id:method.id,checkout_version:config.version,consent:true,research_use:true,name:'Fixture Buyer',items:[{id:'fixture',size:'5mg',qty:3}],
    address:{line1:'123 Fixture Street',city:'Waterloo',region:'ON',postal_code:'N2L 1A1',country:'CA'},delivery:{shipping:'standard',extras:['protection']}};
   const record=await checkout.normalize({},user,b,catalog);
   Object.assign(record.request.checkout,{currency:'USD',currency_country:country,...(guest?{guest:true}:{})});
   delete record.digest;record.digest=createHash('sha256').update(JSON.stringify(record)).digest('hex');
   const shippingFx=await fxModule.resolve({env});
   return {...record,...checkout.price(record,method,null,{points:0,credit_cents:0},null,delivery.defaults,null,null,false,null,shippingFx),checkout_version:config.version};
  }
  await assert.rejects(place(await make()),/Checkout currency location changed/);
  await db.exec(fixture.read(migration));
  await t.test('Canadian guest and signed-in orders start native USDC intents for exactly the saved USD cents',async()=>{
   for(const provider of ['polygon_usdc','base_usdc','ethereum_usdc'])for(const guest of [false,true]){
    const order=await make({provider,guest}),result=await place(order);
    const saved=(await db.query('select * from commerce_invoices where id=$1',[order.id])).rows[0];
    assert.equal(result.currency,'USD');assert.equal(saved.currency,'USD');assert.equal(saved.total_cents,order.total_cents);
    assert.equal(saved.request_data.checkout.currency_country,'CA');assert.equal(saved.request_data.checkout.guest===true,guest);
    assert.equal(saved.pricing.crypto_discount_cents,order.pricing.crypto_discount_cents);assert.ok(saved.pricing.crypto_discount_cents>0);
    const {chain_id,token}=require('../lib/polygon-usdc').configuration({},provider);
    const now=Math.floor(Date.now()/1000),intent={chain_id,token,recipient,payer,amount_units:String(saved.total_cents*10000),nonce:'0x'+randomBytes(32).toString('hex'),valid_after:now-60,valid_before:now+1800,start_block:'42'};
    const start=i=>rpc('commerce_create_'+provider+'_intent',randomUUID(),order.id,order.customer_id,methods[provider].tag,i);
    await assert.rejects(start({...intent,amount_units:'1'}),/Invalid immutable USDC authorization/);
    const created=await start(intent);
    assert.equal(created.chain_id,chain_id);assert.equal(String(created.amount_units),intent.amount_units);
   }
  });
  await t.test('existing US crypto and USD card orders stay valid',async()=>{
   for(const provider of ['polygon_usdc','pure_gateway'])assert.equal((await place(await make({provider,country:'US'}))).currency,'USD');
  });
  await t.test('non-US card, changed currency, membership add-ons and unsupported routes cannot use the exception',async()=>{
   await assert.rejects(place(await make({provider:'pure_gateway'})),/Checkout currency location changed/);
   const changed=await make();changed.request.checkout.currency='CAD';
   await assert.rejects(place(changed),/Checkout currency location changed/);
   const addon=await make();addon.request.membership_addon={plan:'vip',period:'monthly'};
   await assert.rejects(place(addon),/Checkout currency location changed/);
   const unsupported=await make();unsupported.request.address.country='GB';
   await assert.rejects(place(unsupported),/Live gateway scope unavailable|Checkout currency location changed/);
   const tampered=await make();tampered.total_cents-=1;
   await assert.rejects(place(tampered));
  });
 }finally{await db.close();}
});
