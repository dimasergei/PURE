const test=require('node:test'),assert=require('node:assert/strict'),{run}=require('../lib/lotus-fulfillment');
const id='00000000-0000-4000-8000-000000000001',env={LOTUS_FULFILLMENT_ENABLED:'true',LOTUS_PARTNER_API_KEY:'ptr_live_'+'A'.repeat(43)};
function fixture({status='paid',payload=null,supplier_id=null}={}){const saved=[],rpc=[],job={invoice_id:id,reference:'ALTA-'+id,attempts:1,payload,supplier_id},order={id,kind:'goods',status,version:2,customer_name:'Fixture',customer_email:'fixture@example.test',request_data:{items:[{id:'fixture',size:'5mg',qty:2}],address:{country:'US',line1:'123 Fixture St',city:'Miami',region:'FL',postal_code:'33101'}}};const values={commerce_supplier_settings:{enabled:true,verified_at:'2026-11-11',max_order_cents:20000},commerce_invoices:order,commerce_fulfillment_items:[{variant_key:'fixture|5mg',product:12,vials:2,route:'lotus',item:order.request_data.items[0]}]};return{saved,rpc,job,order,values,db:{from(t){const q={select(){return q},eq(){return q},single(){return q},then(resolve){return Promise.resolve({data:values[t]}).then(resolve)}};return q;},async rpc(name,args){rpc.push({name,args});if(name==='commerce_supplier_claim')return{data:[job]};if(name==='commerce_supplier_save')saved.push(args.p_data);return{data:{}};}}};}
const reply=data=>({ok:true,status:200,json:async()=>data});
test('supplier submission persists the immutable reference/payload before POST and never treats a label as dispatch',async()=>{
 const f=fixture(),requests=[];const result=await run(f.db,{env,fetchImpl:async(url,opts)=>{requests.push({url,body:opts.body&&JSON.parse(opts.body)});if(url.endsWith('/quote'))return reply({owed_total:'100.00',lines:[{problem:null}],problems:[]});assert.ok(f.saved[0].payload);return reply({id:'opaque1',reference:'ALTA-'+id,mode:'live',status:'paid',settlement:'owed',owed_total:'100.00',tracking_number:'LABELONLY',carrier:'UPS'});}});
 assert.equal(result.status,'submitted');assert.equal(requests[1].body.reference,'ALTA-'+id);assert.equal(f.saved.at(-1).supplier_id,'opaque1');assert.equal(f.rpc.filter(x=>x.name==='commerce_admin_command').length,0);
});
test('a locally recorded supplier ID is polled on retry without creating a second portal order',async()=>{
 const f=fixture(),methods=[];
 const fetchImpl=async(url,opts)=>{
  methods.push(opts.method+' '+new URL(url).pathname);
  if(url.endsWith('/quote'))return reply({owed_total:'100.00',lines:[{problem:null}],problems:[]});
  return reply({id:'opaque1',reference:'ALTA-'+id,mode:'live',status:'paid',settlement:'owed',owed_total:'100.00'});
 };
 assert.equal((await run(f.db,{env,fetchImpl})).status,'submitted');
 f.job.supplier_id='opaque1';f.job.payload=f.saved.find(x=>x.payload).payload;
 assert.equal((await run(f.db,{env,fetchImpl})).status,'submitted');
 assert.equal(methods.filter(x=>x==='POST /api/v1/orders').length,1);
 assert.equal(methods.filter(x=>x==='GET /api/v1/orders/opaque1').length,1);
 assert.equal(f.order.status,'paid');
});
test('ambiguous create is reconciled by the same reference and does not create again',async()=>{
 const f=fixture({payload:{reference:'ALTA-'+id,expected_owed:'100.00'}}),requests=[];
 await run(f.db,{env,fetchImpl:async(url,opts)=>{requests.push(opts.method);return reply({id:'opaque1',reference:'ALTA-'+id,mode:'live',status:'paid',settlement:'owed',owed_total:'100.00'});}});assert.deepEqual(requests,['GET']);assert.equal(f.saved.at(-1).supplier_id,'opaque1');
});
test('full refund cancels a recovered supplier order and prevents a new submission',async()=>{
 const f=fixture({status:'refunded',payload:{reference:'ALTA-'+id,expected_owed:'100.00'}}),requests=[];
 await run(f.db,{env,fetchImpl:async(url,opts)=>{requests.push({url,method:opts.method});return reply({id:'opaque1',reference:'ALTA-'+id,mode:'live',status:opts.method==='POST'?'cancelled':'paid'});}});assert.equal(requests[1].url.endsWith('/opaque1/cancel'),true);assert.equal(f.saved.at(-1).status,'cancelled');
});
test('unavailable inventory, changed pricing and reference conflicts stop for review; transport errors retry',async()=>{
 for(const [status,code,expected]of [[422,'invalid_request','blocked'],[409,'price_changed','blocked'],[409,'reference_conflict','blocked'],[429,'rate_limited','retry'],[500,'internal_error','retry']]){const f=fixture({payload:{reference:'ALTA-'+id,expected_owed:'100.00'},supplier_id:'opaque1'});await run(f.db,{env,fetchImpl:async()=>({ok:false,status,json:async()=>({error:{code}})})});assert.equal(f.saved.at(-1).status,expected);assert.equal(f.saved.at(-1).last_error,code);}
});
test('confirmed shipment uses existing audited order transition; mode mismatch does not affect a customer order',async()=>{
 const f=fixture({supplier_id:'opaque1'});await run(f.db,{env,fetchImpl:async()=>reply({id:'opaque1',reference:'ALTA-'+id,mode:'live',status:'shipped',settlement:'settled',tracking_number:'TRACK123',carrier:'UPS',shipped_at:'2026-11-11T18:00:00Z'})});assert.equal(f.rpc.find(x=>x.name==='commerce_fulfillment_sync').args.p_shipping.tracking_number,'TRACK123');assert.equal(f.saved.at(-1).status,'shipped');
 const g=fixture({supplier_id:'opaque1'});await run(g.db,{env,fetchImpl:async()=>reply({id:'opaque1',reference:'ALTA-'+id,mode:'test',status:'shipped'})});assert.equal(g.saved.at(-1).status,'blocked');assert.equal(g.rpc.some(x=>x.name==='commerce_admin_command'),false);
});

