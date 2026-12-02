'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const {publishCheckoutEntries} = require('../scripts/checkout-entries.cjs');
const routing = require('../vercel.json');

test('checkout entry responses identify the route before scripts and retain the complete compiled account runtime', t => {
 const out = fs.mkdtempSync(path.join(os.tmpdir(),'pure-checkout-shells-'));
 t.after(()=>fs.rmSync(out,{recursive:true,force:true}));
 const account = fs.readFileSync(path.resolve('public-build/account.html'),'utf8');
 fs.writeFileSync(path.join(out,'account.html'),account);
 publishCheckoutEntries(out);
 const original = new JSDOM(account);
 const runtime = doc=>Array.from(doc.scripts,node=>node.outerHTML);
 t.after(()=>original.window.close());
 for(const [route,title] of [['/checkout','Checkout'],['/bulk-orders/checkout','Bulk checkout']]){
  const target=routing.rewrites.find(rule=>rule.source===route).destination;
  assert.equal(routing.redirects.find(rule=>rule.source===target)?.destination,route);
  const dom=new JSDOM(fs.readFileSync(path.join(out,target.slice(1)),'utf8'));
  const doc=dom.window.document;
  t.after(()=>dom.window.close());
  assert.equal(doc.title,title+' | PURE');
  assert.equal(doc.querySelector('#account-root #direct-checkout-root h1').textContent,title);
  assert.equal(doc.querySelectorAll('h1').length,1);
  assert.ok(doc.querySelector('#direct-checkout-root [role=status][data-checkout-loading]'));
  assert.ok(doc.body.classList.contains('ap-checkout-page'));
  assert.match(doc.querySelector('meta[name=robots]').content,/noindex/);
  assert.deepEqual(runtime(doc),runtime(original.window.document));
 }
 assert.equal(fs.readFileSync(path.join(out,'account.html'),'utf8'),account);
});
