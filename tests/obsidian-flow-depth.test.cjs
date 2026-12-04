'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const {apply} = require('../obsidian/flow-depth.cjs');
const source = fs.readFileSync(require.resolve('../obsidian/flow-depth.js'), 'utf8');

function fixture({reduced = false} = {}) {
  const dom = new JSDOM('<!doctype html><html data-pure-account="overview"><body class="ob-shell"><main id="account-root"></main></body></html>', {runScripts:'outside-only',url:'https://pure.example/account',pretendToBeVisual:true});
  const w = dom.window, d = w.document, frames = new Map(), media = new Map();
  let sequence = 0;
  w.matchMedia = query => {
    if (!media.has(query)) media.set(query, {matches:query.includes('reduced-motion') ? reduced : true, listeners:[], addEventListener(type,fn){this.listeners.push(fn);}});
    return media.get(query);
  };
  w.requestAnimationFrame = callback => {frames.set(++sequence, callback); return sequence;};
  w.cancelAnimationFrame = id => frames.delete(id);
  w.fetch = () => {throw Error('Surface feedback must never make a network request');};
  w.eval(source);
  function pointer(node, type, options = {}) {
    const event = new w.MouseEvent(type, {bubbles:true,cancelable:true,button:0,...options});
    Object.defineProperties(event, {pointerType:{value:options.pointerType || 'mouse'},pointerId:{value:1},isPrimary:{value:true}});
    node.dispatchEvent(event);
    assert.equal(event.defaultPrevented, false, 'Feedback must preserve native pointer behavior');
  }
  function flush() {const queued=[...frames.values()];frames.clear();queued.forEach(callback=>callback());}
  return {w,d,frames,media,pointer,flush,close:()=>w.close()};
}

test('new account panels get press and focus feedback without replacing forms or intercepting actions', () => {
  const f = fixture();
  try {
    const main=f.d.querySelector('main');
    main.innerHTML='<section class="mx-card"><input name="profile" value="Kept"><button type="button">Save</button></section>';
    const input=main.querySelector('input'), button=main.querySelector('button');
    let clicks=0;
    button.addEventListener('click',()=>clicks++);
    f.pointer(button,'pointerdown',{pointerType:'touch'});
    assert.equal(button.hasAttribute('data-of-pressed'),true);
    f.pointer(button,'pointerup',{pointerType:'touch'});
    button.click(); button.focus();
    assert.equal(clicks,1);
    assert.equal(button.hasAttribute('data-of-pressed'),false);
    assert.equal(button.hasAttribute('data-of-control'),true);
    assert.equal(f.d.activeElement,button);
    assert.equal(main.querySelector('input'),input);
    assert.equal(input.value,'Kept');
    assert.equal(f.frames.size,0,'Touch feedback creates no animation loop');
    main.innerHTML='<section class="ae-panel"><button type="button">New tab action</button></section>';
    const next=main.querySelector('button');
    f.pointer(next,'pointerdown',{pointerType:'touch'});
    assert.equal(next.hasAttribute('data-of-pressed'),true,'Delegation works after an account tab rerender');
    main.dispatchEvent(new f.w.Event('scroll'));
    assert.equal(next.hasAttribute('data-of-pressed'),false,'Native scrolling cancels a touch press');
  } finally {f.close();}
});

test('checkout radio choices, disabled actions and quote replacement retain native behavior', () => {
  const f=fixture();
  try {
    f.d.documentElement.removeAttribute('data-pure-account');
    f.d.documentElement.setAttribute('data-pure-finish','direct');
    const main=f.d.querySelector('main');
    main.innerHTML='<form><label class="nlx-payment-choice"><input type="radio" name="payment" value="card"><span>Card</span></label><button type="button" disabled>Place order</button></form>';
    const label=main.querySelector('label'), radio=main.querySelector('input'), disabled=main.querySelector('button');
    f.pointer(label,'pointerdown'); f.pointer(label,'pointerup');
    assert.equal(radio.checked,false,'Decoration itself must not choose a payment method');
    label.click();
    assert.equal(radio.checked,true,'Native choice activation remains intact');
    f.pointer(disabled,'pointerdown');
    assert.equal(disabled.hasAttribute('data-of-pressed'),false);
    main.innerHTML='<section class="nlx-summary"><span data-total>39.00</span><button type="button">Review quote</button></section>';
    const next=main.querySelector('button');
    f.pointer(next,'pointerdown');
    assert.equal(next.hasAttribute('data-of-pressed'),true);
    assert.equal(main.querySelector('[data-total]').textContent,'39.00');
    f.w.dispatchEvent(new f.w.Event('blur'));
    assert.equal(next.hasAttribute('data-of-pressed'),false);
  } finally {f.close();}
});