test('mixed supplier routing never submits or retries a partial shipment',async()=>{for(const prior of ['new','payload','supplier_id']){const f=fixture();f.order.request_data.items.push({id:'other',size:'20mg',qty:1});f.values.commerce_fulfillment_items.push({route:'manual',item:f.order.request_data.items[1]});if(prior==='payload')f.job.payload={items:[{id:'fixture'}]};if(prior==='supplier_id')f.job.supplier_id='opaque1';let calls=0;await run(f.db,{env,fetchImpl:async()=>{calls++;throw Error('unexpected')}});assert.equal(calls,0,prior);assert.equal(f.saved.at(-1).status,'blocked',prior);assert.equal(f.saved.at(-1).last_error,'mixed_supplier_routing',prior);}});
test('all-manual orders never call Lotus',async()=>{const f=fixture();f.values.commerce_fulfillment_items[0].route='manual';let calls=0;const r=await run(f.db,{env,fetchImpl:async()=>{calls++;throw Error('unexpected')}});assert.equal(calls,0);assert.equal(r.status,'manual');});
test('manual takeover reconciles cancellation before releasing allocations',async()=>{const f=fixture({supplier_id:'opaque1'});f.job.takeover_requested=true;const methods=[];await run(f.db,{env,fetchImpl:async(u,o)=>{methods.push(o.method);return reply({id:'opaque1',reference:'ALTA-'+id,mode:'live',status:o.method==='POST'?'cancelled':'paid'});}});assert.deepEqual(methods,['GET','POST']);assert.ok(f.rpc.some(x=>x.name==='commerce_fulfillment_release_lotus'));});
test('unconfirmed cancellation never releases allocations for duplicate manual fulfillment',async()=>{const f=fixture({supplier_id:'opaque1'});f.job.takeover_requested=true;await run(f.db,{env,fetchImpl:async()=>reply({id:'opaque1',reference:'ALTA-'+id,mode:'live',status:'paid'})});assert.equal(f.rpc.some(x=>x.name==='commerce_fulfillment_release_lotus'),false);assert.equal(f.saved.at(-1).status,'blocked');});

test('the worker sends physical BOGO quantities and one gift once, including after a provider retry',async()=>{
 const f=fixture(),request={id:'bpc-tb-500',name:'Wolverine',size:'10mg',qty:2};
 const gift={id:'gift-bac-3',name:'Recon solution',size:'3 mL',qty:1,unit_price_cents:0,line_total_cents:0};
 f.order.request_data.items=[request];
 f.order.pricing={bogo_campaign:{free_units:[{id:request.id,size:request.size,qty:2}]},bundled_items:[gift],first_order_bac:true};
 f.values.commerce_fulfillment_items=[{variant_key:'bpc-tb-500|10mg',route:'lotus',item:{...request,qty:4,bogo_free_qty:2},product:22,vials:1},
  {variant_key:'gift-bac-3|3 mL',route:'lotus',item:{...gift,campaign_gift:true},product:8,vials:1}];
 const payloads=[],remote={id:'fixture1',reference:'ALTA-'+id,mode:'live',status:'paid',owed_total:'40.00'};
 const fetchImpl=async(url,options)=>{
  if(url.endsWith('/quote'))return reply({lines:[{problem:null}],owed_total:'40.00',problems:[]});
  if(options.method==='POST'){
   payloads.push(JSON.parse(options.body));throw Error('Simulated lost acknowledgement');
  }
  return reply(remote);
 };
 assert.equal((await run(f.db,{env,fetchImpl})).status,'retry');
 f.job.payload=f.saved.find(row=>row.payload).payload;
 assert.equal((await run(f.db,{env,fetchImpl})).status,'submitted');
 assert.deepEqual(payloads.map(p=>p.lines),[[{product:22,vials:1,quantity:4},{product:8,vials:1,quantity:1}]]);
 assert.equal(f.order.request_data.items[0].qty,2);
});

test('pickup jobs stop without provider calls, including stale prepared payloads',async()=>{
 for(const payload of [null,{reference:'ALTA-'+id}]){
  const f=fixture({payload});f.order.pricing={pickup:{location_id:'waterloo'}};
  const requests=[];
  const result=await run(f.db,{env,fetchImpl:async url=>{requests.push(url);}});
  assert.equal(result.status,'blocked');assert.deepEqual(requests,[]);
  assert.deepEqual(f.saved,[{status:'blocked',last_error:'local_pickup',release:true}]);
  assert.ok(!f.rpc.some(call=>call.name==='commerce_fulfillment_sync'));
 }
});
