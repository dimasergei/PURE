'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const source = fs.readFileSync(path.join(__dirname, '..', 'pure-cinema-motion.js'), 'utf8');
const filmMarkup = `<section data-cinema-film>
  <video data-cinema-video data-src="/assets/pure-packaging-film.mp4"
    poster="/assets/pure-packaging-cinema.webp" muted playsinline loop preload="none"></video>
  <button type="button" data-cinema-film-toggle><span data-cinema-film-label>Play film</span></button>
</section>`;
const heroMarkup = `<section class="pure-cinema-hero">
  <div data-cinema-stage tabindex="0">
    <article data-cinema-slide data-active="true" aria-label="First compound"><a href="/product/first">First</a></article>
    <article data-cinema-slide data-active="false" aria-label="Second compound"><a href="/product/second">Second</a></article>
  </div>
  <button type="button" data-cinema-direction="1">Next compound</button>
  <button type="button" data-cinema-select="0">First compound</button>
  <button type="button" data-cinema-select="1">Second compound</button>
  <span data-cinema-status role="status"></span>
</section>`;
const settle = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};

// Media and intersection delivery are controlled here; these tests exercise the
// lifecycle and controls without fetching assets or claiming codec coverage.
function setup(t, { reduced = false, saveData = false, observer = true, behavior = 'ok' } = {}) {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM(`<!doctype html><html><body><main>${filmMarkup}</main>${heroMarkup}</body></html>`, {
    runScripts: 'outside-only', pretendToBeVisual: true,
    url: 'https://getpurelabs.com/', virtualConsole
  });
  const w = dom.window;
  const d = w.document;
  const observers = [];
  const media = new WeakMap();
  const frames = new Map();
  let frameId = 0;
  let hidden = false;
  let playBehavior = behavior;
  let top = 1600;
  const reducedQuery = {
    matches: reduced, handlers: [],
    addEventListener(_name, handler) { this.handlers.push(handler); }
  };
  const fineQuery = { matches: false, addEventListener() {} };
  const connection = {
    saveData, handlers: [],
    addEventListener(_name, handler) { this.handlers.push(handler); }
  };
  Object.defineProperty(w.navigator, 'connection', { value: connection });
  w.matchMedia = query => query.includes('prefers-reduced-motion') ? reducedQuery : fineQuery;
  Object.defineProperty(d, 'hidden', { get: () => hidden });
  Object.defineProperty(w, 'innerHeight', { value: 768 });
  Object.defineProperty(w, 'innerWidth', { value: 390 });
  w.requestAnimationFrame = callback => {
    const id = ++frameId;
    frames.set(id, callback);
    return id;
  };
  w.cancelAnimationFrame = id => frames.delete(id);
  function flushFrames() {
    for (let i = 0; frames.size && i < 10; i += 1) {
      const batch = [...frames.values()];
      frames.clear();
      batch.forEach(callback => callback());
    }
    assert.equal(frames.size, 0, 'No continuous animation loop is left running');
  }
  if (observer) w.IntersectionObserver = class {
    constructor(callback, options = {}) {
      this.callback = callback;
      this.options = options;
      this.targets = new Set();
      observers.push(this);
    }
    observe(target) { this.targets.add(target); }
    unobserve(target) { this.targets.delete(target); }
    emit(target, visible) {
      this.callback([{ target, isIntersecting: visible, intersectionRatio: visible ? 1 : 0 }]);
    }
  };
  function record(video) {
    if (!media.has(video)) media.set(video, { paused: true, loads: [], plays: 0, pauses: 0, resolvers: [] });
    return media.get(video);
  }
  Object.defineProperty(w.HTMLMediaElement.prototype, 'paused', {
    get() { return record(this).paused; }
  });
  w.HTMLMediaElement.prototype.load = function () {
    record(this).loads.push(this.getAttribute('src'));
  };
  w.HTMLMediaElement.prototype.pause = function () {
    const data = record(this);
    data.paused = true;
    data.pauses += 1;
    this.dispatchEvent(new w.Event('pause'));
  };
  w.HTMLMediaElement.prototype.play = function () {
    const data = record(this);
    data.plays += 1;
    if (playBehavior === 'blocked') {
      const error = new Error('User activation required');
      error.name = 'NotAllowedError';
      return Promise.reject(error);
    }
    if (playBehavior === 'pending') return new Promise(resolve => data.resolvers.push(resolve));
    if (playBehavior === 'failed') return Promise.reject(new Error('Decode failed'));
    data.paused = false;
    this.dispatchEvent(new w.Event('playing'));
    return Promise.resolve();
  };
  const panel = d.querySelector('[data-cinema-film]');
  const video = panel.querySelector('video');
  const button = panel.querySelector('button');
  const bounds = () => ({ top, bottom: top + 240, left: 0, right: 350, width: 350, height: 240 });
  panel.getBoundingClientRect = bounds;
  w.eval(source);
  w.PureCinemaMotion.refresh();
  const near = observers.find(item => item.targets.has(panel) && Number.parseFloat(item.options.rootMargin) > 0);
  const view = observers.find(item => item.targets.has(panel) && !item.options.rootMargin);
  t.after(() => {
    try { assert.deepEqual(errors, [], 'No unexpected DOM/runtime errors'); }
    finally { w.close(); }
  });
  return {
    w, d, panel, video, button, near, view, bounds, flushFrames,
    record: (element = video) => record(element),
    setTop(value) { top = value; },
    setBehavior(value) { playBehavior = value; },
    intersect(which, visible, target = panel) {
      if (which === 'view') top = visible ? 120 : 1600;
      ({ near, view })[which].emit(target, visible);
    },
    visibility(value) { hidden = value; d.dispatchEvent(new w.Event('visibilitychange')); },
    setReduced(value) {
      reducedQuery.matches = value;
      reducedQuery.handlers.forEach(handler => handler());
    }
  };
}

