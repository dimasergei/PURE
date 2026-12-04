'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const { hero, stage } = require('../obsidian/stage.cjs');
const script = fs.readFileSync(require.resolve('../obsidian/stage.js'), 'utf8');

// JSDOM has no layout engine. Supply responsive DOM measurements, drive the
// public scroll and media callbacks, and inspect the resulting artwork poses.
const phones = [[375, 812], [390, 844], [430, 932]];
const rectangles = [...phones, [844, 390], [1440, 900]];
const dimensions = (node, values) => Object.defineProperties(node, Object.fromEntries(
  Object.entries(values).map(([key, value]) => [key, { configurable: true, get: typeof value === 'function' ? value : () => value }])
));
const rect = (top, width, height) => ({ left: 0, right: width, top, bottom: top + height, width, height });
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < .5, `${actual} should register with ${expected}`);
const translation = element => {
  const result = element.style.transform.match(/translate3d\(([-.\d]+)px,([-.\d]+)px,0\)/);
  assert.ok(result, 'The artwork has a resolved translation');
  return result.slice(1).map(Number);
};

function fixture(width, height, { late = false, geometric = false } = {}) {
  const dom = new JSDOM('<!doctype html><div id="ob-header"></div><main>' + hero() + stage() + '</main>',
    { pretendToBeVisual: true, runScripts: 'outside-only', url: 'https://pure.example/' });
  const w = dom.window, d = w.document, $ = selector => d.querySelector(selector);
  if (geometric) d.body.dataset.productSceneReady='true';
  const host = $('.ob-hero'), art = $('.ob-hero-art'), flight = $('.ob-vial-flight');
  const showcase = $('.ob-showcase'), sticky = $('.ob-sticky'), orbit = $('.ob-orbit'), film = $('.ob-film');
  const vials = [...d.querySelectorAll('[data-specimen]')];
  const mobile = width <= 760, header = mobile ? 59 : 66, heroHeight = height - header;
  const orbitTop = mobile ? 80 : 105, orbitHeight = height - header - orbitTop - (mobile ? 135 : 108);
  const boxWidth = Math.min(width * (mobile ? .34 : .28), mobile ? 215 : 280);
  const boxHeight = orbitHeight * (mobile ? .76 : .81);
  const photoHeight = Math.min(boxHeight, boxWidth * 863 / 365);
  const centerY = header + orbitTop + orbitHeight / 2;
  let scroll = 0, time = 0, nextFrame = 0, ready = !late, seeking = false, desiredTime = 0;
  dimensions(w, { innerHeight: height, innerWidth: width, scrollY: () => scroll });
  dimensions($('#ob-header'), { offsetHeight: header });
  dimensions(sticky, { offsetHeight: height - header });
  dimensions(orbit, { clientWidth: width, clientHeight: orbitHeight, offsetTop: orbitTop });
  for (const vial of vials) dimensions(vial, { offsetWidth: boxWidth, offsetHeight: boxHeight });
  art.getBoundingClientRect = () => rect(header - scroll, width, mobile ? heroHeight * .52 : heroHeight);
  host.getBoundingClientRect = () => rect(header - scroll, width, heroHeight);
  sticky.getBoundingClientRect = () => rect(Math.max(header, header + heroHeight - scroll), width, height - header);
  orbit.getBoundingClientRect = () => rect(sticky.getBoundingClientRect().top + orbitTop, width, orbitHeight);

  const poster = d.createElement('img'), pair = d.createElement('img'), movie = d.createElement('video');
  poster.className = pair.className = 'ob-scene-poster';
  dimensions(poster, { complete: !geometric, naturalWidth: geometric?0:1344, naturalHeight: geometric?0:752 });
  dimensions(flight.querySelector('img'), { complete: !geometric, naturalWidth: geometric?0:365, naturalHeight: geometric?0:863 });
  dimensions(pair, { complete: () => ready, naturalWidth: () => ready ? 1024 : 0 });
  dimensions(movie, { duration: () => ready ? 5 : NaN, readyState: () => ready ? 2 : 0, seeking: () => seeking });
  Object.defineProperty(movie, 'currentTime', { get: () => desiredTime, set: t => { desiredTime = t; seeking = true; } });
  movie.pause = () => {};
  art.append(poster);
  film.append(pair, movie);
  const canvas = flight.querySelector('canvas');
  canvas.getContext = () => ({ clearRect() {}, save() {}, scale() {}, translate() {}, clip() {}, drawImage() {}, restore() {} });
  w.Path2D = class {};

  const media = new w.EventTarget(), frames = new Map(), triggers = [];
  media.matches = false;
  w.matchMedia = query => query.includes('reduced-motion') ? media : {
    matches: query.includes('max-width') ? mobile : !mobile, addEventListener() {}
  };
  w.ResizeObserver = class { observe() {} };
  w.requestAnimationFrame = cb => { frames.set(++nextFrame, cb); return nextFrame; };
  w.cancelAnimationFrame = id => frames.delete(id);
  w.gsap = { registerPlugin() {} };
  w.ScrollTrigger = { create(options) {
    const trigger = { ...options, progress: 0, kill() { triggers.splice(triggers.indexOf(trigger), 1); } };
    triggers.push(trigger);
    return trigger;
  } };
  w.eval(script);
  d.dispatchEvent(new w.Event('DOMContentLoaded'));
  function tick() {
    time += 1000 / 60;
    const callbacks = [...frames.values()];
    frames.clear();
    callbacks.forEach(fn => fn(time));
  }
  function settle() {
    for (let i = 0; i < 400 && frames.size; i++) tick();
    assert.equal(frames.size, 0, 'Artwork should settle without a permanent animation loop');
  }
  function go(trigger, progress, start, end) {
    scroll = start + (end - start) * progress;
    trigger.direction = Math.sign(progress - trigger.progress);
    Object.assign(trigger, { progress, start, end });
    trigger.onUpdate(trigger);
    tick();
  }
  settle();
  return {
    host, flight, canvas, showcase, vials, film, movie, photoHeight, centerY,
    heroScroll: p => go(triggers.find(t => t.trigger === host), p, 0, heroHeight),
    stageScroll(p) {
      const pinned = triggers.find(t => t.pin);
      go(pinned, p, heroHeight, heroHeight + height * 1.45);
      const study = triggers.find(t => t.id === 'ob-study-rotation');
      const start = pinned.start + (pinned.end - pinned.start) * .55;
      const end = pinned.end + height;
      const progress = Math.max(0, Math.min(1, (scroll - start) / (end - start)));
      Object.assign(study, { progress, start, end });
      study.onUpdate(study);
      tick();
    },
    reveal: () => showcase.pureDepthFrame.reveal,
    seekDone() { seeking = false; movie.dispatchEvent(new w.Event('seeked')); tick(); },
    load() { ready = true; pair.dispatchEvent(new w.Event('load')); movie.dispatchEvent(new w.Event('loadeddata')); tick(); },
    key(value) { orbit.dispatchEvent(new w.KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true })); tick(); },
    reduce() { media.matches = true; media.dispatchEvent(new w.Event('change')); tick(); },
    settle, close: () => w.close()
  };
}

