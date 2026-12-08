'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');
const { fixture, id } = require('./helpers/admin-studio-work-fixture.cjs');
const root = path.join(__dirname, '..');
const sourceNames = ['admin-theme.js', 'admin-auth.js', 'admin-experience.js', 'admin-studio-voice.js', 'admin-studio-runs.js', 'admin-studio-files.js', 'admin-studio-workspace.js', 'admin-studio-activity.js', 'admin-studio-confirmation.js', 'admin-studio.js'];
const sources = sourceNames.map(name => fs.readFileSync(path.join(root, name), 'utf8'));
const html = fs.readFileSync(path.join(root, 'admin-studio.html'), 'utf8');
const settle = async () => { for (let i = 0; i < 12; i++) await new Promise(resolve => setImmediate(resolve)); };
const modelCalls = api => api.calls.filter(call => ['chat', 'run_start', 'run_continue'].includes(call.action));
async function harness(t, { width = 390, storage = {}, api = fixture(), speech = false, viewportHeight } = {}) {
  const errors = [], virtualConsole = new VirtualConsole(); virtualConsole.on('jsdomError', error => { if (!/navigation/.test(error.message)) errors.push(error.message); });
  const dom = new JSDOM(html, { url: 'https://getpurelabs.com/admin-studio.html', runScripts: 'outside-only', virtualConsole }), { window } = dom;
  window.Headers = Headers; window.TextDecoder = TextDecoder; window.AbortController = AbortController; window.Blob = Blob; window.fetch = api.fetch;
  window.innerHeight = viewportHeight || 844;
  const frames = new Map(); let frameId = 0;
  if (viewportHeight) {
    window.visualViewport = new window.EventTarget(); window.visualViewport.height = viewportHeight; window.visualViewport.scale = 1;
    window.requestAnimationFrame = callback => { const id = ++frameId; frames.set(id, callback); return id; };
    window.cancelAnimationFrame = id => frames.delete(id);
  }
  if (speech) {
    api.recognitions = []; api.spoken = [];
    window.SpeechRecognition = class { constructor() { api.recognitions.push(this); } start() { this.started = true; this.onstart?.(); } stop() { this.onend?.(); } abort() { this.aborted = true; } };
    window.Audio = class { play() { if (this.src?.startsWith('blob:')) api.spoken.push(this); this.onplaying?.(); return Promise.resolve(); } pause() {} load() {} removeAttribute(name) { delete this[name]; } };
  }
  const queries = [], matches = query => { const match = /max-width:\s*(\d+)px/.exec(query); return Boolean(match && width <= Number(match[1])); };
  window.matchMedia = query => { const listeners = new Set(), value = { media: query, matches: matches(query), addEventListener(_type, callback) { listeners.add(callback); }, removeEventListener(_type, callback) { listeners.delete(callback); }, listeners }; queries.push(value); return value; };
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new window.Event('close')); };
  window.HTMLElement.prototype.getClientRects = function () { return this.closest('[hidden]') ? [] : [{}]; };
  window.URL.createObjectURL = () => 'blob:fixture'; window.URL.revokeObjectURL = () => {};
  Object.defineProperty(window.navigator, 'clipboard', { value: { async writeText() {} } });
  for (const [key, value] of Object.entries(storage)) window.localStorage.setItem(key, value);
  for (let i = 0; i < sources.length; i++) { window.eval(sources[i]); if (sourceNames[i] === 'admin-auth.js') await window.PureAdminAuth.ready(); if (sourceNames[i] === 'admin-experience.js') window.document.dispatchEvent(new window.Event('DOMContentLoaded')); }
  await settle(); const doc = window.document, $ = key => doc.getElementById('st-' + key);
  t.after(() => { window.dispatchEvent(new window.Event('pagehide')); window.close(); assert.deepEqual(errors, []); });
  const key = (target, name, extra = {}) => target.dispatchEvent(new window.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...extra }));
  const resize = value => { width = value; for (const media of queries) { const next = matches(media.media); if (next === media.matches) continue; media.matches = next; for (const listener of media.listeners) listener({ matches: next, media: media.media }); } window.dispatchEvent(new window.Event('resize')); };
  return { api, window, doc, $, errors, key, resize, flushFrames() { for (let frame = 0; frames.size && frame < 10; frame++) { const pending = [...frames.values()]; frames.clear(); for (const callback of pending) callback(frame * 16); } assert.equal(frames.size, 0, 'Viewport work must settle within bounded frames.'); } };
}

