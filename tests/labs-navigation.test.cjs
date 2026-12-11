'use strict';

// Exercise the final, fingerprinted clients in an isolated DOM. These checks cover
// focus and page state. Screen geometry and CSS rendering require a browser.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {JSDOM, VirtualConsole} = require('jsdom');
const out = path.resolve(__dirname, '../public-build');
const read = url => fs.readFileSync(path.join(out, new URL(url,'https://store.example').pathname), 'utf8');
const wait = () => new Promise(resolve => setImmediate(resolve));

async function fixture(t, route = '/', {country = 'US', cookie = '', dismissed = false} = {}) {
  const errors = [], playback = [], blocked = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', e => errors.push(e.message));
  const dom = new JSDOM(read('/__pure_design/pages' + route + '/index.html'), {
    url:'https://store.example' + route, virtualConsole, pretendToBeVisual:true, runScripts:'outside-only'
  });
  const w = dom.window, d = w.document;
  t.after(() => w.close());
  const sourceTitle = d.title;
  const sourceHeading = d.querySelector('main h1').textContent;
  if (cookie) d.cookie = cookie + '; Path=/';
  if (dismissed) w.localStorage.setItem('pure-age-notice-v1', 'dismissed');
  w.innerWidth = 375;
  w.innerHeight = 812;
  w.matchMedia = q => ({matches:q.includes('max-width') || q.includes('pointer: coarse'), addEventListener(){},removeEventListener(){}});
  w.scrollTo = w.HTMLElement.prototype.scrollIntoView = w.HTMLElement.prototype.scrollBy = () => {};
  w.HTMLDialogElement.prototype.showModal = function () {
    this.dataset.modalOpened = 'true';
    this.open = true;
    this.querySelector('[autofocus]')?.focus();
  };
  w.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new w.Event('close')); };
  w.HTMLMediaElement.prototype.play = async function () { playback.push(this.src); };
  w.navigator.sendBeacon = () => { blocked.push('beacon'); return false; };
  w.navigator.globalPrivacyControl = true;
  w.TextEncoder = TextEncoder;
  w.fetch = async (value, options = {}) => {
    const url = new URL(String(value), w.location.href);
    const response = data => ({ok:true, status:200, json:async () => data});
    if (url.origin !== w.location.origin || (options.method || 'GET') !== 'GET') {
      blocked.push(url.hostname + ' ' + (options.method || 'GET'));
      throw Error('Non-fixture request');
    }
    if (url.searchParams.get('display_locale') === 'country') {
      return response({version:'display-locale-v1',base:'USD',country,suggested_currency:country === 'US' ? 'USD' : 'CAD',supported_currencies:['USD','CAD']});
    }
    if (url.searchParams.has('reviews')) return response({count:0, rating:null, reviews:[]});
    if (url.pathname === '/assets/pure-design/search-index.json') return response(JSON.parse(read(url.pathname)));
    return {ok:false,status:503,json:async () => ({})};
  };
  const scripts = [...d.querySelectorAll('script[src]')];
  for (const tag of scripts.sort((a,b) => Number(a.matches('[defer],[async]')) - Number(b.matches('[defer],[async]')))) {
    const src = new URL(tag.src);
    if (src.origin !== w.location.origin) continue;
    vm.runInContext(read(src.pathname), dom.getInternalVMContext(), {filename:src.pathname});
  }
  await w.AltaLocale?.ready;
  await wait();
  await wait();
  assert.deepEqual(errors, []);
  assert.deepEqual(blocked, []);
  assert.equal(d.title, sourceTitle);
  assert.equal(d.querySelector('main h1').textContent, sourceHeading);
  return {d,w,errors,playback,blocked};
}

