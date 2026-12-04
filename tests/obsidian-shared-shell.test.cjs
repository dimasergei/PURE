'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM, VirtualConsole} = require('jsdom');
const {implForWrapper} = require('jsdom/lib/jsdom/living/generated/utils');
const {applyShell} = require('../obsidian/shell.cjs');
const header = require('../obsidian/header.cjs');
const footer = require('../obsidian/footer.cjs');
const commerce = require('../obsidian/commerce.cjs');
const read = file => fs.readFileSync(require.resolve('../' + file), 'utf8');

const sectionLinks = [
  ['Peptides', '/#catalog'], ['Testing', '/coas'], ['Bulk Orders', '/#bulk-orders'], ['Subscribe & Save', '/#subscribe'],
  ['Partner', '/#partner'], ['Contact Us', '/#contact'],
];
const accountLinks = [
  ['Overview', '/my-account'], ['Orders', '/account/purchases'],
  ['Track', '/account/purchases?view=tracking'], ['Profile', '/account/profile'],
];

function legacyPage(mainId = 'account-main') {
  return `<!doctype html><html><head><title>Your account | PURE</title><meta name="theme-color" content="#fff"></head>
    <body class="ap-site ap-account-site"><a class="ap-skip" href="#${mainId}">Skip</a>
    <div class="ap-announcement">Previous promotion</div>
    <header class="ap-header"><button aria-controls="ap-mobile-menu">Old menu</button>
      <div class="pure-currency-control"><label for="currency-select">Display currency</label>
      <select id="currency-select" data-currency-select aria-describedby="currency-status">
        <option value="USD">USD</option><option value="CAD" selected>CAD</option>
      </select><p id="currency-status" role="status">Catalog prices in CAD.</p></div>
    </header>
    <dialog id="ap-mobile-menu"><select id="mobile-currency-select" data-currency-select><option>USD</option></select></dialog>
    <main${mainId ? ` id="${mainId}"` : ''}><h1>Your account</h1><div id="account-root"><form id="account-profile">
      <label>Email<input name="email" value="research@example.test"></label><button>Save profile</button>
    </form></div></main>
    <footer class="ap-footer"><a href="/track-order">Old tracking</a></footer>
    <a class="pure-floating-shop" href="/shop">Old shop shortcut</a>
    <dialog id="ap-cart-dialog"><header class="ap-dialog-head"><button data-action="close-dialog">Close cart</button></header><div id="ap-cart-content"></div></dialog>
    <dialog id="ap-age-dialog"></dialog><script defer src="/storefront-navigation.js"></script><script defer src="/account-client.js"></script>
    </body></html>`;
}

function links(root, selector) {
  return [...root.querySelectorAll(selector)].map(link => [link.textContent.trim(), new URL(link.getAttribute('href'), 'https://pure.example/').href]);
}

function fixture({home = false} = {}) {
  const source = home
    ? header() + '<main id="ob-main">' + sectionLinks.filter(([,href]) => href.startsWith('/#')).map(([,href]) => `<section id="${href.slice(2)}" tabindex="-1"></section>`).join('') + '</main>' + footer() + commerce() + '<dialog id="ap-cart-dialog"><div id="ap-cart-content"></div></dialog>'
    : applyShell(legacyPage());
  const errors = [], frames = [], navigations = [], scrolled = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', error => errors.push(error));
  const dom = new JSDOM(source, {url:'https://pure.example' + (home ? '/' : '/account/partner'), runScripts:'outside-only', virtualConsole});
  const w = dom.window, d = w.document;
  w.matchMedia = query => ({matches:query.includes('prefers-reduced-motion') || query.includes('hover: hover'), addEventListener(){}, removeEventListener(){}});
  w.requestAnimationFrame = callback => {callback(0); return 1;};
  w.ResizeObserver = class {observe(){} disconnect(){}};
  w.IntersectionObserver = class {constructor(){throw new Error('Account navigation must not initialize homepage scenes.');}};
  w.HTMLElement.prototype.scrollIntoView = function(){scrolled.push(this.id);};
  w.HTMLDialogElement.prototype.showModal = function(){this.open = true;};
  w.HTMLDialogElement.prototype.close = function(){this.open = false; this.dispatchEvent(new w.Event('close'));};
  w.AltaStore = {cart:[]};
  // JSDOM makes window.location non-configurable; stub only its navigation implementation.
  implForWrapper(w.location).assign = url => navigations.push(new URL(url, w.location.href).href);
  function client(file) {w.eval(read(file));}
  function resource(path = '/coas') {
    const link = d.querySelector('.obc-footer a[href="' + path + '"]');
    link.closest('details').open = true;
    link.focus();
    const event = new w.MouseEvent('click', {bubbles:true, cancelable:true, button:0});
    link.dispatchEvent(event);
    assert.equal(event.defaultPrevented, true, 'The resource link opens in the shared drawer');
    return link;
  }
  function loadFrame(contents = '<main id="resource-main">Resource content</main>', title = 'Certificates of analysis | PURE') {
    const frame = d.querySelector('.oc-frame');
    const inner = new JSDOM('<!doctype html><html><head><title>' + title + '</title></head><body>' + header({home:false}) + contents + footer({home:false}) + commerce() + '<dialog id="ap-cart-dialog"></dialog></body></html>', {url:frame.src, runScripts:'outside-only', virtualConsole});
    frames.push(inner);
    Object.defineProperty(frame, 'contentWindow', {value:inner.window});
    Object.defineProperty(frame, 'contentDocument', {value:inner.window.document});
    Object.defineProperty(inner.window, 'parent', {value:w});
    frame.dispatchEvent(new w.Event('load'));
    return {frame, w:inner.window, d:inner.window.document};
  }
  function close() {frames.forEach(inner => inner.window.close()); dom.window.close(); assert.deepEqual(errors, []);}
  return {w,d,client,resource,loadFrame,navigations,scrolled,close};
}