test('mobile history and Summary panels trap focus, dismiss, and make no model requests', async t => {
  for (const width of [320, 390]) {
    const h = await harness(t, { width });
    assert.equal(h.$('history').hidden, true); assert.equal(h.$('summary').hidden, true); assert.equal(h.$('conversation').inert, false);
    h.$('history-open').click(); assert.equal(h.$('history').hidden, false); assert.equal(h.$('history').getAttribute('aria-modal'), 'true'); assert.equal(h.$('conversation').inert, true); assert.equal(h.doc.activeElement, h.$('history-close'));
    h.key(h.$('history-close'), 'Tab', { shiftKey: true }); assert.equal(h.doc.activeElement, h.$('workspace-open'));
    h.key(h.doc.activeElement, 'Tab'); assert.equal(h.doc.activeElement, h.$('history-close'));
    h.key(h.$('history-close'), 'Escape'); assert.equal(h.$('history').hidden, true); assert.equal(h.$('conversation').inert, false); assert.equal(h.doc.activeElement, h.$('history-open'));
    h.$('summary-open').click(); assert.equal(h.$('summary').hidden, false); assert.equal(h.$('history').hidden, true); assert.equal(h.$('panel-backdrop').hidden, false);
    h.$('panel-backdrop').click(); assert.equal(h.$('summary').hidden, true); assert.equal(h.$('panel-backdrop').hidden, true); assert.equal(h.doc.activeElement, h.$('summary-open'));
    assert.equal(modelCalls(h.api).length, 0);
  }
});

test('desktop starts with an icon rail and pinning the sidebar restores across viewports', async t => {
  const h = await harness(t, { width: 1440 }); assert.equal(h.$('history').hidden, true); assert.equal(h.$('summary').hidden, true);
  h.$('rail-toggle').click(); assert.equal(h.$('history').hidden, false); assert.equal(h.$('app').classList.contains('st-history-pinned'), true);
  h.$('summary-open').click(); assert.equal(h.$('history').hidden, false); assert.equal(h.$('summary').hidden, false); assert.equal(h.$('conversation').inert, false);
  assert.deepEqual(JSON.parse(h.window.localStorage.getItem('pure-studio-panels-v2')), { history: true, summary: true });
  h.resize(390); assert.equal(h.$('history').hidden, true); assert.equal(h.$('summary').hidden, true); assert.equal(h.$('conversation').inert, false);
  h.$('history-open').click(); h.$('history-close').click();
  assert.deepEqual(JSON.parse(h.window.localStorage.getItem('pure-studio-panels-v2')), { history: true, summary: true }, 'mobile overlays do not overwrite desktop layout');
  h.resize(1440); assert.equal(h.$('history').hidden, false); assert.equal(h.$('summary').hidden, false); assert.equal(h.$('conversation').inert, false);
  h.$('rail-toggle').click(); assert.equal(h.$('history').hidden, true); assert.equal(h.$('app').classList.contains('st-history-pinned'), false); assert.equal(modelCalls(h.api).length, 0);
});

