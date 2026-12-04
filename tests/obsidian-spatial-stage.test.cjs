'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');
const catalog = require('../lib/catalog.json');
const {stage} = require('../obsidian/stage.cjs');
const script = fs.readFileSync(require.resolve('../obsidian/stage.js'), 'utf8');
const poster = '/obsidian/media/featured-glass.webp';
const animation = '/obsidian/media/featured-glass-turn.webp';

function fixture() {
  const dom = new JSDOM(stage(), {runScripts:'outside-only', pretendToBeVisual:true});
  const w = dom.window, doc = w.document;
  const track = doc.querySelector('#ob-featured-track');
  const slides = [...doc.querySelectorAll('.ob-featured-slide')];
  const preference = new w.EventTarget(), connection = new w.EventTarget();
  const observers = [];
  let offset = 0;
  w.matchMedia = () => preference;
  Object.defineProperty(w.navigator, 'connection', {value:connection});
  w.IntersectionObserver = class {
    constructor(callback) { observers.push(callback); }
    observe() {}
  };
  track.getBoundingClientRect = () => ({left:0,width:500});
  slides.forEach((slide, i) => {
    slide.getBoundingClientRect = () => ({left:100 + i * 325 - offset,width:300});
  });
  track.scrollBy = ({left}) => {
    offset += left;
    track.dispatchEvent(new w.Event('scroll'));
  };
  return {
    doc, slides, track, preference, connection,
    open() {w.eval(script);},
    view(isIntersecting) {observers.forEach(callback => callback([{isIntersecting}]));},
    key(key) {track.dispatchEvent(new w.KeyboardEvent('keydown', {key,bubbles:true}));},
    settle() {return new Promise(resolve => w.setTimeout(resolve, 130));},
    change(target, property, value) {target[property] = value; target.dispatchEvent(new w.Event('change'));},
    sources() {return slides.map(slide => slide.querySelector('img').getAttribute('src'));},
    offset() {return offset;},
    close() {w.close();}
  };
}

test('all four featured links, strengths and prices work before JavaScript and use the catalog', () => {
  const f = fixture();
  try {
    const names = ['GLP-3','GLP-2','BPC-157','GHK-Cu'];
    assert.deepEqual(f.slides.map(slide => slide.dataset.productId), ['retatrutide','tirzepatide','bpc-157','ghk-cu']);
    f.slides.forEach((slide, i) => {
      const item = catalog.find(row => row.id === slide.dataset.productId);
      const variant = item.variants[0];
      assert.equal(slide.querySelector('h3').textContent, item.name);
      assert.equal(slide.querySelector('.ob-featured-word').textContent, names[i]);
      assert.equal(slide.querySelector('a').getAttribute('href'), '/product/' + item.id + '?size=' + variant.size);
      assert.equal(Number(slide.querySelector('[data-usd-cents]').dataset.usdCents), Math.round(variant.price * 100));
      assert.equal(slide.querySelector('img').getAttribute('src'), poster);
    });
    assert.equal(f.doc.querySelector('.ob-featured-controls').hidden, true);
  } finally {f.close();}
});

test('buttons and keyboard move horizontally, keep bounds, and announce settled slides', async () => {
  const f = fixture();
  try {
    f.open();
    const back = f.doc.querySelector('[data-step="-1"]'), next = f.doc.querySelector('[data-step="1"]');
    assert.equal(back.getAttribute('aria-disabled'), 'true');
    next.click();
    await f.settle();
    assert.equal(f.offset(), 325);
    assert.equal(f.doc.querySelector('[role=status]').textContent, 'Tirzepatide, 2 of 4');
    f.key('End');
    await f.settle();
    assert.equal(next.getAttribute('aria-disabled'), 'true');
    assert.equal(f.doc.querySelector('[data-counter]').textContent, '04 / 04');
    f.key('ArrowRight');
    assert.equal(f.offset(), 975);
    f.key('Home');
    await f.settle();
    assert.equal(f.doc.querySelector('[data-counter]').textContent, '01 / 04');
  } finally {f.close();}
});

test('vials share one timed rotation while visible and respect pause, data saving and reduced motion', () => {
  const f = fixture();
  try {
    f.open();
    const all = src => assert.deepEqual(f.sources(), Array(4).fill(src));
    const button = f.doc.querySelector('.ob-featured-motion');
    all(poster);
    f.view(true);
    all(animation);
    assert.equal(f.offset(), 0);
    button.click();
    all(poster);
    button.click();
    all(animation);
    f.change(f.preference, 'matches', true);
    all(poster);
    assert.equal(button.hidden, true);
    f.change(f.connection, 'saveData', true);
    f.change(f.preference, 'matches', false);
    all(poster);
    f.change(f.connection, 'saveData', false);
    all(animation);
    f.view(false);
    all(poster);
  } finally {f.close();}
});
