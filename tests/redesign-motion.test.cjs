'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const client = fs.readFileSync(path.join(__dirname, '../redesign/client/motion.js'), 'utf8');

function fixture(t, {reduced = false, observer = true, failObserve = false, failMutationObserve = false, initialize = true} = {}) {
  const dom = new JSDOM(`<!doctype html><main>
    <section class="hero"><h1>Research peptides in Canada.</h1><div class="shop-card" id="hero-card"></div></section>
    <section class="home-section"><header class="section-title" id="heading"><h1>Accessible heading</h1></header></section>
    <section class="home-section"><header class="section-title" id="animated-heading"><h2>Featured research peptides.</h2></header></section>
    <div class="shop-toolbar"><input id="filter"><button id="reset" type="button">Reset filters</button></div>
    <div class="grid"><article class="shop-card" id="above"><a href="/shop">Visible card</a></article>
    ${Array.from({length: 6}, (_, index) => `<article class="shop-card" id="card-${index}"><a href="/product/bpc-157">Product ${index}</a></article>`).join('')}
    <article class="shop-card" id="initially-hidden" hidden><a href="/shop">Hidden result</a></article></div>
    <section id="hidden-parent" hidden><article class="report-card" id="hidden-child">Report</article></section>
  </main>`, {url: 'https://pure.example.test/shop', runScripts: 'outside-only', pretendToBeVisual: true});
  t.after(() => dom.window.close());
  const w = dom.window, d = w.document;
  Object.defineProperty(w, 'innerHeight', {value: 800});
  const mediaListeners = [];
  w.matchMedia = () => ({matches: reduced, addEventListener(type, fn) { if (type === 'change') mediaListeners.push(fn); }});
  for (const element of d.querySelectorAll('.shop-card,.section-title,.report-card')) element.getBoundingClientRect = () => ({top: element.id === 'above' ? 200 : 1000, bottom: 1300, width: 300, height: 300});
  let io;
  if (observer) w.IntersectionObserver = class {
    constructor(callback) { this.callback = callback; this.observed = new Set(); this.disconnected = false; io = this; }
    observe(element) { if (failObserve) throw Error('Observer unavailable'); this.observed.add(element); }
    unobserve(element) { this.observed.delete(element); }
    disconnect() { this.disconnected = true; this.observed.clear(); }
  };
  if (failMutationObserve) w.MutationObserver = class {
    observe() { throw Error('Mutation observer unavailable'); }
    disconnect() {}
  };
  if (initialize) w.eval(client);
  return {w, d, io, preference(value) { for (const fn of mediaListeners) fn({matches: value}); }};
}

test('the published hero keeps its animation and never adds a pause button', t => {
  const {d,w}=fixture(t,{initialize:false});
  const {transformPresentation}=require('../redesign/integration/presentation.cjs');
  transformPresentation(d,'/');
  w.eval(client);
  assert.equal(d.documentElement.classList.contains('pure-motion-ready'),true);
  assert.ok(d.querySelector('.hero h1').hasAttribute('data-hero-settled'));
  assert.equal(d.querySelector('.hero [data-pure-motion-toggle],.hero .pure-motion-toggle'),null);
  assert.equal(d.querySelector('.hero').classList.contains('pure-motion-paused'),false);
});

test('motion leaves primary content and current viewport visible; only eligible offscreen cards get bounded stagger', t => {
  const {d, io} = fixture(t);
  for (const id of ['above', 'hero-card', 'heading', 'animated-heading', 'initially-hidden', 'hidden-child']) assert.equal(d.getElementById(id).classList.contains('pure-reveal-pending'), false, id);
  assert.equal(io.observed.size, 6);
  assert.deepEqual([...io.observed].map(node => node.style.getPropertyValue('--pure-reveal-delay')), ['0ms', '55ms', '110ms', '165ms', '0ms', '55ms']);
  const card = d.getElementById('card-1');
  io.callback([{target: card, isIntersecting: false}]);
  assert.equal(card.classList.contains('pure-reveal-pending'), true);
  io.callback([{target: card, isIntersecting: true}]);
  assert.equal(card.classList.contains('pure-reveal-pending'), false);
  assert.equal(card.classList.contains('pure-reveal-visible'), true);
  assert.equal(io.observed.has(card), false);
  assert.equal(d.querySelector('h1').textContent, 'Research peptides in Canada.');
});