test('hover opens a temporary sidebar and leaving it never overwrites the pin preference', async t => {
  const h = await harness(t, { width: 1440 });
  h.$('rail').dispatchEvent(new h.window.Event('pointerenter'));
  assert.equal(h.$('history').hidden, false); assert.equal(h.$('app').classList.contains('st-history-preview'), true);
  assert.equal(h.window.localStorage.getItem('pure-studio-panels-v2'), null);
  h.$('rail').dispatchEvent(new h.window.Event('pointerleave'));
  await new Promise(resolve => setTimeout(resolve, 180));
  assert.equal(h.$('history').hidden, true); assert.equal(h.window.localStorage.getItem('pure-studio-panels-v2'), null);
  h.$('rail-toggle').click(); h.$('rail').dispatchEvent(new h.window.Event('pointerleave'));
  await new Promise(resolve => setTimeout(resolve, 180));
  assert.equal(h.$('history').hidden, false); assert.equal(h.$('app').classList.contains('st-history-pinned'), true); assert.equal(modelCalls(h.api).length, 0);
});

test('keyboard navigation opens the drawer and Escape returns to its visible rail control', async t => {
  const h = await harness(t, { width: 1440 });
  h.$('rail-search').focus(); assert.equal(h.$('history').hidden, false);
  h.$('rail-search').click(); assert.equal(h.doc.activeElement, h.$('history-search'));
  h.key(h.doc.activeElement, 'Escape'); assert.equal(h.$('history').hidden, true); assert.equal(h.doc.activeElement, h.$('rail-toggle'));
  assert.equal(h.$('rail-toggle').getAttribute('aria-expanded'), 'false'); assert.equal(modelCalls(h.api).length, 0);
});

test('mobile uses one sidebar for history and administration, with searchable keyboard access', async t => {
  const h = await harness(t);
  assert.equal(h.$('sidebar').hidden, true); assert.equal(h.$('admin-toggle-slot').hidden, true);
  h.$('history-open').click(); assert.equal(h.$('conversation').inert, true); assert.equal(h.$('app').classList.contains('ap-navigation-open'), false);
  h.key(h.doc.activeElement, 'k', { ctrlKey: true });
  assert.equal(h.$('history').hidden, false); assert.equal(h.doc.activeElement, h.$('history-search'));
  const account = h.$('history').querySelector('.st-sidebar-account'); assert.ok(account);
  assert.equal(account.querySelectorAll('.admin-nav-link').length, 5); assert.ok(account.querySelector('a[href="/admin-home.html"]')); assert.ok(account.querySelector('.ap-account-manage')); assert.ok(account.querySelector('#st-logout'));
  h.key(h.doc.activeElement, 'Escape'); assert.equal(h.$('conversation').inert, false); assert.equal(h.$('app').querySelector('.st-app-header').inert, false); assert.equal(modelCalls(h.api).length, 0);
});

test('team management returns to the usable Studio drawer on mobile', async t => {
  const h = await harness(t);
  h.$('history-open').click(); const account = h.$('history').querySelector('.st-sidebar-account'); account.open = true; await settle();
  account.querySelector('.ap-account-manage').click(); await settle();
  const dialog = h.doc.querySelector('.ap-team-dialog'); assert.ok(dialog?.open); assert.equal(h.$('history').hidden, true); assert.equal(h.$('app').inert, true);
  dialog.querySelector('.ap-team-close').click(); await settle();
  assert.equal(h.$('history').hidden, false); assert.equal(h.$('history').inert, false); assert.equal(h.$('app').inert, false);
  assert.equal(h.$('app').querySelector('.ap-workspace-body').inert, false); assert.equal(h.$('app').classList.contains('ap-navigation-open'), false);
  assert.equal(h.doc.activeElement, account.querySelector('summary')); assert.equal(modelCalls(h.api).length, 0);
});

