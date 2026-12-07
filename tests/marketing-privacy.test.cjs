'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('marketing-analytics.js', 'utf8').replace('/* PUBLIC_PATHS */ []', JSON.stringify(['/', '/shop', '/coas', '/product/bpc-157', '/research-documentation', '/privacy-policy']));
function run(pathname = '/shop', extras = {}) {
  const scripts = [];
  const handlers = {};
  const window = extras.window || {};
  window.top = extras.embedded ? {} : window;
  window.addEventListener = (name, handler) => { handlers[name] = handler; };
  const document = extras.document || {};
  document.createElement = () => ({});
  document.head = { appendChild: s => scripts.push(s) };
  const ctx = { URL, Set, location: { hostname: 'getpurelabs.com', origin: 'https://getpurelabs.com', pathname, ...extras.location }, navigator: extras.navigator || {}, window, document };
  vm.runInNewContext(extras.ga4 ? source.replace('/* GA4_MEASUREMENT_ID */ null', '"G-TEST123"') : source, ctx);
  const ga4 = window.pureGA4Layer && Array.from(window.pureGA4Layer, entry => JSON.parse(JSON.stringify(Array.from(entry))));
  return { scripts, hook: window.vaq?.[0]?.[1], ga4, window, handlers };
}
test('public analytics strips arbitrary secrets, campaign identifiers and fragments', () => {
  const { scripts, hook } = run();
  assert.equal(scripts.length, 1);
  const result = hook({ type: 'pageview', url: 'https://getpurelabs.com/shop?email=private@example.com&token=secret&utm_campaign=person#access_token=secret' });
  assert.equal(result.url, 'https://getpurelabs.com/shop');
  assert.equal(hook({ type: 'event', url: 'https://getpurelabs.com/shop', data: { email: 'private@example.com' } }), null);
});
test('private, unknown and preview pages never load analytics', () => {
  for (const url of ['/account', '/account/orders/123', '/my-account', '/pay.html', '/invoice.html', '/checkout-result.html', '/track-order', '/admin-orders.html', '/product/private-customer', '/api/checkout']) assert.equal(run(url).scripts.length, 0, url);
  for (const origin of ['https://altapurelabs.com', 'https://pure-preview.vercel.app', 'http://getpurelabs.com', 'https://getpurelabs.com:444']) {
    assert.equal(run('/shop', { location: { origin } }).scripts.length, 0, origin);
  }
});
test('privacy preferences prevent script loading and suppress later events', () => {
  assert.equal(run('/shop', { navigator: { globalPrivacyControl: true } }).scripts.length, 0);
  assert.equal(run('/shop', { navigator: { doNotTrack: '1' } }).scripts.length, 0);
  const nav = {};
  const { hook } = run('/shop', { navigator: nav });
  nav.globalPrivacyControl = true;
  assert.equal(hook({ type: 'pageview', url: 'https://getpurelabs.com/shop' }), null);
});
test('pageview filter rejects private routes and foreign origins even after navigation', () => {
  const { hook } = run();
  for (const url of ['https://getpurelabs.com/pay.html?invoice=123', 'https://other.example/shop', 'not-a-url']) assert.equal(hook({ type: 'pageview', url }), null);
  assert.equal(hook({ type: 'pageview', url: 'https://getpurelabs.com/research-documentation.html?token=x' }).url, 'https://getpurelabs.com/research-documentation.html');
});

const permissionKey = 'pure-ga4-analytics-cookies';
function memoryStorage(initial = []) {
  const data = new Map(initial);
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) };
}

