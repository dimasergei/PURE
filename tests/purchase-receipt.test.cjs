const { readFileSync } = require('node:fs');
const { webcrypto } = require('node:crypto');
const { runInNewContext } = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');

const script = readFileSync(require.resolve('../purchase-receipt.js'), 'utf8');
const measurementOrigin = 'https://measure.getpurelabs.com';
const id = '80000000-0000-4000-8000-000000000002';

function fixture() {
  const entries = new Map(), frames = [], messages = [], handlers = new Set();
  const context = {
    location: new URL('https://getpurelabs.com/pay.html?invoice=' + id + '&payment_intent_client_secret=secret'),
    navigator: {}, crypto: webcrypto, TextEncoder, URL,
    window: {
      addEventListener:(_event, cb)=>handlers.add(cb),
      removeEventListener:(_event, cb)=>handlers.delete(cb)
    },
    sessionStorage: {setItem:(k,v)=>entries.set(k,v), getItem:k=>entries.get(k)??null, removeItem:k=>entries.delete(k)},
    document: {
      createElement:tag=>({tag, setAttribute(k,v){this[k]=v}, contentWindow:{postMessage:(...args)=>messages.push(args)}}),
      body:{append(frame){frames.push(frame);frame.onload();}}
    }
  };
  const load = () => runInNewContext(script,context);
  load();
  return {context, load, entries, frames, messages, handlers, bridge:context.window.PurePurchase};
}
const paid = {id, status:'paid', cents:1595, currency:'CAD'};

test('a verified live checkout sends only anonymous purchase fields to an isolated measurement origin and deduplicates acknowledged returns',async()=>{
  const {context,load,frames,messages,handlers,bridge}=fixture();
  await bridge.confirmed(paid,true);
  bridge.begin(id,'CARDTEST');
  await bridge.confirmed(paid,true);
  assert.equal(frames.length,0);
  bridge.begin(id,'');
  for(const status of ['pending','accepted','void','refunded','failed']) await bridge.confirmed({...paid,status},true);
  await bridge.confirmed(paid,false);
  assert.equal(frames.length,0);
  await Promise.all([bridge.confirmed(paid,true),bridge.confirmed(paid,true)]);
  assert.equal(frames.length,1);
  const frame=frames[0];
  assert.equal(frame.tag,'iframe');
  assert.equal(frame.src,measurementOrigin+'/merchant-landing.html');
  assert.equal(frame.sandbox,'allow-scripts allow-same-origin');
  assert.equal(frame.referrerPolicy,'no-referrer');
  const [message,target]=messages[0];
  assert.equal(target,measurementOrigin);
  assert.deepEqual(Object.keys(message).sort(),['currency','transaction_id','type','value']);
  assert.equal(message.value,15.95);
  assert.equal(message.currency,'CAD');
  assert.match(message.transaction_id,/^[0-9a-f]{64}$/);
  const data={type:'pure-merchant-purchase-queued',transaction_id:message.transaction_id};
  for(const handler of [...handlers]) {
    handler({data,source:{},origin:measurementOrigin});
    handler({data,source:frame.contentWindow,origin:'https://getpurelabs.com'});
  }
  assert.equal(handlers.size,1);
  for(const handler of [...handlers]) handler({data,source:frame.contentWindow,origin:measurementOrigin});
  assert.equal(handlers.size,0);
  load();
  await context.window.PurePurchase.confirmed(paid,true);
  assert.equal(frames.length,1);
});

test('opt-out, preview host, blocked storage, and invalid totals never trigger a purchase',async()=>{
  for(const modify of [c=>{c.navigator.globalPrivacyControl=true},c=>{c.location=new URL('https://preview.example/pay.html')},
    c=>{c.sessionStorage.setItem=()=>{throw Error('disabled')}}]){
    const {context,bridge,frames}=fixture();modify(context);bridge.begin(id,'');await bridge.confirmed(paid,true);
    assert.equal(frames.length,0);
  }
  const {bridge,frames}=fixture();bridge.begin(id,'');await bridge.confirmed({...paid,cents:0},true);
  assert.equal(frames.length,0);
});
