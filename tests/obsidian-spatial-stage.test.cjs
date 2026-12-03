'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');
const catalog = require('../lib/catalog.json');
const {stage} = require('../obsidian/stage.cjs');
const source = fs.readFileSync(require.resolve('../obsidian/stage.js'),'utf8');

function fixture({reduced = true, film = false, video = false} = {}) {
  const dom = new JSDOM('<!doctype html><body class="ob-site"><header id="ob-header"></header>' + stage() + '</body>',{url:'https://pure.example/',runScripts:'outside-only',pretendToBeVisual:true});
  const w=dom.window, d=w.document, frames=new Map(), triggers=[], listeners=[];
  const orbit=d.querySelector('.ob-orbit');
  let id=0, time=0, captured=0, currency='USD', scrollY=0;
  Object.defineProperty(w,'innerHeight',{value:844});
  Object.defineProperty(w,'scrollY',{get:()=>scrollY});
  Object.defineProperty(d.getElementById('ob-header'),'offsetHeight',{value:59});
  Object.defineProperty(d.querySelector('.ob-sticky'),'offsetHeight',{value:785});
  Object.defineProperties(orbit,{clientWidth:{value:390},clientHeight:{value:450}});
  orbit.getBoundingClientRect=()=>({left:0,top:0,width:390,height:450});
  orbit.setPointerCapture=()=>{captured++;};
  orbit.hasPointerCapture=()=>captured>0;
  orbit.releasePointerCapture=()=>{captured--;};
  w.requestAnimationFrame=callback=>{frames.set(++id,callback);return id;};
  w.cancelAnimationFrame=key=>frames.delete(key);
  w.ResizeObserver=class {observe(){}};
  w.matchMedia=query=>({matches:query.includes('reduced-motion') ? reduced : true,addEventListener(){}});
  w.AltaLocale={get effectiveCurrency(){return currency;},price:cents=>'<span class="pure-price" data-usd-cents="'+cents+'"><span class="pure-price-value">'+(cents*(currency==='CAD'?1.4:1)/100).toFixed(2)+'</span></span>',onChange:fn=>listeners.push(fn)};
  w.gsap={registerPlugin(){}};
  w.ScrollTrigger={create:options=>{
    const trigger={...options,progress:0,direction:1,killed:false,scroll:()=>scrollY,kill(){this.killed=true;}};
    const start=typeof options.start==='function'?options.start():options.start;
    trigger.start=typeof start==='number'?start:1000;
    const end=typeof options.end==='function'?options.end():options.end;
    trigger.end=typeof end==='number'?end:typeof end==='string'&&end.startsWith('+=')?trigger.start+Number(end.slice(2)):trigger.start+600;
    triggers.push(trigger);
    return trigger;
  }};
  if (film || video) {
    const image=d.createElement('img');
    Object.defineProperties(image,{complete:{value:true},naturalWidth:{value:720}});
    d.querySelector('.ob-film').append(image);
  }
  let media;
  if (video) {
    media=d.createElement('video');
    let mediaTime=0;
    Object.defineProperties(media,{
      duration:{value:6},readyState:{value:4},seeking:{value:false},
      currentTime:{get:()=>mediaTime,set:value=>{mediaTime=value;media.dispatchEvent(new w.Event('seeked'));}}
    });
    media.pause=()=>{};
    d.querySelector('.ob-film').append(media);
  }
  w.eval(source);
  d.dispatchEvent(new w.Event('DOMContentLoaded'));
  function flush() {
    let remaining=400;
    while(frames.size&&remaining--){const current=[...frames.values()];frames.clear();time+=16.7;current.forEach(fn=>fn(time));}
    assert.ok(remaining>0,'The carousel must settle instead of leaving a continuous animation loop');
  }
  flush();
  function scrollTo(position) {
    const direction=position>=scrollY?1:-1;
    scrollY=position;
    for(const trigger of triggers) {
      if(trigger.killed)continue;
      trigger.direction=direction;
      trigger.progress=Math.max(0,Math.min(1,(position-trigger.start)/(trigger.end-trigger.start)));
      trigger.onUpdate?.(trigger);
    }
    flush();
  }
  const key=value=>{orbit.dispatchEvent(new w.KeyboardEvent('keydown',{key:value,bubbles:true,cancelable:true}));flush();};
  const pointer=(type,x,y)=>{
    const event=new w.MouseEvent(type,{button:0,clientX:x,clientY:y,bubbles:true,cancelable:true});
    Object.defineProperties(event,{isPrimary:{value:true},pointerId:{value:1},pointerType:{value:'touch'}});
    orbit.dispatchEvent(event);
    assert.equal(event.defaultPrevented,false,'Vertical scrolling and native touch behavior must not be cancelled');
    flush();
  };
  return {w,d,orbit,key,pointer,flush,scrollTo,triggers,frames,media,get captured(){return captured;},currency(code){currency=code;listeners.forEach(fn=>fn());},close:()=>w.close()};
}

