'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const client = fs.readFileSync(path.join(__dirname, '../redesign/client/ambient-motion.js'), 'utf8');

function fixture(t, {reduced = false, fine = true, failObserver = false, route} = {}) {
  const dom = new JSDOM('<!doctype html><body class="pure-integrated-design"><main><section class="hero"><h1>Primary title stays visible</h1></section><section class="home-section"><header class="section-title"><h2 id="above">Visible supporting title</h2><h2 id="below">Read  the <em>available</em> evidence.</h2><h2 id="linked"><a href="/coas">Read the evidence</a></h2></header></section><article class="shop-card"><a href="/shop">Product</a><button id="add">Add item</button></article></main></body>', {runScripts:'outside-only',pretendToBeVisual:true,url:'https://pure.example.test/'});
  t.after(() => dom.window.close());
  const w = dom.window, d = w.document, listeners = {};
  Object.defineProperty(w, 'innerHeight', {value:800});
  w.matchMedia = query => ({matches:query.includes('reduce') ? reduced : fine, addEventListener(type, fn) { listeners[query] = fn; }});
  let io;
  w.IntersectionObserver = class {
    constructor(callback) { if (failObserver) throw Error('Observer failed'); this.callback=callback; this.items=new Set(); io=this; }
    observe(e) { this.items.add(e); }
    unobserve(e) { this.items.delete(e); }
    disconnect() { this.items.clear(); }
  };
  for (const h of d.querySelectorAll('h2')) h.getBoundingClientRect = () => ({top:h.id==='above'?200:1200,width:400,height:60,left:0});
  d.querySelector('.shop-card').getBoundingClientRect = () => ({top:20,left:10,width:300,height:400});
  if (route) d.body.dataset.purePage = route;
  w.eval(client);
  return {w,d,io,listeners};
}

test('homepage section headings retain their visible text and emphasis as they enter view', t => {
  const {d,io}=fixture(t,{route:'/'});
  assert.equal(io,undefined);
  assert.equal(d.querySelector('.pure-heading-waiting,.pure-heading-word'),null);
  assert.equal(d.querySelector('#below em').textContent,'available');
});

test('only offscreen supporting headings animate and word wrapping retains exact text and emphasis', t => {
  const {d,io}=fixture(t);
  const before=d.getElementById('below').textContent;
  assert.equal(d.querySelectorAll('.pure-heading-word').length,0,'no words are wrapped before intersection');
  assert.equal(d.querySelectorAll('.pure-heading-waiting').length,1);
  assert.ok(d.getElementById('below').classList.contains('pure-heading-waiting'));
  assert.equal(io.items.has(d.getElementById('above')),false);
  io.callback([{target:d.getElementById('below'),isIntersecting:true},{target:d.getElementById('linked'),isIntersecting:true}]);
  assert.equal(d.getElementById('below').textContent,before);
  assert.equal(d.querySelectorAll('.pure-heading-waiting').length,0);
  assert.equal(d.querySelector('h1').innerHTML,'Primary title stays visible');
  assert.equal(d.querySelector('#below em').textContent,'available');
  assert.equal(d.querySelectorAll('#below .pure-heading-word').length,4);
  assert.equal(d.querySelectorAll('#linked .pure-heading-word').length,0,'interactive heading content is untouched');
});

test('narrow screens and touch devices stagger each word once without duplicating or replacing emphasis', async t => {
  for (const [width, fine] of [[320,true],[390,false],[768,true],[1024,false]]) await t.test(String(width), st => {
    const {w,d,io}=fixture(st,{fine});
    Object.defineProperty(w,'innerWidth',{value:width});
    const heading=d.getElementById('below'), original=heading.textContent, emphasis=heading.querySelector('em');
    io.callback([{target:heading,isIntersecting:true}]);
    assert.equal(heading.textContent,original);
    assert.equal(heading.querySelector('em'),emphasis);
    const spans=[...heading.querySelectorAll('.pure-heading-word')];
    assert.deepEqual(spans.map(word=>word.style.getPropertyValue('--pure-word-delay')),['0ms','55ms','110ms','165ms']);
    assert.equal(heading.hasAttribute('data-pure-words'),true);
    assert.equal(heading.classList.contains('pure-heading-enter'),true);
    assert.equal(io.items.has(heading),false);
    spans.at(-1).dispatchEvent(new w.Event('animationend'));
    assert.equal(heading.classList.contains('pure-heading-enter'),false);
    io.callback([{target:heading,isIntersecting:true}]);
    assert.equal(heading.classList.contains('pure-heading-enter'),false);
    assert.equal(heading.querySelectorAll('.pure-heading-word').length,4);
    assert.equal(heading.textContent,original);
  });
});

