'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM,VirtualConsole} = require('jsdom');

const output = path.resolve(__dirname, '../public-build');
const read = name => fs.readFileSync(path.join(output,name),'utf8');
const storePaths = ['/shop','/bulk-orders','/subscribe-and-save','/coas'];
const supportPaths = ['/my-account','/track-order','/gift-cards','/contact','/faq','/partner-program'];
const hrefs = nodes => Array.from(nodes, node => node.getAttribute('href'));
const settle = () => new Promise(resolve => setImmediate(resolve));

function fixture(t, file, route) {
  const errors = [];
  const console = new VirtualConsole();
  console.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM(read(file),{url:'https://getpurelabs.com'+route,runScripts:'outside-only',virtualConsole:console});
  t.after(() => { dom.window.close(); assert.deepEqual(errors,[]); });
  return dom.window;
}

test('the published customer pages expose consistent shopping, help and account destinations through the new shell', t => {
  for (const file of ['index','shop','account','coas','subscribe-and-save','faq']) {
    const w = fixture(t,file+'.html',file==='index'?'/':'/'+file);
    const d = w.document;
    const menu = d.getElementById('fs-menu');
    const trigger = d.querySelector('header [data-fs-open="fs-menu"]');
    assert.ok(menu && trigger, file);
    assert.equal(trigger.getAttribute('aria-haspopup'),'dialog',file);
    assert.ok(menu.querySelector('#'+menu.getAttribute('aria-labelledby')), file);
    assert.deepEqual(hrefs(d.querySelectorAll('.fs-desktop-nav a')),storePaths,file);
    assert.deepEqual(hrefs(menu.querySelectorAll('.fs-menu-primary a')),storePaths,file);
    assert.deepEqual(hrefs(menu.querySelectorAll('.fs-menu-service a')),supportPaths,file);
    assert.ok(d.querySelector('.fs-dock a[href="/my-account"]'),file);
    assert.equal(d.querySelectorAll('main').length,1,file);
  }
});

test('the actual published shell opens and closes menu and search, and returns the chosen product strength', t => {
  const w = fixture(t,'index.html','/');
  const d = w.document;
  w.HTMLDialogElement.prototype.showModal = function() { this.open=true; };
  w.HTMLDialogElement.prototype.close = function() { this.open=false; this.dispatchEvent(new w.Event('close')); };
  w.eval(read('flagship/catalog-data.js'));
  w.eval(read('flagship/core.js'));
  const age = d.getElementById('fs-age');
  if (age?.open) {
    age.querySelector('[data-fs-accept]').click();
    assert.equal(age.open,false);
    assert.match(d.cookie,/pure_age=/);
  }
  const menu = d.getElementById('fs-menu');
  d.querySelector('header [data-fs-open="fs-menu"]').click();
  assert.equal(menu.open,true);
  menu.querySelector('[data-fs-close]').click();
  assert.equal(menu.open,false);
  const search = d.getElementById('fs-search');
  d.querySelector('header [data-fs-open="fs-search"]').click();
  assert.equal(search.open,true);
  const input = d.getElementById('fs-query');
  assert.equal(d.activeElement,input);
  input.value='BPC-157 10 mg';
  input.dispatchEvent(new w.Event('input',{bubbles:true}));
  const hit = d.querySelector('#fs-hits a');
  assert.ok(hit);
  assert.equal(new URL(hit.href).pathname,'/product/bpc-157');
  assert.equal(new URL(hit.href).searchParams.get('size'),'10mg');
  search.querySelector('[data-fs-close]').click();
  assert.equal(search.open,false);
});

test('the new account page mounts the real sign-in form and preserves edits across browser history restoration', async t => {
  const w = fixture(t,'account.html','/account/login');
  const d = w.document;
  const scripts = Array.from(d.scripts, script => new URL(script.src || '/',w.location).pathname);
  assert.ok(scripts.includes('/flagship/supabase.js'));
  assert.ok(scripts.indexOf('/flagship/supabase.js')<scripts.indexOf('/account.js'));
  assert.ok(d.querySelector('#account-root [data-account-loading]'));
  let sessions = 0;
  w.fetch = async url => {
    assert.equal(String(url),'/api/customer-config');
    return {ok:true,json:async () => ({supabaseUrl:'https://fixture.invalid',anonKey:'fixture'})};
  };
  w.supabase = {createClient:() => ({auth:{
    onAuthStateChange(){},getSession:async () => {sessions++; return {data:{session:null}};}
  }})};
  w.eval(read('account-navigation.js'));
  w.eval(read('account.js'));
  await settle();
  const root = d.getElementById('account-root');
  const email = root.querySelector('#login input[name=email]');
  assert.ok(email);
  assert.equal(root.querySelector('[data-account-loading]'),null);
  assert.ok(root.querySelector('#login input[autocomplete=current-password]'));
  assert.ok(root.querySelector('#google-signin'));
  email.value='fixture@example.test';
  w.dispatchEvent(new w.PageTransitionEvent('pageshow',{persisted:true}));
  await settle();
  assert.equal(sessions,2);
  assert.equal(root.querySelector('#login input[name=email]'),email);
  assert.equal(email.value,'fixture@example.test');
});
