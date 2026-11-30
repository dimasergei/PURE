'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
// Exercise the actual document-start script shipped inside the native app.
const source = fs.readFileSync(path.join(root, 'ios/PureStudio/StudioWebSession.swift'), 'utf8');
const script = source.match(/let script = """\n([\s\S]*?)\n        """/)[1].split('\n').map(line => line.replace(/^        /, '')).join('\n');
const settle = async () => { for (let i = 0; i < 8; i++) await new Promise(resolve => setImmediate(resolve)); };

function harness(t, url = 'https://getpurelabs.com/admin-mobile-home.html') {
  const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url, runScripts: 'outside-only' });
  t.after(() => dom.window.close());
  const messages = [], events = [];
  dom.window.webkit = { messageHandlers: { pureApp: { postMessage: value => messages.push(value) } } };
  dom.window.addEventListener('pure-studio-foreground', event => events.push(event.detail));
  dom.window.eval(script);
  return { window: dom.window, document: dom.window.document, messages, events };
}

test('native document starts on a dark canvas before its stylesheet loads', t => {
  const h = harness(t);
  assert.equal(h.document.documentElement.dataset.pureNative, 'ios');
  assert.equal(h.window.getComputedStyle(h.document.documentElement).backgroundColor, 'rgb(8, 8, 8)');
  assert.equal(h.window.getComputedStyle(h.document.body).backgroundColor, 'rgb(8, 8, 8)');
  assert.equal(h.document.querySelector('#pure-native-style').getAttribute('href'), '/admin-mobile-app.css');
  assert.equal(h.document.querySelectorAll('#pure-native-canvas').length, 1);
});

test('native foreground coalesces session validation and emits one checked event after it completes', async t => {
  const h = harness(t); let checks = 0, resolve;
  h.window.PureAdminAuth = { refresh: () => { checks++; return new Promise(done => { resolve = done; }); } };
  h.window.PureNativeLifecycle.foreground(); h.window.PureNativeLifecycle.foreground();
  await settle(); assert.equal(checks, 1); assert.equal(h.events.length, 0);
  resolve(true); await settle();
  assert.equal(h.events.length, 1); assert.equal(h.events[0].authChecked, true);
  assert.equal(h.events[0].authRefreshFailed, undefined);
});

test('a late native session refresh does not wake background work', async t => {
  const h = harness(t); let resolve, backgroundEvents = 0;
  h.window.PureAdminAuth = { refresh: () => new Promise(done => { resolve = done; }) };
  h.window.addEventListener('pure-studio-background', () => backgroundEvents++);
  h.window.PureNativeLifecycle.foreground(); await settle();
  h.window.PureNativeLifecycle.background(); resolve(true); await settle();
  assert.equal(backgroundEvents, 1); assert.equal(h.events.length, 0);
  h.window.PureAdminAuth.refresh = async () => true;
  h.window.PureNativeLifecycle.foreground(); await settle();
  assert.equal(h.events.length, 1);
});

test('native session failures report failed validation without an unhandled rejection', async t => {
  const h = harness(t);
  h.window.PureAdminAuth = { refresh: async () => { throw new Error('Offline'); } };
  h.window.PureNativeLifecycle.foreground(); await settle();
  assert.equal(h.events.length, 1); assert.equal(h.events[0].authChecked, true); assert.equal(h.events[0].authRefreshFailed, true);
});

test('a stalled native session check times out and allows activation to retry', async t => {
  const h = harness(t); let timeout;
  const originalTimeout = h.window.setTimeout.bind(h.window);
  h.window.setTimeout = (callback, delay, ...args) => {
    if (delay === 15000) { timeout = callback; return 99999; }
    return originalTimeout(callback, delay, ...args);
  };
  h.window.PureAdminAuth = { refresh: () => new Promise(() => {}) };
  h.window.PureNativeLifecycle.foreground(); await settle();
  timeout(); await settle();
  assert.equal(h.events.length, 1); assert.equal(h.events[0].authRefreshFailed, true);
  h.window.PureAdminAuth.refresh = async () => true;
  h.window.PureNativeLifecycle.foreground(); await settle();
  assert.equal(h.events.length, 2); assert.equal(h.events[1].authRefreshFailed, undefined);
});