test('a pending or visible parent owns its own reveal', async t => {
  for (const state of ['pure-reveal-pending','pure-reveal-visible']) await t.test(state, st => {
    const {d,io}=fixture(st,{fine:false});
    const heading=d.getElementById('below'), original=heading.innerHTML;
    heading.parentElement.className='section-title '+state;
    io.callback([{target:heading,isIntersecting:true}]);
    assert.equal(heading.classList.contains('pure-heading-enter'),false);
    assert.equal(heading.innerHTML,original);
  });
});

test('observer failures and reduced motion retain the original readable heading markup', async t => {
  for (const options of [{reduced:true},{failObserver:true}]) await t.test(JSON.stringify(options), st => {
    const {d}=fixture(st,options);
    assert.equal(d.querySelectorAll('.pure-heading-waiting,.pure-heading-enter,.pure-heading-word').length,0);
    assert.equal(d.getElementById('below').innerHTML,'Read  the <em>available</em> evidence.');
  });
});

test('spotlight is decorative, keeps links and buttons working, and is disabled for coarse pointers', async t => {
  for (const fine of [true,false]) await t.test(String(fine), st => {
    const {w,d}=fixture(st,{fine});
    const card=d.querySelector('.shop-card'), button=d.getElementById('add');
    let clicked=0;
    button.addEventListener('click',()=>clicked++);
    button.dispatchEvent(new w.MouseEvent('pointerover',{bubbles:true,clientX:60,clientY:80}));
    assert.equal(card.querySelectorAll('.pure-spotlight-surface').length,fine?1:0);
    if(fine){
      assert.equal(card.querySelector('.pure-spotlight-surface').getAttribute('aria-hidden'),'true');
      assert.equal(card.style.getPropertyValue('--pure-spotlight-x'),'50px');
      assert.equal(card.style.getPropertyValue('--pure-spotlight-y'),'60px');
      button.dispatchEvent(new w.MouseEvent('pointerover',{bubbles:true}));
      assert.equal(card.querySelectorAll('.pure-spotlight-surface').length,1);
    }
    button.click();
    assert.equal(clicked,1);
    assert.equal(card.querySelector('a').getAttribute('href'),'/shop');
  });
});

test('live reduced-motion, print and restored navigation cancel animation without losing text', async t => {
  for(const mode of ['preference','beforeprint','pageshow']) await t.test(mode,st=>{
    const {w,d,io,listeners}=fixture(st);
    io.callback([{target:d.getElementById('below'),isIntersecting:true}]);
    const card=d.querySelector('.shop-card');
    card.dispatchEvent(new w.MouseEvent('pointerover',{bubbles:true,clientX:60,clientY:80}));
    if(mode==='preference') listeners['(prefers-reduced-motion: reduce)']({matches:true});
    else { const event=new w.Event(mode);if(mode==='pageshow')Object.defineProperty(event,'persisted',{value:true});w.dispatchEvent(event); }
    assert.equal(d.querySelectorAll('.pure-heading-enter,.pure-spotlight-active').length,0);
    assert.equal(d.getElementById('below').textContent,'Read  the available evidence.');
    assert.equal(io.items.size,0);
  });
});

test('the phone delivery headline preserves each short hyphenated word in one fragment', t=>{
  const {d,io}=fixture(t,{fine:false});
  const heading=d.getElementById('below');
  heading.textContent='Canada-wide shipping. Waterloo pickup.';
  io.callback([{target:heading,isIntersecting:true}]);
  const whole = heading.querySelectorAll('[data-keep-word]');
  assert.equal(whole.length,1);
  assert.equal(whole[0].textContent,'Canada-wide');
  assert.equal(heading.textContent,'Canada-wide shipping. Waterloo pickup.');
});