test('the plus menu supports keyboard dismissal and opens saved files separately from direct pickers', async t => {
  const h = await harness(t); h.$('add-open').click(); assert.equal(h.$('add-menu').hidden, false); assert.equal(h.doc.activeElement, h.$('camera-open'));
  h.key(h.doc.activeElement, 'ArrowDown'); assert.equal(h.doc.activeElement, h.$('photos-open'));
  h.key(h.doc.activeElement, 'Escape'); assert.equal(h.$('add-menu').hidden, true); assert.equal(h.doc.activeElement, h.$('add-open'));
  h.$('history-open').click(); h.$('workspace-links').querySelector('[data-st-files]').click(); await settle(); assert.equal(h.$('dialog').open, true); assert.ok(h.$('dialog-content').querySelector('input[type=file]')); assert.equal(h.$('add-menu').hidden, true);
  h.$('dialog-close').click(); assert.equal(h.$('app').inert, false); assert.equal(Boolean(h.doc.activeElement.closest('[hidden]')), false); assert.notEqual(h.doc.activeElement, h.doc.body); assert.equal(modelCalls(h.api).length, 0);
});

test('workspace dialogs reached from mobile history restore focus outside the collapsed panel', async t => {
  const h = await harness(t); h.$('history-open').click(); h.$('workspace-links').querySelector('[data-st-workspace="projects"]').click(); await settle();
  assert.equal(h.$('history').hidden, true); assert.equal(h.$('dialog').open, true); assert.match(h.$('dialog-content').textContent, /New project/);
  h.$('dialog-close').click(); assert.equal(h.$('app').inert, false); assert.equal(h.$('conversation').inert, false); assert.equal(Boolean(h.doc.activeElement.closest('[hidden]')), false); assert.notEqual(h.doc.activeElement, h.doc.body);
  assert.equal(modelCalls(h.api).length, 0);
});

test('More exposes usable settings on a new conversation and appearance changes stay local', async t => {
  const h = await harness(t); h.$('thread-options').click();
  const find = text => [...h.$('dialog-content').querySelectorAll('button')].find(button => button.textContent === text);
  const rows=[...h.doc.querySelectorAll('.st-chat-item')]; assert.deepEqual(rows.map(b=>b.childNodes[1].textContent),['Pin','Rename','Move to project','Archive','Delete']); assert.ok(rows.every(b=>b.disabled));
  h.$('rail-settings').click(); assert.equal(h.$('dialog-title').textContent, 'Studio settings');
  find('Light').click(); assert.equal(h.doc.documentElement.dataset.adminTheme, 'light'); assert.equal(h.window.localStorage.getItem('pure-admin-theme'), 'light');
  find('Projects and instructions').click(); await settle(); assert.match(h.$('dialog-content').textContent, /New project/);
  assert.equal(modelCalls(h.api).length, 0); assert.equal(h.api.calls.filter(call => call.action === 'settings_save').length, 0);
});

test('Summary presents saved context without generating a model summary and clears private details on logout', async t => {
  const api = fixture(); api.threads.push({ id: id(701), title: 'Private supplier plan', focus: 'suppliers', context: 'Private negotiated lead time.', model: 'test/free', version: 1, active_run_id: null, messages: [{ role: 'user', content: 'Private request.' }, { role: 'assistant', content: 'Private result.' }] });
  const h = await harness(t, { width: 1440, api }); h.doc.querySelector('[data-thread-id="' + id(701) + '"]').click(); await settle(); h.$('summary-open').click();
  assert.match(h.$('summary-content').textContent, /Private negotiated lead time/); assert.match(h.$('summary-content').textContent, /GPT-6.2 Astra.*OpenAI credits/); assert.match(h.$('summary-content').textContent, /Messages2/);
  assert.equal(modelCalls(api).length, 0); await h.window.PureAdminAuth.logout(); await settle();
  assert.equal(h.$('app').hidden, true); assert.doesNotMatch(h.$('summary-content').textContent, /Private/); assert.doesNotMatch(h.$('messages').textContent, /Private/);
});

test('malformed synchronized panel preferences cannot break later viewport changes', async t => {
  const h = await harness(t, { width: 1440 });
  h.window.dispatchEvent(new h.window.StorageEvent('storage', { key: 'pure-studio-panels-v2', newValue: 'null' }));
  h.resize(390); h.resize(1440);
  assert.equal(h.$('conversation').inert, false); assert.equal(h.$('panel-backdrop').hidden, true); assert.deepEqual(h.errors, []); assert.equal(modelCalls(h.api).length, 0);
});

