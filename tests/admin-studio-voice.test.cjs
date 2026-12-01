'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');
const source = fs.readFileSync(path.join(__dirname, '..', 'admin-studio-voice.js'), 'utf8');
const settle = async () => { for (let i = 0; i < 4; i++) await Promise.resolve(); };
function harness(t, options = {}) {
  const errors = [], virtualConsole = new VirtualConsole(); virtualConsole.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM('<button id="trigger">Voice</button><section id="content"></section>', { url: 'https://getpurelabs.com/admin-studio.html', runScripts: 'outside-only', virtualConsole });
  const { window } = dom, document = window.document;
  let clock = 0, timerID = 0; const timers = new Map();
  window.setTimeout = (callback, delay = 0) => { const id = ++timerID; timers.set(id, { at: clock + delay, callback }); return id; };
  window.clearTimeout = id => timers.delete(id);
  const advance = ms => { const target = clock + ms; let count = 0; for (;;) { const next = [...timers].filter(([, timer]) => timer.at <= target).sort((a, b) => a[1].at - b[1].at)[0]; if (!next) break; assert.ok(++count < 200, 'no unbounded timer loop'); clock = next[1].at; timers.delete(next[0]); next[1].callback(); } clock = target; };
  const state = { allowed: true, epoch: 1, canSend: true, blockReason: '', recognitions: [], utterances: [], transcripts: [], sent: [], updates: [], mediaEvents: [], cancelCount: 0, cleanup: null, latest: 'A saved **reply**.', open: false, playbackUnlocked: !options.requireSpeechGesture, gesture: false };
  if (options.preference !== undefined) window.localStorage.setItem('pure-studio-read-aloud', options.preference);
  if (options.capture !== false) window.SpeechRecognition = class { constructor() { state.recognitions.push(this); } start() { this.started = true; state.mediaEvents.push('listen'); if (state.startError) throw Error('Capture unavailable'); if (state.emitStart !== false) this.onstart?.(); } stop() { this.stopped = true; this.onend?.(); } abort() { this.aborted = true; this.onend?.(); } };
  if (options.playback !== false) { window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } }; window.speechSynthesis = { cancel() { state.cancelCount++; state.mediaEvents.push('cancel'); }, speak(value) { if (!value.text) { state.warmups = (state.warmups || 0) + 1; state.warmVolume = value.volume; state.mediaEvents.push('warm'); if (state.gesture) state.playbackUnlocked = true; return; } if (!state.playbackUnlocked) return; state.utterances.push(value); state.mediaEvents.push('speak'); if (state.playbackStart !== false) value.onstart?.(); }, resume() { state.mediaEvents.push('resume'); } }; }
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
  const button = text => { const element = [...content.querySelectorAll('button')].find(item => item.textContent === text || item.getAttribute('aria-label') === text); assert.ok(element, 'Expected button: ' + text); return element; };
  const result = (capture, text, final = true, resultIndex = 0) => { const results = []; results[resultIndex] = { 0: { transcript: text }, isFinal: final }; capture.onresult?.({ resultIndex, results }); };
  const start = () => { voice.openConversation(trigger); return state.recognitions.at(-1); };
  t.after(() => { voice.stop(); window.close(); assert.deepEqual(errors, []); });
  return { window, document, state, ctx, voice, content, trigger, button, result, start, advance, timers };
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
test('one voice tap starts capture, sends a final turn once, then resumes after playback', async t => {
  const h = harness(t); h.voice.openConversation(h.trigger); assert.equal(h.state.recognitions.length, 1); assert.equal(h.state.sent.length, 0);
  const capture = h.state.recognitions[0]; assert.equal(capture.started, true); assert.equal(h.state.current.phase, 'listening');
  h.result(capture, 'Review the orders', false); h.result(capture, 'Review the orders.'); h.result(capture, 'Review the orders.'); const ended = capture.onend; ended(); ended(); await settle();
  assert.deepEqual(h.state.sent, ['Review the orders.']); assert.equal(h.state.current.phase, 'thinking'); assert.equal(h.state.recognitions.length, 1);
  h.voice.completed('## Review\n\nThe **orders** are ready. [Open orders](https://example.test/orders)'); assert.equal(h.state.utterances.length, 1); assert.equal(h.state.current.phase, 'speaking');
  assert.doesNotMatch(h.state.utterances[0].text, /\*\*|https:\/\/|##/); assert.equal(h.state.recognitions.length, 1, 'recognition is off during playback');
  h.state.utterances[0].onend(); await settle(); assert.equal(h.state.recognitions.length, 1); h.advance(180); assert.equal(h.state.recognitions.length, 2); assert.equal(h.state.current.phase, 'listening'); assert.equal(h.state.sent.length, 1);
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
  for (const options of [{ capture: false }, { playback: false }]) { const h = harness(t, options); h.voice.openConversation(h.trigger); assert.equal(h.button('Voice unavailable').disabled, true); assert.match(h.content.textContent, /unavailable in this browser/); assert.equal(h.state.recognitions.length, 0); assert.equal(h.state.sent.length, 0); }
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

test('normal silence keeps voice active with delayed retries and never submits empty text', async t => {
  const h = harness(t), first = h.start(), lateEnd = first.onend;
  first.onerror({ error: 'no-speech' }); lateEnd();
  assert.equal(first.aborted, true); assert.equal(h.state.current.conversation, true); assert.equal(h.state.current.phase, 'connecting');
  h.advance(249); assert.equal(h.state.recognitions.length, 1); h.advance(1); assert.equal(h.state.recognitions.length, 2);
  h.state.recognitions[1].onend(); h.advance(499); assert.equal(h.state.recognitions.length, 2); h.advance(1); assert.equal(h.state.recognitions.length, 3);
  await settle(); assert.equal(h.state.sent.length, 0); assert.equal(h.state.current.phase, 'listening');
  h.button('Mute microphone').click(); h.advance(10000); assert.equal(h.state.current.phase, 'paused'); assert.equal(h.state.recognitions.length, 3); assert.equal(h.state.recognitions[2].aborted, true);
});

test('mute cancels an unsent final turn and resume starts cleanly', async t => {
  const h = harness(t), capture = h.start(); h.result(capture, 'Do not send this after I mute.'); capture.onend();
  h.button('Mute microphone').click(); await settle(); assert.equal(h.state.sent.length, 0); assert.equal(h.state.current.phase, 'paused');
  h.button('Resume voice').click(); assert.equal(h.state.recognitions.length, 2); assert.equal(h.state.current.phase, 'listening');
  const next = h.state.recognitions[1]; h.result(next, 'Send only this message.'); next.onend(); await settle(); assert.deepEqual(h.state.sent, ['Send only this message.']);
});

test('mute and resume during a running turn wait for that same reply', async t => {
  const h = harness(t), capture = h.start(); h.result(capture, 'Keep working while muted.'); capture.onend(); await settle();
  h.button('Mute microphone').click(); h.button('Resume voice').click(); assert.equal(h.state.current.phase, 'thinking'); assert.equal(h.state.recognitions.length, 1); assert.equal(h.state.sent.length, 1);
  h.voice.completed('Ready.'); h.voice.completed('Duplicate completed event.'); assert.equal(h.state.utterances.length, 1);
  h.state.utterances[0].onend(); h.advance(180); assert.equal(h.state.current.phase, 'listening'); assert.equal(h.state.recognitions.length, 2);
});

test('tapping the bubble interrupts playback and stale audio events cannot restart it', async t => {
  const h = harness(t), capture = h.start(); h.result(capture, 'Read me the result.'); capture.onend(); await settle(); h.voice.completed('A longer response I want to interrupt.');
  const utterance = h.state.utterances[0]; h.button('Interrupt reply and listen').click();
  assert.equal(h.state.current.speaking, false); assert.equal(h.state.current.phase, 'connecting'); assert.equal(h.state.recognitions.length, 1);
  utterance.onend(); utterance.onerror(); h.advance(180); assert.equal(h.state.recognitions.length, 2); assert.equal(h.state.current.phase, 'listening'); assert.equal(h.state.sent.length, 1);
});

test('long replies are spoken in bounded chunks and the microphone stays off until every chunk ends', async t => {
  const h = harness(t), capture = h.start(); h.result(capture, 'Read the full result.'); capture.onend(); await settle();
  const reply = 'This is a complete sentence in a longer reply. '.repeat(50).trim(); h.voice.completed(reply);
  let index = 0;
  while (h.state.current.speaking) {
    const utterance = h.state.utterances[index++]; assert.ok(utterance.text.length <= 600); assert.equal(h.state.recognitions.length, 1);
    const ended = utterance.onend; ended(); ended();
  }
  assert.ok(index > 1); assert.equal(h.state.utterances.map(utterance => utterance.text).join(' '), reply);
  h.advance(180); assert.equal(h.state.recognitions.length, 2); assert.equal(h.state.current.phase, 'listening');
});

test('network recognition failures retry a bounded number of times with backoff', async t => {
  const h = harness(t); h.start();
  for (const delay of [400, 800, 1600]) {
    const count = h.state.recognitions.length; h.state.recognitions.at(-1).onerror({ error: 'network' }); h.advance(delay - 1); assert.equal(h.state.recognitions.length, count); h.advance(1); assert.equal(h.state.recognitions.length, count + 1);
  }
  h.state.recognitions.at(-1).onerror({ error: 'network' }); h.advance(20000); await settle();
  assert.equal(h.state.recognitions.length, 4); assert.equal(h.state.sent.length, 0); assert.equal(h.state.current.phase, 'paused'); assert.match(h.content.textContent, /could not reconnect/);
  h.button('Resume voice').click(); assert.equal(h.state.recognitions.length, 5); assert.equal(h.state.current.phase, 'listening');
});

test('a silent microphone startup eventually gives a recoverable state without duplicate recorders', t => {
  const h = harness(t); h.state.emitStart = false; h.start();
  for (const delay of [400, 800, 1600]) { const capture = h.state.recognitions.at(-1); h.advance(8000); assert.equal(capture.aborted, true); h.advance(delay); }
  h.advance(8000); assert.equal(h.state.current.phase, 'paused'); assert.match(h.content.textContent, /microphone did not start/); assert.equal(h.state.recognitions.length, 4);
});

test('playback which never starts pauses safely instead of reopening the microphone', async t => {
  const h = harness(t), capture = h.start(); h.result(capture, 'Wait for the answer.'); capture.onend(); await settle(); h.state.playbackStart = false;
  h.voice.completed('This playback never starts.'); const stale = h.state.utterances[0]; h.advance(12000);
  assert.equal(h.state.current.phase, 'paused'); assert.equal(h.state.current.speaking, false); assert.equal(h.state.recognitions.length, 1);
  stale.onstart(); stale.onend(); h.advance(20000); assert.equal(h.state.recognitions.length, 1); assert.match(h.content.textContent, /Audio could not play/);
});

test('closing or resetting voice cancels pending microphone retries', t => {
  const h = harness(t); h.start().onerror({ error: 'no-speech' }); h.button('End conversation').click(); h.advance(10000);
  assert.equal(h.state.recognitions.length, 1); assert.equal(h.state.current.listening, false); assert.equal(h.timers.size, 0);
  h.start().onend(); h.state.epoch++; h.voice.reset(); h.advance(10000); assert.equal(h.state.recognitions.length, 2); assert.equal(h.state.current.listening, false); assert.equal(h.timers.size, 0);
});

test('Safari speech is warmed only from an explicit start gesture, and native playback skips it', t => {
  const h = harness(t); h.start(); assert.equal(h.state.warmups, 1); assert.equal(h.state.utterances.length, 0);
  h.state.recognitions[0].onerror({ error: 'no-speech' }); h.advance(250); assert.equal(h.state.warmups, 1);
  h.voice.stop(); h.window.PureNativeLifecycle = {}; h.start(); assert.equal(h.state.warmups, 1);
});

test('an apparently started but stalled microphone rotates and cannot submit late results', async t => {
  const h = harness(t), capture = h.start(), lateResult = capture.onresult;
  h.advance(30000); assert.equal(capture.aborted, true); assert.equal(h.state.current.phase, 'connecting');
  h.advance(399); assert.equal(h.state.recognitions.length, 1); h.advance(1); assert.equal(h.state.recognitions.length, 2);
  lateResult({ resultIndex: 0, results: [{ 0: { transcript: 'Stale speech.' }, isFinal: true }] }); await settle(); assert.equal(h.state.sent.length, 0);
  const current = h.state.recognitions[1]; h.result(current, 'A long spoken turn', false); h.advance(20000); h.result(current, 'A long spoken turn is still active', false); h.advance(20000);
  assert.equal(h.state.recognitions.length, 2, 'incoming speech renews the inactivity watchdog');
});

test('Safari gesture priming unlocks a later reply before capture starts and is not repeated on every turn', async t => {
  const h = harness(t, { requireSpeechGesture: true });
  h.state.gesture = true; const capture = h.start(); h.state.gesture = false;
  assert.equal(h.state.warmVolume, 0); assert.equal(h.state.playbackUnlocked, true);
  assert.ok(h.state.mediaEvents.indexOf('warm') < h.state.mediaEvents.indexOf('listen'));
  assert.equal(h.state.current.phase, 'listening'); assert.equal(h.state.current.speaking, false);
  h.result(capture, 'Read this answer aloud.'); capture.onend(); await settle();
  h.voice.completed('The reply arrives after the original gesture expired.');
  assert.equal(h.state.utterances.length, 1); assert.equal(h.state.current.phase, 'speaking');
  h.state.utterances[0].onend(); h.advance(180); assert.equal(h.state.recognitions.length, 2);
  h.button('Mute microphone').click(); h.state.gesture = true; h.button('Resume voice').click(); h.state.gesture = false;
  assert.equal(h.state.warmups, 1, 'do not repeatedly disturb the audio session after it is unlocked');
  assert.deepEqual(h.state.sent, ['Read this answer aloud.']);
});

test('eventless recognition restarts are bounded and become recoverable without sending empty turns', async t => {
  const h = harness(t); h.start();
  for (const delay of [400, 800, 1600]) {
    const capture = h.state.recognitions.at(-1), count = h.state.recognitions.length;
    h.advance(29999); assert.equal(capture.aborted, undefined);
    h.advance(1); assert.equal(capture.aborted, true); h.advance(delay - 1); assert.equal(h.state.recognitions.length, count);
    h.advance(1); assert.equal(h.state.recognitions.length, count + 1);
  }
  h.advance(30000); await settle();
  assert.equal(h.state.current.phase, 'paused'); assert.match(h.content.textContent, /stopped responding/);
  assert.equal(h.state.recognitions.length, 4); assert.equal(h.state.sent.length, 0); assert.equal(h.timers.size, 0);
  h.button('Resume voice').click(); assert.equal(h.state.recognitions.length, 5); assert.equal(h.state.current.phase, 'listening');
});

test('active speech can last longer than the watchdog without being cut off', async t => {
  const h = harness(t), capture = h.start();
  h.advance(10000); capture.onspeechstart(); h.advance(180000);
  assert.equal(capture.aborted, undefined); assert.equal(h.state.recognitions.length, 1); assert.equal(h.state.current.phase, 'listening');
  capture.onspeechend(); h.advance(5000); h.result(capture, 'The complete long spoken request.'); capture.onend(); await settle();
  assert.deepEqual(h.state.sent, ['The complete long spoken request.']); assert.equal(h.state.current.phase, 'thinking');
});

test('normal silence events keep a healthy persistent session running beyond the failure retry limit', async t => {
  const h = harness(t); h.start();
  for (let index = 1; index <= 7; index++) {
    h.state.recognitions.at(-1).onerror({ error: 'no-speech' }); h.advance(Math.min(2000, index * 250));
  }
  await settle(); assert.equal(h.state.recognitions.length, 8); assert.equal(h.state.current.phase, 'listening'); assert.equal(h.state.sent.length, 0);
});

test('a complete final result is delivered once if the browser omits its end event', async t => {
  const h = harness(t), capture = h.start(); h.result(capture, 'A complete final request.'); const lateEnd = capture.onend;
  h.advance(30000); await settle(); lateEnd(); await settle();
  assert.equal(capture.aborted, true); assert.deepEqual(h.state.sent, ['A complete final request.']);
  assert.equal(h.state.current.phase, 'thinking'); assert.equal(h.state.recognitions.length, 1);
});

test('a stalled partial transcript is not sent as a complete voice request', async t => {
  const h = harness(t), capture = h.start();
  capture.onresult({ resultIndex: 0, results: [{ 0: { transcript: 'A confirmed phrase' }, isFinal: true }, { 0: { transcript: 'but unfinished instructions' }, isFinal: false }] });
  h.advance(30000); await settle(); assert.equal(capture.aborted, true); assert.equal(h.state.sent.length, 0); assert.equal(h.state.current.phase, 'connecting');
  h.advance(400); assert.equal(h.state.recognitions.length, 2);
});

test('closing an active voice session removes speech-event callbacks and its inactivity watchdog', t => {
  const h = harness(t), capture = h.start(), lateSpeechStart = capture.onspeechstart;
  h.button('End conversation').click(); lateSpeechStart(); h.advance(120000);
  assert.equal(h.timers.size, 0); assert.equal(h.state.recognitions.length, 1); assert.equal(h.state.sent.length, 0);
  assert.equal(capture.onspeechstart, null); assert.equal(capture.onspeechend, null); assert.equal(capture.onsoundstart, null); assert.equal(capture.onsoundend, null);
});
