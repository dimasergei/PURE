'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');
const {installShell} = require('../redesign/integration/shell.cjs');
const {refineReading} = require('../redesign/integration/reading-refinement.cjs');

const navigation = fs.readFileSync(require.resolve('../redesign/client/navigation.js'), 'utf8');
const index = require('../public-build/assets/pure-design/search-index.json');
const settle = () => new Promise(resolve => setImmediate(resolve));

function searchPage(t, desktop = false) {
  const dom = new JSDOM('<main><form data-pure-full-search><input name="q"></form><p data-pure-full-count></p><ul data-pure-full-results></ul></main>',
    {url: 'https://pure.example.test/search?q=tb500', runScripts: 'outside-only'});
  const w = dom.window;
  const d = w.document;
  t.after(() => w.close());
  installShell(d, '/search');
  const media = new Map();
  w.matchMedia = selector => {
    const listener = new w.EventTarget();
    listener.matches = desktop;
    media.set(selector, listener);
    return listener;
  };
  const resize = matches => {
    const event = new w.Event('change');
    event.matches = matches;
    media.get('(min-width: 1100px)').dispatchEvent(event);
  };
  const requests = [];
  w.fetch = async url => {
    requests.push(url);
    return {ok: true, json: async () => index};
  };
  w.eval(fs.readFileSync(require.resolve('../storefront-navigation.js'),'utf8'));
  w.eval(navigation);
  return {w, d, resize, requests};
}

test('both search surfaces put the compound first for compact, spaced and hyphenated names', async t => {
  const {w, d, requests} = searchPage(t);
  await settle();
  const firstFull = () => d.querySelector('[data-pure-full-results] a')?.pathname;
  assert.equal(firstFull(), '/product/tb-500');
  d.querySelector('[data-pure-search-toggle]').click();
  const query = d.getElementById('pure-site-query');
  const form = d.querySelector('[data-pure-full-search]');
  for (const [term, expected] of [
    ['bpc157', '/product/bpc-157'], ['BPC‑157', '/product/bpc-157'], ['bpc 157', '/product/bpc-157'],
    ['GHKCu', '/product/ghk-cu'], ['GHK–Cu', '/product/ghk-cu'], ['tb500', '/product/tb-500'],
    ['5amino1mq', '/product/5-amino-1mq'], ['nad+', '/product/nad'], ['nad+ serum', '/assortment/nad-face-serum'],
    ['mass concentration', '/research-tools/mass-concentration']
  ]) {
    query.value = term;
    query.dispatchEvent(new w.Event('input'));
    form.elements.q.value = term;
    form.dispatchEvent(new w.Event('submit', {cancelable: true}));
    await settle();
    assert.equal(d.querySelector('#pure-site-search-results a')?.pathname, expected, term);
    assert.equal(firstFull(), expected, term);
    assert.equal(new URLSearchParams(w.location.search).get('q'), term);
  }
  assert.deepEqual(requests, ['/assets/pure-design/search-index.json']);
});

test('layout changes close stale menus, restore visible focus and preserve active search', async t => {
  const {w, d, resize} = searchPage(t);
  const toggle = d.querySelector('.pure-site-menu-toggle');
  const nav = d.getElementById('pure-site-nav');
  const sub = nav.querySelector('.pure-site-sub-toggle');
  const panel = d.getElementById(sub.getAttribute('aria-controls'));
  for (const desktop of [true, false]) {
    if (desktop) toggle.click();
    sub.click();
    assert.equal(panel.hidden, false);
    panel.querySelector('a').focus();
    resize(desktop);
    assert.equal(panel.hidden, true);
    assert.equal(sub.getAttribute('aria-expanded'), 'false');
    assert.equal(toggle.getAttribute('aria-expanded'), 'false');
    assert.equal(nav.classList.contains('is-open'), false);
    assert.equal(d.activeElement, desktop ? nav.querySelector('a') : toggle);
  }
  d.querySelector('[data-pure-search-toggle]').click();
  const query = d.getElementById('pure-site-query');
  query.value = 'ghkcu';
  query.dispatchEvent(new w.Event('input'));
  resize(true);
  await settle();
  assert.equal(d.activeElement, query);
  assert.equal(query.value, 'ghkcu');
  assert.equal(d.querySelector('#pure-site-search-results a')?.pathname, '/product/ghk-cu');
});

test('desktop arrow toggles once, label still opens on hover, and search cannot overlap a submenu', t => {
  const {w, d} = searchPage(t, true);
  const search = d.getElementById('pure-site-search');
  const toggle = d.querySelector('[data-pure-search-toggle]');
  const enter = element => element.dispatchEvent(new w.Event('pointerenter'));
  for (const group of d.querySelectorAll('.pure-site-nav-group')) {
    const arrow = group.querySelector('.pure-site-sub-toggle');
    const panel = d.getElementById(arrow.getAttribute('aria-controls'));
    enter(group);
    enter(arrow);
    arrow.click();
    assert.equal(panel.hidden, false);
    arrow.click();
    assert.equal(panel.hidden, true);
    enter(group.querySelector(':scope > a'));
    assert.equal(panel.hidden, false);
    toggle.click();
    assert.equal(search.hidden, false);
    assert.equal(panel.hidden, true);
    arrow.focus();
    arrow.click(); // The native button receives a click on keyboard activation.
    assert.equal(panel.hidden, false);
    assert.equal(search.hidden, true);
    assert.equal(toggle.getAttribute('aria-expanded'), 'false');
    assert.equal(d.activeElement, arrow);
    arrow.click();
  }
});

test('FAQ retains the original labelled filter and a compact search prompt', t => {
  const dom = new JSDOM('<main id="view"><h1>FAQ</h1><form data-pr-controls><label for="pr-faq-query">Search questions</label><input id="pr-faq-query" type="search" data-pr-query></form></main>');
  const d = dom.window.document;
  t.after(() => dom.window.close());
  const filter = d.querySelector('[data-pr-query]');
  refineReading(d, '/faq');
  assert.equal(d.querySelector('.reading-intro [data-pr-query]'), filter);
  assert.equal(filter.placeholder, 'Search questions');
  assert.equal(filter.labels[0].textContent, 'Search questions');
});