test('mobile visual viewport changes keep the composer height current without clearing drafts or following pinch zoom', async t => {
  const h = await harness(t, { viewportHeight: 844 }), viewport = h.window.visualViewport;
  const height = () => h.doc.documentElement.style.getPropertyValue('--st-viewport-height');
  const settledFrames = () => h.flushFrames();
  assert.equal(height(), '844px');
  h.$('input').value = 'Keep this unfinished supplier question.';
  viewport.height = 420; h.window.dispatchEvent(new h.window.Event('pure-studio-viewport')); await settledFrames();
  assert.equal(height(), '844px', 'an unfocused retained WebView must ignore its stale half-screen visual viewport');
  h.$('input').focus(); viewport.dispatchEvent(new h.window.Event('resize')); await settledFrames();
  assert.equal(height(), '420px');
  viewport.scale = 2; viewport.height = 200; viewport.dispatchEvent(new h.window.Event('resize')); await settledFrames();
  assert.equal(height(), '420px', 'pinch zoom must not relayout the workspace');
  viewport.scale = 1; h.$('input').blur(); h.window.dispatchEvent(new h.window.Event('pure-studio-viewport')); await settledFrames();
  assert.equal(height(), '844px');
  h.window.innerHeight = 780; h.window.dispatchEvent(new h.window.Event('resize')); await settledFrames();
  assert.equal(height(), '780px', 'the composer follows the actual native layout after presentation changes');
  assert.equal(h.$('input').value, 'Keep this unfinished supplier question.');
  assert.equal(modelCalls(h.api).length, 0);
});

test('voice pauses when Work connection preparation fails before any task is submitted', async t => {
  const api = fixture(), fetch = api.fetch; let failSettings = false;
  api.fetch = async (input, options) => { if (failSettings && new URL(input, 'https://getpurelabs.com').searchParams.get('studio') === 'settings') throw Error('Fixture connection settings unavailable.'); return fetch(input, options); };
  const h = await harness(t, { api, speech: true }); h.doc.querySelector('[data-mode=work]').click(); failSettings = true;
  h.$('voice-conversation').click();
  const capture = api.recognitions[0]; assert.ok(capture?.started);
  capture.onresult({ resultIndex: 0, results: [{ 0: { transcript: 'Review the latest order status.' }, isFinal: true }] }); capture.onend(); await settle();
  assert.equal(modelCalls(api).length, 0); assert.equal(h.$('voice-session').querySelector('.st-voice-orb').dataset.state, 'paused');
  assert.equal(h.$('voice-session').querySelector('.st-voice-caption'), null);
  assert.match(h.$('notice').textContent, /could not be sent|unavailable|failed/i);
  assert.equal(api.recognitions.length, 1); assert.equal(api.spoken.length, 0);
});
test('mobile history and summary preserve voice and restore the usable X without duplicate capture or tasks', async t => {
  for (const width of [320, 390]) for (const panel of ['history', 'summary']) {
    const h = await harness(t, { speech: true, width }); h.$('voice-conversation').click(); const capture = h.api.recognitions[0];
    assert.ok(capture.started); h.$(panel + '-open').click();
    assert.notEqual(capture.aborted, true); assert.equal(h.$('voice-session').hidden, false); assert.equal(h.$('conversation').inert, true);
    assert.equal(h.$('voice-session').querySelector('.st-voice-orb').dataset.state, 'listening');
    h.$('panel-backdrop').click(); assert.equal(h.$('conversation').inert, false); assert.equal(h.api.recognitions.length, 1);
    const end = h.$('voice-conversation'); assert.equal(end.getAttribute('aria-label'), 'End voice conversation'); assert.equal(end.hidden, false); assert.equal(end.disabled, false);
    assert.equal(modelCalls(h.api).length, 0); end.click(); assert.equal(capture.aborted, true); assert.equal(h.$('voice-session').hidden, true); assert.equal(h.api.recognitions.length, 1);
  }
  const desktop = await harness(t, { speech: true, width: 1440 }); desktop.$('voice-conversation').click(); const capture = desktop.api.recognitions[0];
  desktop.$('rail-toggle').click(); assert.equal(desktop.$('conversation').inert, false); assert.equal(desktop.$('voice-session').hidden, false); assert.notEqual(capture.aborted, true);
  assert.equal(desktop.api.recognitions.length, 1); assert.equal(modelCalls(desktop.api).length, 0);
});