test('customer pages share homepage navigation and footer while retaining account content and one currency control', () => {
  const source = applyShell(legacyPage());
  const dom = new JSDOM(source), d = dom.window.document;
  const home = new JSDOM(header() + footer()).window;
  try {
    assert.equal(d.querySelectorAll('.ob-header').length, 1);
    assert.equal(d.querySelectorAll('.obc-footer').length, 1);
    for (const selector of ['.ob-nav a', '#ob-menu-panel a', '#ap-account-menu a', '.obc-footer a']) {
      assert.deepEqual(links(d, selector), links(home.document, selector), selector + ' has the same destinations as the homepage');
    }
    for (const selector of ['.ob-nav a', '#ob-menu-panel a']) {
      assert.deepEqual([...d.querySelectorAll(selector)].map(a => [a.textContent.trim(), a.getAttribute('href')]), sectionLinks);
    }
    assert.deepEqual([...d.querySelectorAll('#ap-account-menu a')].map(a => [a.textContent, a.getAttribute('href')]), accountLinks);
    assert.equal([...d.querySelectorAll('.obc-footer a')].find(a => a.textContent === 'Track an order').getAttribute('href'), '/account/purchases?view=tracking');
    assert.equal(d.querySelector('.ob-skip').getAttribute('href'), '#account-main');
    assert.equal(d.querySelectorAll('[data-currency-select]').length, 1);
    const currency = d.querySelector('#currency-select');
    assert.equal(currency.value, 'CAD');
    assert.ok(currency.closest('.obc-footer'));
    assert.equal(d.getElementById(currency.getAttribute('aria-describedby')).getAttribute('role'), 'status');
    assert.equal(d.querySelector('.ap-header,.ap-footer,.ap-announcement,.ap-skip,.pure-floating-shop,#ap-mobile-menu,[aria-controls="ap-mobile-menu"]'), null);
    assert.equal(d.querySelector('#account-profile input').value, 'research@example.test');
    assert.ok(d.querySelector('#ap-cart-dialog'));
    assert.ok(d.querySelector('#ap-age-dialog'));
    assert.ok(d.querySelector('script[src="/account-client.js"]'));
    for (const name of ['page','commerce']) assert.equal(d.querySelectorAll('script[src="/obsidian/' + name + '.js"]').length, 1);
    assert.equal(d.querySelectorAll('#oc-workflow').length, 1);
    assert.equal(applyShell(source), source, 'Reapplying the shell does not duplicate controls or clients');
  } finally {dom.window.close(); home.close();}
});

test('the shared skip link resolves to an unnamed main and standalone pages remain intact', () => {
  const dom = new JSDOM(applyShell(legacyPage('')));
  try {
    const d = dom.window.document;
    assert.ok(d.querySelector('main').id);
    assert.equal(d.querySelector(d.querySelector('.ob-skip').getAttribute('href')), d.querySelector('main'));
    const standalone = '<!doctype html><main><h1>Payment status</h1></main>';
    assert.equal(applyShell(standalone), standalone);
  } finally {dom.window.close();}
});

