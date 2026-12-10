'use strict';

// Run against a completed release. Execute the scripts referenced by the actual
// route destination in parser/defer order, isolated from authentication and payments.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM, ResourceLoader, VirtualConsole} = require('jsdom');
const displayLocaleResponse = require('./display-locale-fixture.cjs');
const output = path.resolve(process.env.PURE_PROGRAM_BUILD_DIR || 'public-build');
const root = path.dirname(output);
const config = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json')));
const release = JSON.parse(fs.readFileSync(path.join(root, 'redesign/release-manifest.json')));
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const deferred = () => { let resolve; const promise = new Promise(done => {resolve = done;}); return {promise, resolve}; };
const response = data => ({ok:true, status:200, json:async () => data});

async function until(predicate, label) {
  const deadline = Date.now() + 10000;
  while (!predicate()) {
    if (Date.now() > deadline) throw Error('Timed out waiting for ' + label);
    await tick();
  }
}

async function published(t, route, {earlyCoa = false} = {}) {
  const canonical = route.replace(/\.html$/, '');
  const row = release.pages.find(page => page.url === canonical);
  const rewrite = config.rewrites.find(rule => rule.source === canonical);
  assert.ok(row?.indexable && rewrite?.destination, canonical + ' is a published canonical page');
  const html = fs.readFileSync(path.join(output, rewrite.destination), 'utf8');
  const staticPage = new JSDOM(html);
  const initial = staticPage.window.document;
  assert.equal(initial.title, row.title);
  assert.equal(initial.querySelector('link[rel="canonical"]').href, 'https://getpurelabs.com' + canonical);
  assert.ok(initial.querySelector('main h1')?.textContent.trim());
  staticPage.window.close();

  const coa = deferred(), lateScripts = deferred();
  const errors = [], calls = [], scripts = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', error => errors.push(error.message));
  class PublishedResources extends ResourceLoader {
    fetch(value) {
      const url = new URL(value);
      if (url.hostname === 'cdn.jsdelivr.net' && url.pathname.includes('supabase')) {
        return Promise.resolve(Buffer.from('window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}})}})};'));
      }
      assert.equal(url.origin, 'https://getpurelabs.com');
      if (!url.pathname.endsWith('.js')) return Promise.resolve(Buffer.alloc(0));
      const originals = (release.deliveryAssets?.[url.pathname] || [url.pathname]).map(source => source.split('?')[0]);
      scripts.push(...originals);
      const bytes = fs.readFileSync(path.join(output, url.pathname));
      if (earlyCoa && originals.includes('/program-pages.js')) {
        const request = lateScripts.promise.then(() => bytes);
        request.abort = () => lateScripts.resolve();
        return request;
      }
      return Promise.resolve(bytes);
    }
  }
  const dom = new JSDOM(html, {
    url:'https://getpurelabs.com' + route, runScripts:'dangerously', resources:new PublishedResources(),
    virtualConsole:vc, pretendToBeVisual:true, beforeParse(w) {
      Object.defineProperty(w.navigator, 'doNotTrack', {value:'1'});
      w.matchMedia = () => ({matches:false, addEventListener(){}, removeEventListener(){}});
      w.HTMLElement.prototype.scrollIntoView = () => {};
      w.HTMLMediaElement.prototype.play = async () => {};
      w.HTMLMediaElement.prototype.pause = () => {};
      w.HTMLDialogElement.prototype.showModal = function(){this.open = true;};
      w.HTMLDialogElement.prototype.close = function(){this.open = false;};
      w.fetch = async (value, options = {}) => {
        const url = new URL(value, w.location.href);
        calls.push({url:url.pathname + url.search, method:options.method || 'GET'});
        const display = displayLocaleResponse(url.href);
        if (display) return display;
        if (url.pathname === '/data/verified-coas.json') return coa.promise;
        if (url.pathname === '/data/supplier-coas.json') return response({reports:[], coverage:[]});
        if (url.pathname === '/api/customer-config') {
          if (!url.search) return response({supabaseUrl:'https://fixture.invalid', anonKey:'fixture-public-key'});
          if (url.search === '?checkout=public') return response({methods:[], capabilities:{}});
          if (url.search === '?spin_save' || url.search === '?repeat_orders=status') return response({available:false});
        }
        errors.push('Unexpected request: ' + url.pathname + url.search);
        throw Error(errors[errors.length - 1]);
      };
    }
  });
  t.after(() => {coa.resolve(response([])); lateScripts.resolve(); dom.window.close();});
  const w = dom.window, d = w.document;
  if (earlyCoa) {
    await until(() => w.AltaWorkspace && calls.some(call => call.url === '/data/verified-coas.json'), 'workspace startup');
    assert.notEqual(d.readyState, 'complete');
    coa.resolve(response([])); await tick(); await tick();
    assert.equal(d.title, row.title, 'early reports preserve the server title');
    lateScripts.resolve();
  }
  await until(() => d.readyState === 'complete', 'published scripts');
  async function refresh() {
    coa.resolve(response([])); await tick(); await tick();
    w.AltaLocale.setLanguage('fr'); await tick();
    await w.AltaLocale.setCurrency('CAD'); await tick();
  }
  function healthy(required) {
    assert.deepEqual(errors, []);
    assert.equal(d.title, row.title, 'hydration preserves the exact server title');
    assert.ok(!d.querySelector('main').textContent.includes('This page could not be found'));
    for (const file of required) assert.ok(scripts.includes('/' + file + '.js'), 'executed published ' + file);
    assert.ok(calls.every(call => !call.url.includes('research_builder=')), 'public pages never request private member quotes');
    assert.ok(calls.every(call => call.method === 'GET'), 'no orders, payments or account mutations during startup');
    assert.equal(w.localStorage.getItem('ap-age-verified'), null);
  }
  return {w, d, healthy, refresh};
}