test('the stage retains the approved photographs and binds every price and destination to its actual variant', () => {
  const f=fixture();
  try {
    const expected=[['nad','500mg','nad-500mg.webp'],['ghk-cu','50mg','ghk-cu-50mg.webp'],['b-12','10mg','b-12-10mg.webp'],['glutathione','600mg','glutathione-600mg.webp']];
    const specimens=[...f.d.querySelectorAll('[data-specimen]')];
    assert.equal(specimens.length,4);
    specimens.forEach((node,i)=>{
      const [id,size,file]=expected[i], product=catalog.find(row=>row.id===id), variant=product.variants.find(row=>row.size===size);
      assert.equal(node.dataset.name,product.name);
      assert.equal(Number(node.dataset.priceCents),Math.round(variant.price*100));
      assert.equal(node.dataset.productUrl,'/product/'+id+'?size='+size);
      for(const image of node.querySelectorAll('img'))assert.equal(image.getAttribute('src'),'/obsidian/media/'+file);
    });
    assert.equal(f.d.querySelectorAll('.ob-specimen img').length,6,'The original three-part photograph and three complete photographs stay intact');
    assert.equal(f.d.querySelector('canvas'),null);
  } finally {f.close();}
});

test('arrow/Home/End navigation keeps product identity, selected strength, price and details in agreement', () => {
  const f=fixture();
  try {
    const verify=id=>{
      const item=f.d.querySelector('[data-product-id="'+id+'"]'), product=catalog.find(row=>row.id===id);
      assert.equal(f.d.querySelector('[data-stage-name]').textContent,product.name);
      assert.match(f.d.querySelector('[data-stage-size]').textContent,new RegExp(item.dataset.size));
      assert.equal(f.d.querySelector('[data-stage-details]').getAttribute('href'),item.dataset.productUrl);
      assert.equal(f.d.querySelector('[data-stage-price] [data-usd-cents]').dataset.usdCents,item.dataset.priceCents);
      assert.equal(item.hasAttribute('data-stage-selected'),true);
    };
    verify('nad');
    f.key('ArrowRight');verify('ghk-cu');
    f.currency('CAD');
    assert.equal(f.d.querySelector('[data-stage-currency]').textContent,'CAD estimate');
    verify('ghk-cu');
    f.key('End');verify('glutathione');
    f.key('Home');verify('nad');
    assert.match(f.d.querySelector('.ob-stage-announcement').textContent,/NAD\+.*500mg.*CAD estimate.*1 of 4/);
    assert.equal(f.frames.size,0);
  } finally {f.close();}
});

test('vertical touch movement leaves selection and scroll alone while horizontal swipe selects the next original vial', () => {
  const f=fixture();
  try {
    f.pointer('pointerdown',200,200);f.pointer('pointermove',202,250);f.pointer('pointerup',202,250);
    assert.equal(f.captured,0);
    assert.equal(f.d.querySelector('[data-stage-name]').textContent,catalog.find(p=>p.id==='nad').name);
    f.pointer('pointerdown',250,200);f.pointer('pointermove',125,202);f.pointer('pointerup',125,202);
    assert.equal(f.captured,0,'The completed swipe releases pointer capture');
    assert.equal(f.d.querySelector('[data-stage-name]').textContent,catalog.find(p=>p.id==='ghk-cu').name);
    assert.equal(f.orbit.style.touchAction,'pan-y pinch-zoom');
  } finally {f.close();}
});

test('the packaging film has no misleading SKU price or product link, and manual exploration restores the matching product', () => {
  const f=fixture({reduced:false,film:true});
  try {
    const pinned=f.triggers.find(trigger=>trigger.pin);
    pinned.onUpdate({progress:1});f.flush();
    assert.equal(f.d.querySelector('.ob-showcase').dataset.stageView,'study');
    assert.equal(f.d.querySelector('[data-stage-price-wrap]').hidden,true);
    assert.equal(f.d.querySelector('[data-stage-details]').getAttribute('href'),'#catalog');
    assert.equal(f.d.querySelector('[data-stage-size]').textContent,'Packaging study');
    const specimens=[...f.d.querySelectorAll('[data-specimen]')];
    const previous=Math.round(f.d.querySelector('.ob-showcase').pureDepthFrame.current)-1;
    const expected=specimens[((previous%specimens.length)+specimens.length)%specimens.length];
    f.key('ArrowLeft');
    assert.equal(f.d.querySelector('.ob-showcase').dataset.stageView,'product');
    assert.equal(f.d.querySelector('[data-stage-price-wrap]').hidden,false);
    assert.equal(f.d.querySelector('[data-stage-details]').getAttribute('href'),expected.dataset.productUrl);
    assert.equal(f.d.querySelector('[data-stage-name]').textContent,expected.dataset.name);
    assert.equal(f.d.querySelector('[data-stage-price] [data-usd-cents]').dataset.usdCents,expected.dataset.priceCents);
    assert.equal(expected.hasAttribute('data-stage-selected'),true);
  } finally {f.close();}
});