test('film mount leaves the source unset during initial hero paint', async t => {
  const app = setup(t);
  await settle();
  assert.equal(app.video.hasAttribute('src'), false);
  assert.deepEqual(app.record().loads, []);
  assert.equal(app.record().plays, 0);
  assert.equal(app.video.preload, 'none');
  assert.equal(app.button.getAttribute('aria-label'), 'Play film');
});

test('near-viewport preparation does not play an offscreen film', t => {
  const app = setup(t);
  app.intersect('near', true);
  assert.equal(app.video.getAttribute('src'), '/assets/pure-packaging-film.mp4');
  assert.deepEqual(app.record().loads, ['/assets/pure-packaging-film.mp4']);
  assert.equal(app.record().plays, 0);
  assert.equal(app.panel.dataset.filmPlaying, 'false');
});

test('visible films play silently, pause offscreen, and resume on return', async t => {
  const app = setup(t);
  app.intersect('near', true);
  app.intersect('view', true);
  await settle();
  assert.equal(app.video.muted, true);
  assert.equal(app.video.playsInline, true);
  assert.equal(app.panel.dataset.filmPlaying, 'true');
  assert.equal(app.button.getAttribute('aria-label'), 'Pause film');
  app.intersect('view', false);
  assert.equal(app.record().paused, true);
  app.intersect('view', true);
  await settle();
  assert.equal(app.record().plays, 2);
});

test('manual pause persists through intersections, visibility, and same-source rerenders', async t => {
  const app = setup(t);
  app.intersect('view', true);
  await settle();
  app.button.click();
  const plays = app.record().plays;
  app.intersect('view', false);
  app.intersect('view', true);
  app.visibility(true);
  app.visibility(false);
  assert.equal(app.record().plays, plays);
  assert.equal(app.button.getAttribute('aria-label'), 'Play film');
  app.panel.remove();
  app.w.PureCinemaMotion.refresh();
  app.d.querySelector('main').innerHTML = filmMarkup;
  const replacement = app.d.querySelector('[data-cinema-film]');
  replacement.getBoundingClientRect = app.bounds;
  app.w.PureCinemaMotion.refresh();
  app.intersect('near', true, replacement);
  app.intersect('view', true, replacement);
  const video = replacement.querySelector('video');
  assert.equal(video.hasAttribute('src'), false);
  assert.equal(app.record(video).plays, 0);
});

test('explicit resume works and background visibility suspends playback', async t => {
  const app = setup(t);
  app.intersect('view', true);
  await settle();
  app.button.click();
  app.button.click();
  await settle();
  assert.equal(app.panel.dataset.filmPlaying, 'true');
  app.visibility(true);
  assert.equal(app.record().paused, true);
  app.visibility(false);
  await settle();
  assert.equal(app.panel.dataset.filmPlaying, 'true');
});

test('new reduced-motion preference restores poster until explicit Play', async t => {
  const app = setup(t);
  app.intersect('view', true);
  await settle();
  app.setReduced(true);
  assert.equal(app.video.hasAttribute('src'), false);
  assert.equal(app.record().paused, true);
  app.intersect('near', true);
  app.intersect('view', true);
  assert.equal(app.video.hasAttribute('src'), false);
  app.button.click();
  await settle();
  assert.equal(app.panel.dataset.filmPlaying, 'true');
});

test('pagehide suspends media and pageshow resumes eligible visible playback', async t => {
  const app = setup(t);
  app.intersect('view', true);
  await settle();
  app.w.dispatchEvent(new app.w.Event('pagehide'));
  assert.equal(app.record().paused, true);
  const plays = app.record().plays;
  app.intersect('view', true);
  assert.equal(app.record().plays, plays);
  app.w.dispatchEvent(new app.w.Event('pageshow'));
  app.flushFrames();
  await settle();
  assert.equal(app.panel.dataset.filmPlaying, 'true');
});

