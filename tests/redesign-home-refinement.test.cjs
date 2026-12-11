'use strict';
const {deliveryInputs} = require('../redesign/integration/public-assets.cjs');
const {deliveryAssets} = require('../redesign/release-manifest.json');
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');

function home(t) {
  const dom=new JSDOM(fs.readFileSync(path.join(__dirname,'../public-build/index.html'),'utf8'),{
    url:'https://pure.example.test/',runScripts:'outside-only',pretendToBeVisual:true
  });
  t.after(()=>dom.window.close());
  return dom.window;
}

test('home keeps the lot example tied to the validated supplier report and the search form usable without JS',t=>{
  const {document:d}=home(t);
  const row=d.querySelector('.sample-evidence');
  assert.match(row.textContent,/99\.23%/);
  assert.match(row.textContent,/KIZN072426/);
  assert.equal(row.querySelector('a[target="_blank"]').href,d.getElementById('hero-lab-sample').href);
  assert.equal(d.getElementById('home-report').getAttribute('action'),'/coas');
  assert.equal(d.querySelector('#home-report input').name,'q');
  assert.equal(d.querySelectorAll('.faq-home details').length,6);
  assert.equal(d.querySelectorAll('.process-steps .process-picture').length,4);
  assert.equal(d.querySelectorAll('main h1').length,1);
  for (const route of ['/service-directory','/payment-options','/medical-disclaimer','/shipping-protection']) {
    assert.ok(d.querySelector('.pure-site-footer a[href="'+route+'"]'));
  }
});

test('announcement repeats are excluded from tab order and dismissal preserves navigation',t=>{
  const w=home(t),d=w.document;
  const notice=d.querySelector('.pure-site-announcement');
  const close=notice.querySelector('button[data-notice-close]');
  assert.equal(close.hidden,true);
  assert.equal(notice.querySelectorAll('.pure-notice-group').length,1);
  w.HTMLMediaElement.prototype.pause=()=>{};
  w.HTMLMediaElement.prototype.play=async()=>{};
  const clients = [...d.querySelectorAll('script[src]')].filter(script => deliveryInputs(script, deliveryAssets)
    .some(src => src.startsWith('/storefront-navigation.js') || src.includes('/navigation.')))
    .map(script => script.getAttribute('src'));
  assert.equal(clients.length,2);
  for (const src of clients) w.eval(fs.readFileSync(path.join(__dirname,'../public-build',src.split('?')[0]),'utf8'));
  assert.equal(close.hidden,false);
  const copy=notice.querySelector('[aria-hidden="true"].pure-notice-group');
  assert.ok(copy);
  for(const link of copy.querySelectorAll('a')) assert.equal(link.tabIndex,-1);
  close.click();
  assert.equal(notice.hidden,true);
  assert.ok(d.body.classList.contains('pure-notice-dismissed'));
  assert.equal(d.activeElement,d.querySelector('.pure-site-header .pure-site-brand'));
  d.querySelector('.pure-site-menu-toggle').click();
  assert.equal(d.querySelector('.pure-site-menu-toggle').getAttribute('aria-expanded'),'true');
});

test('the sample result animates on entry, settles exactly, and stops when motion is reduced',t=>{
  const w=home(t),d=w.document;
  let nextFrame, change;
  const seen=new Map();
  w.matchMedia=()=>({matches:false, addEventListener(type,fn){change=fn;}});
  w.IntersectionObserver=class{
    constructor(fn){this.fn=fn;}
    observe(el){seen.set(el,this.fn);}
    unobserve(){} disconnect(){}
  };
  w.requestAnimationFrame=fn=>{nextFrame=fn;return 1;};
  w.cancelAnimationFrame=()=>{nextFrame=null;};
  w.HTMLMediaElement.prototype.pause=()=>{};
  w.eval(fs.readFileSync(path.join(__dirname,'../redesign/client/motion.js'),'utf8'));
  const result=d.querySelector('[data-sample-result]'),hero=d.querySelector('.hero');
  assert.equal(result.previousElementSibling.textContent,'99.23%');
  const enter=seen.get(result);
  enter([{target:result,isIntersecting:true},{target:hero,isIntersecting:false}]);
  assert.ok(hero.classList.contains('hero-resting'));
  nextFrame(w.performance.now()+30);
  assert.ok(parseFloat(result.textContent)<99.23);
  nextFrame(w.performance.now()+201);
  assert.equal(result.textContent,'99.23%');
  change({matches:true});
  assert.equal(result.textContent,'99.23%');
});

test('every legacy home jump exposes a unique meaningful destination without script', t => {
  const {document:d} = home(t);
  const links = {catalog:'/shop/research-peptides', coas:'/coas', bulk:'/volume-pricing',
    subscribe:'/subscribe-and-save', memberships:'/memberships', pickup:'/shipping-policy'};
  for (const [id, href] of Object.entries(links)) {
    assert.equal(d.querySelectorAll('#' + id).length, 1);
    const target = d.getElementById(id);
    assert.ok(d.querySelector('.home-section-links a[href="#' + id + '"]'));
    const link = target.matches('a') ? target : target.closest('section').querySelector('a[href="' + href + '"]');
    assert.equal(link.getAttribute('href'), href);
  }
  assert.ok(d.querySelector('.faq-home a[href="/shop/supplies"]'));
  assert.equal(d.querySelector('.hero h1').textContent, 'PURE Labs Research peptides.');
  assert.equal(d.querySelector('.hero .eyebrow').textContent, 'getpurelabs.com · Waterloo, Ontario');
  assert.ok(d.querySelector('.hero a[href="/start"]'));
});

test('restored home bookmarks correct a late scroll and yield to direct input', t => {
  const w = home(t);
  const target = w.document.getElementById('memberships');
  const header = w.document.querySelector('[data-pure-site-header]');
  w.history.replaceState(null, '', '#memberships');
  w.performance.getEntriesByType = () => [{type: 'back_forward'}];
  w.requestAnimationFrame = callback => { callback(0); return 1; };
  let top = 0;
  target.getBoundingClientRect = () => ({top});
  header.getBoundingClientRect = () => ({bottom: 129});
  target.scrollIntoView = () => { top = 145; };
  w.eval(fs.readFileSync(path.join(__dirname, '../redesign/client/navigation.js'), 'utf8'));

  w.dispatchEvent(new w.Event('pageshow'));
  assert.equal(w.document.activeElement, target);
  assert.equal(top, 145);
  top = 4;
  w.dispatchEvent(new w.Event('scroll'));
  assert.equal(top, 145, 'the browser restored an offset behind the sticky header');

  w.dispatchEvent(new w.Event('pageshow'));
  w.dispatchEvent(new w.WheelEvent('wheel'));
  top = -200;
  w.dispatchEvent(new w.Event('scroll'));
  assert.equal(top, -200, 'visitors can scroll away from the restored bookmark');
});
