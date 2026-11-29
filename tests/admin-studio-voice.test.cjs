'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');
const source = fs.readFileSync(path.join(__dirname, '..', 'admin-studio-voice.js'), 'utf8');
const settle = async () => { for (let i = 0; i < 4; i++) await Promise.resolve(); };
function harness(t, options = {}) {
  const errors = [], virtualConsole = new VirtualConsole(); virtualConsole.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM('<button id="trigger">Voice</button><section id="content"></section>', { url: 'https://getpurelabs.com/admin-studio.html', runScripts: 'outside-only', virtualConsole });
  const { window } = dom, document = window.document;
  const state = { allowed: true, epoch: 1, canSend: true, blockReason: '', recognitions: [], utterances: [], transcripts: [], sent: [], updates: [], cancelCount: 0, cleanup: null, latest: 'A saved **reply**.', open: false };
  if (options.preference !== undefined) window.localStorage.setItem('pure-studio-read-aloud', options.preference);
  if (options.capture !== false) window.SpeechRecognition = class { constructor() { state.recognitions.push(this); } start() { this.started = true; if (state.startError) throw Error('Capture unavailable'); } stop() { this.stopped = true; this.onend?.(); } abort() { this.aborted = true; this.onend?.(); } };
  if (options.playback !== false) { window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } }; window.speechSynthesis = { cancel() { state.cancelCount++; }, speak(value) { state.utterances.push(value); } }; }
  const content = document.getElementById('content'), trigger = document.getElementById('trigger');
  const ctx = {
    allowed: () => state.allowed, epoch: () => state.epoch, alive: epoch => state.allowed && epoch === state.epoch,
    node(tag, className, text) { const element = document.createElement(tag); if (className) element.className = className; if (text !== undefined) element.textContent = text; return element; },
    button(text, className, click) { const element = ctx.node('button', className, text); element.type = 'button'; if (click) element.onclick = click; return element; },
    openDialog(title) { const cleanup = state.cleanup; state.cleanup = null; cleanup?.(); state.title = title; state.open = true; content.replaceChildren(); return content; },
    closeDialog() { const cleanup = state.cleanup; state.cleanup = null; cleanup?.(); state.open = false; trigger.focus(); },
    setDialogCleanup(cleanup) { state.cleanup = cleanup; }, onTranscript(text) { state.transcripts.push(text); }, latestReply: () => state.latest,
    canSendVoice: () => state.canSend, voiceBlockReason: () => state.blockReason,
    async sendVoice(text) { state.sent.push(text); if (state.sendError) throw Error('Fixture send failure'); return state.sendResult !== false; },
    onState(value) { state.updates.push(value); state.current = value; }
  };
  window.eval(source); const voice = window.PureStudioModules.voice(ctx);
  const button = text => { const element = [...content.querySelectorAll('button')].find(item => item.textContent === text); assert.ok(element, 'Expected button: ' + text); return element; };
  const result = (capture, text, final = true, resultIndex = 0) => { const results = []; results[resultIndex] = { 0: { transcript: text }, isFinal: final }; capture.onresult?.({ resultIndex, results }); };
  const start = () => { voice.openConversation(trigger); button('Start conversation').click(); return state.recognitions.at(-1); };
  t.after(() => { voice.stop(); window.close(); assert.deepEqual(errors, []); });
  return { window, document, state, ctx, voice, content, trigger, button, result, start };
}