test('GA4 is opt-in and never runs on account, payment, privacy, embedded or opt-out requests', () => {
  const consented = () => ({ localStorage: memoryStorage([[permissionKey, 'yes']]) });
  assert.equal(run('/shop', { ga4: true, window: { localStorage: memoryStorage() } }).ga4, undefined);
  assert.equal(run('/shop', { window: consented() }).ga4, undefined);
  for (const path of ['/checkout', '/checkout-result.html', '/account', '/pay.html', '/track-order', '/privacy-policy.html']) {
    assert.equal(run(path, { ga4: true, window: consented(), document: { querySelector: () => null } }).ga4, undefined, path);
  }
  for (const setting of [{ doNotTrack: '1' }, { globalPrivacyControl: true }]) {
    assert.equal(run('/shop', { ga4: true, window: consented(), navigator: setting }).ga4, undefined);
  }
  assert.equal(run('/shop', { ga4: true, window: consented(), embedded: true }).ga4, undefined);
});

test('consented GA4 configures one clean canonical page view and leaves the merchant layer alone', () => {
  const storage = memoryStorage([[permissionKey, 'yes']]);
  const dataLayer = [{ event: 'merchant' }];
  const result = run('/product/bpc-157.html', {
    ga4: true,
    window: { localStorage: storage, dataLayer },
    location: { search: '?email=private@example.com&token=secret', hash: '#secret' },
    document: { referrer: 'https://getpurelabs.com/pay.html?invoice=secret' }
  });
  assert.equal(result.scripts[1].src, 'https://www.googletagmanager.com/gtag/js?id=G-TEST123&l=pureGA4Layer');
  assert.equal(result.scripts[1].referrerPolicy, 'no-referrer');
  assert.deepEqual(dataLayer, [{ event: 'merchant' }]);
  assert.deepEqual(result.ga4[0], ['consent', 'default', {
    analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied'
  }]);
  const configs = result.ga4.filter(command => command[0] === 'config');
  assert.equal(configs.length, 1);
  const [, destination, config] = configs[0];
  assert.equal(destination, 'G-TEST123');
  assert.equal(config.send_page_view, true);
  assert.equal(config.page_location, 'https://getpurelabs.com/product/bpc-157');
  assert.equal(config.page_referrer, '');
  assert.equal(config.page_title, '/product/bpc-157');
  assert.equal(config.allow_google_signals, false);
  assert.equal(config.allow_ad_personalization_signals, false);
  assert.equal(result.ga4.some(command => command[0] === 'event' && command[1] === 'page_view'), false);
  assert.doesNotMatch(JSON.stringify(result.ga4), /@example\.com|\bsecret\b/);
  storage.removeItem(permissionKey);
  result.handlers.storage({ key: permissionKey });
  assert.equal(result.window['ga-disable-G-TEST123'], true);
  assert.equal(result.window.pureGA4Layer.at(-1)[2].analytics_storage, 'denied');
});

test('the privacy policy saves a choice and removes only this integration’s cookies on revocation', () => {
  let change;
  const checkbox = { addEventListener: (name, handler) => { assert.equal(name, 'change'); change = handler; } };
  const status = {};
  const settings = { hidden: true, querySelector: selector => selector.startsWith('input') ? checkbox : status };
  const expired = [];
  const document = {
    querySelector: () => settings,
    get cookie() { return 'pure_ga4_ga=value; _pure_ga4_ga_TEST123=value; session=kept'; },
    set cookie(value) { expired.push(value); }
  };
  const storage = memoryStorage();
  const result = run('/privacy-policy.html', { ga4: true, window: { localStorage: storage }, document });
  assert.equal(settings.hidden, false);
  assert.equal(checkbox.checked, false);
  assert.equal(result.ga4, undefined);
  checkbox.checked = true;
  change();
  assert.equal(storage.getItem(permissionKey), 'yes');
  checkbox.checked = false;
  change();
  assert.equal(storage.getItem(permissionKey), null);
  assert.equal(expired.length, 4);
  assert(expired.every(value => value.includes('Max-Age=0') && !value.includes('session=')));
  run('/privacy-policy.html', { ga4: true, navigator: { globalPrivacyControl: true }, window: { localStorage: storage }, document });
  assert.equal(checkbox.disabled, true);
  assert.equal(checkbox.checked, false);
  assert.match(status.textContent, /browser privacy/);
});
