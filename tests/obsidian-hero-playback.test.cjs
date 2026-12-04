'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');
const hero = require('../obsidian/stage.cjs');
const header = require('../obsidian/header.cjs');
const catalog = require('../obsidian/catalog.cjs');
const {site} = require('../config/site.ts');
const reports = require('../data/supplier-coas.json').reports;
const page = fs.readFileSync(require.resolve('../obsidian/page.js'), 'utf8');

function visit(t, {reduced = false, saveData = false} = {}) {
  const main = '<main id="ob-main">' + hero() + catalog() + '</main>';
  const dom = new JSDOM('<!doctype html><body class="ob-site">' + header() + main + '</body>', {
    url:'https://pure.example/', runScripts:'outside-only', pretendToBeVisual:true,
  });
  const w = dom.window;
  t.after(() => w.close());
  w.matchMedia = query => ({
    matches:query === '(prefers-reduced-motion: reduce)' && reduced,
    addEventListener(){},
  });
  w.ResizeObserver = class { observe(){} };
  Object.defineProperty(w.navigator, 'connection', {value:{saveData}});
  const d = w.document;
  const link = d.querySelector('.ob-hero .ob-primary');
  const target = d.querySelector(link.hash);
  const scrolls = [];
  target.scrollIntoView = options => scrolls.push(options.behavior);
  w.eval(page);
  return {w,d,link,target,scrolls};
}

test('the picture and its preloads use the matching mobile crop or full-size desktop WebP', () => {
  const document = new JSDOM('<head>' + hero.preloads + '</head><body>' + hero()).window.document;
  try {
    const picture = document.querySelector('#hero picture');
    const mobile = picture.querySelector('source');
    const image = picture.querySelector('img');
    assert.equal(picture.querySelectorAll('img').length, 1);
    assert.equal(mobile.media, '(width < 768px)');
    const candidates = [
      [mobile.srcset, mobile, mobile.media, '752', '752'],
      [image.getAttribute('src'), image, '(width >= 768px)', '1344', '752'],
    ];
    assert.notEqual(candidates[0][0], candidates[1][0]);
    for (const [src, candidate, media, width, height] of candidates) {
      const preload = document.querySelector('link[rel="preload"][as="image"][href="' + src + '"]');
      assert.equal(preload.media, media);
      assert.equal(preload.type, 'image/webp');
      assert.equal(preload.getAttribute('fetchpriority'), 'high');
      assert.equal(fs.readFileSync(require.resolve('..' + src)).toString('ascii', 8, 12), 'WEBP');
      assert.equal(candidate.getAttribute('width'), width);
      assert.equal(candidate.getAttribute('height'), height);
    }
    assert.equal(image.getAttribute('fetchpriority'), 'high');
    assert.notEqual(image.getAttribute('loading'), 'lazy');
  } finally { document.defaultView.close(); }
});

test('the still has descriptive alternative text and the two-line heading names its section', () => {
  const section = JSDOM.fragment(hero()).querySelector('#hero');
  const heading = section.querySelector('h1');
  assert.equal(section.getAttribute('aria-labelledby'), heading.id);
  assert.deepEqual([...heading.children].map(line => line.textContent), ['Research peptides,', 'documented lot by lot.']);
  const image = section.querySelector('picture img');
  assert.equal(image.closest('[aria-hidden="true"]'), null);
  assert.match(image.alt, /glass vial.*silver cap.*stone/i);
});

test('the hero publishes the archive count, shipping origin and research-use caption without JavaScript', () => {
  const section = JSDOM.fragment(hero()).querySelector('#hero');
  const description = section.querySelector('.ob-hero-description').textContent;
  assert.ok(description.includes(reports.length + ' third-party reports published.'));
  assert.ok(description.includes(site.shipping.originStatement));
  assert.equal(section.querySelector('.ob-photo-caption').textContent, 'Laboratory research only');
});

test('the hero offers a native link to the rendered catalog before enhancement', () => {
  const fragment = JSDOM.fragment(hero() + catalog());
  const actions = fragment.querySelectorAll('#hero a[href],#hero button');
  assert.equal(actions.length, 1);
  assert.equal(actions[0].getAttribute('href'), '#catalog');
  assert.equal(fragment.querySelector(actions[0].hash).classList.contains('oc-catalog'), true);
});

test('activating Explore Catalog scrolls and focuses the catalog without duplicating history', t => {
  const {w,d,link,target,scrolls} = visit(t);
  const before = w.history.length;
  link.click();
  assert.equal(w.location.hash, '#catalog');
  assert.equal(d.activeElement, target);
  assert.deepEqual(scrolls, ['smooth']);
  link.click();
  assert.equal(w.history.length, before + 1);
});

test('reduced-motion catalog navigation focuses the same destination instantly', t => {
  const {d,link,target,scrolls} = visit(t, {reduced:true});
  link.click();
  assert.deepEqual(scrolls, ['instant']);
  assert.equal(d.activeElement, target);
});

test('modified catalog clicks preserve the native action and current location', t => {
  const {w,d,link,scrolls} = visit(t);
  // Record the result after the document handler, then suppress jsdom's native follow.
  const outcomes = [];
  w.addEventListener('click', event => {
    outcomes.push(event.defaultPrevented);
    event.preventDefault();
  });
  for (const keys of [{ctrlKey:true},{metaKey:true}]) {
    link.dispatchEvent(new w.MouseEvent('click', {bubbles:true,cancelable:true,...keys}));
  }
  assert.deepEqual(outcomes, [false,false]);
  assert.deepEqual(scrolls, []);
  assert.equal(w.location.hash, '');
  assert.equal(d.activeElement, d.body);
});

test('pointer and page lifecycle events keep the same static poster in ordinary and data-saving sessions', t => {
  for (const saveData of [false,true]) {
    const {w,d} = visit(t,{saveData});
    const section = d.querySelector('#hero');
    const poster = section.querySelector('img');
    const original = poster.getAttribute('src');
    poster.dispatchEvent(new w.MouseEvent('pointerdown',{bubbles:true}));
    d.dispatchEvent(new w.Event('visibilitychange'));
    w.dispatchEvent(new w.Event('pageshow'));
    w.dispatchEvent(new w.Event('focus'));
    assert.equal(section.querySelector('img'), poster);
    assert.equal(poster.getAttribute('src'), original);
    assert.equal(poster.hidden, false);
    assert.equal(d.querySelector('video,canvas,source[type^="video/"],[autoplay]'), null);
  }
});