test('one hero vial travels to the real first slot and follows the same poses in reverse', () => {
  for (const [width, height] of rectangles) {
    const f = fixture(width, height);
    try {
      f.heroScroll(.42);
      const midway = f.flight.style.transform;
      assert.equal(f.flight.hidden, false);
      assert.equal(f.showcase.hasAttribute('data-vial-handoff'), true);
      assert.equal(f.canvas.style.visibility, 'visible');
      f.heroScroll(.9999);
      const [x, y] = translation(f.flight);
      const scale = f.flight.style.transform.match(/scale\(([-.\d]+),([-.\d]+)\)/);
      near(x, width / 2);
      near(y, f.centerY);
      near(Number(scale[1]) * f.canvas.width, f.photoHeight * 365 / 863);
      near(Number(scale[2]) * f.canvas.height, f.photoHeight);
      assert.equal(f.flight.querySelector('img').style.visibility, 'visible');
      f.heroScroll(1);
      assert.equal(f.showcase.hasAttribute('data-vial-handoff'), false);
      assert.equal(f.flight.hidden, true);
      f.heroScroll(.42);
      assert.equal(f.flight.style.transform, midway);
      f.heroScroll(0);
      assert.equal(f.flight.hidden, true);
    } finally { f.close(); }
  }
});

