'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const account=fs.readFileSync(path.join(root,'account.js'),'utf8');
const {JSDOM}=require('jsdom');
const frame=require('../lib/storefront-frame.cjs');
const {renderSupportPage}=require('../scripts/atlas-support.cjs');

test('tracking route requires authentication and preserves return URL',()=>{
 assert.match(account,/if\(p==='\/account\/tracking'\)\{if\(!user\)return go\('\/account\/login\?returnTo=%2Faccount%2Ftracking'\);return tracking\(\);\}/);
 assert.match(account,/\['Tracking','\/account\/tracking'\]/);
});
test('tracking searches only existing authenticated customer API data',()=>{
 assert.match(account,/async function tracking\(\)/);
 assert.match(account,/const data=await api\(\)/);
 assert.match(account,/const matches=ordersList\.filter/);
 assert.match(account,/matches\.map\(card\)/);
 assert.doesNotMatch(account,/\/api\/tracking\?order|fetch\(.*tracking_number/);
});
test('public storefront links to private tracking by email without putting customer details in the URL',()=>{
 const shell=JSDOM.fragment(frame.header+frame.footer);
 for(const surface of ['header','footer']){
  assert.ok(shell.querySelector(surface+' a[href="/track-order"]'));
 }
 assert.ok([...shell.querySelectorAll('a[href^="/track-order"]')].every(a=>a.getAttribute('href')==='/track-order'));
 const tracking=new JSDOM(renderSupportPage('<!doctype html><html><body><main></main></body></html>','track-order',require('../lib/public-site-facts.json')));
 const main=tracking.window.document.querySelector('main');
 const form=main.querySelector('form#ap-track-order-form');
 assert.equal(form.method,'post');
 assert.ok(form.querySelector('[name=order_number][required]'));
 assert.ok(form.querySelector('[name=email][type=email][required]'));
 assert.ok(form.querySelector('[role=status]'));
 assert.ok(main.querySelector('a[href="/account/purchases"]'));
 tracking.window.close();
});