test('the native bridge publishes only the intended account identity fields', t => {
  const h = harness(t);
  h.window.dispatchEvent(new h.window.CustomEvent('pure-admin-auth-change', { detail: { authenticated: true, username: 'fixtureowner', role: 'ADMIN', workspaces: ['orders', 'studio'], csrf_token: 'private-test-token' } }));
  assert.deepEqual(JSON.parse(JSON.stringify(h.messages)), [{ type: 'identity', authenticated: true, username: 'fixtureowner', role: 'ADMIN', workspaces: ['orders', 'studio'] }]);
});

test('native presentation is not injected outside the PURE origin', t => {
  const h = harness(t, 'https://example.test/admin-mobile-home.html');
  assert.equal(h.document.documentElement.dataset.pureNative, undefined);
  assert.equal(h.window.PureNativeLifecycle, undefined);
  assert.equal(h.document.querySelector('#pure-native-style'), null);
});

function visibleLogin(h) {
  const html = fs.readFileSync(path.join(root, 'admin-mobile-home.html'), 'utf8');
  h.document.body.innerHTML = html.match(/<body[^>]*>([\s\S]*?)<\/body>/)[1];
  h.window.HTMLElement.prototype.getBoundingClientRect = function () {
    const hidden = this.closest('[hidden]') || this.closest('[style*="display: none"]');
    return hidden ? { x: 0, y: 0, width: 0, height: 0 } : { x: 18, y: 140, width: 350, height: this.matches('input,button') ? 48 : 500 };
  };
  h.window.PureAdminAuth = { authenticated: false };
}

test('native readiness requires visible usable login controls without serializing private values', t => {
  const h = harness(t); visibleLogin(h);
  const form = h.document.getElementById('pm-login-form');
  form.querySelector('[data-admin-username]').value = 'private-account-fixture';
  form.querySelector('[data-admin-password]').value = 'private-password-fixture';
  let state = h.window.PureNativeLifecycle.pageState();
  assert.equal(state.contentVisible, true); assert.equal(state.loginVisible, true); assert.equal(state.loginReady, false);
  for (const element of form.querySelectorAll('input,button')) element.disabled = false;
  state = h.window.PureNativeLifecycle.pageState();
  assert.equal(state.loginReady, true); assert.equal(state.usernameBounds.width, 350);
  assert.equal(JSON.stringify(state).includes('private-'), false);
  assert.equal(Object.hasOwn(state, 'username'), false); assert.equal(Object.hasOwn(state, 'text'), false);
  assert.deepEqual(JSON.parse(JSON.stringify(h.window.PureNativeLifecycle.contentState())), { path: '/admin-mobile-home.html', contentVisible: true });
  h.window.PureAdminAuth.authenticated = true;
  assert.equal(h.window.PureNativeLifecycle.pageState().loginReady, false);
});

test('native readiness rejects a hidden login and zero-sized rendered content', t => {
  const h = harness(t); visibleLogin(h);
  for (const element of h.document.querySelectorAll('#pm-login-form input,#pm-login-form button')) element.disabled = false;
  h.document.getElementById('pm-login').hidden = true;
  assert.equal(h.window.PureNativeLifecycle.pageState().loginReady, false);
  h.document.getElementById('pm-login').hidden = false;
  h.window.HTMLElement.prototype.getBoundingClientRect = () => ({ x: 0, y: 0, width: 0, height: 0 });
  const state = h.window.PureNativeLifecycle.pageState();
  assert.equal(state.contentVisible, false); assert.equal(state.loginVisible, false); assert.equal(state.loginReady, false);
  assert.equal(h.window.PureNativeLifecycle.contentState().contentVisible, false);
});