test('outgoing photographs keep turning after the packaging entrance begins and reverse to the same pose', () => {
  const f=fixture({reduced:false,film:true});
  try {
    const pinned=f.triggers.find(trigger=>trigger.pin);
    const stageNode=f.d.querySelector('.ob-showcase');
    const first=f.d.querySelector('[data-specimen="0"]');
    const at=progress=>f.scrollTo(pinned.start+(pinned.end-pinned.start)*progress);
    at(.55);
    const entrance=stageNode.pureDepthFrame.current;
    at(.62);
    const intermediate=stageNode.pureDepthFrame.current, pose=first.style.transform;
    assert.ok(intermediate>entrance,'Angular position must advance after the old 55% cutoff');
    assert.ok(stageNode.pureDepthFrame.reveal>0&&stageNode.pureDepthFrame.reveal<1,'The photographs are in their visible exit transition');
    at(.76);
    assert.ok(stageNode.pureDepthFrame.current>intermediate,'Rotation continues through the outgoing transition');
    assert.notEqual(first.style.transform,pose);
    at(.62);
    assert.ok(Math.abs(stageNode.pureDepthFrame.current-intermediate)<1e-9);
    assert.equal(first.style.transform,pose,'Reverse scroll restores the same rendered pose');
  } finally {f.close();}
});

test('the dropper and vial film keeps rotating after the pin ends and rewinds continuously', () => {
  const f=fixture({reduced:false,video:true});
  try {
    const pinned=f.triggers.find(trigger=>trigger.pin);
    const rotation=f.triggers.find(trigger=>trigger.id==='ob-study-rotation');
    assert.ok(rotation,'The packaging rotation must have an independent scroll interval');
    assert.ok(rotation.start<pinned.end&&rotation.end>=pinned.end+844,'Rotation spans entrance and the full stage exit');
    f.scrollTo(pinned.end);
    const ending=f.media.currentTime;
    assert.ok(ending>0&&ending<f.media.duration-.045,'The film must retain rotation frames when pinning ends');
    f.scrollTo(pinned.end+100);
    const firstExit=f.media.currentTime;
    f.scrollTo(pinned.end+250);
    const laterExit=f.media.currentTime;
    assert.ok(firstExit>ending&&laterExit>firstExit,'Visible exit scrolling continues advancing the film');
    assert.equal(f.d.querySelector('.ob-showcase').pureDepthFrame.progress,1,'The pin has already completed during this movement');
    f.scrollTo(pinned.end+100);
    assert.ok(Math.abs(f.media.currentTime-firstExit)<1e-9,'Reverse scrolling restores the corresponding film time');
    f.scrollTo(pinned.end);
    assert.ok(Math.abs(f.media.currentTime-ending)<1e-9);
    f.scrollTo(rotation.end);
    assert.ok(Math.abs(f.media.currentTime-(f.media.duration-.045))<1e-9,'The film reaches its ending only after the full exit');
  } finally {f.close();}
});

test('the poster fallback continues rotating through the unpinned exit', () => {
  const f=fixture({reduced:false,film:true});
  try {
    const pinned=f.triggers.find(trigger=>trigger.pin);
    const picture=f.d.querySelector('.ob-film img');
    f.scrollTo(pinned.end);
    const startPose=picture.style.transform;
    f.scrollTo(pinned.end+250);
    assert.notEqual(picture.style.transform,startPose,'Missing video must not leave a frozen poster during exit');
    f.scrollTo(pinned.end);
    assert.equal(picture.style.transform,startPose);
  } finally {f.close();}
});

test('Reduced Motion keeps the packaging study static and retains usable product navigation', () => {
  const f=fixture({reduced:true,video:true});
  try {
    assert.equal(f.triggers.length,0,'Reduced Motion must not install pinning or rotation triggers');
    f.scrollTo(2400);
    assert.equal(f.media.currentTime,0);
    assert.equal(f.d.querySelector('.ob-showcase').pureDepthFrame.studyProgress,0);
    assert.equal(f.d.querySelector('.ob-film').style.visibility,'hidden');
    f.key('ArrowRight');
    const selected=f.d.querySelector('[data-stage-selected]');
    assert.equal(selected.dataset.productId,'ghk-cu');
    assert.equal(f.d.querySelector('[data-stage-details]').getAttribute('href'),selected.dataset.productUrl);
    assert.equal(f.frames.size,0);
  } finally {f.close();}
});