test('account pages support mobile navigation and keyboard account menus without homepage scenes', () => {
  const f = fixture();
  try {
    f.client('storefront-navigation.js');
    f.client('obsidian/page.js');
    const menu = f.d.querySelector('.ob-menu'), panel = f.d.querySelector('#ob-menu-panel');
    const trigger = f.d.querySelector('.ob-account-trigger'), account = f.d.querySelector('#ap-account-menu');
    assert.equal(f.d.querySelector('#ob-main,.ob-hero,[data-scene]'), null);
    menu.click();
    assert.equal(panel.hidden, false);
    assert.equal(menu.getAttribute('aria-expanded'), 'true');
    trigger.focus();
    assert.equal(panel.hidden, true, 'Entering the account menu closes the mobile section menu');
    trigger.dispatchEvent(new f.w.KeyboardEvent('keydown', {key:'ArrowDown', bubbles:true, cancelable:true}));
    assert.equal(account.hidden, false);
    assert.equal(trigger.getAttribute('aria-expanded'), 'true');
    assert.equal(f.d.activeElement.getAttribute('href'), '/my-account');
    f.d.activeElement.dispatchEvent(new f.w.KeyboardEvent('keydown', {key:'End', bubbles:true, cancelable:true}));
    assert.equal(f.d.activeElement.getAttribute('href'), '/account/profile');
    f.d.activeElement.dispatchEvent(new f.w.KeyboardEvent('keydown', {key:'Escape', bubbles:true, cancelable:true}));
    assert.equal(account.hidden, true);
    assert.equal(f.d.activeElement, trigger);
    menu.focus(); menu.click();
    menu.dispatchEvent(new f.w.KeyboardEvent('keydown', {key:'Escape', bubbles:true, cancelable:true}));
    assert.equal(panel.hidden, true);
    assert.equal(menu.getAttribute('aria-expanded'), 'false');
    assert.equal(f.d.activeElement, menu);
  } finally {f.close();}
});

test('header search closes the mobile menu and restores its visible trigger after a search', async () => {
  const f = fixture();
  try {
    const {w,d} = f;
    const search = d.createElement('dialog');
    search.id = 'ap-search-dialog';
    search.innerHTML = '<button type="button" data-action="close-dialog">Close</button><input id="ap-global-search"><div id="ap-search-results"></div>';
    d.body.append(search);
    w.fetch = async () => ({ok:true, json:async () => []});
    const areas = require('../config/site.ts').site.catalogGroups;
    w.eval(read('products.js') + '\nconst CATALOG_RESEARCH_AREAS = ' + JSON.stringify(areas) + ';\n' + read('storefront-v2.js'));
    f.client('obsidian/page.js');
    const trigger = d.querySelector('.ob-header-actions [aria-controls="ap-search-dialog"]');
    const menu = d.querySelector('.ob-menu');
    const panel = d.getElementById('ob-menu-panel');
    assert.equal(trigger.getAttribute('aria-label'), 'Search');
    assert.ok(trigger.nextElementSibling.matches('.ob-account'));
    menu.focus(); menu.click();
    panel.querySelector('a').focus();
    assert.equal(panel.hidden, false);
    trigger.click();
    assert.equal(search.open, true);
    assert.equal(trigger.getAttribute('aria-expanded'), 'true');
    assert.equal(panel.hidden, true);
    const input = d.getElementById('ap-global-search');
    assert.equal(d.activeElement, input);
    for (const [query,destination] of [
      ['PU-1 RT','/product/retatrutide'], ['BPC-157 TB-500','/product/bpc-tb-500'],
      ['Metabolic signaling','/product/retatrutide'], ['shipping rates','/shipping-policy.html']
    ]) {
      input.value = query;
      input.dispatchEvent(new w.Event('input', {bubbles:true}));
      assert.ok(search.querySelector('a[href="'+destination+'"]'), query);
    }
    search.querySelector('[data-action=close-dialog]').click();
    assert.equal(search.open, false);
    assert.equal(trigger.getAttribute('aria-expanded'), 'false');
    assert.equal(panel.hidden, true);
    assert.equal(d.activeElement, trigger);
    assert.equal(trigger.closest('[hidden]'), null);
    trigger.dispatchEvent(new w.KeyboardEvent('keydown', {key:'/', bubbles:true, cancelable:true}));
    assert.equal(search.open, true);
    const escape = new w.KeyboardEvent('keydown', {key:'Escape', bubbles:true, cancelable:true});
    input.dispatchEvent(escape);
    assert.equal(escape.defaultPrevented, true, 'The first Escape dismisses search even with a populated search field');
    assert.equal(search.open, false);
    assert.equal(input.value, 'shipping rates');
    assert.equal(d.activeElement, trigger);
  } finally {
    await new Promise(resolve => setImmediate(resolve));
    f.close();
  }
});