test('native content-ready notifications contain only the document path', async t => {
  const h = harness(t); visibleLogin(h);
  h.document.dispatchEvent(new h.window.Event('DOMContentLoaded'));
  await new Promise(resolve => setTimeout(resolve, 20));
  const ready = h.messages.filter(message => message.type === 'content-ready');
  assert.ok(ready.length > 0);
  for (const message of ready) assert.deepEqual(JSON.parse(JSON.stringify(message)), { type: 'content-ready', path: '/admin-mobile-home.html' });
});

test('native readiness rejects offscreen controls and transparent ancestors', t => {
  const h = harness(t); visibleLogin(h);
  for (const element of h.document.querySelectorAll('#pm-login-form input,#pm-login-form button')) element.disabled = false;
  const username = h.document.querySelector('[data-admin-username]');
  username.getBoundingClientRect = () => ({ x: 18, y: 2000, width: 350, height: 48 });
  assert.equal(h.window.PureNativeLifecycle.pageState().loginReady, false);
  delete username.getBoundingClientRect;
  h.document.getElementById('pm-login').style.opacity = '0';
  const state = h.window.PureNativeLifecycle.pageState();
  assert.equal(state.loginVisible, false); assert.equal(state.contentVisible, false);
  assert.equal(h.window.PureNativeLifecycle.contentState().contentVisible, false);
});

test('production resize readiness recovers a document painted before native layout', async t => {
  const h = harness(t); visibleLogin(h);
  const rect = h.window.HTMLElement.prototype.getBoundingClientRect;
  h.window.HTMLElement.prototype.getBoundingClientRect = () => ({ x: 0, y: 0, width: 0, height: 0 });
  h.document.dispatchEvent(new h.window.Event('DOMContentLoaded'));
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(h.messages.filter(message => message.type === 'content-ready').length, 0);
  h.window.HTMLElement.prototype.getBoundingClientRect = rect;
  h.window.dispatchEvent(new h.window.Event('resize'));
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.ok(h.messages.some(message => message.type === 'content-ready'));
});

test('a rendered native document stops readiness scans and bridge messages during later resizes', async t => {
  const h = harness(t); visibleLogin(h);
  let styleReads = 0;
  const computedStyle = h.window.getComputedStyle.bind(h.window);
  h.window.getComputedStyle = element => { styleReads++; return computedStyle(element); };
  h.document.dispatchEvent(new h.window.Event('DOMContentLoaded'));
  await new Promise(resolve => setTimeout(resolve, 25));
  const readyCount = h.messages.filter(message => message.type === 'content-ready').length, initialReads = styleReads;
  assert.equal(readyCount, 1, 'first visible content must notify the native loader');
  for (let i = 0; i < 4; i++) {
    h.window.dispatchEvent(new h.window.Event('resize'));
    h.window.dispatchEvent(new h.window.CustomEvent('pure-admin-auth-change', { detail: { authenticated: false } }));
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  const extraReports = h.messages.filter(message => message.type === 'content-ready').length - readyCount;
  t.diagnostic(JSON.stringify({ initialStyleReads: initialReads, extraStyleReads: styleReads - initialReads, extraReadyReports: extraReports }));
  assert.equal(extraReports, 0);
  assert.equal(styleReads, initialReads, 'keyboard/layout and unchanged auth events must not rescan an accepted document');
  // Explicit inspection must still measure the current DOM rather than return
  // the old success when content is hidden or another navigation is inspected.
  h.document.getElementById('pm-login').hidden = true;
  assert.equal(h.window.PureNativeLifecycle.pageState().contentVisible, false);
});

test('a page restored from browser history can notify native readiness again', async t => {
  const h = harness(t); visibleLogin(h);
  h.document.dispatchEvent(new h.window.Event('DOMContentLoaded'));
  await new Promise(resolve => setTimeout(resolve, 25));
  assert.equal(h.messages.filter(message => message.type === 'content-ready').length, 1);
  const restored = new h.window.Event('pageshow'); Object.defineProperty(restored, 'persisted', { value: true });
  h.window.dispatchEvent(restored);
  await new Promise(resolve => setTimeout(resolve, 25));
  assert.equal(h.messages.filter(message => message.type === 'content-ready').length, 2);
});