test('dictation stays editable and Use transcript creates only a draft', async t => {
  const h = harness(t); h.voice.open(h.trigger); assert.equal(h.state.recognitions.length, 0);
  h.button('Start listening').click(); const capture = h.state.recognitions[0];
  h.result(capture, 'Check the next delivery.', false); h.result(capture, 'Check the next delivery.'); capture.onend();
  const draft = h.content.querySelector('textarea'); assert.equal(draft.value, 'Check the next delivery.');
  draft.value = 'Check the next delivery and confirm tracking.'; draft.dispatchEvent(new h.window.Event('input')); h.button('Use transcript').click(); await settle();
  assert.deepEqual(h.state.transcripts, ['Check the next delivery and confirm tracking.']); assert.equal(h.state.sent.length, 0); assert.equal(h.state.open, false);
  assert.equal(h.window.localStorage.length, 0, 'dictated contents never enter browser storage');
});
test('readback persists only a boolean preference and survives a new voice module', t => {
  const h = harness(t); h.voice.open(h.trigger); const input = h.content.querySelector('input[type=checkbox]'); input.checked = true; input.dispatchEvent(new h.window.Event('change'));
  assert.equal(h.window.localStorage.length, 1); assert.equal(h.window.localStorage.key(0), 'pure-studio-read-aloud'); assert.equal(h.window.localStorage.getItem('pure-studio-read-aloud'), 'true');
  h.ctx.closeDialog(); const restored = h.window.PureStudioModules.voice(h.ctx); restored.open(h.trigger); assert.equal(h.content.querySelector('input[type=checkbox]').checked, true);
  restored.completed('Do not persist this private reply.'); assert.equal(h.window.localStorage.length, 1); assert.equal(h.window.localStorage.getItem('pure-studio-read-aloud'), 'true'); restored.stop();
});
test('turning readback off during dictation preserves microphone results and completion', t => {
  const h = harness(t, { preference: 'true' }); h.voice.open(h.trigger); h.button('Start listening').click(); const capture = h.state.recognitions[0], input = h.content.querySelector('input[type=checkbox]');
  input.checked = false; input.dispatchEvent(new h.window.Event('change')); h.result(capture, 'The microphone still captures my message.'); capture.onend?.();
  assert.equal(h.content.querySelector('textarea').value, 'The microphone still captures my message.'); assert.equal(h.button('Start listening').disabled, false); assert.equal(h.state.current.listening, false);
  assert.equal(h.window.localStorage.getItem('pure-studio-read-aloud'), 'false');
});
test('explicit voice start sends final turn once and listens again only after playback', async t => {
  const h = harness(t); h.voice.openConversation(h.trigger); assert.equal(h.state.recognitions.length, 0); assert.equal(h.state.sent.length, 0);
  h.button('Start conversation').click(); const capture = h.state.recognitions[0]; assert.equal(capture.started, true); assert.equal(h.state.current.phase, 'listening');
  h.result(capture, 'Review the orders', false); h.result(capture, 'Review the orders.'); h.result(capture, 'Review the orders.'); const ended = capture.onend; ended(); ended(); await settle();
  assert.deepEqual(h.state.sent, ['Review the orders.']); assert.equal(h.state.current.phase, 'thinking'); assert.equal(h.state.recognitions.length, 1);
  h.voice.completed('## Review\n\nThe **orders** are ready. [Open orders](https://example.test/orders)'); assert.equal(h.state.utterances.length, 1); assert.equal(h.state.current.phase, 'speaking');
  assert.doesNotMatch(h.state.utterances[0].text, /\*\*|https:\/\/|##/); assert.equal(h.state.recognitions.length, 1, 'recognition is off during playback');
  h.state.utterances[0].onend(); await settle(); assert.equal(h.state.recognitions.length, 2); assert.equal(h.state.current.phase, 'listening'); assert.equal(h.state.sent.length, 1);
});
test('a provider rate-limit wait pauses voice without another submission or microphone retry', async t => {
  const h = harness(t), capture = h.start(); h.result(capture, 'Review this task.'); capture.onend(); await settle(); h.state.canSend = false; h.state.blockReason = 'Venice API rate limit was reached.';
  h.voice.settle({ status: 'waiting', message: 'Venice API rate limit was reached. Retry after 7:00 PM EST.' }); await settle();
  assert.equal(h.state.current.conversation, false); assert.equal(h.state.current.phase, 'paused'); assert.match(h.content.textContent, /Retry after 7:00 PM EST/);
  assert.equal(h.state.sent.length, 1); assert.equal(h.state.recognitions.length, 1); assert.equal(h.state.utterances.length, 0);
  h.button('Resume voice').click(); await settle(); assert.equal(h.state.sent.length, 1); assert.equal(h.state.recognitions.length, 1); assert.match(h.content.textContent, /API rate limit was reached/);
});
test('microphone permission failure pauses once and ignores late browser callbacks', async t => {
  const h = harness(t), capture = h.start(), lateResult = capture.onresult, lateEnd = capture.onend; capture.onerror({ error: 'not-allowed' });
  lateResult({ resultIndex: 0, results: [{ 0: { transcript: 'Late unwanted text' }, isFinal: true }] }); lateEnd(); await settle();
  assert.equal(capture.aborted, true); assert.match(h.content.textContent, /permission was denied/); assert.equal(h.state.current.phase, 'paused'); assert.equal(h.state.recognitions.length, 1); assert.equal(h.state.sent.length, 0);
});
test('an existing draft blocks voice start until the user clears it', async t => {
  const h = harness(t); h.state.canSend = false; h.state.blockReason = 'Send or clear the existing message draft before starting a voice conversation.'; h.start(); await settle();
  assert.match(h.content.textContent, /existing message draft/); assert.equal(h.state.recognitions.length, 0); assert.equal(h.state.sent.length, 0);
  h.state.canSend = true; h.state.blockReason = ''; h.button('Resume voice').click(); assert.equal(h.state.recognitions.length, 1); assert.equal(h.state.recognitions[0].started, true);
});
test('closing voice after the final recognition event but before its microtask prevents sending', async t => {
  const h = harness(t), capture = h.start(); h.result(capture, 'This turn was closed before sending.'); capture.onend(); h.button('End conversation').click(); await settle();
  assert.equal(h.state.sent.length, 0); assert.equal(h.state.open, false); assert.equal(h.state.current.conversation, false);
});
test('logout stops playback and late completion cannot speak or reopen the microphone', async t => {
  const h = harness(t, { preference: 'true' }), capture = h.start(); h.result(capture, 'A private request.'); capture.onend(); await settle(); h.voice.completed('A private answer.'); const lateEnd = h.state.utterances[0].onend;
  h.state.allowed = false; h.state.epoch++; h.voice.reset(); lateEnd(); h.voice.completed('A late saved reply.'); await settle();
  assert.equal(h.state.current.conversation, false); assert.equal(h.state.current.listening, false); assert.equal(h.state.current.speaking, false); assert.equal(h.state.recognitions.length, 1); assert.equal(h.state.utterances.length, 1); assert.equal(h.state.sent.length, 1);
  assert.equal(h.window.localStorage.getItem('pure-studio-read-aloud'), 'true', 'only a nonprivate display preference remains');
});
test('playback failure pauses voice instead of recording over an inaudible reply', async t => {
  const h = harness(t), capture = h.start(); h.result(capture, 'Please answer.'); capture.onend(); await settle(); h.voice.completed('An answer.'); h.state.utterances[0].onerror(); await settle();
  assert.equal(h.state.current.phase, 'paused'); assert.match(h.content.textContent, /Audio could not play/); assert.equal(h.state.recognitions.length, 1); assert.equal(h.state.sent.length, 1);
});
test('unsupported browser capabilities disable voice conversation without starting work', t => {
  for (const options of [{ capture: false }, { playback: false }]) { const h = harness(t, options); h.voice.openConversation(h.trigger); assert.equal(h.button('Start conversation').disabled, true); assert.match(h.content.textContent, /unavailable in this browser/); assert.equal(h.state.recognitions.length, 0); assert.equal(h.state.sent.length, 0); }
});

test('repeated browser final results do not duplicate dictated words', t => {
  const h = harness(t); h.voice.open(h.trigger); h.button('Start listening').click(); const capture = h.state.recognitions[0];
  h.result(capture, 'Review the delivery schedule.'); h.result(capture, 'Review the delivery schedule.'); capture.onend();
  assert.equal(h.content.querySelector('textarea').value, 'Review the delivery schedule.');
});
test('reading a saved reply stops capture, updates microphone controls, and can be stopped explicitly', t => {
  const h = harness(t); h.voice.open(h.trigger); h.button('Start listening').click(); const capture = h.state.recognitions[0];
  h.button('Read latest reply').click(); assert.equal(capture.aborted, true); assert.equal(h.button('Start listening').disabled, false); assert.equal(h.state.current.listening, false);
  assert.equal(h.button('Stop reading').getAttribute('aria-pressed'), 'true'); assert.equal(h.state.current.speaking, true);
  h.button('Stop reading').click(); assert.equal(h.state.current.speaking, false); assert.equal(h.button('Read latest reply').getAttribute('aria-pressed'), 'false');
});