test('homepage skip reaches main and footer groups default to the current breakpoint', () => {
  const f = fixture({home:true});
  try {
    const {w,d} = f;
    let onBreakpoint;
    const desktop = {matches:true, addEventListener:(_,listener) => {onBreakpoint=listener;}};
    const media = w.matchMedia;
    w.matchMedia = query => query === '(min-width:768px)' ? desktop : media(query);
    assert.ok([...d.querySelectorAll('.obc-foot-links > details')].every(group => group.open), 'Server-rendered footer links are accessible without JavaScript');
    f.client('obsidian/page.js');
    const skip = d.querySelector('.ob-skip');
    assert.equal(skip.textContent, 'Skip to content');
    assert.equal(skip.getAttribute('href'), '#ob-main');
    skip.click();
    assert.equal(d.activeElement, d.querySelector('main'));
    const groups = [...d.querySelectorAll('.obc-foot-links > details')];
    assert.equal(groups.length, 2);
    assert.ok(groups.every(group => group.open));
    groups[0].querySelector('summary').click();
    w.dispatchEvent(new w.Event('resize'));
    assert.equal(groups[0].open, false, 'A resize within one breakpoint preserves user control');
    desktop.matches=false;
    onBreakpoint();
    assert.ok(groups.every(group => !group.open));
    groups[1].querySelector('summary').click();
    assert.equal(groups[1].open, true);
  } finally {f.close();}
});

test('account resource links open one drawer, hide embedded shared chrome, and restore focus on close', () => {
  const f = fixture();
  try {
    f.client('obsidian/commerce.js');
    const trigger = f.resource(), sheet = f.d.querySelector('#oc-workflow');
    assert.equal(sheet.open, true);
    assert.equal(f.d.querySelectorAll('.oc-frame').length, 1);
    assert.equal(f.d.querySelector('.oc-frame').src, 'https://pure.example/coas');
    assert.equal(f.d.querySelector('.oc-body').getAttribute('aria-busy'), 'true');
    assert.equal(f.d.activeElement, f.d.querySelector('.oc-workflow-close'));
    const inner = f.loadFrame();
    for (const node of inner.d.querySelectorAll('.ob-header,.obc-footer,.ob-skip')) assert.equal(inner.w.getComputedStyle(node).display, 'none');
    assert.notEqual(inner.w.getComputedStyle(inner.d.querySelector('main')).display, 'none');
    assert.equal(f.d.querySelector('#oc-title').textContent, 'Certificates of analysis');
    assert.equal(inner.frame.title, 'Certificates of analysis');
    assert.equal(f.d.querySelector('.oc-wait').hidden, true);
    assert.equal(f.d.querySelector('.oc-body').hasAttribute('aria-busy'), false);
    inner.w.eval(read('obsidian/commerce.js'));
    const nestedRequest = new inner.w.CustomEvent('pure:commerce', {cancelable:true, detail:{url:'/faq'}});
    inner.w.dispatchEvent(nestedRequest);
    assert.equal(nestedRequest.defaultPrevented, false, 'Embedded pages do not mount a second commerce controller');
    assert.equal(inner.d.querySelector('#oc-workflow').open, false);
    assert.equal(inner.d.querySelector('iframe'), null);
    f.d.querySelector('.oc-workflow-close').click();
    assert.equal(sheet.open, false);
    assert.equal(f.d.querySelector('.oc-frame'), null);
    assert.equal(f.d.activeElement, trigger);
  } finally {f.close();}
});

