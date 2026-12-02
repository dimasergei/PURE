'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const read = file => readFileSync(path.join(__dirname, '..', file), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));
const settle = () => new Promise(resolve => setImmediate(resolve));
const products = [
  { id: 'retatrutide', name: 'Retatrutide', category: 'injectables', group: 'Research', blurb: 'Catalog fixture.', variants: [{ size: '20mg', price: 80 }, { size: '40mg', price: 140 }] },
  { id: 'bpc-157', name: 'BPC-157', category: 'injectables', group: 'Research', blurb: 'Catalog fixture.', variants: [{ size: '10mg', price: 45 }] },
  { id: 'ghk-cu', name: 'GHK-Cu', category: 'injectables', group: 'Research', blurb: 'Catalog fixture.', variants: [{ size: '50mg', price: 35 }] }
];

function storefrontSource() {
  const source = read('storefront-v2.js');
  const { homeHero, home } = require('../pure-art-home-views.cjs');
  const views = { ...require('../reference-ui-functions.cjs').store, homeHero, home, ...require('../pure-art-catalog-views.cjs') };
  const anchor = ' window.AltaStore=';
  assert.ok(source.includes(anchor), 'The test uses the production view integration point');
  return source.replace(anchor, () => Object.entries(views).map(([name, fn]) => '\n ' + name + ' = ' + fn.toString() + ';\n').join('') + anchor);
}

// Only the navigation boundary is substituted. Source handlers, real view
// generators, catalog validation, cart merging and storage all run unchanged.
async function storefront(t, { route = '/product/retatrutide?size=20mg', cart = [], catalog = products } = {}) {
  const errors = [], navigation = [], additions = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM('<!doctype html><body class="ap-site pure-art-theme"><main id="ap-main"></main><div id="ap-toast" hidden role="status"></div><dialog id="ap-cart-dialog"><h2 id="ap-cart-title">Your Cart</h2><div id="ap-cart-content"></div></dialog></body>', {
    url: 'https://getpurelabs.test' + route, runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc
  });
  const w = dom.window, d = w.document;
  t.after(async () => { await settle(); w.close(); assert.deepEqual(errors, [], 'No unhandled browser errors'); });
  w.fetch = async () => ({ ok: true, json: async () => [] });
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  w.HTMLDialogElement.prototype.close = function () { this.open = false; };
  w.localStorage.setItem('pp-cart', JSON.stringify(cart));
  w.__testLocation = { assign(url) { navigation.push({ url, storedCart: JSON.parse(w.localStorage.getItem('pp-cart')) }); } };
  for (const key of ['href', 'pathname', 'search', 'protocol', 'origin', 'hash']) {
    Object.defineProperty(w.__testLocation, key, { get: () => w.location[key] });
  }
  w.addEventListener('pure:cart-added', event => additions.push(plain(event.detail)));
  w.eval('const CATALOG=' + JSON.stringify(catalog) + ';\nconst location=window.__testLocation;\n' + storefrontSource());
  await settle();
  return { w, d, navigation, additions, cart: () => plain(w.AltaStore.cart), stored: () => JSON.parse(w.localStorage.getItem('pp-cart')) };
}