test('surface lighting batches pointer movement and cancels immediately for reduced motion', () => {
  const f=fixture();
  try {
    const main=f.d.querySelector('main');
    main.innerHTML='<section class="mx-card"><strong>Membership</strong></section>';
    const panel=main.firstElementChild;
    let measurements=0;
    panel.getBoundingClientRect=()=>{measurements++;return {left:10,top:20,width:200,height:100};};
    f.pointer(panel,'pointerover',{clientX:30,clientY:40});
    f.pointer(panel,'pointermove',{clientX:110,clientY:70});
    f.pointer(panel,'pointermove',{clientX:160,clientY:95});
    assert.equal(f.frames.size,1);
    assert.equal(measurements,0);
    f.flush();
    assert.equal(measurements,1);
    assert.equal(panel.style.getPropertyValue('--of-light-x'),'75.0%');
    assert.equal(panel.style.getPropertyValue('--of-light-y'),'75.0%');
    assert.equal(f.frames.size,0,'An idle pointer must not keep rendering');
    const preference=[...f.media.entries()].find(([query])=>query.includes('reduced-motion'))[1];
    preference.matches=true;preference.listeners.forEach(callback=>callback());
    assert.equal(panel.hasAttribute('data-of-lit'),false);
    assert.equal(panel.style.getPropertyValue('--of-light-x'),'');
    f.pointer(panel,'pointerover',{clientX:110,clientY:70});
    assert.equal(f.frames.size,0);
  } finally {f.close();}
});

test('flow assets attach once to the remaining customer shells before CSS consolidation', () => {
  for (const marker of ['<body class="ob-shell">','<body class="op-payment">','<script id="pure-checkout-finish"></script><body>','<script id="pure-account-finish"></script><body>']) {
    const enhanced = apply('<!doctype html><html><head></head>' + marker + '</body></html>');
    assert.match(enhanced, /href="\/obsidian\/flow-depth\.css"/);
    assert.match(enhanced, /defer src="\/obsidian\/flow-depth\.js"/);
    assert.equal(apply(enhanced), enhanced);
  }
  for (const classes of ['ob-site', 'ob-shell ob-store-page ob-product-page', 'admin-page']) {
    const html = '<!doctype html><html><head></head><body class="' + classes + '"></body></html>';
    assert.equal(apply(html), html);
  }
});

test('compiled pages load the flow client and its bundled press feedback on the same surfaces', t => {
  // Both builders also update a server-side template relative to their own module.
  // Give them a private source and output tree, with access to the installed jsdom.
  const root = fs.mkdtempSync(path.join(__dirname, '.flow-build-'));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  const output = path.join(root, 'public-build');
  for (const dir of ['lib', 'obsidian', 'public-build/obsidian', 'public-build/product']) {
    fs.mkdirSync(path.join(root, dir), {recursive:true});
  }
  for (const file of ['flow-depth.cjs', 'flow-depth.js', 'flow-depth.css', 'surface-styles.cjs', 'tokens.css', 'browse.css']) {
    fs.copyFileSync(require.resolve('../obsidian/' + file), path.join(root, 'obsidian', file));
  }
  for (const file of ['page.css', 'store-pages.css']) {
    fs.copyFileSync(require.resolve('../obsidian/' + file), path.join(output, 'obsidian', file));
  }
  const shell = classes => '<!doctype html><html><head><link rel="stylesheet" href="/obsidian/page.css"></head><body class="' + classes + '"></body></html>';
  fs.writeFileSync(path.join(root, 'lib/public-catalog-shell.html'), shell('ob-shell'));
  const pages = [
    ['index.html', 'ob-site', false], ['product/bpc-157.html', 'ob-shell ob-product-page', false],
    ['account.html', 'ob-shell', true], ['pay.html', 'op-payment', true]
  ];
  for (const [file, classes] of pages) fs.writeFileSync(path.join(output, file), shell(classes));
  require(path.join(root, 'obsidian/flow-depth.cjs'))(output);
  require(path.join(root, 'obsidian/surface-styles.cjs'))(output);
  for (const [file, , enabled] of pages) {
    const dom = new JSDOM(fs.readFileSync(path.join(output, file), 'utf8'));
    try {
      const doc = dom.window.document;
      const sheets = doc.querySelectorAll('link[rel="stylesheet"]');
      assert.equal(sheets.length, 1, file + ' should have one surface stylesheet');
      assert.ok(sheets[0].hasAttribute('data-surface-bundle'), file);
      const css = fs.readFileSync(path.join(output, sheets[0].getAttribute('href')), 'utf8');
      assert.equal(css.includes('[data-of-control][data-of-pressed]'), enabled, file + ' bundled feedback');
      const scripts = doc.querySelectorAll('script[src="/obsidian/flow-depth.js"]');
      assert.equal(scripts.length, Number(enabled), file + ' flow client');
      if (enabled) assert.ok(scripts[0].defer, file);
    } finally { dom.window.close(); }
  }
});