test('workflows launched from search or compare restore focus outside the closed origin dialog', () => {
  for (const dialogId of ['ap-search-dialog','ap-compare-dialog']) {
    for (const restoresOpener of [true,false]) {
      const f = fixture();
      try {
        const opener = f.d.createElement('button');
        opener.textContent = 'Open discovery';
        f.d.querySelector('main').append(opener);
        const origin = f.d.createElement('dialog');
        origin.id = dialogId;
        origin.innerHTML = dialogId === 'ap-search-dialog'
          ? '<a href="/coas">Certificates of analysis</a>'
          : '<a href="/product/nad?size=500mg">View product</a>';
        f.d.body.append(origin);
        const nativeClose = origin.close;
        origin.close = function(){nativeClose.call(this); if(restoresOpener) opener.focus();};
        f.client('obsidian/commerce.js');
        opener.focus();
        origin.showModal();
        const result = origin.querySelector('a');
        result.focus(); result.click();
        assert.equal(origin.open, false, dialogId + ' closes before the workflow opens');
        assert.equal(f.d.querySelector('#oc-workflow').open, true);
        f.d.querySelector('.oc-workflow-close').click();
        assert.equal(f.d.querySelector('#oc-workflow').open, false);
        const returned = f.d.activeElement;
        assert.equal(returned.isConnected, true);
        assert.equal(returned.closest('dialog:not([open])'), null, 'Focus never returns inside a closed dialog');
        assert.equal(returned, restoresOpener ? opener : f.d.querySelector('.ob-wordmark'),
          restoresOpener ? 'Preserve the usable native return target' : 'Use the visible wordmark when native close has no usable opener');
      } finally {f.close();}
    }
  }
});

test('embedded resource Escape respects an inner dialog before dismissing the outer drawer', () => {
  const f = fixture();
  try {
    f.client('obsidian/commerce.js');
    const trigger = f.resource('/privacy-policy.html');
    const inner = f.loadFrame('<main>Privacy content</main><dialog open>Inner confirmation</dialog>', 'Privacy policy | PURE');
    const escape = () => new inner.w.KeyboardEvent('keydown', {key:'Escape', bubbles:true, cancelable:true});
    const nested = escape(); inner.d.dispatchEvent(nested);
    assert.equal(nested.defaultPrevented, false);
    assert.equal(f.d.querySelector('#oc-workflow').open, true);
    inner.d.querySelector('dialog').open = false;
    const outer = escape(); inner.d.dispatchEvent(outer);
    assert.equal(outer.defaultPrevented, true);
    assert.equal(f.d.querySelector('#oc-workflow').open, false);
    assert.equal(f.d.activeElement, trigger);
  } finally {f.close();}
});

test('account drawer exits use canonical top-level sections and preserve referral selection queries', () => {
  const f = fixture();
  try {
    f.client('obsidian/commerce.js');
    f.resource();
    const inner = f.loadFrame('<main><a href="/bulk-orders?product=bpc-157&amp;size=10mg&amp;ref=LAB-A">Choose bulk products</a></main>');
    const click = new inner.w.MouseEvent('click', {bubbles:true, cancelable:true, button:0});
    inner.d.querySelector('main a').dispatchEvent(click);
    assert.equal(click.defaultPrevented, true);
    assert.deepEqual(f.navigations, ['https://pure.example/?product=bpc-157&size=10mg&ref=LAB-A#bulk-orders']);
    assert.deepEqual(f.scrolled, [], 'An account route must not attempt to scroll a missing homepage section');
    const request = new f.w.CustomEvent('pure:commerce', {cancelable:true, detail:{url:'/shop'}});
    f.w.dispatchEvent(request);
    assert.equal(request.defaultPrevented, true);
    assert.equal(f.navigations.at(-1), 'https://pure.example/#catalog');
  } finally {f.close();}
});

test('homepage drawer exits scroll existing sections, but selection queries navigate at the top level', () => {
  const f = fixture({home:true});
  try {
    f.client('obsidian/commerce.js');
    f.resource();
    f.w.dispatchEvent(new f.w.CustomEvent('pure:commerce', {cancelable:true, detail:{url:'/shop'}}));
    assert.equal(f.d.querySelector('#oc-workflow').open, false);
    assert.equal(f.w.location.hash, '#catalog');
    assert.equal(f.d.activeElement.id, 'catalog');
    assert.deepEqual(f.scrolled, ['catalog']);
    assert.deepEqual(f.navigations, []);
    f.w.dispatchEvent(new f.w.CustomEvent('pure:commerce', {cancelable:true, detail:{url:'/?product=ghk-cu&size=50mg&ref=LAB-B#bulk-orders'}}));
    assert.deepEqual(f.navigations, ['https://pure.example/?product=ghk-cu&size=50mg&ref=LAB-B#bulk-orders']);
  } finally {f.close();}
});