function motion(env, { reduced = false, saveData = false } = {}) {
  const { w, d } = env, frames = new Map(), observers = [], media = new WeakMap(), scrolling = [];
  let nextFrame = 0;
  const preference = { matches: reduced, handlers: [], addEventListener(_name, callback) { this.handlers.push(callback); } };
  const connection = { saveData, handlers: [], addEventListener(_name, callback) { this.handlers.push(callback); } };
  w.matchMedia = () => preference;
  Object.defineProperty(w.navigator, 'connection', { value: connection, configurable: true });
  w.requestAnimationFrame = callback => { const id = ++nextFrame; frames.set(id, callback); return id; };
  w.cancelAnimationFrame = id => frames.delete(id);
  w.scrollTo = options => scrolling.push(plain(options));
  const record = video => { if (!media.has(video)) media.set(video, { pauses: 0, loads: [] }); return media.get(video); };
  w.HTMLMediaElement.prototype.pause = function () { record(this).pauses++; };
  w.HTMLMediaElement.prototype.load = function () { record(this).loads.push(this.getAttribute('src')); };
  w.IntersectionObserver = class {
    constructor(callback) { this.callback = callback; this.targets = new Set(); observers.push(this); }
    observe(target) { this.targets.add(target); }
    unobserve(target) { this.targets.delete(target); }
    emit(target, visible = true) { this.callback([{ target, isIntersecting: visible }]); }
  };
  function flush() {
    for (let i = 0; frames.size && i < 10; i++) { const pending = [...frames.values()]; frames.clear(); pending.forEach(callback => callback()); }
    assert.equal(frames.size, 0, 'Motion does not leave a continuous animation loop');
  }
  function mount() { w.eval(read('pure-art-motion.js')); w.PureArt.refresh(); flush(); }
  function galleryViewport(root, width = 300) {
    const scrolls = [];
    Object.defineProperty(root, 'clientWidth', { value: width, configurable: true });
    root.scrollTo = options => {
      scrolls.push(plain(options));
      root.scrollLeft = options.left;
      root.dispatchEvent(new w.Event('scroll'));
    };
    return scrolls;
  }
  const key = (target, name) => target.dispatchEvent(new w.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
  mount();
  return { mount, flush, galleryViewport, key, observers, record, scrolling, preference, connection };
}

for (const surface of ['.pa-purchase-buttons', '.pa-mobile-buttons']) test('direct checkout from ' + surface + ' preserves the cart and adds the selected strength and quantity before navigating', async t => {
  const env = await storefront(t, { cart: [{ id: 'bpc-157', size: '10mg', qty: 2 }, { id: 'retatrutide', size: '20mg', qty: 1 }] });
  const { d } = env;
  d.getElementById('ap-detail-quantity').value = '3';
  d.querySelector('.ap-size-options [data-size="40mg"]').click();
  assert.equal(d.getElementById('ap-detail-quantity').value, '3', 'Changing strength preserves the requested quantity');
  const checkout = d.querySelector(surface + ' [data-action="detail-checkout"]');
  assert.equal(checkout.dataset.size, '40mg');
  checkout.click();
  assert.equal(env.navigation.length, 1);
  assert.equal(env.navigation[0].url, '/checkout');
  assert.deepEqual(env.cart().map(({ id, size, qty, price }) => ({ id, size, qty, price })), [
    { id: 'bpc-157', size: '10mg', qty: 2, price: 45 },
    { id: 'retatrutide', size: '20mg', qty: 1, price: 80 },
    { id: 'retatrutide', size: '40mg', qty: 3, price: 140 }
  ]);
  assert.deepEqual(env.navigation[0].storedCart, env.cart(), 'Checkout receives the persisted cart');
  assert.equal(d.getElementById('ap-cart-dialog').open, false);
  assert.equal(checkout.disabled, true);
  assert.deepEqual(env.additions, [[{ id: 'retatrutide', name: 'Retatrutide', price: 140, qty: 3 }]]);
});

test('direct checkout merges the chosen line and rejects invalid quantities without changing or leaving the cart', async t => {
  const env = await storefront(t, { cart: [{ id: 'retatrutide', size: '20mg', qty: 2 }] });
  const quantity = env.d.getElementById('ap-detail-quantity'), button = env.d.querySelector('[data-action="detail-checkout"]'), before = env.cart();
  for (const invalid of ['', '0', '-1', '1.5', '101']) {
    quantity.value = invalid; button.click();
    assert.deepEqual(env.cart(), before, 'Rejected quantity: ' + invalid);
    assert.equal(env.navigation.length, 0);
    assert.equal(button.disabled, false);
    assert.match(env.d.getElementById('ap-toast').textContent, /quantity between 1 and 100/);
  }
  quantity.value = '4'; button.click();
  assert.equal(env.cart().length, 1);
  assert.equal(env.cart()[0].qty, 6);
  assert.equal(env.navigation.length, 1);
});

test('invalid products, missing variants and cart limits never navigate or partially alter the saved cart', async t => {
  const env = await storefront(t, { cart: [{ id: 'retatrutide', size: '20mg', qty: 99 }] });
  const button = env.d.querySelector('[data-action="detail-checkout"]'), before = env.cart();
  for (const selection of [{ id: 'missing', size: '20mg', qty: 1 }, { id: 'retatrutide', size: 'missing', qty: 1 }, { id: 'retatrutide', size: '20mg', qty: 2 }]) {
    Object.assign(button.dataset, { id: selection.id, size: selection.size });
    env.d.getElementById('ap-detail-quantity').value = String(selection.qty);
    button.click();
    assert.deepEqual(env.cart(), before);
    assert.deepEqual(env.stored(), before);
    assert.equal(env.navigation.length, 0);
    assert.equal(env.additions.length, 0);
    assert.equal(button.disabled, false);
  }
  const extra = Array.from({ length: 60 }, (_, i) => ({ id: 'existing-' + i, name: 'Existing item ' + i, group: 'Other', variants: [{ size: 'Single', price: 10 }] }));
  const full = await storefront(t, { catalog: [...products, ...extra], cart: extra.map(p => ({ id: p.id, size: 'Single', qty: 1 })) });
  const snapshot = full.cart();
  full.d.querySelector('[data-action="detail-checkout"]').click();
  assert.equal(full.navigation.length, 0);
  assert.deepEqual(full.cart(), snapshot);
  assert.deepEqual(full.stored(), snapshot);
  assert.match(full.d.getElementById('ap-toast').textContent, /60 different items/);
});

test('regular product and catalog add-to-cart retain the drawer behavior without navigating', async t => {
  const env = await storefront(t);
  env.d.getElementById('ap-detail-quantity').value = '2';
  env.d.querySelector('[data-action="detail-add"]').click();
  assert.equal(env.cart()[0].qty, 2);
  assert.equal(env.d.getElementById('ap-cart-dialog').open, true);
  assert.equal(env.navigation.length, 0);
  const shop = await storefront(t, { route: '/shop' });
  shop.d.querySelector('[data-action="add"]').click();
  assert.equal(shop.cart().reduce((sum, item) => sum + item.qty, 0), 1);
  assert.equal(shop.navigation.length, 0);
  assert.equal(shop.d.getElementById('ap-cart-dialog').open, true);
});

test('checkout summary removes a multi-unit line after payment changes and preserves other saved variants', async t => {
  const catalog = products.map(product => product.id === 'bpc-157' ? { ...product, variants: [...product.variants, { size: '5mg', price: 30 }] } : product);
  const env = await storefront(t, { catalog, cart: [{ id: 'retatrutide', size: '20mg', qty: 2 }, { id: 'bpc-157', size: '10mg', qty: 2 }, { id: 'bpc-157', size: '5mg', qty: 1 }] });
  const { w, d } = env, retained = env.cart().filter(line => line.key !== 'bpc-157:10mg'), requests = [];
  w.history.replaceState({}, '', '/checkout');
  w.localStorage.setItem('ap-shipping-country', 'CA');
  w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  const root = d.createElement('main'); root.id = 'direct-checkout-root'; d.body.append(root);
  const methods = [
    { id: 'card', native_provider: 'pure_gateway', countries: ['US', 'CA'] },
    { id: 'interac', kind: 'interac', provider_key: 'interac', currency: 'CAD', countries: ['CA'] },
    { id: 'polygon', native_provider: 'polygon_usdc', countries: ['US', 'CA'] },
    { id: 'base', native_provider: 'base_usdc', countries: ['US', 'CA'] }
  ];
  const settings = { config: require('../config/checkout.json'), delivery_options: require('../config/delivery-options.json'), shipping_zones: require('../config/shipping-zones.json'), methods, guest_methods: methods.map(method => method.id) };
  w.fetch = async (url, options = {}) => {
    if (url.endsWith('checkout=public')) return { ok: true, json: async () => settings };
    assert.equal(url, '/api/customer-config?checkout=cart', 'The regression never places an order or starts a payment');
    const body = JSON.parse(options.body); requests.push(body);
    const cad = body.method_id === 'interac';
    const lines = body.items.map(line => ({ ...line, gross_cents: Math.round(catalog.find(product => product.id === line.id).variants.find(variant => variant.size === line.size).price * 100 * line.qty * (cad ? 1.4 : 1)) }));
    const subtotal = lines.reduce((sum, line) => sum + line.gross_cents, 0);
    return { ok: true, status: 200, json: async () => ({ currency: cad ? 'CAD' : 'USD', subtotal_cents: subtotal, total_cents: subtotal, shipping_cents: 0, tax_cents: 0, ...(cad ? { fx_quote: 'fixture-cad-rate' } : {}), pricing: { subtotal_cents: subtotal, lines, delivery: { shipping_cents: 0, extras: [] }, ...(cad ? { fx_ppm: 1400000 } : {}) } }) };
  };
  w.eval(read('direct-checkout-client.js'));
  w.eval(read('checkout-reference.js'));
  await w.DirectCheckout.checkout(root, null, null); await settle();
  const form = root.querySelector('form');
  for (const [name, value] of Object.entries({ first_name: 'Fixture', last_name: 'Researcher', email: 'researcher@example.test', phone: '4165550100', line1: '100 Research Lane', city: 'Waterloo', region: 'ON', postal_code: 'N2L 3G1' })) form.elements[name].value = value;
  root.querySelector('[data-nlx-next]').click(); await settle();
  assert.ok(root.querySelector('.nlx-payment'), 'The real checkout has reached Payment');
  for (const kind of ['interac', 'crypto', 'card']) {
    root.querySelector('[name=payment_choice][value=' + kind + ']').click(); await settle();
    if (kind === 'crypto') {
      const network = root.querySelector('[data-nlx-crypto-network]'); network.value = 'polygon'; network.dispatchEvent(new w.Event('change', { bubbles: true })); await settle();
    }
  }
  assert.equal(requests.at(-1).method_id, 'card');
  let cartChanges = 0; w.addEventListener('alta:cart', () => cartChanges++);
  root.querySelector('[data-nlx-remove="bpc-157:10mg"]').click(); await settle();
  assert.deepEqual(env.cart(), retained, 'Remove deletes every unit of only the selected variant');
  assert.deepEqual(env.stored(), retained, 'The removed line stays removed across navigation');
  assert.equal(cartChanges, 1, 'Line removal is one cart mutation');
  assert.equal(root.querySelector('[data-nlx-remove="bpc-157:10mg"]'), null);
  assert.deepEqual(requests.at(-1).items, [{ id: 'retatrutide', size: '20mg', qty: 2 }, { id: 'bpc-157', size: '5mg', qty: 1 }], 'The checkout refresh prices the surviving variants');
  assert.equal(w.AltaStore.adjustQuantity(retained[0].key, -2), false, 'Quantity adjustments still accept only a single step');
  assert.deepEqual(env.cart(), retained);
  for (const delta of [1, -1]) {
    root.querySelector('[data-nlx-qty="' + delta + '"][data-key="' + retained[0].key + '"]').click(); await settle();
    assert.equal(env.cart()[0].qty, delta === 1 ? 3 : 2);
    assert.deepEqual(env.stored(), env.cart());
  }
  root.querySelector('[data-nlx-remove="retatrutide:20mg"]').click(); await settle();
  assert.deepEqual(env.cart(), [retained[1]]);
  const previewsBeforeEmpty = requests.length;
  root.querySelector('[data-nlx-qty="-1"][data-key="bpc-157:5mg"]').click();
  await new Promise(resolve => setTimeout(resolve, 220));
  assert.deepEqual(env.cart(), []);
  assert.deepEqual(env.stored(), []);
  assert.equal(requests.length, previewsBeforeEmpty, 'Removing the last unit never submits an empty quote');
  assert.match(root.querySelector('.nlx-empty').textContent, /Your cart is empty/);
  assert.equal(root.querySelector('.nlx-empty a').getAttribute('href'), '/shop');
  assert.equal(root.querySelector('.nlx-columns'), null, 'An empty selection replaces the unusable checkout');
});

test('duplicate checkout controls cannot add the same selection twice while navigation is pending', async t => {
  const env = await storefront(t);
  const buttons = [...env.d.querySelectorAll('[data-action="detail-checkout"]')];
  assert.equal(buttons.length, 2);
  buttons[0].click(); buttons[0].click(); buttons[1].click();
  assert.equal(env.navigation.length, 1, 'Desktop and sticky controls share one pending navigation');
  assert.equal(env.cart()[0].qty, 1);
  assert.equal(env.additions.length, 1);
  env.w.dispatchEvent(new env.w.PageTransitionEvent('pageshow', { persisted: true }));
  assert.ok(buttons.every(button => !button.disabled), 'Returning from checkout restores both controls');
  buttons[1].click();
  assert.equal(env.navigation.length, 2);
  assert.equal(env.cart()[0].qty, 2, 'A later explicit selection works after browser back navigation');
});

test('blocked cart storage does not navigate to checkout with an empty or stale cart', async t => {
  const env = await storefront(t, { cart: [{ id: 'bpc-157', size: '10mg', qty: 1 }, { id: 'retatrutide', size: '20mg', qty: 3 }] });
  const before = env.cart(), button = env.d.querySelector('[data-action="detail-checkout"]');
  env.d.getElementById('ap-detail-quantity').value = '2';
  const storage = Object.getPrototypeOf(env.w.localStorage), setItem = storage.setItem;
  storage.setItem = function (key, value) {
    if (key === 'pp-cart') throw new Error('Storage blocked.');
    return setItem.call(this, key, value);
  };
  try {
    button.click();
    assert.equal(env.navigation.length, 0, 'A full navigation would discard the unpersisted selection');
    assert.deepEqual(env.cart(), before, 'Failed persistence restores the current cart');
    assert.deepEqual(env.stored(), before, 'The saved cart remains intact');
    assert.equal(button.disabled, false);
    assert.match(env.d.getElementById('ap-toast').textContent, /storage|save.*cart|cart.*save/i);
  } finally { storage.setItem = setItem; }
  button.click();
  assert.equal(env.navigation.length, 1);
  assert.equal(env.cart().find(item => item.id === 'retatrutide').qty, 5, 'Retry adds the requested quantity once');
  assert.equal(env.cart().find(item => item.id === 'bpc-157').qty, 1);
  assert.deepEqual(env.navigation[0].storedCart, env.cart());
});

test('hero selection keeps one visible scene and product link, announces the choice, and mounts only once', async t => {
  const env = await storefront(t, { route: '/' }), m = motion(env);
  const hero = env.d.querySelector('[data-art-hero]'), buttons = [...hero.querySelectorAll('[data-art-select]')];
  assert.equal(hero.querySelector('[aria-roledescription=carousel]').tabIndex, 0);
  assert.equal(hero.querySelector('[data-art-stage-status]').getAttribute('aria-live'), 'polite');
  const verify = index => {
    assert.deepEqual(buttons.map(button => button.getAttribute('aria-pressed')), buttons.map((_, i) => String(i === index)));
    assert.equal(hero.querySelectorAll('[data-art-scene]:not([hidden])').length, 1);
    assert.equal(hero.querySelector('[data-art-scene]:not([hidden])').dataset.artScene, String(index));
    assert.equal(hero.querySelectorAll('[data-art-product-link]:not([hidden])').length, 1);
    assert.equal(hero.querySelector('[data-art-product-link]:not([hidden])').dataset.artProductLink, String(index));
  };
  verify(0);
  buttons[1].click(); verify(1);
  assert.equal(hero.querySelector('[data-art-stage-status]').textContent, 'Packaging');
  assert.equal(hero.querySelector('[data-art-product-link]:not([hidden]) a').getAttribute('href'), '#inside-the-case');
  assert.equal(m.record(hero.querySelector('video')).pauses, 1);
  m.mount(); env.w.PureArt.refresh(); m.flush();
  m.key(hero.querySelector('[aria-roledescription=carousel]'), 'ArrowRight'); verify(2);
  m.key(hero.querySelector('[aria-roledescription=carousel]'), 'ArrowRight'); verify(0);
  assert.equal(env.d.activeElement, buttons[0]);
  m.key(env.d.activeElement, 'End'); verify(2);
  assert.equal(env.d.activeElement, buttons[2]);
  m.key(env.d.activeElement, 'Home'); verify(0);
  assert.equal(env.d.activeElement, buttons[0]);
  assert.equal(env.cart().length, 0);
});

test('hero keyboard navigation never leaves focus in a hidden film scene', async t => {
  const env = await storefront(t, { route: '/' }), m = motion(env);
  const hero = env.d.querySelector('[data-art-hero]'), filmToggle = hero.querySelector('[data-cinema-film-toggle]');
  filmToggle.focus();
  m.key(filmToggle, 'ArrowRight');
  assert.equal(env.d.activeElement, filmToggle, 'The film button keeps its own keyboard input');
  hero.querySelector('[data-art-select="1"]').click();
  assert.equal(env.d.activeElement, hero.querySelector('[data-art-select="1"]'), 'Focus moves to the new scene control when its old target disappears');
});

test('gallery clicks and consecutive keyboard commands update accessible selection without duplicate mounts', async t => {
  const env = await storefront(t), m = motion(env);
  const root = env.d.querySelector('[data-art-gallery]'), buttons = [...env.d.querySelectorAll('[data-art-gallery-index]')];
  const scrolls = m.galleryViewport(root);
  assert.equal(root.tabIndex, 0);
  assert.equal(root.getAttribute('role'), 'region');
  assert.ok(buttons.every(button => button.getAttribute('aria-controls') === root.id && button.getAttribute('aria-label')));
  m.mount(); env.w.PureArt.refresh(); m.flush();
  buttons[1].click(); m.flush();
  assert.equal(scrolls.length, 1);
  assert.equal(scrolls[0].left, 300);
  assert.deepEqual(buttons.map(button => button.getAttribute('aria-pressed')), ['false', 'true', 'false']);
  root.focus(); m.key(env.d.activeElement, 'Home'); m.flush();
  m.key(env.d.activeElement, 'ArrowRight'); m.flush();
  assert.equal(root.scrollLeft, 300, 'Keyboard controls continue after the first focus change');
  m.key(env.d.activeElement, 'ArrowRight'); m.flush();
  assert.equal(root.scrollLeft, 600);
  m.key(env.d.activeElement, 'ArrowRight'); m.flush();
  assert.equal(root.scrollLeft, 600, 'The gallery clamps at its final image');
  m.key(env.d.activeElement, 'Home'); m.flush();
  assert.equal(root.scrollLeft, 0);
  m.key(env.d.activeElement, 'End'); m.flush();
  assert.deepEqual(buttons.map(button => button.getAttribute('aria-pressed')), ['false', 'false', 'true']);
});

test('static story layouts preserve the selected chapter through scrolling without loading or scrolling video', async t => {
  const env = await storefront(t, { route: '/' });
  const story = env.d.querySelector('[data-art-story]'), sticky = story.querySelector('.pa-assembly-sticky'), video = story.querySelector('video');
  sticky.style.position = 'static';
  Object.defineProperty(story, 'offsetHeight', { value: 480 });
  Object.defineProperty(sticky, 'offsetHeight', { value: 480 });
  story.getBoundingClientRect = () => ({ top: -200, bottom: 280, height: 480 });
  const m = motion(env);
  m.observers[0].emit(story);
  story.querySelector('[data-art-story-step="1"]').click();
  env.w.dispatchEvent(new env.w.Event('scroll')); m.flush();
  env.w.dispatchEvent(new env.w.Event('resize')); m.flush();
  assert.equal(story.querySelector('[data-art-chapter]:not([hidden])').dataset.artChapter, '1');
  assert.equal(story.querySelector('[data-art-story-step="1"]').getAttribute('aria-pressed'), 'true');
  assert.equal(m.scrolling.length, 0);
  assert.equal(video, null, 'Packaging inspection uses responsive stills and never downloads another film');
});

for (const preference of [{ reduced: true }, { saveData: true }]) test('reduced motion and data saving preserve manual access without loading the story video: ' + JSON.stringify(preference), async t => {
  const env = await storefront(t, { route: '/' }), m = motion(env, preference);
  const story = env.d.querySelector('[data-art-story]'), video = story.querySelector('video');
  assert.equal(env.d.body.dataset.artMotion, 'off');
  m.observers[0].emit(story);
  assert.equal(video, null, 'Packaging inspection uses responsive stills and never downloads another film');
  story.querySelector('[data-art-story-step="2"]').click(); m.flush();
  assert.equal(story.querySelector('[data-art-chapter]:not([hidden])').dataset.artChapter, '2');
  assert.equal(story.querySelector('[data-art-story-step="2"]').getAttribute('aria-pressed'), 'true');
  assert.equal(m.scrolling.length, 0);
  env.d.querySelector('[data-art-select="2"]').click();
  assert.equal(env.d.querySelector('[data-art-scene]:not([hidden])').dataset.artScene, '2');
  env.w.history.replaceState({}, '', '/product/retatrutide'); env.w.AltaStore.render();
  const gallery = env.d.querySelector('[data-art-gallery]'), scrolls = m.galleryViewport(gallery);
  env.d.querySelector('[data-art-gallery-index="2"]').click(); m.flush();
  assert.equal(scrolls[0].behavior, 'auto');
  assert.equal(m.observers[0].targets.has(story), false, 'Detached stories are released after navigation');
});
