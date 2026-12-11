'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('marketing-analytics.js', 'utf8').replace('/* PUBLIC_PATHS */ []', JSON.stringify(['/', '/shop', '/coas', '/product/bpc-157', '/ca/product/bpc-157', '/shop/research-peptides', '/research-tools', '/testing-process', '/research-tools/dilution', '/cart', '/bulk-orders/checkout', '/subscribe-and-save/checkout', '/monthly-orders', '/monthly-checkout', '/bulk-checkout', '/local', '/research-documentation', '/research-documentation/reading-a-coa', '/privacy-policy']));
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
  assert.equal(hook({ type: 'pageview', url: 'https://getpurelabs.com/research-documentation.html?token=x' }).url, 'https://getpurelabs.com/research-documentation');
});

test('local and guide pages load public analytics and repeated initialization does not duplicate it', () => {
  for (const path of ['/local', '/local.html', '/research-documentation/reading-a-coa', '/research-documentation/reading-a-coa.html']) {
    const first = run(path);
    assert.equal(first.scripts.length, 1, path);
    const second = run(path, { window: first.window });
    assert.equal(second.scripts.length, 0, 'duplicate script inclusion is ignored');
    assert.equal(first.window.vaq.length, 1, 'one beforeSend hook');
  }
});

const permissionKey = 'pure-ga4-analytics-cookies-v2';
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
  const result = run('/shop/research-peptides.html', {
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
  assert.equal(config.page_location, 'https://getpurelabs.com/shop/research-peptides');
  assert.equal(config.content_group, 'collection');
  assert.equal(config.page_referrer, '');
  assert.equal(config.page_title, '/shop/research-peptides');
  assert.equal(config.allow_google_signals, false);
  assert.equal(config.allow_ad_personalization_signals, false);
  assert.equal(result.ga4.some(command => command[0] === 'event' && command[1] === 'page_view'), false);
  assert.doesNotMatch(JSON.stringify(result.ga4), /@example\.com|\bsecret\b/);
  storage.removeItem(permissionKey);
  result.handlers.storage({ key: permissionKey });
  assert.equal(result.window['ga-disable-G-TEST123'], true);
  assert.equal(result.window.pureGA4Layer.at(-1)[2].analytics_storage, 'denied');
});

test('source measurement requires renewed consent and retains only a recognised public service', () => {
  assert.equal(run('/shop', {ga4:true, window:{localStorage:memoryStorage([['pure-ga4-analytics-cookies','yes']])}}).ga4, undefined);
  const cases = [
    ['https://www.google.ca/search?q=private+research&token=secret', 'https://google.ca/'],
    ['https://google.com/search?q=private+research', 'https://google.com/'],
    ['https://www.google.com/search?q=private+research', 'https://google.com/'],
    ['https://gemini.google.com/app/private-conversation', 'https://gemini.google.com/'],
    ['https://chatgpt.com/c/private-conversation?email=private@example.test', 'https://chatgpt.com/'],
    ['https://www.perplexity.ai/search/private-question', 'https://perplexity.ai/'],
    ['https://l.facebook.com/l.php?u=private', 'https://facebook.com/'],
    ['https://lm.facebook.com/l.php?u=private', 'https://facebook.com/'],
    ['https://l.instagram.com/?u=private', 'https://instagram.com/'],
    ['https://out.reddit.com/?url=private', 'https://reddit.com/'],
    ['https://docs.google.com/document/private', ''],
    ['https://mail.google.com/mail/private', ''],
    ['https://drive.google.com/file/private', ''],
    ['https://accounts.google.com/private', ''],
    ['https://private.google.com/private', ''],
    ['https://private.chatgpt.com/private', ''],
    ['https://private.facebook.com/private', ''],
    ['https://peptideslookup.com/supplier/pure', 'https://peptideslookup.com/'],
    ['https://getpurelabs.com/account?token=secret', ''],
    ['https://private.example.test/patient/secret', ''],
    ['https://google.ca.attacker.test/search', ''],
    ['https://private:secret@google.ca/search', ''],
    ['https://google.ca:444/search', ''],
    ['javascript:private', ''],
    ['', '']
  ];
  for (const [referrer, expected] of cases) {
    const result = run('/shop', {ga4:true, window:{localStorage:memoryStorage([[permissionKey,'yes']])}, document:{referrer}});
    const config = result.ga4.find(command => command[0] === 'config')[2];
    assert.equal(config.page_referrer, expected, referrer);
    assert.doesNotMatch(JSON.stringify(result.ga4), /private|secret|conversation|attacker/);
  }
});