test('the geometric hero publishes its full handoff without waiting for poster or film pixels', () => {
  const f=fixture(390,844,{late:true,geometric:true});
  try {
    f.heroScroll(.63);
    const pose={...f.host.pureVialHandoff};
    assert.equal(pose.progress,.63);
    assert.ok([pose.x,pose.y,pose.width,pose.height].every(Number.isFinite));
    assert.ok(pose.height>100);
    f.heroScroll(.9);
    f.heroScroll(.63);
    assert.deepEqual({...f.host.pureVialHandoff},pose);
    f.heroScroll(1);
    assert.equal(f.host.pureVialHandoff,null);
  } finally {f.close();}
});

test('all four products leave sideways at staggered times and retrace the same path', () => {
  for (const [width, height] of rectangles) {
    const f = fixture(width, height);
    try {
      f.stageScroll(.55);
      const initialY = f.vials.map(v => translation(v)[1]);
      f.stageScroll(.68);
      const poses = () => [f.film.style.transform, ...f.vials.map(v => v.style.transform)];
      const midway = poses();
      assert.equal(f.film.style.visibility, 'visible');
      assert.equal(f.movie.style.visibility, 'hidden');
      assert.ok(f.vials.every((v, i) => Number(v.style.opacity) > .9 &&
        Math.abs(translation(v)[1] - initialY[i]) < height * .08),
        'Departures remain at the carousel height rather than dropping below it');
      const departures=f.showcase.pureDepthFrame.poses.map(p=>p.departure);
      assert.equal(new Set(departures.map(p=>p.toFixed(4))).size,4,
        'Each product has a distinct, subtle departure timing');
      assert.ok(departures.every(p=>p>0&&p<1));
      f.stageScroll(.9);
      for (const vial of f.vials) {
        const scale = Number(vial.style.transform.match(/scale\(([-.\d]+)\)/)[1]);
        const halfDiagonal = Math.hypot(f.photoHeight, f.photoHeight * 365 / 863) / 2;
        const centerX=width/2+translation(vial)[0];
        assert.ok(centerX+halfDiagonal*scale<0 || centerX-halfDiagonal*scale>width,
          'The complete rotating product clears one side of the viewport');
      }
      f.stageScroll(.68);
      assert.deepEqual(poses(), midway);
    } finally { f.close(); }
  }
});

test('late media catches up smoothly and a fast reverse waits for the matching decoded film pose', () => {
  const f = fixture(390, 844, { late: true });
  try {
    f.stageScroll(1);
    assert.equal(f.reveal(), 0);
    f.load();
    assert.ok(f.reveal() > 0 && f.reveal() < 1, 'Products remain visible as late packaging media enters');
    f.settle();
    assert.equal(f.movie.style.visibility, 'hidden');
    f.seekDone();
    assert.notEqual(f.movie.style.visibility, 'hidden');
    f.stageScroll(.7);
    f.stageScroll(.831);
    assert.equal(f.movie.seeking, true);
    assert.equal(f.movie.style.visibility, 'hidden', 'Do not paint the old end frame over the entry poster');
    f.seekDone();
    assert.equal(f.movie.style.visibility, 'hidden', 'A newer scroll position must also finish decoding');
    f.seekDone();
    assert.notEqual(f.movie.style.visibility, 'hidden');
  } finally { f.close(); }
});

test('manual selection, a fresh hero passage, and reduced motion restore the correct artwork owner', () => {
  const f = fixture(390, 844);
  try {
    f.heroScroll(.85);
    f.key('ArrowRight');
    f.settle();
    assert.equal(f.flight.hidden, true);
    f.heroScroll(0);
    f.heroScroll(.43);
    assert.equal(f.flight.hidden, false);
    assert.equal(f.showcase.pureDepthFrame.current, 0);
    f.reduce();
    assert.equal(f.flight.hidden, true);
    assert.equal(f.showcase.hasAttribute('data-vial-handoff'), false);
    assert.equal(f.film.style.visibility, 'hidden');
    f.key('End');
    f.settle();
    assert.equal(f.showcase.querySelector('[data-stage-selected]').dataset.productId, 'glutathione');
  } finally { f.close(); }
});
