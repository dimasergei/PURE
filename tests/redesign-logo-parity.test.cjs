'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');
const {installShell} = require('../redesign/integration/shell.cjs');

test('shared logo uses the original transformation and all three bars on storefront and account routes',()=>{
  const master = new JSDOM(fs.readFileSync('assets/pure-studio-mark.svg','utf8')).window.document;
  function geometry(svg) {
    return [svg.querySelector('g').getAttribute('transform'),...[...svg.querySelectorAll('rect')].map(rect=>
      ['x','y','width','height'].map(name=>rect.getAttribute(name)))];
  }
  for (const [route,section] of [['/',null],['/product/bpc-157','/shop'],['/shop/neuroscience-research','/shop/research-peptides'],['/collections/solution-formats','/shop'],['/my-account',null]]) {
    const dom = new JSDOM('<!doctype html><main id="view"></main>');
    const document = dom.window.document;
    installShell(document,route,{native:route==='/my-account'});
    const brand = document.querySelector('.pure-site-header .pure-site-brand');
    assert.equal(brand.getAttribute('aria-label'),'PURE Labs home');
    const icon = brand.querySelector('svg.pure-site-mark');
    assert.deepEqual(geometry(icon),geometry(master));
    assert.equal(icon.getAttribute('viewBox'),'6 7 20 18');
    assert.equal(icon.querySelector('g').getAttribute('fill'),'currentColor');
    assert.equal(brand.querySelector('img').alt,'PURE Labs');
    if (section) assert.equal(document.querySelector('.pure-site-header .pure-site-nav a[aria-current="location"]')?.getAttribute('href'),section);
    dom.window.close();
  }
  master.defaultView.close();
});

test('released homepage includes the full filterable range and distinct inline, muted research loops',()=>{
  const dom = new JSDOM(fs.readFileSync('public-build/index.html','utf8'));
  const doc = dom.window.document;
  const products = require('../lib/catalog.json').filter(p=>p.category!=='supplies');
  const cards = [...doc.querySelectorAll('#featured-grid [data-shop-card]')];
  assert.deepEqual(cards.map(c=>c.dataset.shopCard).sort(),products.map(p=>p.id).sort());
  const categories = [...doc.querySelectorAll('.area-grid a')];
  assert.equal(categories.length,5);
  const films = new Set();
  for (const area of categories) {
    const group = area.querySelector('strong').textContent;
    assert.ok(cards.some(c=>c.dataset.pureGroup===group));
    assert.ok(doc.querySelector('[data-feature-group="'+group+'"]'));
    const video = area.querySelector('video.area-film');
    assert.ok(video.hasAttribute('playsinline') && video.hasAttribute('muted') && video.loop);
    assert.equal(video.preload,'none');
    assert.equal(video.getAttribute('src'),null);
    assert.equal(area.querySelector('img').getAttribute('src'),video.dataset.film.replace('.mp4','.webp'));
    films.add(video.dataset.film);
  }
  assert.equal(films.size,5);
  assert.equal(doc.querySelector('#cosmetic-grid, [data-cosmetic-product]'),null);
  assert.ok(doc.querySelector('.collection-tile a[href="/shop/supplies"]'));
  dom.window.close();
});
