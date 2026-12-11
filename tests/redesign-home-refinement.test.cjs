'use strict';
const {deliveryInputs} = require('../redesign/integration/public-assets.cjs');
const {deliveryAssets} = require('../redesign/release-manifest.json');
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');

function shop(t) {
  const dom=new JSDOM(fs.readFileSync(path.join(__dirname,'../public-build/__pure_design/pages/shop/index.html'),'utf8'),{
    url:'https://pure.example.test/shop',runScripts:'outside-only',pretendToBeVisual:true
  });
  t.after(()=>dom.window.close());
  return dom.window;
}

test('announcement repeats are excluded from tab order and dismissal preserves navigation',t=>{
  const w=shop(t),d=w.document;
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