for (const [route, earlyCoa] of [['/memberships', false], ['/memberships.html', true]]) {
  test(route + ' preserves membership offers, annual billing selection, focus and title', async t => {
    const {w, d, refresh, healthy} = await published(t, route, {earlyCoa});
    await until(() => d.querySelectorAll('.mx-card').length === 3, 'three membership cards');
    const page = d.querySelector('.mx-membership-page');
    d.querySelector('[data-mx-period="annual"]').click();
    const annual = d.querySelector('[data-mx-period="annual"]');
    assert.match(d.querySelector('.mx-card-white .mx-price').textContent, /191\.90/);
    await refresh();
    w.AltaWorkspace.render('/memberships.html/', d.querySelector('#ap-main'));
    assert.equal(d.querySelector('.mx-membership-page'), page);
    assert.equal(d.querySelector('[data-mx-period="annual"]'), annual);
    assert.equal(annual.getAttribute('aria-pressed'), 'true');
    assert.equal(d.activeElement, annual);
    assert.equal(d.querySelector('.mx-card-black .mx-choose').getAttribute('href'), '/checkout?plan=elite&period=annual');
    assert.ok(d.querySelector('#ap-age-dialog').open);
    healthy(['conversion-config','membership-experience','membership-checkout','conversion-ui','storefront-v2','workspace-v2']);
  });
}

test('retired builder and review URLs redirect to the active programs ahead of legacy rewrites', () => {
  const sitemap = fs.readFileSync(path.join(output, 'sitemap.xml'), 'utf8');
  for (const [route, target] of [['/research-builder','/subscribe-and-save'], ['/research-checkout','/memberships']]) {
    for (const source of [route, route + '.html']) {
      const rule = config.redirects.find(rule => rule.source === source);
      assert.equal(rule?.destination, target, source);
      assert.equal(rule.statusCode || (rule.permanent ? 308 : 307), 307);
      assert.ok(!sitemap.includes('https://getpurelabs.com' + source + '</loc>'));
    }
    assert.ok(release.pages.some(row => row.url === target && row.indexable && row.canonical === target));
    assert.ok(!release.pages.some(row => row.url === route && row.indexable));
  }
});

test('Subscribe & Save preserves selected strength, four picks and the search across shared updates', async t => {
  const {w, d, refresh, healthy} = await published(t, '/subscribe-and-save');
  const planner = d.querySelector('[data-pss-planner]');
  await until(() => planner.dataset.ready, 'public planner');
  const cards = [...planner.querySelectorAll('[data-pss-product]')];
  const first = cards.find(card => card.querySelectorAll('[data-pss-size]').length > 1);
  const ids = [first, ...cards.filter(card => card !== first).slice(0,3)].map(card => card.dataset.pssProduct);
  const strength = first.querySelectorAll('[data-pss-size]')[1].dataset.pssSize;
  first.querySelectorAll('[data-pss-size]')[1].click();
  for (const id of ids) planner.querySelector('[data-pss-product="'+id+'"] [data-pss-pick]').click();
  const search = planner.querySelector('[data-pss-search]');
  search.value = w.AltaStore.product(ids[0]).name;
  search.dispatchEvent(new w.Event('input', {bubbles:true}));
  search.focus();
  const draft = w.localStorage.getItem('pure-subscribe-plan-v1');
  assert.deepEqual(JSON.parse(draft).map(line => line.id), ids);
  assert.equal(JSON.parse(draft)[0].size, strength);
  assert.equal(planner.querySelector('[data-pss-cart]').disabled, false);
  await refresh();
  assert.equal(d.querySelector('[data-pss-planner]'), planner);
  assert.equal(planner.querySelector('[data-pss-search]'), search);
  assert.equal(d.activeElement, search);
  assert.equal(w.localStorage.getItem('pure-subscribe-plan-v1'), draft);
  assert.equal(planner.querySelector('[data-pss-cart]').disabled, false);
  healthy(['storefront-v2', 'subscribe-and-save']);
});

test('the served Volume Pricing page keeps its native builder and tier reference through shared updates', async t => {
  const {w, d, refresh, healthy} = await published(t, '/volume-pricing');
  const alias = config.redirects.find(rule => rule.source === '/bulk-orders');
  assert.equal(alias?.destination, '/volume-pricing'); assert.equal(alias.statusCode, 301);
  assert.ok(d.querySelector('.nl-bulk-hero'));
  const table = d.querySelector('[data-workspace-reference] #pure-bulk-price-examples');
  assert.ok(table);
  const qty = d.querySelector('[data-bulk-id="tirzepatide"]');
  qty.value = '10'; qty.dispatchEvent(new w.Event('input', {bubbles:true}));
  const draft = w.localStorage.getItem('ap-bulk-draft-v2');
  assert.ok(draft);
  await refresh();
  assert.equal(d.querySelector('[data-workspace-reference] #pure-bulk-price-examples'), table);
  assert.equal(d.querySelector('[data-bulk-id="tirzepatide"]').value, '10');
  assert.equal(w.localStorage.getItem('ap-bulk-draft-v2'), draft);
  assert.ok(d.querySelector('#ap-age-dialog').open);
  healthy(['storefront-v2','workspace-v2','bulk-price-examples']);
});

test('the served COA library retains its report directory and title on startup', async t => {
  const {d, healthy} = await published(t, '/coas');
  assert.ok(d.querySelectorAll('#report-results [data-pure-report]').length > 0);
  healthy(['storefront-v2']);
});
