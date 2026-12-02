'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const source = fs.readFileSync(path.join(__dirname,'..','local-engagement.js'),'utf8');
const publicLink = 'https://getpurelabs.com/local';
const settle = () => new Promise(resolve => setImmediate(resolve));

function fixture({share,canShare,clipboard,status=true}={}) {
  const dom = new JSDOM('<main class="pure-local"><section><div class="pure-local-actions"><button data-local-share>Share PURE</button><button data-local-copy>Copy link</button><button data-local-copy disabled>Disabled control</button></div>'+(status?'<p data-local-share-status></p>':'')+'</section></main>',{
    url:'https://getpurelabs.com/local?order=private-order&email=private%40example.test',runScripts:'outside-only'
  });
  const {window:w} = dom;
  Object.defineProperties(w.navigator,{
    share:{configurable:true,value:share},canShare:{configurable:true,value:canShare},clipboard:{configurable:true,value:clipboard}
  });
  w.eval(source);
  w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
  return {dom,w,d:w.document,share:w.document.querySelector('[data-local-share]'),copy:w.document.querySelector('[data-local-copy]'),status:()=>w.document.querySelector('[data-local-share-status]')};
}

test('native sharing sends only the fixed public URL and does not assert delivery',async()=>{
  let received,copied=false;
  const f=fixture({share:async value=>{received=value;},clipboard:{writeText:async()=>{copied=true;}}});
  try{
    f.share.click();await settle();
    assert.equal(received.url,publicLink);
    assert.equal(received.title,'PURE');
    assert.doesNotMatch(JSON.stringify(received),/private|order=|email=/);
    assert.equal(copied,false);
    assert.equal(f.status().textContent,'Share options opened.');
    assert.equal(f.share.disabled,false);
    assert.equal(f.d.querySelector('button:last-child').disabled,true);
  }finally{f.dom.window.close();}
});

test('canceling the share sheet does not copy or expose another fallback',async()=>{
  let copied=false;
  const f=fixture({share:async()=>{throw Object.assign(new Error('Canceled'),{name:'AbortError'});},clipboard:{writeText:async()=>{copied=true;}}});
  try{
    f.share.click();await settle();
    assert.equal(copied,false);
    assert.equal(f.d.querySelector('[data-local-share-link]'),null);
    assert.equal(f.status().textContent,'Sharing canceled.');
    assert.equal(f.share.disabled,false);
  }finally{f.dom.window.close();}
});

test('failed native share falls back to copying the public link',async()=>{
  let copied;
  const f=fixture({share:async()=>{throw new Error('Share unavailable');},clipboard:{writeText:async value=>{copied=value;}}});
  try{
    f.share.click();await settle();
    assert.equal(copied,publicLink);
    assert.equal(f.status().textContent,'Link copied.');
  }finally{f.dom.window.close();}
});

test('unsupported native payload skips share and uses clipboard',async()=>{
  let calls=0,copied;
  const f=fixture({canShare:()=>false,share:async()=>{calls++;},clipboard:{writeText:async value=>{copied=value;}}});
  try{
    f.share.click();await settle();
    assert.equal(calls,0);
    assert.equal(copied,publicLink);
  }finally{f.dom.window.close();}
});

test('clipboard denial leaves a selectable public link and honest live status',async()=>{
  const f=fixture({clipboard:{writeText:async()=>{throw new Error('Denied');}},status:false});
  try{
    f.share.click();await settle();
    const field=f.d.querySelector('[data-local-share-link]');
    assert.equal(field.value,publicLink);
    assert.equal(field.readOnly,true);
    assert.equal(field.hidden,false);
    assert.equal(f.d.activeElement,field);
    assert.equal(f.status().getAttribute('aria-live'),'polite');
    assert.match(f.status().textContent,/ready to copy/);
    assert.doesNotMatch(f.status().textContent,/copied/i);
    f.copy.click();await settle();
    assert.equal(f.d.querySelectorAll('[data-local-share-link]').length,1);
  }finally{f.dom.window.close();}
});

test('copy button bypasses native share and missing clipboard uses manual fallback',async()=>{
  let calls=0;
  const f=fixture({share:async()=>{calls++;}});
  try{
    f.copy.click();await settle();
    assert.equal(calls,0);
    assert.equal(f.d.querySelector('[data-local-share-link]').value,publicLink);
  }finally{f.dom.window.close();}
});

test('repeated taps cannot open multiple share sheets and controls recover',async()=>{
  let calls=0,finish;
  const f=fixture({share:()=>{calls++;return new Promise(resolve=>{finish=resolve;});}});
  try{
    f.share.click();f.share.click();f.copy.click();
    assert.equal(calls,1);
    assert.equal(f.share.disabled,true);
    assert.equal(f.copy.disabled,true);
    finish();await settle();
    assert.equal(f.share.disabled,false);
    assert.equal(f.copy.disabled,false);
    assert.equal(f.d.querySelector('button:last-child').disabled,true);
  }finally{f.dom.window.close();}
});
