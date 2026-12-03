'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');
const catalog = require('../lib/catalog.json');
const {stage} = require('../obsidian/stage.cjs');
const source = fs.readFileSync(require.resolve('../obsidian/stage.js'),'utf8');

function fixture({reduced = true, film = false} = {}) {
  const dom = new JSDOM('<!doctype html><body class="ob-site">' + stage() + '</body>',{url:'https://pure.example/',runScripts:'outside-only',pretendToBeVisual:true});
  const w=dom.window, d=w.document, frames=new Map(), triggers=[], listeners=[];
  const orbit=d.querySelector('.ob-orbit');
  let id=0, time=0, captured=0, currency='USD';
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
  w.ScrollTrigger={create:options=>{triggers.push(options);return {kill(){}};}};
  if (film) {
    const image=d.createElement('img');
    Object.defineProperties(image,{complete:{value:true},naturalWidth:{value:720}});
    d.querySelector('.ob-film').append(image);
  }
  w.eval(source);
  d.dispatchEvent(new w.Event('DOMContentLoaded'));
  function flush() {
    let remaining=400;
    while(frames.size&&remaining--){const current=[...frames.values()];frames.clear();time+=16.7;current.forEach(fn=>fn(time));}
    assert.ok(remaining>0,'The carousel must settle instead of leaving a continuous animation loop');
  }
  flush();
  const key=value=>{orbit.dispatchEvent(new w.KeyboardEvent('keydown',{key:value,bubbles:true,cancelable:true}));flush();};
  const pointer=(type,x,y)=>{
    const event=new w.MouseEvent(type,{button:0,clientX:x,clientY:y,bubbles:true,cancelable:true});
    Object.defineProperties(event,{isPrimary:{value:true},pointerId:{value:1},pointerType:{value:'touch'}});
    orbit.dispatchEvent(event);
    assert.equal(event.defaultPrevented,false,'Vertical scrolling and native touch behavior must not be cancelled');
    flush();
  };
  return {w,d,orbit,key,pointer,flush,triggers,frames,get captured(){return captured;},currency(code){currency=code;listeners.forEach(fn=>fn());},close:()=>w.close()};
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
    f.key('ArrowLeft');
    assert.equal(f.d.querySelector('.ob-showcase').dataset.stageView,'product');
    assert.equal(f.d.querySelector('[data-stage-price-wrap]').hidden,false);
    assert.equal(f.d.querySelector('[data-stage-details]').getAttribute('href'),'/product/b-12?size=10mg');
  } finally {f.close();}
});
