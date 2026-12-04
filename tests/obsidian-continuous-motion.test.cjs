'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');
const header = require('../obsidian/header.cjs');
const hero = require('../obsidian/stage.cjs');
const {featuredCards} = require('../obsidian/catalog.cjs');
const script = fs.readFileSync(require.resolve('../obsidian/page.js'), 'utf8');

function fixture(t) {
  const row = '<section class="oc-featured"><div class="oc-grid">' + featuredCards(['nad:500mg']) + '</div></section>';
  const dom = new JSDOM(header() + '<main id="ob-main">' + hero() + row + '</main>', {runScripts:'outside-only'});
  const w = dom.window, d = w.document;
  t.after(() => w.close());
  const art = d.querySelector('.ob-hero-art');
  const grid = d.querySelector('.oc-featured .oc-grid');
  const preference = new w.EventTarget();
  preference.matches = false;
  w.matchMedia = query => query.includes('reduced-motion') ? preference : new w.EventTarget();
  w.ResizeObserver = class { observe() {} };
  let observed, notify;
  w.IntersectionObserver = class {
    constructor(callback) { notify = callback; }
    observe(element) { observed = element; }
    disconnect() { observed = null; }
  };
  const animations = [];
  w.HTMLElement.prototype.animate = function(frames, timing) {
    const animation = {element:this, frames, timing, cancel() { this.oncancel(); }};
    animations.push(animation);
    return animation;
  };
  function intersect(visible) {
    if (observed) notify([{target:observed, isIntersecting:visible}]);
  }
  function layout(heroRect, cardRect) {
    art.getBoundingClientRect = () => heroRect;
    grid.querySelector('.oc-photo').getBoundingClientRect = () => cardRect;
  }
  w.eval(script);
  assert.equal(observed, grid);
  return {w, grid, animations, intersect, layout, preference};
}

for (const [surface, heroRect, cardRect, dx, dy] of [
  ['mobile', {left:24,width:342,bottom:160}, {left:24,top:260,width:160,height:160}, 91, -180],
  ['desktop', {left:720,width:600,bottom:320}, {left:80,top:480,width:380,height:380}, 750, -350],
]) {
  test(surface + ' handoff travels from the hero edge to the first featured photo, once', t => {
    const {grid, layout, intersect, animations} = fixture(t);
    const photo = grid.querySelector('.oc-photo');
    layout(heroRect, cardRect);
    intersect(false);
    assert.equal(animations.length, 0);
    intersect(true);
    assert.equal(animations.length, 1);
    const animation = animations[0];
    assert.equal(animation.element, photo.querySelector('.oc-object'));
    assert.deepEqual(JSON.parse(JSON.stringify(animation.frames)), [
      {transform:'translate(' + dx + 'px, ' + dy + 'px)', opacity:0},
      {transform:'translate(0, 0)', opacity:1}
    ]);
    assert.ok(animation.timing.duration > 0 && animation.timing.duration <= 400);
    assert.equal(animation.timing.easing, 'ease-out');
    assert.ok(photo.hasAttribute('data-handoff'));
    animation.onfinish();
    assert.equal(photo.hasAttribute('data-handoff'), false);
    intersect(false);
    intersect(true);
    assert.equal(animations.length, 1);
  });
}

test('a refreshed campaign before intersection targets the newly selected card and cancels cleanly on reduced motion', t => {
  const {w, grid, intersect, layout, animations, preference} = fixture(t);
  const previous = grid.querySelector('.oc-photo');
  grid.innerHTML = featuredCards(['ghk-cu:50mg']);
  const next = grid.querySelector('.oc-photo');
  layout({left:0,width:320,bottom:140}, {left:0,top:200,width:140,height:140});
  intersect(true);
  assert.equal(previous.isConnected, false);
  assert.equal(animations.length, 1);
  assert.equal(animations[0].element, next.querySelector('.oc-object'));
  preference.matches = true;
  preference.dispatchEvent(new w.Event('change'));
  assert.equal(next.hasAttribute('data-handoff'), false);
  assert.equal(previous.hasAttribute('data-handoff'), false);
});

test('jumping past the hero leaves the featured row immediately readable', t => {
  const {grid, intersect, layout, animations} = fixture(t);
  layout({left:0,width:320,bottom:-10}, {left:0,top:20,width:120,height:120});
  intersect(true);
  assert.equal(animations.length, 0);
  assert.equal(grid.querySelector('[data-handoff]'), null);
  assert.equal(grid.querySelector('.oc-photo').getAttribute('href'), '/product/nad?size=500mg');
});