test('the US notice is nonmodal, dismissal survives navigation without granting consent, and confirmation persists', async t => {
  const home = await fixture(t);
  const notice = home.d.getElementById('ap-age-dialog');
  assert.ok(notice.open);
  assert.equal(notice.dataset.modalOpened, undefined);
  assert.match(notice.querySelector('h2').textContent, /21\+/);
  notice.querySelector('[data-action="age-dismiss"]').click();
  assert.equal(notice.open, false);
  const dismissed = home.w.localStorage.getItem('pure-age-notice-v1') === 'dismissed';
  assert.ok(dismissed);
  assert.doesNotMatch(home.d.cookie, /pure_age=/);
  const product = await fixture(t, '/product/bpc-157', {dismissed});
  const gate = product.d.getElementById('ap-age-dialog');
  assert.equal(gate.open, false);
  assert.doesNotMatch(product.d.cookie, /pure_age=/);
  product.w.AltaStore.requireAgeConfirmation();
  assert.ok(gate.open);
  gate.querySelector('[data-action="age-confirm"]').click();
  assert.equal(gate.open, false);
  const cookie = product.d.cookie.split('; ').find(v => v === 'pure_age=21-v1');
  assert.ok(cookie);
  assert.equal((await fixture(t, '/shop', {cookie})).d.getElementById('ap-age-dialog').open, false);
  assert.equal((await fixture(t, '/shop', {country:'CA'})).d.getElementById('ap-age-dialog').open, false);
});

test('the mobile drawer traps focus, restores the opener and exposes direct navigation', async t => {
  const {w,d,errors} = await fixture(t);
  const opener = d.querySelector('.pure-site-menu-toggle');
  const panel = d.getElementById(opener.getAttribute('aria-controls'));
  opener.click();
  assert.equal(opener.getAttribute('aria-expanded'), 'true');
  assert.ok(panel.open);
  assert.equal(d.activeElement, panel.querySelector('[data-mobile-menu-close]'));
  for (const route of ['/shop','/volume-pricing','/coas','/research-documentation']) {
    assert.ok(panel.querySelector('a[href="' + route + '"]'), route);
  }
  const controls = panel.querySelectorAll('a[href],button');
  const key = (key, shiftKey = false) => d.activeElement.dispatchEvent(new w.KeyboardEvent('keydown',{key,shiftKey,bubbles:true,cancelable:true}));
  controls[0].focus();
  key('Tab', true);
  assert.equal(d.activeElement, controls[controls.length-1]);
  key('Tab');
  assert.equal(d.activeElement, controls[0]);
  key('Escape');
  assert.equal(panel.open, false);
  assert.equal(opener.getAttribute('aria-expanded'), 'false');
  assert.equal(d.activeElement, opener);
  assert.deepEqual(errors, []);
});

test('home actions and vial selectors work without automatic playback', async t => {
  const {d,errors,playback,blocked} = await fixture(t);
  assert.equal(d.querySelectorAll('main h1').length, 1);
  assert.match(d.querySelector('main h1').textContent, /PURE Labs/);
  for (const route of ['/shop','/coas','/start']) assert.ok(d.querySelector('.hero a[href="' + route + '"]'), route);
  assert.equal(d.querySelectorAll('video[autoplay],video.pure-film[src],video.pure-film source[src]').length, 0);
  const variants = JSON.parse(d.getElementById('pure-hero-variants').textContent);
  const buttons = [...d.querySelectorAll('[data-hero-id]')];
  assert.equal(buttons.length, 3);
  for (const button of buttons) {
    button.click();
    assert.equal(d.querySelectorAll('[data-hero-id][aria-pressed="true"]').length, 1);
    assert.equal(button.getAttribute('aria-pressed'), 'true');
    assert.equal(d.querySelector('#hero-plate img').getAttribute('src'), variants[button.dataset.heroId].image);
  }
  assert.deepEqual(playback, []);
  assert.doesNotMatch(d.querySelector('main h1').textContent, /Labs\s+Labs/i);
  assert.deepEqual(errors, []);
  assert.deepEqual(blocked, []);
});

test('published styles include bottom notice, visible focus and static hero and film rules', t => {
  const dom = new JSDOM(read('/__pure_design/pages/index.html'));
  t.after(() => dom.window.close());
  const css = [...dom.window.document.querySelectorAll('link[rel="stylesheet"]')].map(el => read(el.href)).join('\n');
  assert.match(css, /#ap-age-dialog\[open\]\{[^}]*position:fixed[^}]*inset:auto 0 0/);
  assert.match(css, /#ap-age-dialog button\{[^}]*min-height:44px/);
  assert.match(css, /:focus-visible\{outline:3px solid/);
  assert.match(css, /\.pure-film\{display:none!important/);
  assert.match(css, /\.hero-vial[^{}]*\.hero-word[^{}]*\{animation:none!important/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});