test('voice pauses when a completed task cannot reload its saved conversation', async t => {
  const api = fixture(), fetch = api.fetch; let failThreadRead = false;
  api.fetch = async (input, options) => {
    const action = new URL(input, 'https://getpurelabs.com').searchParams.get('studio');
    if (action === 'thread' && failThreadRead) throw Error('Fixture saved conversation unavailable.');
    const response = await fetch(input, options);
    if (action !== 'run_start') return response;
    const stream = (await response.text()).split('\n').map(line => {
      if (!line.startsWith('data: ')) return line;
      const event = JSON.parse(line.slice(6));
      if (event.type === 'run_completed') delete event.payload.thread;
      return 'data: ' + JSON.stringify(event);
    }).join('\n');
    failThreadRead = true;
    return new Response(stream, { headers: { 'Content-Type': 'text/event-stream' } });
  };
  const h = await harness(t, { api, speech: true });
  h.$('voice-conversation').click();
  const capture = api.recognitions[0];
  capture.onresult({ resultIndex: 0, results: [{ 0: { transcript: 'Draft a handoff checklist.' }, isFinal: true }] }); capture.onend(); await settle();
  assert.equal(modelCalls(api).length, 1); assert.equal(api.runs[0].status, 'completed');
  assert.equal(h.$('voice-session').querySelector('.st-voice-orb').dataset.state, 'paused');
  assert.equal(api.recognitions.length, 1); assert.equal(api.spoken.length, 0);
  assert.match(h.$('notice').textContent, /saved response|saved conversation/i);
});

test('plus-menu boundary keys and Tab restore the intended composer control without dispatching a task', async t => {
  const h = await harness(t), trigger = h.$('add-open');
  trigger.focus(); h.key(trigger, 'ArrowUp');
  const items = [...h.$('add-menu').querySelectorAll('button:not([hidden]):not(:disabled)')];
  assert.equal(h.$('add-menu').hidden, false); assert.equal(h.doc.activeElement, items.at(-1));
  h.key(h.doc.activeElement, 'Home'); assert.equal(h.doc.activeElement, items[0]);
  h.key(h.doc.activeElement, 'End'); assert.equal(h.doc.activeElement, items.at(-1));
  h.key(h.doc.activeElement, 'Tab'); assert.equal(h.$('add-menu').hidden, true); assert.equal(h.doc.activeElement, h.$('input'));
  h.key(trigger, 'ArrowDown'); h.key(h.doc.activeElement, 'Tab', { shiftKey: true });
  assert.equal(h.$('add-menu').hidden, true); assert.equal(h.doc.activeElement, trigger);
  h.key(trigger, 'ArrowDown'); h.$('input').focus(); h.key(h.doc.activeElement, 'Escape');
  assert.equal(h.$('add-menu').hidden, true); assert.equal(h.doc.activeElement, trigger);
  assert.equal(modelCalls(h.api).length, 0);
});