test('hero arrows, dots, keyboard and swipe keep their active and inert states', t => {
  const app = setup(t);
  const hero = app.d.querySelector('.pure-cinema-hero');
  const stage = hero.querySelector('[data-cinema-stage]');
  const slides = [...hero.querySelectorAll('[data-cinema-slide]')];
  hero.querySelector('[data-cinema-direction]').click();
  assert.equal(hero.dataset.cinemaIndex, '1');
  assert.equal(slides[0].hasAttribute('inert'), true);
  assert.equal(slides[1].getAttribute('aria-hidden'), 'false');
  hero.querySelector('[data-cinema-select="0"]').click();
  assert.equal(hero.dataset.cinemaIndex, '0');
  stage.dispatchEvent(new app.w.KeyboardEvent('keydown', { key: 'End', bubbles: true }));
  assert.equal(hero.dataset.cinemaIndex, '1');
  stage.dispatchEvent(new app.w.KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
  Object.defineProperty(stage, 'clientWidth', { value: 400 });
  function touch(name, x, y) {
    const event = new app.w.Event(name, { bubbles: true });
    const point = { identifier: 1, clientX: x, clientY: y };
    Object.defineProperties(event, {
      touches: { value: name === 'touchend' ? [] : [point] },
      changedTouches: { value: [point] }
    });
    stage.dispatchEvent(event);
  }
  touch('touchstart', 300, 100);
  touch('touchmove', 190, 103);
  touch('touchend', 190, 103);
  assert.equal(hero.dataset.cinemaIndex, '1');
  touch('touchstart', 190, 100);
  touch('touchmove', 182, 180);
  touch('touchend', 182, 180);
  assert.equal(hero.dataset.cinemaIndex, '1', 'Vertical scrolling does not select another slide');
});

test('detached films release their source, observers and event handlers', async t => {
  const app = setup(t);
  app.intersect('view', true);
  await settle();
  app.panel.remove();
  app.w.PureCinemaMotion.refresh();
  assert.equal(app.record().paused, true);
  assert.equal(app.video.hasAttribute('src'), false);
  assert.equal(app.near.targets.has(app.panel), false);
  assert.equal(app.view.targets.has(app.panel), false);
  const plays = app.record().plays;
  app.button.click();
  app.near.emit(app.panel, true);
  app.view.emit(app.panel, true);
  assert.equal(app.record().plays, plays);
});

test('initial reduced motion and Save-Data retain poster with explicit Play available', async t => {
  for (const policy of [{ reduced: true }, { saveData: true }]) {
    const app = setup(t, policy);
    app.intersect('near', true);
    app.intersect('view', true);
    assert.equal(app.video.hasAttribute('src'), false);
    assert.equal(app.button.hidden, false);
    app.button.click();
    await settle();
    assert.equal(app.panel.dataset.filmPlaying, 'true');
  }
});

test('autoplay rejection leaves Play usable without repeatedly retrying automatically', async t => {
  const app = setup(t, { behavior: 'blocked' });
  app.intersect('view', true);
  await settle();
  assert.equal(app.button.hidden, false);
  assert.equal(app.button.disabled, false);
  assert.equal(app.button.getAttribute('aria-label'), 'Play film');
  app.intersect('view', false);
  app.intersect('view', true);
  assert.equal(app.record().plays, 1);
  app.setBehavior('ok');
  app.button.click();
  await settle();
  assert.equal(app.panel.dataset.filmPlaying, 'true');
});

test('media errors preserve the poster and hide the unavailable film control', async t => {
  const app = setup(t);
  app.intersect('near', true);
  app.video.dispatchEvent(new app.w.Event('error'));
  assert.equal(app.video.hasAttribute('src'), false);
  assert.equal(app.video.getAttribute('poster'), '/assets/pure-packaging-cinema.webp');
  assert.equal(app.button.hidden, true);
  assert.equal(app.button.disabled, true);
  assert.equal(app.panel.dataset.filmAvailable, 'false');
  const decode = setup(t, { behavior: 'failed' });
  decode.intersect('view', true);
  await settle();
  assert.equal(decode.video.hasAttribute('src'), false);
  assert.equal(decode.button.hidden, true);
});

test('stale play promises and late playing events cannot resume an offscreen film', async t => {
  const app = setup(t, { behavior: 'pending' });
  app.intersect('view', true);
  assert.equal(app.button.getAttribute('aria-busy'), 'true');
  app.intersect('view', false);
  app.record().resolvers[0]();
  await settle();
  assert.equal(app.panel.dataset.filmPlaying, 'false');
  assert.equal(app.record().paused, true);
  app.record().paused = false;
  app.video.dispatchEvent(new app.w.Event('playing'));
  assert.equal(app.record().paused, true);
  assert.equal(app.panel.dataset.filmPlaying, 'false');
});

test('without IntersectionObserver the film is manual and still pauses offscreen', async t => {
  const app = setup(t, { observer: false });
  assert.equal(app.video.hasAttribute('src'), false);
  app.setTop(100);
  app.button.click();
  await settle();
  assert.equal(app.panel.dataset.filmPlaying, 'true');
  app.setTop(1600);
  app.w.dispatchEvent(new app.w.Event('scroll'));
  assert.equal(app.record().paused, true);
});
