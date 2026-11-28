'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { PGlite } = require('@electric-sql/pglite');
const migrationDir = path.join(__dirname, '../supabase/migrations');
const owner = createHash('sha256').update('studio-owner').digest('hex');
const other = createHash('sha256').update('studio-other-admin').digest('hex');
const team = createHash('sha256').update('studio-team').digest('hex');
const model = 'fixture/model';

async function database() {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      alter default privileges in schema public grant execute on functions to anon,authenticated;`);
    for (const file of ['20261117192716_pure_passwordless_admin_sessions.sql',
      '20261117204240_pure_admin_password_setup.sql','20261128213908_pure_admin_team_accounts.sql',
      '20261128220258_pure_admin_team_management.sql','20261128233428_pure_admin_studio.sql']) {
      await db.exec(fs.readFileSync(path.join(migrationDir, file), 'utf8'));
    }
    await db.query(`insert into pure_admin.accounts(owner_hash,username,role,email) values
      ($1,'studio_owner','ADMIN',null),($2,'studio_other','ADMIN',null),($3,'studio_team','TEAM','team@example.test')`, [owner,other,team]);
    await db.exec('set role service_role');
    return db;
  } catch (error) { await db.close(); throw error; }
}
async function create(db, actor = owner, settings = {}) {
  return (await db.query('select public.pure_admin_studio_save_thread($1,null,null,$2,$3,$4,$5) result',
    [actor,settings.title ?? null,settings.focus ?? null,settings.model ?? model,settings.context ?? null])).rows[0].result;
}
async function get(db, id, actor = owner) {
  return (await db.query('select public.pure_admin_studio_get_thread($1,$2) result', [actor,id])).rows[0].result;
}
async function list(db, actor = owner) {
  return (await db.query('select public.pure_admin_studio_list_threads($1) result', [actor])).rows[0].result;
}
async function save(db, thread, settings, actor = owner) {
  return (await db.query('select public.pure_admin_studio_save_thread($1,$2,$3,$4,$5,$6,$7) result',
    [actor,thread.id,thread.version,settings.title ?? null,settings.focus ?? null,settings.model ?? null,settings.context ?? null])).rows[0].result;
}
async function remove(db, thread, actor = owner) {
  return (await db.query('select public.pure_admin_studio_delete_thread($1,$2,$3) result', [actor,thread.id,thread.version])).rows[0].result;
}
async function begin(db, thread, request = randomUUID(), text = 'Plan the next fulfillment steps.', actor = owner, selectedModel = model) {
  return (await db.query('select public.pure_admin_studio_begin_turn($1,$2,$3,$4,$5,$6) result',
    [actor,thread.id,thread.version,request,text,selectedModel])).rows[0].result;
}
async function finish(db, thread, request, content = 'Review the outstanding orders.', status = 'completed', actor = owner, usage = {}) {
  return (await db.query('select public.pure_admin_studio_finish_turn($1,$2,$3,$4,$5,$6,$7::jsonb) result',
    [actor,thread.id,request,content,model,status,JSON.stringify(usage)])).rows[0].result;
}

test('Studio tables and functions are private RLS resources executable only by service_role', { timeout: 60000 }, async () => {
  const db = await database();
  try {
    const signatures = [
      'public.pure_admin_studio_list_threads(text)','public.pure_admin_studio_get_thread(text,uuid)',
      'public.pure_admin_studio_save_thread(text,uuid,integer,text,text,text,text)',
      'public.pure_admin_studio_delete_thread(text,uuid,integer)',
      'public.pure_admin_studio_begin_turn(text,uuid,integer,uuid,text,text)',
      'public.pure_admin_studio_finish_turn(text,uuid,uuid,text,text,text,jsonb)',
      'pure_admin.studio_assert_admin(text)','pure_admin.studio_thread_json(uuid)','pure_admin.studio_expire_turn(uuid)'
    ];
    for (const role of ['anon','authenticated','service_role']) {
      for (const signature of signatures) assert.equal((await db.query("select has_function_privilege($1,$2,'EXECUTE') allowed", [role,signature])).rows[0].allowed, role === 'service_role');
      for (const table of ['studio_threads','studio_requests']) {
        assert.equal((await db.query("select has_table_privilege($1,$2,'SELECT') allowed", [role,'pure_admin.' + table])).rows[0].allowed, role === 'service_role');
      }
    }
    assert.ok((await db.query("select relrowsecurity from pg_class where oid in ('pure_admin.studio_threads'::regclass,'pure_admin.studio_requests'::regclass)")).rows.every(row => row.relrowsecurity));
    assert.ok((await db.query("select prosecdef from pg_proc where proname like '%studio%'")).rows.every(row => !row.prosecdef));
    await db.exec('reset role');
    for (const role of ['anon','authenticated']) {
      await db.exec('set role ' + role);
      await assert.rejects(list(db), { code:'42501' });
      await assert.rejects(db.query('select * from pure_admin.studio_threads'), { code:'42501' });
      await db.exec('reset role');
    }
  } finally { await db.close(); }
});

test('threads are owner-isolated and every RPC rechecks active ADMIN role', { timeout: 60000 }, async () => {
  const db = await database();
  try {
    const own = await create(db), foreign = await create(db,other);
    assert.equal((await list(db)).length,1); assert.equal((await list(db))[0].id,own.id);
    assert.equal(Object.hasOwn(own,'owner_hash'),false);
    assert.equal(Object.hasOwn((await list(db))[0],'messages'),false);
    for (const operation of [() => get(db,foreign.id), () => save(db,foreign,{title:'Forbidden'}),
      () => remove(db,foreign), () => begin(db,foreign), () => finish(db,foreign,randomUUID())]) await assert.rejects(operation(), { code:'P0002' });
    await assert.rejects(create(db,team), { code:'42501' });
    const request = randomUUID(); await begin(db,own,request);
    await db.query('update pure_admin.accounts set active=false where owner_hash=$1',[owner]);
    for (const operation of [() => list(db), () => get(db,own.id), () => save(db,own,{title:'Denied'}),
      () => remove(db,own), () => begin(db,own), () => finish(db,own,request)]) await assert.rejects(operation(), { code:'42501' });
    await db.query("update pure_admin.accounts set active=true,role='TEAM',email='former@example.test' where owner_hash=$1",[owner]);
    await assert.rejects(list(db), { code:'42501' });
    await assert.rejects(finish(db,own,request), { code:'42501' });
    assert.equal((await db.query('select status from pure_admin.studio_requests where request_id=$1',[request])).rows[0].status,'running');
  } finally { await db.close(); }
});

test('metadata uses optimistic versions and cannot overwrite or delete a running generation', { timeout: 60000 }, async () => {
  const db = await database();
  try {
    const original = await create(db,owner,{title:'Supplier plan',focus:'suppliers',context:'Current supplier background.'});
    const updated = await save(db,original,{title:'Updated supplier plan',context:'Updated background.'});
    assert.equal(updated.version,2); assert.equal(updated.focus,'suppliers');
    await assert.rejects(save(db,original,{title:'Stale overwrite'}), { code:'40001' });
    await assert.rejects(remove(db,original), { code:'40001' });
    assert.equal((await save(db,updated,{title:'Updated supplier plan'})).version,2,'no-op metadata preserves version');
    const running = await begin(db,updated);
    await assert.rejects(save(db,running.thread,{context:'Mid-response edit'}), { code:'40001' });
    await assert.rejects(remove(db,running.thread), { code:'40001' });
    const done = await finish(db,updated,running.thread.active_request);
    assert.equal(done.messages.length,2); assert.equal(done.active_request,null); assert.equal(done.version,4);
    assert.equal(await remove(db,done),true);
    await assert.rejects(get(db,done.id), { code:'P0002' });
  } finally { await db.close(); }
});

test('a client request authorizes only one generation, checks duplicate input before CAS and retains replay tombstones after delete', { timeout: 60000 }, async () => {
  const db = await database();
  try {
    const thread = await create(db), request = randomUUID();
    const [first,replay] = await Promise.all([begin(db,thread,request),begin(db,thread,request)]);
    assert.deepEqual([first.started,replay.started].sort(),[false,true]);
    assert.equal((await get(db,thread.id)).messages.length,1);
    await assert.rejects(begin(db,thread,request,'Different input'), { code:'23505' });
    await assert.rejects(begin(db,thread,request,undefined,owner,'another/model'), { code:'23505' });
    const otherThread = await create(db);
    await assert.rejects(begin(db,otherThread,request), { code:'23505' });
    assert.equal((await get(db,otherThread.id)).messages.length,0);
    await assert.rejects(begin(db,thread,randomUUID()), { code:'40001' });
    const completed = await finish(db,thread,request);
    const duplicate = await begin(db,thread,request);
    assert.equal(duplicate.started,false); assert.equal(duplicate.status,'completed');
    assert.equal(duplicate.thread.messages.length,2);
    assert.deepEqual((await finish(db,thread,request,'Duplicate answer')).messages,completed.messages);
    await remove(db,completed);
    await assert.rejects(begin(db,otherThread,request), { code:'23505' });
    const record = (await db.query('select * from pure_admin.studio_requests where request_id=$1',[request])).rows[0];
    assert.equal(record.status,'completed'); assert.equal(record.thread_id,thread.id);
    assert.equal(Object.hasOwn(record,'content'),false); assert.equal(Object.hasOwn(record,'user_text'),false);
  } finally { await db.close(); }
});

test('generation leases last 330 seconds, expire into a durable failure and fence late workers from a later turn', { timeout: 60000 }, async () => {
  const db = await database();
  try {
    const thread = await create(db), request = randomUUID();
    const running = await begin(db,thread,request);
    const remaining = Date.parse(running.thread.lease_expires_at)-Date.parse(running.thread.updated_at);
    assert.equal(remaining,330000);
    await db.query("update pure_admin.studio_threads set lease_expires_at=now()-interval '1 second' where id=$1",[thread.id]);
    const expired = await get(db,thread.id);
    assert.equal(expired.active_request,null); assert.equal(expired.lease_expires_at,null);
    assert.equal(expired.messages.length,2); assert.equal(expired.messages[1].status,'failed');
    assert.equal(expired.messages[1].reason,'lease_expired'); assert.equal(expired.messages[1].content,'');
    const replay = await begin(db,thread,request);
    assert.equal(replay.started,false); assert.equal(replay.status,'failed');
    const nextRequest = randomUUID(), next = await begin(db,expired,nextRequest,'Continue after the timeout.');
    const late = await finish(db,thread,request,'Late output must not overwrite the current response.');
    assert.equal(late.active_request,nextRequest); assert.equal(late.messages.length,3);
    assert.equal(late.version,next.thread.version);
    const done = await finish(db,thread,nextRequest,'The new response.');
    assert.equal(done.messages.length,4); assert.equal(done.messages[3].content,'The new response.');
    const thirdRequest = randomUUID(); await begin(db,done,thirdRequest,'One more turn.');
    await db.query("update pure_admin.studio_threads set lease_expires_at=now()-interval '1 second' where id=$1",[thread.id]);
    const summary = (await list(db))[0];
    assert.equal(summary.active_request,null); assert.equal(summary.message_count,6,'list also releases expired leases');
  } finally { await db.close(); }
});

test('empty failed/stopped responses and partial stopped output persist coherently without duplicate retries', { timeout: 60000 }, async () => {
  const db = await database();
  try {
    let thread = await create(db);
    for (const [status,content] of [['failed',''],['stopped',''],['stopped','A partial response.']]) {
      const request = randomUUID(); await begin(db,thread,request);
      if (status==='failed') await assert.rejects(finish(db,thread,request,'','completed'), { code:'22023' });
      thread = await finish(db,thread,request,content,status,owner,{prompt_tokens:100,completion_tokens:4});
      assert.equal(thread.active_request,null);
      assert.equal(thread.messages.at(-1).status,status); assert.equal(thread.messages.at(-1).content,content);
      assert.deepEqual(thread.messages.at(-1).usage,{prompt_tokens:100,completion_tokens:4});
      assert.equal((await begin(db,thread,request)).started,false,'retry needs a fresh request identifier');
    }
    assert.equal(thread.messages.length,6);
  } finally { await db.close(); }
});

test('bounded metadata, input, UTF-8 output, usage and thread counts reject excessive data before mutation', { timeout: 60000 }, async () => {
  const db = await database();
  try {
    for (const settings of [{title:'x'.repeat(121)},{focus:'arbitrary'},{context:'x'.repeat(12001)},
      {model:'x'.repeat(201)},{model:'bad\nmodel'}]) await assert.rejects(create(db,owner,settings), { code:'22023' });
    let thread = await create(db), request = randomUUID();
    for (const text of ['', ' ', 'x'.repeat(16001)]) await assert.rejects(begin(db,thread,request,text), { code:'22023' });
    assert.equal((await get(db,thread.id)).messages.length,0);
    await begin(db,thread,request,'😀'.repeat(16000));
    await assert.rejects(finish(db,thread,request,'😀'.repeat(16001)), { code:'22023' });
    await assert.rejects(finish(db,thread,request,'Text','completed',owner,{detail:'x'.repeat(5000)}), { code:'22023' });
    thread=await finish(db,thread,request,'😀'.repeat(16000));
    assert.equal(Buffer.byteLength(thread.messages[1].content,'utf8'),64000);
    await db.query("insert into pure_admin.studio_threads(owner_hash,title) select $1,'Additional '||n from generate_series(1,99) n",[owner]);
    await assert.rejects(create(db), { code:'54000' });
    assert.equal((await list(db)).length,100);
  } finally { await db.close(); }
});

test('message and byte retention caps preserve full history and reject a new paid turn before appending anything', { timeout: 60000 }, async () => {
  const db = await database();
  try {
    let thread = await create(db);
    for (let index=0;index<100;index++) {
      const request=randomUUID();
      await begin(db,thread,request,'Message '+index);
      thread=await finish(db,thread,request,'Answer '+index);
    }
    assert.equal(thread.messages.length,200);
    assert.equal(thread.messages[0].content,'Message 0'); assert.equal(thread.messages.at(-1).content,'Answer 99');
    const blocked=randomUUID();
    await assert.rejects(begin(db,thread,blocked,'One more message.'), { code:'54000' });
    assert.equal((await get(db,thread.id)).version,thread.version);
    assert.equal((await db.query('select count(*)::int count from pure_admin.studio_requests where request_id=$1',[blocked])).rows[0].count,0);
    let bytesThread=await create(db);
    for(let index=0;index<3;index++) {
      const request=randomUUID(); await begin(db,bytesThread,request,'Long response '+index);
      bytesThread=await finish(db,bytesThread,request,'"'.repeat(64000));
    }
    assert.equal(bytesThread.messages.length,6,'JSON-escaped output still fits the binary storage budget');
    await assert.rejects(begin(db,bytesThread,randomUUID(),'Exceeds the reserved response capacity.'), { code:'54000' });
    assert.equal((await get(db,bytesThread.id)).messages.length,6,'history is never silently pruned');
  } finally { await db.close(); }
});
