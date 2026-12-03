'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {randomUUID}=require('node:crypto');
const {PGlite}=require('@electric-sql/pglite');
const pickup=require('../lib/local-pickup');

test('Toronto cutoff, weekends, daylight saving and future one-hour slots',()=>{
  for(const [now,first] of [
    ['2026-12-04T18:59:59Z','2026-12-04T19:00:00.000Z'],
    ['2026-12-04T19:00Z','2026-12-05T16:00:00.000Z'],
    ['2026-12-06T19:00Z','2026-12-07T14:00:00.000Z'],
    ['2026-03-07T19:00Z','2026-03-08T15:00:00.000Z'],
    ['2026-10-31T18:00Z','2026-11-01T16:00:00.000Z'],
    ['2026-07-07T13:00Z','2026-07-07T14:00:00.000Z']]){
    const windows=pickup.slots(now);
    assert.equal(windows[0].start,first);
    assert.ok(windows.every(w=>Date.parse(w.start)>Date.parse(now)&&Date.parse(w.end)-Date.parse(w.start)===3600000));
  }
  const windows=pickup.slots('2026-12-04T19:00Z');
  assert.equal(windows.at(-1).end,'2026-12-12T02:00:00.000Z');
  for(const bad of [null,'','2026-12-05T07:00:00.000Z'])assert.throws(()=>pickup.validateSelection({eligible:true,slots:windows},bad));
});

test('physical quantities and BAC gifts are checked against all local stock',async()=>{
  const lines=[{id:'ghk-cu',size:'50mg',qty:2},{id:'gift-bac-3',size:'3 mL',qty:1},{id:'bac-3',size:'3 mL',qty:1}];
  assert.deepEqual(pickup.requirements(lines),[{sku_key:'bac-3-3-ml',qty:2},{sku_key:'ghk-cu-50mg',qty:2}]);
  for(const qty of [0,-1,1.5,'1',100001,NaN])assert.throws(()=>pickup.requirements([{...lines[0],qty}]));
  const result=await pickup.availability({rpc:async()=>({data:[{sku_key:'ghk-cu-50mg',available:true}]})},lines);
  assert.equal(result.eligible,false);
  assert.deepEqual(result.slots,[]);
  assert.deepEqual(result.unavailable,[{id:'bac-3',size:'3 mL'}]);
  await assert.rejects(pickup.availability({rpc:async()=>({error:'offline'})},lines),{status:503});
});