test('keyboard focus reveals a pending card immediately and filtering cannot strand results', t => {
  const {d, io} = fixture(t);
  const card = d.getElementById('card-2');
  card.querySelector('a').focus();
  assert.equal(card.classList.contains('pure-reveal-pending'), false);
  assert.equal(card.style.getPropertyValue('--pure-reveal-delay'), '0ms');
  d.getElementById('reset').click();
  assert.equal(d.querySelectorAll('.pure-reveal-pending').length, 0);
  assert.equal(io.disconnected, true);
  assert.equal(d.activeElement, card.querySelector('a'));
});

test('programmatic filtering clears pending state before hidden cards return', async t => {
  const {d} = fixture(t);
  const card = d.getElementById('card-3');
  card.hidden = true;
  await new Promise(resolve => setImmediate(resolve));
  card.hidden = false;
  assert.equal(card.classList.contains('pure-reveal-pending'), false);
  assert.equal(card.style.getPropertyValue('--pure-reveal-delay'), '0ms');
  d.getElementById('initially-hidden').hidden = false;
  assert.equal(d.getElementById('initially-hidden').classList.contains('pure-reveal-pending'), false);
});

test('reduced motion and unsupported or failing observers leave content visible', async t => {
  for (const options of [{reduced: true}, {observer: false}, {failObserve: true}, {failMutationObserve: true}]) await t.test(JSON.stringify(options), st => {
    const {d} = fixture(st, options);
    assert.equal(d.querySelectorAll('.pure-reveal-pending').length, 0);
    assert.equal(d.documentElement.classList.contains('pure-motion-ready'), true, 'client initialization works independently of optional scroll APIs');
    if (options.reduced) {
      assert.equal(d.querySelector('.hero').classList.contains('pure-motion-paused'), true);
      assert.equal(d.querySelector('[data-pure-motion-toggle]'), null);
    }
  });
});

test('live reduced-motion preference stops and resumes the hero without hiding revealed content', t => {
  const {d, io, preference} = fixture(t);
  const hero=d.querySelector('.hero');
  preference(true);
  assert.equal(hero.classList.contains('pure-motion-paused'),true);
  assert.equal(d.querySelectorAll('.pure-reveal-pending').length,0);
  assert.equal(io.disconnected,true);
  preference(false);
  assert.equal(hero.classList.contains('pure-motion-paused'),false);
  assert.equal(d.querySelectorAll('.pure-reveal-pending').length,0);
});

test('print and restored-page navigation expose all content without waiting for scroll observers', async t => {
  for (const type of ['beforeprint', 'pageshow']) await t.test(type, st => {
    const {d, w} = fixture(st);
    const event = new w.Event(type);
    if (type === 'pageshow') Object.defineProperty(event, 'persisted', {value: true});
    w.dispatchEvent(event);
    assert.equal(d.querySelectorAll('.pure-reveal-pending').length, 0);
  });
});


test('offscreen decorative loops pause and resume independently of the hero', t => {
  const {w, d} = fixture(t, {initialize: false});
  const hero = d.querySelector('.hero');
  hero.insertAdjacentHTML('beforeend','<div id="hero-plate"></div><span data-sample-result>99%</span>');
  hero.insertAdjacentHTML('afterend','<section class="pure-ticker"></section><section class="process-band"></section>');
  const observers = [];
  w.IntersectionObserver = class {
    constructor(callback) { this.callback = callback; this.targets = []; observers.push(this); }
    observe(target) { this.targets.push(target); }
    disconnect() {}
  };
  w.eval(client);
  const ticker = d.querySelector('.pure-ticker'), band = d.querySelector('.process-band');
  const observer = observers.find(instance => instance.targets.includes(band));
  assert.ok(observer.targets.includes(ticker));
  observer.callback([{target: ticker, isIntersecting: true}, {target: band, isIntersecting: false}]);
  assert.equal(ticker.hasAttribute('data-pure-loop-offscreen'), false);
  assert.equal(band.hasAttribute('data-pure-loop-offscreen'), true);
  observer.callback([{target: band, isIntersecting: true}]);
  assert.equal(band.hasAttribute('data-pure-loop-offscreen'), false);
});