test('renewed disclosure retires permission in legacy tabs without changing a valid v2 choice', () => {
  const legacyKey = 'pure-ga4-analytics-cookies';
  const storage = memoryStorage([[legacyKey, 'yes'], [permissionKey, 'yes']]);
  let legacyListener;
  const legacyWindow = {addEventListener: (name, handler) => { assert.equal(name, 'storage'); legacyListener = handler; }};
  // The pre-upgrade loader's storage contract, kept as a separate old-tab fixture.
  vm.runInNewContext(`window.addEventListener('storage', event => {
    if ((event.key === 'pure-ga4-analytics-cookies' || event.key === null) && localStorage.getItem('pure-ga4-analytics-cookies') !== 'yes') {
      window['ga-disable-G-TEST123'] = true;
    }
  });`, {window: legacyWindow, localStorage: storage});
  const remove = storage.removeItem;
  storage.removeItem = key => { const existed = storage.getItem(key) !== null; remove(key); if (existed) legacyListener({key}); };
  const current = run('/shop', {ga4:true, window:{localStorage:storage}});
  assert.equal(storage.getItem(legacyKey), null);
  assert.equal(storage.getItem(permissionKey), 'yes');
  assert.equal(legacyWindow['ga-disable-G-TEST123'], true);
  assert.equal(current.ga4.filter(command => command[0] === 'config').length, 1);
  for (const extras of [{location:{origin:'https://preview.vercel.app'}}, {}]) {
    const untouched = memoryStorage([[legacyKey, 'yes']]);
    run(extras.location ? '/shop' : '/account', {...extras,ga4:true,window:{localStorage:untouched}});
    assert.equal(untouched.getItem(legacyKey), 'yes', 'non-public contexts do not mutate consent storage');
  }
});

test('fixed campaign source tags preserve attribution without forwarding free-form URL data', () => {
  const check = search => run('/shop', {ga4:true, window:{localStorage:memoryStorage([[permissionKey,'yes']])}, location:{search}}).ga4.find(command => command[0] === 'config')[2];
  const ai = check('?utm_source=chatgpt.com&utm_campaign=private@example.test&utm_content=secret&gclid=secret');
  assert.equal(ai.campaign_source, 'chatgpt.com');
  assert.equal(ai.campaign_medium, 'referral');
  assert.equal(ai.page_location, 'https://getpurelabs.com/shop');
  const paid = check('?utm_source=google&utm_medium=cpc');
  assert.equal(paid.campaign_medium, 'cpc');
  for (const query of ['?utm_source=private@example.test', '?utm_source=google&utm_medium=secret', '?utm_source=__proto__', '?utm_campaign=secret']) {
    const config = check(query);
    assert.equal(config.campaign_source, undefined);
    assert.equal(config.campaign_medium, undefined);
  }
  assert.doesNotMatch(JSON.stringify(ai), /private|secret|gclid|utm_|campaign_name|campaign_content/);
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
  storage.setItem('pure-ga4-analytics-cookies', 'yes');
  checkbox.checked = true;
  change();
  assert.equal(storage.getItem(permissionKey), 'yes');
  assert.equal(storage.getItem('pure-ga4-analytics-cookies'), null);
  // An older open preference page may recreate v1 after initialization.
  storage.setItem('pure-ga4-analytics-cookies', 'yes');
  checkbox.checked = false;
  change();
  assert.equal(storage.getItem(permissionKey), null);
  assert.equal(storage.getItem('pure-ga4-analytics-cookies'), null);
  assert.equal(expired.length, 4);
  assert(expired.every(value => value.includes('Max-Age=0') && !value.includes('session=')));
  run('/privacy-policy.html', { ga4: true, navigator: { globalPrivacyControl: true }, window: { localStorage: storage }, document });
  assert.equal(checkbox.disabled, true);
  assert.equal(checkbox.checked, false);
  assert.match(status.textContent, /browser privacy/);
});