test('mode keyboard selection changes the next run without starting work on navigation', async t => {
  const h = await harness(t), chat = h.doc.querySelector('[data-mode=chat]'), work = h.doc.querySelector('[data-mode=work]');
  chat.focus(); h.key(chat, 'ArrowRight');
  assert.equal(h.doc.activeElement, work); assert.equal(work.getAttribute('aria-pressed'), 'true'); assert.equal(chat.getAttribute('aria-pressed'), 'false');
  h.key(work, 'Home'); assert.equal(h.doc.activeElement, chat); assert.equal(chat.getAttribute('aria-pressed'), 'true');
  h.key(chat, 'End'); assert.equal(h.doc.activeElement, work); assert.equal(modelCalls(h.api).length, 0);
  h.$('input').value = 'Review this work item.'; h.$('input').dispatchEvent(new h.window.Event('input', { bubbles: true }));
  h.$('composer').dispatchEvent(new h.window.Event('submit', { bubbles: true, cancelable: true })); await settle();
  assert.equal(h.api.calls.find(call => call.action === 'run_start').body.mode, 'work');
});

test('nested conversation customization restores focus to More and new chat focuses its enabled composer', async t => {
  const h = await harness(t), more = h.$('thread-options');
  h.$('rail-settings').click(); [...h.$('dialog-content').querySelectorAll('button')].find(b=>b.textContent==='Conversation tools').click();
  const customize = [...h.$('dialog-content').querySelectorAll('button')].find(button => button.textContent === 'Customize conversation');
  customize.focus(); customize.click();
  assert.equal(h.$('dialog-title').textContent, 'Work context');
  h.$('dialog-close').click(); assert.equal(h.doc.activeElement, more); assert.equal(h.$('app').inert, false);
  h.$('new-top').click(); await settle();
  assert.equal(h.$('input').disabled, false); assert.equal(h.doc.activeElement, h.$('input')); assert.equal(modelCalls(h.api).length, 0);
});

test('failed model selection remains visible and retry restores focus without generating inference', async t => {
  const api = fixture(), fetch = api.fetch; let failSave = true;
  api.fetch = async (input, options) => {
    if (failSave && new URL(input, 'https://getpurelabs.com').searchParams.get('studio') === 'thread_save') return new Response(JSON.stringify({ error: 'Fixture model preference could not be saved.' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
    return fetch(input, options);
  };
  const h = await harness(t, { api }); h.$('model-open').focus(); h.$('model-open').click(); h.$('model-picker-open').click();
  h.$('dialog-content').querySelector('[data-model="test/free"]').click(); await settle();
  assert.equal(h.$('dialog').open, true);
  const visibleError = [...h.$('dialog-content').querySelectorAll('.st-notice')].find(item => !item.hidden && /Fixture model preference/.test(item.textContent));
  assert.ok(visibleError, 'failed preference saves must not be hidden by model availability notices');
  assert.equal(h.$('model-label').textContent, 'GPT-6.2 Astra');
  failSave = false; h.$('dialog-content').querySelector('[data-model="test/free"]').click(); await settle();
  assert.equal(h.$('dialog').open, false); assert.equal(h.$('model-open').disabled, false); assert.equal(h.doc.activeElement, h.$('model-open'));
  assert.equal(modelCalls(api).length, 0);
});

test('expanded tool results and keyboard focus survive streaming activity updates', async t => {
  const api = fixture(); api.mode = 'stream'; const h = await harness(t, { api });
  h.doc.querySelector('[data-mode=work]').click(); h.$('input').value = 'Review the attached work.';
  h.$('input').dispatchEvent(new h.window.Event('input', { bubbles: true })); h.$('composer').dispatchEvent(new h.window.Event('submit', { bubbles: true, cancelable: true }));
  await settle(); await new Promise(resolve => setTimeout(resolve, 100));
  const run = api.runs[0], outer = h.$('run').querySelector('details'), result = h.$('run').querySelector('details[data-step-id]');
  assert.ok(outer && result); outer.open = true; result.open = true; result.querySelector('summary').focus();
  const focusedAction = h.doc.activeElement.dataset.runAction;
  api.delta(run, 'Working through the saved information.'); await settle(); await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(h.$('run').querySelector('details').open, true); assert.equal(h.$('run').querySelector('details[data-step-id]').open, true);
  assert.equal(h.doc.activeElement.dataset.runAction, focusedAction);
  api.finish(run); await settle();
});
