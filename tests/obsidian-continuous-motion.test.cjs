'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const {JSDOM} = require('jsdom');
const {stage} = require('../obsidian/stage.cjs');
const script = fs.readFileSync(require.resolve('../obsidian/stage.js'), 'utf8');

test('ordinary vertical scrolling keeps the current product and leaves the rotating artwork to its own clock', () => {
  const dom = new JSDOM(stage(), {runScripts:'outside-only', pretendToBeVisual:true});
  try {
    const w = dom.window, doc = w.document, track = doc.querySelector('#ob-featured-track');
    w.matchMedia = () => ({matches:false,addEventListener() {}});
    w.ScrollTrigger = {create() {assert.fail('Featured products must not pin or create a scroll timeline');}};
    w.gsap = {registerPlugin() {assert.fail('Featured scrolling uses native browser layout');}};
    let horizontalMoves = 0;
    track.scrollBy = () => {horizontalMoves++;};
    w.eval(script);
    const vial = track.querySelector('img');
    const turning = vial.src;
    assert.match(turning, /featured-glass-turn\.webp$/);
    for (const delta of [100,300,-200]) {
      const wheel = new w.WheelEvent('wheel', {deltaY:delta,bubbles:true,cancelable:true});
      track.dispatchEvent(wheel);
      assert.equal(wheel.defaultPrevented, false);
      w.dispatchEvent(new w.Event('scroll'));
      assert.equal(vial.src, turning);
    }
    assert.equal(horizontalMoves, 0);
    assert.equal(doc.querySelector('[data-counter]').textContent, '01 / 04');
    assert.equal(doc.querySelector('.pin-spacer,.ob-sticky,canvas,video'), null);
  } finally {dom.window.close();}
});
