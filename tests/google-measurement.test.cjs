'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');
const source = fs.readFileSync('pure-google-tag.js', 'utf8');
const origin = 'https://getpurelabs.com';
const measurementOrigin = 'https://measure.getpurelabs.com';
function load(path, {referrer, privacy, product = false, home = false, embedded = false, host = origin} = {}) {
  const {window} = new JSDOM('<head></head>', {url: host + path, referrer, runScripts: 'outside-only'});
  if (home) window.document.head.innerHTML = '<template id="pure-home-google-install"><script async src="https://www.googletagmanager.com/gtm.js?id=GTM-P526ZF8Q"></script></template>';
  if (embedded) window._top = {};
  if (privacy) Object.defineProperty(window.navigator, privacy, {value: privacy === 'doNotTrack' ? '1' : true});
  if (product) {
    const loader = window.document.createElement('script');
    loader.setAttribute('data-product-page', '');
    Object.defineProperty(window.document, 'currentScript', {value: loader});
  }
  window.eval(source);
  window.eval(source);
  const scripts = Array.from(window.document.scripts, script => script.src);
  const events = JSON.parse(JSON.stringify(Array.from(window.dataLayer || [], argumentsArray => Array.from(argumentsArray))));
  const frames = Array.from(window.document.querySelectorAll('iframe'), frame => ({
    src: frame.src, sandbox: frame.getAttribute('sandbox'), referrerPolicy: frame.referrerPolicy
  }));
  window.close();
  return {scripts, events, frames};
}
test('only the isolated measurement page loads the Merchant Center tag once, after privacy defaults', () => {
  for (const [path, options] of [['/merchant-landing.html', {embedded:true, host:measurementOrigin}], ['/merchant-landing.html?srsltid=abc', {embedded:true, host:measurementOrigin}]]) {
    const {scripts, events} = load(path, options);
    assert.deepEqual(scripts, ['https://www.googletagmanager.com/gtm.js?id=GTM-P526ZF8Q']);
    assert.deepEqual(events[0], ['consent', 'default', {analytics_storage:'denied', ad_storage:'denied', ad_user_data:'denied', ad_personalization:'denied'}]);
    assert.equal(events.at(-2)[0], 'js');
    assert.deepEqual(events.at(-1).slice(0,2), ['config', 'MC-EV20X6W2XL']);
  }
});
test('private routes, sensitive URLs, preview hosts, and privacy preferences skip measurement', () => {
  for (const path of ['/account', '/purchase-confirmation.html', '/product/bpc-157', '/shop/browse?q=product', '/pay.html?invoice=ABC',
    '/?email=buyer@example.com', '/#access_token=private', '/purchase-confirmation.html?session_id=ABC']) {
    assert.deepEqual(load(path).scripts, [], path);
  }
  for (const options of [{privacy:'globalPrivacyControl'}, {privacy:'doNotTrack'}, {host:'https://example.vercel.app'}]) {
    assert.deepEqual(load('/shop', options).frames, []);
  }
  assert.deepEqual(load('/purchase-confirmation.html', {referrer:origin+'/'}).scripts, []);
});

test('product and campaign landings expose only a clean frame and the validated click ID', () => {
  for (const [path, options] of [
    ['/?srsltid=google123', {}],
    ['/shop?srsltid=google123', {referrer:origin+'/pay.html?invoice=private'}],
    ['/product/bpc-157?size=5mg&srsltid=google123&utm_campaign=private', {product:true}],
    ['/shop?utm_medium=organic&utm_source=buyer%40example.org&srsltid=google123', {}]
  ]) {
    const result = load(path, options);
    assert.deepEqual(result.scripts, []);
    assert.deepEqual(result.frames, [{src:measurementOrigin+'/merchant-landing.html?srsltid=google123', sandbox:'allow-scripts allow-same-origin', referrerPolicy:'no-referrer'}]);
  }
  for (const path of ['/product/bpc-157?token=private', '/product/bpc-157?srsltid=person%40example.org', '/shop?utm_source=google#credential']) {
    assert.deepEqual(load(path, {product:true}).frames, []);
  }
});
test('receipt accepts one verified-shape purchase message from the first-party parent only', () => {
  const {window} = new JSDOM('<head></head>', {url:measurementOrigin+'/merchant-landing.html', runScripts:'outside-only'});
  const acknowledgements=[];
  const parent={postMessage:(data, target)=>acknowledgements.push([data.type,target])};
  window._top=parent;
  window._parent=parent;
  window.eval(source);
  const transaction_id='4'.repeat(64);
  const good={type:'pure-merchant-purchase', transaction_id, value:12.34, currency:'CAD', email:'discard'};
  function send(data, sender=parent, senderOrigin=origin) {
    window.dispatchEvent(new window.MessageEvent('message', {data, source:sender, origin:senderOrigin}));
  }
  send(good, parent, 'https://invalid.test');
  send(good, {}, origin);
  send({...good, value:-1});
  send({...good, transaction_id:'private@example.org'});
  send(good); send(good); send({...good, transaction_id:'8'.repeat(64)});
  const purchases=window.dataLayer.filter(entry=>entry[0]==='event');
  assert.equal(purchases.length,1);
  assert.deepEqual(JSON.parse(JSON.stringify(purchases[0][2])), {transaction_id,value:12.34,currency:'CAD',page_location:origin+'/purchase-confirmation.html'});
  assert.deepEqual(acknowledgements,[['pure-merchant-purchase-queued',origin],['pure-merchant-purchase-queued',origin]]);
  window.close();
});
test('the measurement host can serve only its two static assets', () => {
  const rule = require('../vercel.json').routes[0];
  assert.equal(rule.status,404);
  assert.deepEqual(rule.has,[{type:'host',value:'measure.getpurelabs.com'}]);
  const blocked = new RegExp(rule.src);
  for (const path of ['/', '/index.html', '/admin-orders.html', '/api/checkout', '/account', '/shop', '/merchant-landing.html/foo']) {
    assert.equal(blocked.test(path),true,path);
  }
  for (const path of ['/merchant-landing.html','/pure-google-tag.js']) assert.equal(blocked.test(path),false,path);
});

test('ordinary homepage loads the direct container once with automatic customer data collection disabled', () => {
  const {scripts, frames, events} = load('/', {home:true, referrer:'https://www.google.com/'});
  assert.deepEqual(scripts, ['https://www.googletagmanager.com/gtm.js?id=GTM-P526ZF8Q']);
  assert.deepEqual(frames, []);
  assert.equal(events.find(e=>e[0]==='consent')[2].ad_user_data, 'denied');
  assert.ok(events.some(e=>e[0]==='set' && e[1]==='allow_enhanced_conversions' && e[2]===false));
  for (const [path, options] of [
    ['/',{privacy:'doNotTrack'}], ['/',{privacy:'globalPrivacyControl'}], ['/',{referrer:origin+'/pay.html?invoice=private'}],
    ['/?token=private',{}], ['/#auth',{}], ['/account',{}], ['/product/example',{product:true}]
  ]) assert.deepEqual(load(path,{...options,home:true}).scripts, [], path);
});
