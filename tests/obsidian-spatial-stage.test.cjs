'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');
const catalog = require('../lib/catalog.json');
const {stage} = require('../obsidian/stage.cjs');
const script = fs.readFileSync(require.resolve('../obsidian/stage.js'), 'utf8');
const poses = '/obsidian/media/featured-glass-poses.webp';

function fixture() {
  const dom = new JSDOM(stage(), {runScripts:'outside-only', pretendToBeVisual:true});
  const w = dom.window, doc = w.document;
  const track = doc.querySelector('#ob-featured-track');
  const slides = [...doc.querySelectorAll('.ob-featured-slide')];
  const preference = new w.EventTarget();
  let clock = w.performance.now(), nextFrame = 0;
  const frames = new Map();
  w.requestAnimationFrame = callback => { frames.set(++nextFrame, callback); return nextFrame; };
  w.cancelAnimationFrame = id => frames.delete(id);
  w.matchMedia = () => preference;
  track.getBoundingClientRect = () => ({left:0,width:500});
  track.setPointerCapture = () => {};
  track.hasPointerCapture = () => false;
  return {
    doc, slides, track, preference,
    open() {w.eval(script);},
    key(key) {track.dispatchEvent(new w.KeyboardEvent('keydown', {key,bubbles:true}));},
    settle() {
      for (let i = 0; i < 120 && frames.size; i++) {
        const pending = [...frames.values()];
        frames.clear();
        clock += 16;
        pending.forEach(callback => callback(clock));
      }
      assert.equal(frames.size, 0);
    },
    pointer(type,x,y) {
      const event = new w.MouseEvent(type, {clientX:x,clientY:y,button:0,bubbles:true});
      Object.assign(event,{isPrimary:true,pointerId:4});
      track.dispatchEvent(event);
    },
    sources() {return slides.map(slide => slide.querySelector('img').getAttribute('src'));},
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
      assert.equal(slide.querySelector('img').getAttribute('src'), poses);
    });
    assert.equal(f.doc.querySelector('.ob-featured-controls').hidden, true);
  } finally {f.close();}
});

test('button and keyboard advance around the complete orbit with a single accessible product link', () => {
  const f = fixture();
  try {
    f.open();
    function check(selected) {
      f.settle();
      const near = f.slides.find(slide => slide.hasAttribute('data-selected'));
      assert.equal(near, f.slides[selected]);
      const vial = near.querySelector('.ob-featured-vial');
      assert.equal(vial.style.opacity, '1');
      for (const slide of f.slides.filter(item => item !== near)) {
        assert.ok(+slide.querySelector('.ob-featured-vial').style.zIndex < +vial.style.zIndex);
        assert.equal(slide.querySelector('.ob-featured-details').inert, true);
      }
      assert.equal(near.querySelector('a').textContent.trim(), 'View product');
      assert.match(f.doc.querySelector('[data-counter]').textContent, new RegExp('0' + (selected + 1) + ' / 04'));
    }
    check(0);
    f.doc.querySelector('[data-step="-1"]').click();
    check(3);
    f.key('ArrowRight');
    check(0);
    f.doc.querySelector('[data-step="1"]').click();
    check(1);
    assert.equal(f.doc.querySelector('[role=status]').textContent, 'Tirzepatide, 2 of 4');
    f.key('End');
    check(3);
    f.key('Home');
    check(0);
  } finally {f.close();}
});

test('a horizontal drag moves the vials along the projected ellipse and vertical gestures retain the selection', () => {
  const f = fixture();
  try {
    f.open();
    const vial = f.slides[0].querySelector('.ob-featured-vial');
    const resting = vial.style.transform;
    f.pointer('pointerdown',300,100);
    f.pointer('pointermove',225,107);
    assert.notEqual(vial.style.transform, resting);
    assert.ok(+vial.style.opacity < 1);
    const visibleWords = () => f.slides.map(slide => slide.querySelector('.ob-featured-word')).filter(word => +word.style.opacity > 0);
    assert.equal(visibleWords().length,1);
    f.pointer('pointermove',217,107);
    assert.deepEqual(visibleWords().map(word => word.textContent), ['GLP-2']);
    f.pointer('pointerup',225,107);
    f.settle();
    assert.equal(f.slides[1].hasAttribute('data-selected'),true);
    f.pointer('pointerdown',300,100);
    f.pointer('pointermove',296,200);
    f.pointer('pointerup',290,300);
    f.settle();
    assert.equal(f.slides[1].hasAttribute('data-selected'),true);
  } finally {f.close();}
});

test('each position has a fixed photographic pose and input reverses to exactly the same frame', () => {
  const f = fixture();
  try {
    f.open();
    const states = () => f.slides.map(slide => {
      const vial = slide.querySelector('.ob-featured-vial');
      return [vial.style.transform, vial.style.getPropertyValue('--pose-x'), vial.style.getPropertyValue('--pose-y')];
    });
    const resting = states();
    assert.equal(new Set(resting.map(([,x,y]) => x + '/' + y)).size, 4);
    assert.deepEqual(f.sources(), Array(4).fill(poses));
    const bytes = fs.readFileSync(require.resolve('../obsidian/media/featured-glass-poses.webp'));
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
    // The extended WebP header can carry an alpha channel, never an animation flag.
    assert.equal(bytes.toString('ascii', 12, 16), 'VP8X');
    assert.equal(bytes[20] & 0x02, 0);
    assert.equal(f.doc.querySelector('.ob-featured-motion,video'),null);
    f.pointer('pointerdown',250,100);
    f.pointer('pointermove',190,100);
    const displaced = states();
    assert.notDeepEqual(displaced[0].slice(1),resting[0].slice(1));
    f.settle();
    assert.deepEqual(states(), displaced);
    f.pointer('pointermove',250,100);
    f.pointer('pointerup',250,100);
    f.settle();
    assert.deepEqual(states(),resting);
  } finally {f.close();}
});
