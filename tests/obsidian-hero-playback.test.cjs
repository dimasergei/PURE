'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM, VirtualConsole} = require('jsdom');
const header = require('../obsidian/header.cjs');
const {hero} = require('../obsidian/stage.cjs');
const read = path => fs.readFileSync(require.resolve('../' + path), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

function fixture({reduced = false, saveData = false, rejectAutoplay = false} = {}) {
  const errors = [], vc = new VirtualConsole();
  vc.on('jsdomError', error => errors.push(error.message));
  const html = '<!doctype html><html><head><style>' + read('obsidian/page.css') + '\n' + read('obsidian/depth.css') +
    '</style></head><body class="ob-site">' + header() + '<main id="ob-main">' + hero() + '</main></body></html>';
  const dom = new JSDOM(html, {url:'https://pure.example/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc});
  const w = dom.window, d = w.document, stage = d.querySelector('.ob-hero'), scene = stage.querySelector('[data-scene="hero"]');
  scene.innerHTML = '<img class="ob-scene-poster" alt="" src="/hero-poster.webp"><video class="ob-scene-video" data-src="/hero-loop.mp4" muted playsinline loop preload="none"></video>';
  const video = scene.querySelector('video'), image = scene.querySelector('img');
  Object.defineProperty(image,'naturalWidth',{get:()=>1280});
  const observers = [], media = new Map(), frames = new Map();
  const calls = {play:0,pause:0,load:0};
  let paused = true, hidden = false, rejectPlay = rejectAutoplay, frameId = 0;
  Object.defineProperty(d,'hidden',{get:()=>hidden});
  Object.defineProperties(video,{paused:{get:()=>paused},ended:{get:()=>false},error:{get:()=>null}});
  video.load = () => {calls.load++;video.dispatchEvent(new w.Event('loadeddata'));};
  video.play = () => {
    calls.play++;
    if (rejectPlay) return Promise.reject(new w.DOMException('User activation required','NotAllowedError'));
    paused = false; video.dispatchEvent(new w.Event('playing')); return Promise.resolve();
  };
  video.pause = () => {calls.pause++;if(!paused){paused=true;video.dispatchEvent(new w.Event('pause'));}};
  w.matchMedia = query => {
    if(!media.has(query)){
      const state = new w.EventTarget();
      state.matches = query.includes('prefers-reduced-motion') ? reduced : false;
      media.set(query,state);
    }
    return media.get(query);
  };
  const connection = new w.EventTarget(); connection.saveData = saveData;
  Object.defineProperty(w.navigator,'connection',{value:connection});
  w.requestAnimationFrame = callback => {frames.set(++frameId,callback);return frameId;};
  w.cancelAnimationFrame = id => frames.delete(id);
  w.ResizeObserver = class {observe(){} unobserve(){} disconnect(){}};
  w.IntersectionObserver = class {
    constructor(callback,options){this.callback=callback;this.options=options;this.targets=new Set();observers.push(this);}
    observe(target){this.targets.add(target);} unobserve(target){this.targets.delete(target);} disconnect(){this.targets.clear();}
  };
  w.eval(read('obsidian/page.js'));
  const control = stage.querySelector('[data-film-play]');
  assert.ok(control,'The actual scene receives a usable film control');
  return {w,d,stage,scene,video,image,control,calls,
    async view(visible = true){for(const observer of observers)if(observer.targets.has(scene))observer.callback([{target:scene,isIntersecting:visible}]);await tick();},
    async depth({ready,active} = {}){
      if(ready!==undefined)stage.dataset.depthReady=String(ready);
      if(active!==undefined)stage.dataset.depthActive=String(active);
      d.dispatchEvent(new w.CustomEvent('pure:depth-change'));await tick();
    },
    async visibility(value){hidden=value;d.dispatchEvent(new w.Event('visibilitychange'));await tick();},
    async motion(value){const state=media.get('(prefers-reduced-motion: reduce)');state.matches=value;state.dispatchEvent(new w.Event('change'));await tick();},
    async dataSaving(value){connection.saveData=value;connection.dispatchEvent(new w.Event('change'));await tick();},
    allowPlay(){rejectPlay=false;},
    close(){dom.window.close();assert.deepEqual(errors,[],'No unexpected DOM or CSS execution errors');},
  };
}

test('a ready 3D layer leaves the visible hero film playing and its control available', async () => {
  const f=fixture();
  try {
    await f.view();
    assert.equal(f.video.paused,false);
    assert.equal(f.video.muted,true);
    assert.equal(f.video.playsInline,true);
    const pauses=f.calls.pause;
    await f.depth({ready:true});
    assert.equal(f.video.paused,false,'Renderer readiness must not interrupt the resting film');
    assert.equal(f.calls.pause,pauses);
    assert.equal(f.control.hidden,false);
    assert.equal(f.control.getAttribute('aria-label'),'Pause hero film');
    assert.notEqual(f.w.getComputedStyle(f.video).visibility,'hidden','The real depth stylesheet must not hide a film merely because WebGL is ready');
    assert.notEqual(f.w.getComputedStyle(f.image).visibility,'hidden','The poster remains a fallback before active interaction');
  } finally {f.close();}
});

test('active 3D pauses film and hides its control, then returns to permitted playback', async () => {
  const f=fixture();
  try {
    await f.view();
    await f.depth({ready:true,active:true});
    assert.equal(f.video.paused,true);
    assert.equal(f.control.hidden,true);
    const plays=f.calls.play;
    f.d.dispatchEvent(new f.w.Event('visibilitychange'));await tick();
    assert.equal(f.calls.play,plays,'A page lifecycle event cannot play beneath active 3D');
    await f.depth({active:false});
    assert.equal(f.video.paused,false);
    assert.equal(f.control.hidden,false);
    assert.equal(f.control.textContent,'Pause film');
  } finally {f.close();}
});

test('leaving active 3D only resumes film when in view and the document is visible', async () => {
  const f=fixture();
  try {
    await f.view();await f.depth({ready:true,active:true});await f.view(false);
    const offscreenPlays=f.calls.play;
    await f.depth({active:false});
    assert.equal(f.video.paused,true);
    assert.equal(f.calls.play,offscreenPlays);
    await f.view();assert.equal(f.video.paused,false);
    await f.depth({active:true});await f.visibility(true);
    const hiddenPlays=f.calls.play;
    await f.depth({active:false});
    assert.equal(f.video.paused,true);
    assert.equal(f.calls.play,hiddenPlays);
    await f.visibility(false);assert.equal(f.video.paused,false);
  } finally {f.close();}
});

test('explicit film pause survives depth, visibility and focus changes until the user plays it', async () => {
  const f=fixture();
  try {
    await f.view();f.control.click();await tick();
    assert.equal(f.video.paused,true);
    assert.equal(f.control.textContent,'Play film');
    const plays=f.calls.play;
    await f.depth({ready:true,active:true});await f.depth({active:false});
    await f.visibility(true);await f.visibility(false);
    f.w.dispatchEvent(new f.w.Event('focus'));f.w.dispatchEvent(new f.w.Event('pageshow'));await tick();
    assert.equal(f.video.paused,true);
    assert.equal(f.calls.play,plays,'Lifecycle recovery must respect an intentional pause');
    assert.equal(f.control.hidden,false);
    f.control.click();await tick();
    assert.equal(f.video.paused,false);
    assert.equal(f.control.getAttribute('aria-label'),'Pause hero film');
  } finally {f.close();}
});

test('reduced motion keeps a manual play fallback without automatic downloads or playback', async () => {
  const f=fixture({reduced:true});
  try {
    await f.view();await f.depth({ready:true});
    assert.equal(f.calls.load,0);
    assert.equal(f.calls.play,0);
    assert.equal(f.video.getAttribute('src'),null);
    assert.equal(f.control.hidden,false);
    assert.equal(f.control.textContent,'Play film');
    f.control.click();await tick();
    assert.equal(f.calls.load,1);
    assert.equal(f.video.getAttribute('src'),'/hero-loop.mp4');
    assert.equal(f.video.paused,false,'A deliberate request may play the film');
    await f.depth({active:true});await f.depth({active:false});
    assert.equal(f.video.paused,false,'Returning from depth preserves the explicit film request');
    await f.motion(false);await f.motion(true);
    assert.equal(f.video.paused,true,'Changing motion preferences revokes automatic continuation of the old request');
    assert.equal(f.control.hidden,false);
  } finally {f.close();}
});

test('data saving and denied autoplay retain a usable explicit recovery path', async () => {
  const saving=fixture({saveData:true});
  try {
    await saving.view();
    assert.equal(saving.calls.load,0);assert.equal(saving.calls.play,0);
    saving.control.click();await tick();assert.equal(saving.video.paused,false);
    await saving.dataSaving(false);await saving.dataSaving(true);
    assert.equal(saving.video.paused,true);assert.equal(saving.control.hidden,false);
  } finally {saving.close();}
  const denied=fixture({rejectAutoplay:true});
  try {
    await denied.view();
    assert.equal(denied.video.paused,true);assert.equal(denied.control.hidden,false);
    assert.equal(denied.control.getAttribute('aria-label'),'Play hero film');
    denied.allowPlay();denied.control.click();await tick();
    assert.equal(denied.video.paused,false);
    assert.equal(denied.control.getAttribute('aria-label'),'Pause hero film');
  } finally {denied.close();}
});
