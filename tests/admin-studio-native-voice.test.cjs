'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { JSDOM } = require('jsdom');
const source = fs.readFileSync(path.join(__dirname, '../ios/PureStudio/StudioWebSession.swift'), 'utf8');
const script = source.match(/let script = """\n([\s\S]*?)\n        """/)[1].split('\n').map(line => line.replace(/^        /, '')).join('\n');
function harness(t, url = 'https://getpurelabs.com/admin-studio.html') {
  const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url, runScripts: 'outside-only' });
  t.after(() => dom.window.close()); const messages = [];
  dom.window.webkit = { messageHandlers: { pureApp: { postMessage(value) { messages.push(JSON.parse(JSON.stringify(value))); } } } };
  dom.window.eval(script); return { bridge: dom.window.PureNative, messages };
}
test('native speech and haptics are only advertised on the trusted Studio document', t => {
  assert.equal(harness(t, 'https://outside.example/admin-studio.html').bridge, undefined);
  assert.equal(harness(t, 'https://getpurelabs.com/admin-orders.html').bridge, undefined);
  const h = harness(t); assert.equal(h.bridge.version, 1); assert.equal(Object.isFrozen(h.bridge), true); assert.equal(Object.isFrozen(h.bridge.speech), true);
});
test('native haptics forward only the supported feedback types', t => {
  const h = harness(t); h.bridge.haptic('selection'); h.bridge.haptic('light'); h.bridge.haptic('heavy'); h.bridge.haptic({ type: 'speech-start' });
  assert.deepEqual(h.messages, [{ type: 'haptic', kind: 'selection' }, { type: 'haptic', kind: 'light' }]);
});
test('native speech start stop and abort stay scoped to a recognition id', t => {
  const h = harness(t); h.bridge.speech.start('voice-1', 'en-CA'); h.bridge.speech.stop('voice-1'); h.bridge.speech.abort('voice-1');
  assert.deepEqual(h.messages, [{ type: 'speech-start', id: 'voice-1', language: 'en-CA' }, { type: 'speech-stop', id: 'voice-1' }, { type: 'speech-abort', id: 'voice-1' }]);
  assert.equal('audio' in h.bridge.speech, false);
});