test('shipping-only public pages never register the retired local-inquiry conversion', () => {
  for (const route of ['/local', '/shop']) {
    const result = run(route, {ga4:true, window:{localStorage:memoryStorage([[permissionKey,'yes']])}});
    assert.equal(result.handlers['pure:local-inquiry-success'], undefined);
    assert.equal(Array.from(result.window.pureGA4Layer).some(entry => entry[1] === 'generate_lead'), false);
  }
});

test('guide navigation events use only clean known public paths and do not duplicate page views', () => {
  const result = run('/research-documentation/reading-a-coa', {
    ga4:true, window:{localStorage:memoryStorage([[permissionKey,'yes']])}
  });
  const click = href => result.handlers.click({button:0,target:{closest:()=>({getAttribute:()=>href})}});
  click('/coas?email=private@example.test#secret');
  click('/coas#sample-123');
  click('/product/bpc-157?variant=5mg');
  click('/ca/product/bpc-157?size=10mg');
  click('/research-tools/dilution#secret');
  for (const href of ['/account?token=secret', '/research-documentation/reading-a-coa#source-q7', 'https://other.example/coas', 'mailto:private@example.test']) click(href);
  const commands = Array.from(result.window.pureGA4Layer, entry => Array.from(entry));
  const events = commands.filter(entry => entry[0] === 'event');
  assert.deepEqual(events.map(entry => [entry[1],entry[2].item_id]), [['select_content','/coas'],['select_content','/research-tools/dilution']]);
  assert.doesNotMatch(JSON.stringify(events), /private|secret|variant|bpc-157|sample-123/);
  assert.equal(commands.filter(entry => entry[0] === 'config').length, 1);
  assert.equal(commands.filter(entry => entry[0] === 'event' && entry[1] === 'page_view').length, 0);
  assert.equal(run('/research-documentation/reading-a-coa', {ga4:true,window:result.window}).scripts.length,0);
});

test('both markets exclude specific product interest even with permission and a recognized public URL', () => {
  for (const path of ['/product/bpc-157', '/ca/product/bpc-157']) {
    const result = run(path, { ga4: true, window: { localStorage: memoryStorage([[permissionKey, 'yes']]) } });
    assert.deepEqual(result.scripts, []);
    assert.equal(result.ga4, undefined);
    const { hook } = run('/shop');
    assert.equal(hook({type:'pageview', url:'https://getpurelabs.com' + path + '?size=5mg'}), null);
  }
});
test('hash or query transitions never multiply a public view or carry custom data', () => {
  const { hook } = run('/');
  const visit = path => hook({type:'pageview', url:'https://getpurelabs.com' + path, data:{sample:'private'}});
  assert.deepEqual(JSON.parse(JSON.stringify(visit('/#catalog'))), {type:'pageview',url:'https://getpurelabs.com/'});
  assert.equal(visit('/?q=private#coas'), null);
  assert.equal(visit('/index.html#subscribe'), null);
  assert.equal(visit('/shop').url, 'https://getpurelabs.com/shop');
  assert.equal(visit('/#catalog').url, 'https://getpurelabs.com/');
});

test('operational routes stay excluded even if a later publishing pass adds them to the public list', () => {
  const { hook } = run('/shop');
  for (const path of ['/cart.html', '/bulk-orders/checkout/', '/subscribe-and-save/checkout', '/monthly-orders', '/monthly-checkout.html', '/bulk-checkout']) {
    const result = run(path, {ga4:true, window:{localStorage:memoryStorage([[permissionKey,'yes']])}});
    assert.deepEqual(result.scripts, [], path);
    assert.equal(result.ga4, undefined);
    assert.equal(hook({type:'pageview', url:'https://getpurelabs.com' + path}), null);
  }
});

test('hub views use the existing coarse consented groups without emitting an action', () => {
  for (const [path, group] of [['/shop', 'collection'], ['/research-tools', 'research_tool'], ['/testing-process', 'documentation']]) {
    const result = run(path, {ga4:true, window:{localStorage:memoryStorage([[permissionKey,'yes']])}, location:{search:'?q=private',hash:'#secret'}});
    assert.equal(result.ga4.find(([name])=>name === 'config')[2].content_group, group);
    assert.equal(result.ga4.some(([name])=>name === 'event'), false);
    assert.doesNotMatch(JSON.stringify(result.ga4), /private|secret/);
    assert.equal(run(path, {ga4:true}).ga4, undefined);
  }
});
