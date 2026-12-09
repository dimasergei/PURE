'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const { PGlite } = require('@electric-sql/pglite');
const { normalizeCommand } = require('../lib/standalone-inventory');
const migration = 'supabase/migrations/20261118024600_pure_standalone_inventory.sql';

test('standalone stock stores only independent rows and atomically preserves count/history/idempotency', { timeout: 60000 }, async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
      alter default privileges in schema public grant all on functions to anon,authenticated,service_role;`);
    await db.exec(fs.readFileSync(migration, 'utf8'));
    const raw = async (payload, requestId = randomUUID()) => (await db.query(
      'select public.pure_stock_command($1,$2::jsonb,$3) as result', [requestId, JSON.stringify(payload), 'admin-session:fixture']
    )).rows[0].result;
    const send = async (input, requestId = randomUUID()) => raw(normalizeCommand({ ...input, request_id: requestId }).payload, requestId);
    const count = async table => Number((await db.query('select count(*) as n from public.' + table)).rows[0].n);
    const item = async id => (await db.query('select * from public.pure_stock_items where id=$1', [id])).rows[0];
    const eventCount = async () => count('pure_stock_events');
    const privileges = (await db.query(`select
      has_table_privilege('anon','public.pure_stock_items','SELECT') as anon_read,
      has_table_privilege('authenticated','public.pure_stock_items','INSERT') as customer_insert,
      has_table_privilege('service_role','public.pure_stock_items','DELETE') as service_delete,
      has_table_privilege('service_role','public.pure_stock_events','UPDATE') as history_update,
      has_table_privilege('service_role','public.pure_stock_events','DELETE') as history_delete,
      has_table_privilege('service_role','public.pure_stock_requests','UPDATE') as replay_update,
      has_function_privilege('anon','public.pure_stock_command(uuid,jsonb,text)','EXECUTE') as anon_execute,
      has_function_privilege('authenticated','public.pure_stock_command(uuid,jsonb,text)','EXECUTE') as customer_execute,
      has_function_privilege('service_role','public.pure_stock_command(uuid,jsonb,text)','EXECUTE') as service_execute,
      (select bool_and(relrowsecurity) from pg_class where oid in ('public.pure_stock_items'::regclass,'public.pure_stock_events'::regclass,'public.pure_stock_requests'::regclass)) as all_rls,
      (select prosecdef from pg_proc where oid='public.pure_stock_command(uuid,jsonb,text)'::regprocedure) as security_definer,
      (select proconfig from pg_proc where oid='public.pure_stock_command(uuid,jsonb,text)'::regprocedure) as function_config
    `)).rows[0];
    assert.deepEqual(privileges, { anon_read:false,customer_insert:false,service_delete:false,history_update:false,history_delete:false,
      replay_update:false,anon_execute:false,customer_execute:false,service_execute:true,all_rls:true,security_definer:false,
      function_config:['search_path=pg_catalog, pg_temp'] });
    assert.equal((await db.query(`select count(*)::integer n from information_schema.tables where table_schema='public' and table_type='BASE TABLE'`)).rows[0].n, 3,
      'the schema works with no catalog, orders, suppliers or other inventory tables');
    for (const role of ['anon','authenticated']) {
      await db.exec('set role ' + role);
      try {
        await assert.rejects(db.query('select * from public.pure_stock_items'), error => error.code==='42501');
        await assert.rejects(raw({ action:'create',item:{sku:'PRIVATE',product_name:'Private'} }), error => error.code==='42501');
      } finally { await db.exec('reset role'); }
    }
    await db.exec('set role service_role');

    const createRequest = randomUUID();
    const createPayload = { action:'create',item:{sku:'custom-001',product_name:'My own item',strength:'Custom size',unit:'pack',unit_cost:12.34,currency:'CAD'} };
    const created = (await send(createPayload, createRequest)).item;
    assert.equal(created.sku,'CUSTOM-001');
    assert.equal(created.quantity,null,'unknown is different from zero');
    assert.equal(created.minimum,0); assert.equal(created.unit,'pack'); assert.equal(created.unit_cost,12.34);
    assert.equal(created.version,1); assert.equal(created.archived,false);
    assert.equal(await eventCount(),1); assert.equal(await count('pure_stock_requests'),1);
    assert.deepEqual((await send(createPayload,createRequest)).item,created);
    assert.equal(await count('pure_stock_items'),1); assert.equal(await eventCount(),1);
    await assert.rejects(send({...createPayload,item:{...createPayload.item,product_name:'Changed'}},createRequest),
      error=>error.code==='P0001'&&error.message==='STOCK_REQUEST_CONFLICT');
    await assert.rejects(send(createPayload),error=>error.code==='23505');
    assert.equal(await eventCount(),1);

    await assert.rejects(send({action:'adjust',id:created.id,expected_version:1,mode:'add',quantity:2,reason:'Received'}),
      error=>error.message==='STOCK_QUANTITY_UNCONFIRMED');
    await assert.rejects(raw({action:'update',id:created.id,expected_version:1,item:{quantity:5},reason:''}),error=>error.code==='22023');
    let current=(await send({action:'adjust',id:created.id,expected_version:1,mode:'set',quantity:8,reason:'Opening physical count'})).item;
    assert.equal(current.quantity,8); assert.equal(current.version,2);
    const afterCount=await eventCount(),requestsAfterCount=await count('pure_stock_requests');
    await assert.rejects(send({action:'adjust',id:created.id,expected_version:2,mode:'remove',quantity:9,reason:'Too many'}),
      error=>error.message==='STOCK_NEGATIVE_QUANTITY');
    assert.equal((await item(created.id)).quantity,8); assert.equal(await eventCount(),afterCount);
    assert.equal(await count('pure_stock_requests'),requestsAfterCount,'failed mutations leave no success receipt');
    const removeRequest=randomUUID(),remove={action:'adjust',id:created.id,expected_version:2,mode:'remove',quantity:2,reason:'Used two packs'};
    current=(await send(remove,removeRequest)).item;
    assert.equal(current.quantity,6); assert.equal(current.version,3);
    assert.deepEqual((await send(remove,removeRequest)).item,current);
    assert.equal((await item(created.id)).quantity,6,'replayed adjustment is not applied twice');

    const competitors=await Promise.allSettled([
      send({action:'update',id:created.id,expected_version:3,item:{notes:'First edit'}}),
      send({action:'update',id:created.id,expected_version:3,item:{location:'Second edit'}})
    ]);
    assert.equal(competitors.filter(x=>x.status==='fulfilled').length,1);
    assert.equal(competitors.find(x=>x.status==='rejected').reason.code,'40001');
    current=await item(created.id); assert.equal(current.version,4); assert.equal(current.quantity,6);
    assert.deepEqual((await send(createPayload,createRequest)).item,created,'old operation replay returns its original immutable result');

    const update=await send({action:'update',id:created.id,expected_version:4,item:{product_name:'Renamed item',unit_cost:null,notes:'Updated\nnotes'}});
    current=update.item; assert.equal(current.quantity,6); assert.equal(current.unit_cost,null); assert.equal(current.version,5);
    const updateEvent=(await db.query("select * from public.pure_stock_events where item_id=$1 and action='update' order by created_at desc,id desc",[created.id])).rows.find(x=>x.changes.product_name);
    assert.deepEqual(updateEvent.changes.product_name,{before:'My own item',after:'Renamed item'});
    assert.equal(updateEvent.quantity_before,6); assert.equal(updateEvent.quantity_after,6);
    const originalEvent=(await db.query("select * from public.pure_stock_events where item_id=$1 and action='create'",[created.id])).rows[0];
    assert.equal(originalEvent.product_name,'My own item','history retains event-time names');

    const noOpCount=await eventCount();
    current=(await send({action:'update',id:created.id,expected_version:5,item:{product_name:'Renamed item'}})).item;
    assert.equal(current.version,5); assert.equal(await eventCount(),noOpCount,'unchanged metadata does not fabricate a change');
    current=(await send({action:'archive',id:created.id,expected_version:5,archived:true})).item;
    assert.equal(current.quantity,6); assert.equal(current.archived,true); assert.equal(current.version,6);
    await assert.rejects(send({action:'adjust',id:created.id,expected_version:6,mode:'set',quantity:0,reason:'Archived'}),
      error=>error.message==='STOCK_ITEM_ARCHIVED');
    await assert.rejects(send(createPayload),error=>error.code==='23505','archived SKUs remain unique');
    current=(await send({action:'archive',id:created.id,expected_version:6,archived:false})).item;
    assert.equal(current.archived,false); assert.equal(current.version,7);

    const beforeImportItems=await count('pure_stock_items'),beforeImportEvents=await eventCount();
    await assert.rejects(raw({action:'import',items:[{sku:'NEW-FIRST',product_name:'Should roll back'},{sku:'custom-001',product_name:'Collision'}],reason:''}),
      error=>error.code==='23505');
    assert.equal(await count('pure_stock_items'),beforeImportItems); assert.equal(await eventCount(),beforeImportEvents);
    await assert.rejects(raw({action:'import',items:[{sku:'same',product_name:'A'},{sku:'SAME',product_name:'B'}],reason:''}),error=>error.code==='23505');
    const imported=await send({action:'import',items:[{sku:'NEW-A',product_name:'Independent A',quantity:0},{sku:'NEW-B',product_name:'Independent B',quantity:11,unit:'pen'}]});
    assert.equal(imported.items.length,2); assert.equal(imported.items[0].quantity,0); assert.equal(imported.items[1].quantity,11);
    const failedRequest=randomUUID(),countBeforeForcedFailure=await count('pure_stock_items'),eventsBeforeForcedFailure=await eventCount();
    await db.exec('reset role');
    await db.exec("alter table public.pure_stock_items add constraint fixture_forced_import_failure check(sku<>'FAIL-LAST')");
    await db.exec('set role service_role');
    await assert.rejects(send({action:'import',items:[{sku:'ROLLBACK-FIRST',product_name:'First insert'},{sku:'FAIL-LAST',product_name:'Fail after first insert'}]},failedRequest),error=>error.code==='23514');
    assert.equal(await count('pure_stock_items'),countBeforeForcedFailure);
    assert.equal(await eventCount(),eventsBeforeForcedFailure,'earlier events roll back with a later failed import row');
    assert.equal((await db.query('select count(*)::integer n from public.pure_stock_requests where request_id=$1',[failedRequest])).rows[0].n,0);
    await db.exec('reset role');
    await db.exec('alter table public.pure_stock_items drop constraint fixture_forced_import_failure');
    await db.exec('set role service_role');

    for(const invalid of [
      {sku:'BAD-QTY',product_name:'Bad',quantity:-1},{sku:'BAD-QTY',product_name:'Bad',quantity:0.5},
      {sku:'BAD-COST',product_name:'Bad',unit_cost:1.234},{sku:'BAD-UNIT',product_name:'Bad',unit:'dose'},
      {sku:'BAD-FIELD',product_name:'Bad',supplier_id:randomUUID()},
      {sku:'BAD-FIELD',product_name:'Bad',order_id:randomUUID()},
      {sku:'BAD-FIELD',product_name:'Bad',catalog_id:'retatrutide'}
    ]) await assert.rejects(raw({action:'create',item:invalid,reason:''}),error=>error.code==='22023');
    await assert.rejects(db.exec("update public.pure_stock_events set reason='erase history'"),error=>error.code==='42501');
    await assert.rejects(db.exec('delete from public.pure_stock_events'),error=>error.code==='42501');
    await assert.rejects(db.exec('delete from public.pure_stock_items'),error=>error.code==='42501');
    await assert.rejects(db.exec("update public.pure_stock_requests set response='{}'"),error=>error.code==='42501');
    await db.exec('reset role');
    const fixtureBefore=[await count('pure_stock_items'),await eventCount(),await count('pure_stock_requests')];
    await db.exec(fs.readFileSync('tests/fixtures/standalone-inventory-checks.sql','utf8'));
    assert.deepEqual([await count('pure_stock_items'),await eventCount(),await count('pure_stock_requests')],fixtureBefore,
      'the hosted verification script leaves no fixture rows or audit events');
  } finally { await db.close(); }
});

test('Waterloo pickup accepts both GHK aliases while preserving exact labels, stock checks and BOGO reservations', { timeout: 60000 }, async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon;create role authenticated;create role service_role;
      create schema commerce_internal;create schema cron;
      create function cron.schedule(text,text,text) returns bigint language sql as $$select 1::bigint$$;
      create table public.commerce_invoices(id uuid primary key,customer_id uuid,kind text,request_data jsonb,pricing jsonb,
        discount_cents integer,shipping_cents integer,status text default 'accepted',paid_at timestamptz);
      create table public.commerce_events(invoice_id uuid,action text,actor text,details jsonb);
      create function commerce_internal.regular_delivery_quote(jsonb,text,integer) returns jsonb language sql as $$select '{}'::jsonb$$;
      create function public.commerce_waterloo_welcome_gift(uuid) returns boolean language sql as $$select false$$;`);
    await db.exec(fs.readFileSync(migration, 'utf8'));
    await db.exec(fs.readFileSync('supabase/migrations/20261203024105_waterloo_local_pickup.sql', 'utf8'));

    const key = async item => (await db.query(
      'select commerce_internal.waterloo_stock_key(jsonb_populate_record(null::public.pure_stock_items,$1::jsonb)) as key',
      [JSON.stringify({unit:'vial',...item})]
    )).rows[0].key;
    const unaffected = [
      [{sku:'GC-50-V',product_name:'GHK-Cu',strength:'50mg'},'ghk-cu-50mg'],
      [{sku:'RT-20-V',product_name:'Retatrutide',strength:'20 mg'},'retatrutide-20mg'],
      [{sku:'RT-30-V',product_name:'Retatrutide',strength:'30mg'},'retatrutide-30mg'],
      [{sku:'TZ-10-V',product_name:'Tirzepatide',strength:'10mg'},'tirzepatide-10mg'],
      [{sku:'TZ-30-V',product_name:'Tirzepatide',strength:'30mg'},'tirzepatide-30mg'],
      [{sku:'WL-1010-V',product_name:'Wolverine',strength:'10mg + 10mg'},'bpc-tb-500-10mg-10mg'],
      [{sku:'GHK-CU-50MG',product_name:'GHK-Cu',strength:'50mg'},'ghk-cu-50mg'],
      [{sku:'UNLISTED-50-V',product_name:'GHK-Cu',strength:'50mg'},null]
    ];
    for (const [item,expected] of unaffected) assert.equal(await key(item),expected);
    assert.equal(await key({sku:'GK-50-V',product_name:'GHK-Cu',strength:'50mg'}),null,'the existing mapping reproduces the active-label defect');
    for (const sku of ['GC-50-V','GK-50-V']) await db.query(
      "insert into public.pure_stock_items(sku,product_name,strength,unit,quantity,unit_cost,currency,location) values($1,'GHK-Cu','50mg','vial',2,1.23,'CAD','Waterloo, ON')",[sku]);
    const stock = async () => (await db.query('select sku,quantity,unit_cost,currency,archived from public.pure_stock_items order by sku')).rows;
    const beforeStock = await stock();
    const privileges = async () => (await db.query(`select
      has_function_privilege('anon','commerce_internal.waterloo_stock_key(public.pure_stock_items)','EXECUTE') as anon_execute,
      has_function_privilege('authenticated','commerce_internal.waterloo_stock_key(public.pure_stock_items)','EXECUTE') as customer_execute,
      has_function_privilege('service_role','commerce_internal.waterloo_stock_key(public.pure_stock_items)','EXECUTE') as service_execute,
      p.provolatile,p.prosecdef,p.proconfig from pg_proc p where p.oid='commerce_internal.waterloo_stock_key(public.pure_stock_items)'::regprocedure`)).rows[0];
    const beforePrivileges = await privileges();
    await db.exec(fs.readFileSync('supabase/migrations/20261209042553_ghk_pickup_sku_alias.sql', 'utf8'));
    assert.deepEqual(await stock(),beforeStock,'the migration changes no stock, cost, currency or archive values');
    assert.deepEqual(await privileges(),beforePrivileges,'existing function privileges, immutability and search path are retained');
    for (const [item,expected] of unaffected) assert.equal(await key(item),expected);
    for (const sku of ['GC-50-V','GK-50-V']) {
      assert.equal(await key({sku,product_name:'GHK-Cu',strength:'50 mg'}),'ghk-cu-50mg');
      for (const wrong of [{product_name:'GHK-Cu Blend'},{strength:'100mg'},{unit:'pack'}]) {
        assert.equal(await key({sku,product_name:'GHK-Cu',strength:'50mg',...wrong}),null,'wrong product, strength and unit remain rejected');
      }
    }
    const available = async qty => (await db.query('select public.commerce_waterloo_availability($1::jsonb) as result',
      [JSON.stringify([{sku_key:'ghk-cu-50mg',qty}])])).rows[0].result[0].available;
    assert.equal(await available(1),false,'two active aliases for the same variant remain ambiguous');
    const scheduledAt = (await db.query(`select to_char((((statement_timestamp() at time zone 'America/Toronto')::date+1+time '12:00')
      at time zone 'America/Toronto') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS".000Z"') as slot`)).rows[0].slot;
    const delivery = {shipping:'pickup',extras:[],pickup_at:scheduledAt};
    const pickup = {location_id:'waterloo',scheduled_at:scheduledAt,start:scheduledAt,
      end:new Date(Date.parse(scheduledAt)+3600000).toISOString(),timezone:'America/Toronto',
      address:'145 Columbia St. W, Waterloo, ON N2L 0K7, Canada',label:'Isolated pickup fixture',
      items:[{sku_key:'ghk-cu-50mg',qty:2}],welcome_bac_reserved:false};
    const request = {checkout:{guest:true,delivery},address:{country:'CA'},pickup,
      items:[{id:'ghk-cu',size:'50mg',qty:1}]};
    const pricing = {pickup,delivery:{selection:delivery},bogo_campaign:{free_units:[{id:'ghk-cu',size:'50mg',qty:1}]}};
    const place = async id => db.query(`insert into public.commerce_invoices(id,customer_id,kind,request_data,pricing,discount_cents,shipping_cents)
      values($1,$2,'goods',$3::jsonb,$4::jsonb,0,0)`,[id,randomUUID(),JSON.stringify(request),JSON.stringify(pricing)]);
    for (const sku of ['GC-50-V','GK-50-V']) {
      await db.query('update public.pure_stock_items set archived=(sku<>$1)',[sku]);
      assert.equal(await available(2),true,sku+' exposes exactly two available physical units');
      assert.equal(await available(3),false,'availability does not exceed recorded stock');
      const invoiceId = randomUUID();
      await place(invoiceId);
      assert.equal((await stock()).find(row=>row.sku===sku).quantity,0,'one paid and one free vial reserve two units');
      assert.equal(await available(1),false,'reserved units are no longer available');
      const reservation = (await db.query('select qty,released_qty,review_qty from commerce_internal.waterloo_reservations where invoice_id=$1',[invoiceId])).rows[0];
      assert.deepEqual(reservation,{qty:2,released_qty:0,review_qty:0});
      await assert.rejects(place(randomUUID()),error=>error.message==='Pickup stock unavailable');
      assert.equal((await stock()).find(row=>row.sku===sku).quantity,0,'a rejected second order cannot reduce stock');
      await db.query("update public.commerce_invoices set status='void' where id=$1",[invoiceId]);
      assert.equal((await stock()).find(row=>row.sku===sku).quantity,2,'cancellation releases the same two units');
      assert.equal(await available(2),true);
    }
    for (const row of await stock()) {
      assert.equal(row.unit_cost,'1.23');assert.equal(row.currency,'CAD');assert.equal(row.quantity,2);
    }
  } finally { await db.close(); }
});
