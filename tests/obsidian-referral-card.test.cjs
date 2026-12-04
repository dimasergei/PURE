'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');
const closing = require('../obsidian/closing.cjs');

test('the two-sided referral card follows scroll in both directions and parks for reduced motion', () => {
  const browser = new JSDOM(closing(), {runScripts:'outside-only'});
  const w = browser.window;
  try {
    const stage = w.document.querySelector('.obc-referral-stage');
    const card = stage.querySelector('.obc-referral-card');
    assert.deepEqual([...card.querySelectorAll('img')].map(image => image.getAttribute('src')), [
      '/obsidian/media/referral-front.webp', '/obsidian/media/referral-back.webp'
    ]);
    let top = 800, nextFrame, motionChanged;
    stage.getBoundingClientRect = () => ({top, width:350, height:235});
    Object.defineProperty(card, 'offsetHeight', {value:160});
    Object.defineProperty(w, 'innerHeight', {value:800});
    const motion = {matches:false, addEventListener(_, callback) {motionChanged = callback;}};
    w.matchMedia = () => motion;
    w.requestAnimationFrame = callback => {nextFrame = callback; return 1;};
    w.eval(fs.readFileSync(require.resolve('../obsidian/closing.js'), 'utf8'));
    function moveTo(value) {
      top = value;
      w.dispatchEvent(new w.Event('scroll'));
      nextFrame();
      return card.style.transform;
    }
    const start = card.style.transform;
    const falling = moveTo(485);
    assert.notEqual(start, falling);
    assert.match(falling, /translate3d\(.+rotateX\(.+rotateY\(/);
    assert.equal(moveTo(190), '');
    assert.equal(moveTo(485), falling);
    assert.equal(moveTo(800), start);
    motion.matches = true; motionChanged();
    assert.equal(card.style.transform, '');
    motion.matches = false; motionChanged();
    assert.equal(card.style.transform, start);
  } finally {w.close();}
});
