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
