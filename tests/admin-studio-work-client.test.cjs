'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');
const root = path.join(__dirname, '..'), clone = value => JSON.parse(JSON.stringify(value));
const sources = ['admin-auth.js', 'admin-experience.js', 'admin-studio-voice.js', 'admin-studio-runs.js', 'admin-studio-files.js', 'admin-studio-workspace.js', 'admin-studio.js'].map(name => fs.readFileSync(path.join(root, name), 'utf8'));
const html = fs.readFileSync(path.join(root, 'admin-studio.html'), 'utf8'), tick = () => new Promise(resolve => setImmediate(resolve));
const settle = async () => { for (let i = 0; i < 12; i++) await tick(); };
const id = n => '11111111-1111-4111-8111-' + String(n).padStart(12, '0');
const models = [{ id: 'test/free', name: 'Free model', free_eligible: true, cost_kind: 'free', pricing: { prompt: '0', completion: '0' }, context_length: 128000, supported_parameters: ['tools'] }, { id: 'test/paid', name: 'Paid model', free_eligible: false, cost_kind: 'paid', pricing: { prompt: '0.000001', completion: '0.000002' }, context_length: 128000, supported_parameters: ['tools'] }];
const { fixture } = require('./helpers/admin-studio-work-fixture.cjs');
async function harness(t, api = fixture(), speech = false) {
  const errors = [], virtualConsole = new VirtualConsole(); virtualConsole.on('jsdomError', error => { if (!/navigation/.test(error.message)) errors.push(error.message); });
  const dom = new JSDOM(html, { url: 'https://getpurelabs.com/admin-studio.html' + (api.initialHash || ''), runScripts: 'outside-only', virtualConsole }), { window } = dom;
  window.Headers = Headers; window.TextDecoder = TextDecoder; window.AbortController = AbortController; window.Blob = Blob; window.fetch = api.fetch; window.matchMedia = () => ({ matches: true, addEventListener() {} });
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; }; window.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new window.Event('close')); };
  window.HTMLElement.prototype.getClientRects = function () { return this.closest('[hidden]') ? [] : [{}]; };
  api.recognitions = []; api.spoken = []; api.speechCancelled = 0;
  api.previewUrls = []; api.revokedUrls = []; window.URL.createObjectURL = value => { api.previewUrls.push(value); return 'blob:fixture-image-' + api.previewUrls.length; }; window.URL.revokeObjectURL = value => api.revokedUrls.push(value);
  if (speech) { window.SpeechRecognition = class { constructor() { api.recognitions.push(this); } start() { this.started = true; } stop() { this.onend?.(); } abort() { this.aborted = true; } }; window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } }; window.speechSynthesis = { speak(value) { api.spoken.push(value.text); }, cancel() { api.speechCancelled++; } }; }
  Object.defineProperty(window.navigator, 'clipboard', { value: { async writeText() {} } });
  for (let i = 0; i < sources.length; i++) { window.eval(sources[i]); if (i === 0) await window.PureAdminAuth.ready(); if (i === 1) window.document.dispatchEvent(new window.Event('DOMContentLoaded')); }
  await settle(); const doc = window.document, $ = key => doc.getElementById('st-' + key);
  t.after(() => { window.dispatchEvent(new window.Event('pagehide')); window.close(); assert.deepEqual(errors, []); });
  const click = text => { const target = [...$('dialog-content').querySelectorAll('button')].find(item => item.textContent === text); assert.ok(target, text); target.click(); };
  return { api, window, doc, $, click, async send(text) { $('input').value = text; $('input').dispatchEvent(new window.Event('input')); $('composer').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await settle(); }, async panel(tab) { $('mobile-workspace').click(); await settle(); if (tab !== 'Projects') { click(tab); await settle(); } }, async upload(type = 'text/plain') { $('attach-open').click(); const input = $('dialog-content').querySelector('input[type=file]'), file = new window.File(['The supplier lead time is 12 days.'], 'quote.txt', { type }); Object.defineProperty(input, 'files', { value: [file], configurable: true }); input.dispatchEvent(new window.Event('change')); await settle(); return file; } };
}
const calls = (api, action) => api.calls.filter(call => call.action === action);
const submit = (h, form) => form.dispatchEvent(new h.window.Event('submit', { bubbles: true, cancelable: true }));

test('Auto Free sends without manual selection; Chat has no external tools and shows the actual route', async t => {
  const h = await harness(t); assert.equal(h.$('model-label').textContent, 'Auto · Free'); await h.send('Plan this task.');
  const body = calls(h.api, 'run_start')[0].body; assert.deepEqual(body.routing, { mode: 'auto_free' }); assert.equal(body.mode, 'chat'); assert.deepEqual(body.enabled_connection_ids, []);
  assert.match(h.$('messages').textContent, /A useful result/); await new Promise(resolve => setTimeout(resolve, 85)); assert.match(h.$('run').textContent, /Free model.*free.*Eligible for this task/); assert.equal(calls(h.api, 'chat').length, 0);
});
test('an explicit Work selection wins over a late saved Chat run response', async t => {
  const api = fixture(), h = await harness(t, api); await h.send('Saved Chat task.'); const threadId = api.runs[0].thread_id;
  h.$('new').click(); await settle(); api.holdRunsList = true; h.doc.querySelector('[data-thread-id="' + threadId + '"]').click(); await settle();
  assert.ok(api.releaseRunsList); h.doc.querySelector('[data-mode=work]').click(); assert.equal(h.doc.querySelector('[data-mode=work]').getAttribute('aria-pressed'), 'true');
  api.releaseRunsList(); await settle(); assert.equal(h.doc.querySelector('[data-mode=work]').getAttribute('aria-pressed'), 'true');
  await h.send('Run the requested Work task.'); assert.equal(calls(api, 'run_start').at(-1).body.mode, 'work');
});
for (const phase of ['preparing', 'active']) test('old saved activity cannot replace a newer Work run while it is ' + phase, async t => {
  const api = fixture(), fetch = api.fetch; let holdSettings = false, releaseSettings;
  api.fetch = async (input, options) => { const response = await fetch(input, options); if (holdSettings && new URL(input, 'https://getpurelabs.com').searchParams.get('studio') === 'settings') return new Promise(resolve => { releaseSettings = () => resolve(response); }); return response; };
  const h = await harness(t, api); await h.send('Earlier Chat task.'); const previous = api.runs[0];
  h.$('new').click(); await settle(); api.holdRunsList = true; h.doc.querySelector('[data-thread-id="' + previous.thread_id + '"]').click(); await settle(); assert.ok(api.releaseRunsList);
  h.doc.querySelector('[data-mode=work]').click(); api.mode = 'hold'; holdSettings = phase === 'preparing'; await h.send('Continue with a new live Work task.');
  if (phase === 'preparing') { assert.ok(releaseSettings); assert.equal(calls(api, 'run_start').length, 1); api.holdRunRead = true; }
  api.releaseRunsList(); await settle();
  if (phase === 'preparing') { assert.equal(api.releaseRunRead, undefined); releaseSettings(); await settle(); }
  const active = api.runs.at(-1), request = calls(api, 'run_start').at(-1); assert.notEqual(active.id, previous.id); assert.equal(active.mode, 'work');
  assert.equal(request.signal.aborted, false); assert.equal(h.$('stop').hidden, false); assert.equal(h.$('send').hidden, true); assert.equal(h.doc.querySelector('[data-mode=work]').getAttribute('aria-pressed'), 'true');
  api.delta(active, 'Fresh progress from the current Work task.'); await settle(); assert.match(h.$('messages').textContent, /Fresh progress from the current Work task/);
  h.$('stop').click(); await settle(); assert.equal(calls(api, 'run_cancel')[0].body.run_id, active.id); assert.equal(active.status, 'cancelled');
});
test('Work waits for fresh connection settings and an older initial load cannot overwrite them', async t => {
  const api = fixture(), fetch = api.fetch, pendingSettings = []; api.connections.push({ id: id(81), name: 'GitHub', state: 'connected', cost_kind: 'free' });
  api.fetch = async (input, options) => { const response = await fetch(input, options); if (new URL(input, 'https://getpurelabs.com').searchParams.get('studio') === 'settings') return new Promise(resolve => pendingSettings.push(() => resolve(response))); return response; };
  const h = await harness(t, api); assert.equal(pendingSettings.length, 1);
  api.settings = { value: { enabled_connection_ids: [id(81)] }, version: 1 }; h.doc.querySelector('[data-mode=work]').click(); await h.send('Verify the connected repository.');
  assert.equal(pendingSettings.length, 2); assert.equal(calls(api, 'run_start').length, 0); assert.equal(h.$('input').value, 'Verify the connected repository.');
  pendingSettings[1](); await settle(); assert.deepEqual(calls(api, 'run_start')[0].body.enabled_connection_ids, [id(81)]);
  pendingSettings[0](); await settle(); await h.panel('Connections'); assert.equal(h.$('dialog-content').querySelector('input[type=checkbox]').checked, true);
});
test('Work refreshes connections authorized in another tab and preserves free connected scope', async t => {
  const api = fixture(); api.connections = [{ id: id(81), name: 'GitHub', state: 'connected', cost_kind: 'free' }]; api.settings = { value: { enabled_connection_ids: [id(81)] }, version: 1 };
  const h = await harness(t, api);
  api.connections.push({ id: id(82), name: 'Vercel', state: 'connected', cost_kind: 'free' }, { id: id(83), name: 'Supabase', state: 'connected', cost_kind: 'free' }, { id: id(84), name: 'Paid service', state: 'connected', cost_kind: 'paid' }, { id: id(85), name: 'Unverified fees', state: 'connected', cost_kind: 'unknown' }, { id: id(86), name: 'Disconnected', state: 'error', cost_kind: 'free' });
  api.settings = { value: { enabled_connection_ids: [81, 82, 83, 84, 85, 86].map(id) }, version: 2 };
  h.doc.querySelector('[data-mode=work]').click(); await h.send('Check the three connected services.');
  const body = calls(api, 'run_start')[0].body; assert.equal(body.mode, 'work'); assert.deepEqual(body.routing, { mode: 'auto_free' }); assert.deepEqual(body.enabled_connection_ids, [81, 82, 83].map(id));
});
test('Work waits for queued Enable for Work preference saves before preparing its connections', async t => {
  const api = fixture(), fetch = api.fetch, releaseSaves = [];
  api.connections.push({ id: id(81), name: 'GitHub', state: 'connected', cost_kind: 'free' }, { id: id(82), name: 'Vercel', state: 'connected', cost_kind: 'free' }); api.settings = { value: { enabled_connection_ids: [] }, version: 1 };
  api.fetch = (input, options) => new URL(input, 'https://getpurelabs.com').searchParams.get('studio') === 'settings_save' ? new Promise(resolve => { releaseSaves.push(() => resolve(fetch(input, options))); }) : fetch(input, options);
  const h = await harness(t, api); await h.panel('Connections'); const use = h.$('dialog-content').querySelector('input[type=checkbox]'); use.checked = true; use.dispatchEvent(new h.window.Event('change')); await settle(); assert.equal(releaseSaves.length, 1);
  h.$('dialog-close').click(); h.doc.querySelector('[data-mode=work]').click(); await h.send('Use the account I just enabled.'); assert.equal(calls(api, 'run_start').length, 0);
  await h.panel('Connections'); const second = h.$('dialog-content').querySelectorAll('input[type=checkbox]')[1]; second.checked = true; second.dispatchEvent(new h.window.Event('change')); h.$('dialog-close').click();
  releaseSaves[0](); await settle(); assert.equal(releaseSaves.length, 2); assert.equal(calls(api, 'run_start').length, 0);
  releaseSaves[1](); await settle(); assert.deepEqual(calls(api, 'run_start')[0].body.enabled_connection_ids, [id(81), id(82)]);
});
test('a failed Work connection refresh preserves the draft and starts no partial task', async t => {
  const api = fixture(), fetch = api.fetch; let failConnections = false;
  api.connections.push({ id: id(81), name: 'GitHub', state: 'connected', cost_kind: 'free' }); api.settings = { value: { enabled_connection_ids: [id(81)] }, version: 1 };
  api.fetch = (input, options) => failConnections && new URL(input, 'https://getpurelabs.com').searchParams.get('studio') === 'connections' ? Promise.resolve(new Response(JSON.stringify({ error: 'Connections temporarily unavailable.' }), { status: 503 })) : fetch(input, options);
  const h = await harness(t, api); failConnections = true; h.doc.querySelector('[data-mode=work]').click(); await h.send('Keep this exact task draft.');
  assert.equal(calls(api, 'run_start').length, 0); assert.equal(calls(api, 'thread_save').length, 0); assert.equal(h.$('input').value, 'Keep this exact task draft.'); assert.match(h.$('notice').textContent, /Connections temporarily unavailable/);
  failConnections = false; await h.send(h.$('input').value); assert.deepEqual(calls(api, 'run_start')[0].body.enabled_connection_ids, [id(81)]);
});
test('a rejected connection preference save is visible and cannot silently start a task with old grants', async t => {
  const api = fixture(), fetch = api.fetch; api.connections.push({ id: id(81), name: 'GitHub', state: 'connected', cost_kind: 'free' }); api.settings = { value: { enabled_connection_ids: [] }, version: 1 };
  api.fetch = (input, options) => new URL(input, 'https://getpurelabs.com').searchParams.get('studio') === 'settings_save' ? Promise.resolve(new Response(JSON.stringify({ error: 'Preferences changed in another tab.' }), { status: 409 })) : fetch(input, options);
  const h = await harness(t, api); await h.panel('Connections'); const use = h.$('dialog-content').querySelector('input[type=checkbox]'); use.checked = true; use.dispatchEvent(new h.window.Event('change')); await settle();
  h.$('dialog-close').click(); h.doc.querySelector('[data-mode=work]').click(); await h.send('Use the newly enabled account.');
  assert.equal(calls(api, 'run_start').length, 0); assert.equal(h.$('input').value, 'Use the newly enabled account.'); assert.match(h.$('notice').textContent, /preferences could not be saved/);
  await h.panel('Connections'); assert.equal(h.$('dialog-content').querySelector('input[type=checkbox]').checked, false);
});
test('choosing a paid model selects it directly without a spending form', async t => {
  const h = await harness(t); h.$('model-open').click(); assert.equal(h.doc.querySelector('[data-model="test/paid"]'), null);
  const select = h.$('dialog-content').querySelector('select'); select.value = 'all'; select.dispatchEvent(new h.window.Event('change'));
  h.doc.querySelector('[data-model="test/paid"]').click(); await settle();
  assert.equal(h.$('dialog').open,false); assert.equal(h.$('dialog-content').querySelector('[name=budget_usd]'),null);
  await h.send('Use this paid model.');
  assert.deepEqual(calls(h.api, 'run_start')[0].body.routing, { mode: 'fixed_paid', model_id: 'test/paid', allow_paid: true });
});
test('a Venice catalogue without zero-price models exposes credit choices but preserves the free-only default and draft', async t => {
  const api = fixture(); api.models = [models[1]]; const h = await harness(t, api);
  assert.equal(h.$('model-label').textContent, 'Auto · Free');
  h.$('model-open').click(); assert.equal(h.$('dialog-content').querySelector('select').value, 'all');
  assert.ok(h.doc.querySelector('[data-model="test/paid"]')); assert.equal(h.doc.querySelector('[data-routing="auto_free"]').disabled, true);
  assert.match(h.$('dialog-content').textContent, /no verified zero-price models/); assert.match(h.$('dialog-content').textContent, /Included account credits/);
  h.$('dialog-close').click(); await h.send('Keep this draft until I approve a budget.');
  assert.equal(h.$('input').value, 'Keep this draft until I approve a budget.'); assert.equal(h.$('send').disabled, true);
  assert.equal(calls(api, 'run_start').length, 0); assert.equal(calls(api, 'thread_save').length, 0);
  assert.match(h.$('notice').textContent, /choose a credit-funded model/);
});
test('automatic Venice credits select immediately without a dollar limit or fixed model ID', async t => {
  const api = fixture(); api.models = [models[1]]; const h = await harness(t, api);
  h.$('model-open').click(); h.doc.querySelector('[data-routing="auto_paid"]').click(); await settle();
  assert.equal(h.$('dialog').open,false);
  assert.equal(h.$('model-label').textContent, 'Auto · Venice credits'); assert.equal(calls(api, 'thread_save')[0].body.model, '');
  h.$('summary-open').click(); assert.match(h.$('summary-content').textContent, /Venice credits · provider billing/); h.$('summary-close').click();
  await h.send('Use automatic Venice routing for this task.');
  const routing = calls(api, 'run_start')[0].body.routing;
  assert.deepEqual(routing, { mode: 'auto_paid', allow_paid: true }); assert.equal(Object.hasOwn(routing, 'model_id'), false);
  assert.equal(api.runs[0].selected_model, 'test/paid'); assert.match(h.$('messages').textContent, /A useful result/);
  h.$('new').click(); await settle(); assert.equal(h.$('model-label').textContent, 'Auto · Free', 'new conversations require a fresh credit choice');
});
test('OpenAI automatic routing is a single click with no budget input even when Venice is unavailable', async t => {
  const api=fixture(), fetch=api.fetch;
  api.models=[{...models[1],id:'openai/gpt-6-luna',name:'GPT-6 Luna',provider:'OpenAI'}];
  api.fetch=async(input,options)=> {
    if(new URL(input,'https://getpurelabs.com').searchParams.get('studio')==='status')
      return new Response(JSON.stringify({configured:true,connected:true,providers:[{id:'venice',name:'Venice AI',configured:true,connected:false,error:{message:'Inference denied'}},{id:'openai',name:'OpenAI',configured:true,connected:true}],capabilities:{agent:{state:'ready'}}}),{headers:{'content-type':'application/json'}});
    return fetch(input,options);
  };
  const h=await harness(t,api);
  h.$('model-open').click(); assert.equal(h.doc.querySelector('[data-routing="auto_paid"]').disabled,true);
  h.doc.querySelector('[data-routing="auto_openai"]').click(); await settle();
  assert.equal(h.$('dialog').open,false); assert.equal(h.$('model-label').textContent,'Auto · OpenAI credits');
  await h.send('Hello.');
  assert.deepEqual(calls(api,'run_start')[0].body.routing,{mode:'auto_paid',provider_scope:'openai',allow_paid:true});
});
test('a late Venice catalogue updates an open picker without approving credit use', async t => {
  const api = fixture(), fetch = api.fetch; api.models = [models[1]]; let release;
  api.fetch = async (input, options) => {
    const response = await fetch(input, options);
    return new URL(input, 'https://getpurelabs.com').searchParams.get('studio') === 'models' ? new Promise(resolve => { release = () => resolve(response); }) : response;
  };
  const h = await harness(t, api); h.$('model-open').click(); assert.match(h.$('dialog-content').textContent, /catalogue is loading/);
  release(); await settle(); assert.equal(h.$('dialog-content').querySelector('select').value, 'all'); assert.ok(h.doc.querySelector('[data-model="test/paid"]'));
  assert.match(h.$('dialog-content').textContent, /no verified zero-price models/); assert.equal(h.$('model-label').textContent, 'Auto · Free');
  assert.equal(calls(api, 'run_start').length, 0); assert.equal(calls(api, 'thread_save').length, 0);
});
test('voice cannot start credit-funded inference until a paid route is selected', async t => {
  const api = fixture(); api.models = [models[1]]; const h = await harness(t, api, true);
  h.$('voice-conversation').click(); h.click('Start conversation'); await settle();
  assert.match(h.$('dialog-content').textContent, /Choose a credit-funded model before starting voice/);
  assert.equal(api.recognitions.length, 0); assert.equal(calls(api, 'run_start').length, 0); assert.equal(calls(api, 'thread_save').length, 0);
});
test('project and scoped memory forms persist records and supply the project identity to Work', async t => {
  const h = await harness(t); await h.panel('Projects'); h.click('New project'); let form = h.$('dialog-content').querySelector('form'); form.elements.name.value = 'Supplier launch'; form.elements.instructions.value = 'Compare quality and lead times.'; submit(h, form); await settle();
  assert.equal(h.api.projects[0].name, 'Supplier launch'); assert.equal(h.$('project-select').value, h.api.projects[0].id);
  h.click('Memory'); await settle(); h.click('New memory'); form = h.$('dialog-content').querySelector('form'); form.elements.title.value = 'Delivery target'; form.elements.content.value = 'Ship within two weeks.'; submit(h, form); await settle(); assert.equal(h.api.memories[0].project_id, h.api.projects[0].id);
  h.$('dialog-close').click(); h.doc.querySelector('[data-mode=work]').click(); await h.send('Build the plan.'); const body = calls(h.api, 'run_start')[0].body; assert.equal(body.project_id, h.api.projects[0].id); assert.equal(body.project_version, 1); assert.equal(body.mode, 'work'); await new Promise(resolve => setTimeout(resolve, 85)); assert.match(h.$('run').textContent, /read_file.*completed/);
  await h.panel('Projects'); h.click('Archive'); [...h.$('dialog-content').querySelectorAll('.st-notice button')].find(item => item.textContent === 'Archive').click(); await settle(); h.$('dialog-close').click(); await h.send('Continue this work.'); assert.equal(calls(h.api, 'run_start').length, 1); assert.match(h.$('notice').textContent, /project is archived/); assert.equal(h.$('project-select').value, '');
});
test('uploads transfer raw bytes without session credentials and ready file IDs reach the run', async t => {
  const h = await harness(t), file = await h.upload(); assert.equal(h.api.uploads.length, 1); const upload = h.api.uploads[0]; assert.equal(upload.method, 'PUT'); assert.equal(upload.body, file); assert.equal(upload.credentials, 'omit'); assert.deepEqual(Object.keys(upload.headers), ['Content-Type']);
  assert.match(h.$('attachments').textContent, /quote.txt.*Ready/); h.$('dialog-close').click(); await h.send('Summarize this quote.'); assert.deepEqual(calls(h.api, 'run_start')[0].body.message.attachment_ids, [h.api.files[0].id]);
});
test('an attachment-only send supplies a readable review request accepted by the agent contract', async t => {
  const h = await harness(t); await h.upload(); h.$('dialog-close').click(); await h.send('');
  assert.equal(calls(h.api, 'run_start')[0].body.message.text, 'Please review the attached file.');
  assert.equal(calls(h.api, 'run_start')[0].body.message.attachment_ids.length, 1);
});
test('saved files can be reused in another conversation without uploading them again', async t => {
  const h = await harness(t); await h.upload(); const file = h.api.files[0]; h.$('dialog-close').click(); h.$('new').click(); await settle(); h.$('attach-open').click(); await settle();
  const scope = h.$('dialog-content').querySelector('[name=file_scope]'); scope.value = 'workspace'; scope.dispatchEvent(new h.window.Event('change')); await settle(); h.click('Attach'); h.$('dialog-close').click(); await h.send('Review the saved file.');
  assert.deepEqual(calls(h.api, 'run_start')[0].body.message.attachment_ids, [file.id]); assert.equal(h.api.uploads.length, 1);
});
test('unsupported files are stored honestly and cannot silently become readable attachments', async t => {
  const h = await harness(t); await h.upload('application/unknown'); assert.match(h.$('attachments').textContent, /cannot be read/); h.$('dialog-close').click(); await h.send('Read this file.'); assert.equal(calls(h.api, 'run_start').length, 0); assert.equal(h.$('send').disabled, true);
});
test('artifact ID events resolve saved metadata and image previews use a private credential-free fetch', async t => {
  const api = fixture(); api.mode = 'hold'; const h = await harness(t, api); await h.send('Make a figure.'); const run = api.runs[0];
  api.artifact(run, { id: id(93), name: 'figure.png', mime: 'image/png', size: 4, status: 'ready', kind: 'artifact', version: 1, thread_id: run.thread_id, extraction: { status: 'unsupported' } }); await settle();
  assert.match(h.$('artifacts').textContent, /figure.png/); h.$('artifacts').querySelector('button').click(); await settle();
  const image = h.$('dialog-content').querySelector('img'); assert.ok(image); assert.equal(image.getAttribute('src'), 'blob:fixture-image-1'); assert.equal(api.downloads[0].credentials, 'omit'); assert.equal(api.downloads[0].referrerPolicy, 'no-referrer');
  h.$('dialog-close').click(); assert.deepEqual(api.revokedUrls, ['blob:fixture-image-1']);
  api.downloadMime = 'text/html'; h.$('artifacts').querySelector('button').click(); await settle(); assert.equal(h.$('dialog-content').querySelector('img'), null); assert.match(h.$('dialog-content').textContent, /cannot be safely previewed/);
});
test('interactive HTML previews remain in an opaque sandbox with a restrictive injected policy and byte cap', async t => {
  const api = fixture(); api.mode = 'hold'; api.downloadMime = 'text/html'; api.downloadBody = '<h1>Interactive report</h1><button onclick="this.textContent=\'Changed\'">Try</button><script>window.previewOnly=true</script>';
  const h = await harness(t, api); await h.send('Create a report.'); const run = api.runs[0]; api.artifact(run, { id: id(94), name: 'report.html', mime: 'text/html', size: api.downloadBody.length, status: 'ready', kind: 'artifact', version: 1, thread_id: run.thread_id, extraction: { status: 'ready' } }); await settle();
  h.$('artifacts').querySelector('button').click(); await settle(); const frame = h.$('dialog-content').querySelector('iframe'); assert.ok(frame); assert.equal(frame.getAttribute('sandbox'), 'allow-scripts'); assert.equal(frame.getAttribute('referrerpolicy'), 'no-referrer');
  assert.match(frame.srcdoc, /Content-Security-Policy/); assert.match(frame.srcdoc, /default-src 'none'/); assert.match(frame.srcdoc, /connect-src 'none'/); assert.match(frame.srcdoc, /form-action 'none'/); assert.match(frame.srcdoc, /script-src 'unsafe-inline'/); assert.equal(h.window.previewOnly, undefined); assert.equal(h.$('dialog-content').querySelector('script'), null); assert.equal(api.downloads[0].credentials, 'omit');
  h.$('dialog-close').click(); assert.equal(frame.isConnected, false); api.downloadBody = 'x'.repeat(1024 * 1024 + 1); h.$('artifacts').querySelector('button').click(); await settle(); assert.equal(h.$('dialog-content').querySelector('iframe'), null); assert.match(h.$('dialog-content').textContent, /preview size limit/); assert.equal(api.downloads.at(-1).signal.aborted, true);
});
test('logout aborts an upload and late completion cannot restore private file chips', async t => {
  const api = fixture(); api.holdUpload = true; const h = await harness(t, api); await h.upload(); assert.ok(api.releaseUpload); await h.window.PureAdminAuth.logout(); api.releaseUpload(); await settle(); assert.equal(api.uploads[0].signal.aborted, true); assert.equal(h.$('attachments').textContent, ''); assert.equal(calls(api, 'upload_complete').length, 0);
});
test('browser speech capture is editable before sending and readback stops on logout', async t => {
  const h = await harness(t, fixture(), true); h.$('voice-open').click(); h.click('Start listening'); const recognition = h.api.recognitions[0]; assert.equal(recognition.started, true); const result = [{ transcript: 'Compare the supplier quotes.' }]; result.isFinal = true; recognition.onresult({ resultIndex: 0, results: [result] }); h.click('Use transcript'); assert.equal(h.$('input').value, 'Compare the supplier quotes.'); assert.equal(calls(h.api, 'run_start').length, 0); assert.equal(recognition.aborted, true);
  h.$('voice-open').click(); const readback = h.$('dialog-content').querySelector('input[type=checkbox]'); readback.checked = true; readback.dispatchEvent(new h.window.Event('change')); h.$('dialog-close').click(); await h.send('Speak this answer.'); assert.equal(h.api.spoken.length, 1); await h.window.PureAdminAuth.logout(); assert.ok(h.api.speechCancelled > 0);
});
test('MCP setup probes real endpoints, hides tokens, and pairing never invents an online device', async t => {
  const h = await harness(t); await h.panel('Connections'); h.click('Add MCP connection'); let form = h.$('dialog-content').querySelector('form'); form.elements.name.value = 'Research'; form.elements.endpoint.value = 'https://tools.example.test/mcp'; form.elements.auth_type.value = 'bearer'; form.elements.auth_type.dispatchEvent(new h.window.Event('change')); form.elements.bearer_token.value = 'fixture-secret-token'; form.elements.cost_kind.value = 'free'; submit(h, form); assert.equal(form.elements.bearer_token.value, ''); await settle(); assert.equal(calls(h.api, 'connection_save')[0].body.bearer_token, 'fixture-secret-token'); assert.doesNotMatch(h.$('dialog-content').textContent, /fixture-secret-token/);
  h.click('Computer'); await settle(); assert.match(h.$('dialog-content').textContent, /No paired computer/); assert.equal(h.$('dialog-content').querySelector('a').getAttribute('href'), 'https://getpurelabs.com/downloads/pure-studio-companion.zip'); form = h.$('dialog-content').querySelector('form'); submit(h, form); await settle(); assert.match(h.$('dialog-content').textContent, /FIXTURE-CODE/); assert.equal(h.api.devices.length, 0); assert.equal(calls(h.api, 'device_pair_start')[0].body.allow_shell, false);
});
test('OAuth return opens the real connection panel and unverified service costs stay disabled', async t => {
  const api = fixture(); api.initialHash = '#connections'; api.connections.push({ id: id(89), version: 1, name: 'Account service', endpoint: 'https://tools.example.test/mcp', auth_type: 'oauth', state: 'needs_authorization', cost_kind: 'unknown' });
  const h = await harness(t, api); assert.equal(h.$('dialog').open, true); assert.equal(h.window.location.hash, ''); h.click('Authorize'); await settle();
  assert.equal(h.$('dialog-content').querySelector('a').href, 'https://accounts.example.test/authorize'); assert.equal(calls(api, 'connection_authorize')[0].body.id, id(89));
  api.connections[0].state = 'connected'; h.click('Connections'); await settle(); assert.equal(h.$('dialog-content').querySelector('input[type=checkbox]').disabled, true); assert.match(h.$('dialog-content').textContent, /Tool execution is paused/);
});
test('Stop calls durable cancellation while leaving the page only detaches the stream', async t => {
  const api = fixture(); api.mode = 'hold'; const h = await harness(t, api); await h.send('Do some work.'); const run = api.runs[0]; api.delta(run, 'Partial work.'); await settle(); h.$('stop').click(); await settle(); assert.equal(calls(api, 'run_cancel').length, 1); assert.equal(run.status, 'cancelled'); assert.match(h.$('messages').textContent, /Partial work/);
  await h.send('Another task.'); const second = api.runs.at(-1); h.window.dispatchEvent(new h.window.Event('pagehide')); await settle(); assert.equal(calls(api, 'run_cancel').length, 1); assert.equal(second.status, 'running');
});
test('Stop finishes a saved waiting run even when cancellation initially only sets a durable flag', async t => {
  const api = fixture(); api.mode = 'hold'; api.deferCancel = true; const h = await harness(t, api); await h.send('Wait for a device.'); const run = api.runs[0]; api.wait(run, { step_key: 'tool:0:0', name: 'read_file', args: {} }); await settle();
  h.$('stop').click(); await settle(); assert.equal(calls(api, 'run_cancel').length, 1); assert.equal(calls(api, 'run_continue').length, 1); assert.equal(run.status, 'cancelled'); assert.equal(h.$('stop').hidden, true);
});
test('quota waits show the local retry time through live updates and saved replay without automatic retries', async t => {
  const previousTimezone = process.env.TZ; process.env.TZ = 'America/Toronto';
  t.after(() => { if (previousTimezone === undefined) delete process.env.TZ; else process.env.TZ = previousTimezone; });
  const api = fixture(); api.mode = 'hold'; api.pageSize = 2; const h = await harness(t, api); await h.send('Review this file.'); const run = api.runs[0];
  const waiting = { run_id: run.id, seq: ++run.last_seq, type: 'waiting', payload: { reason: 'FREE_DAILY_LIMIT', message: 'The free daily allowance is exhausted.', retryable: true, retry_at: '2026-11-30T00:00:00.000Z', limit_source: 'openrouter_free_tier_daily' } };
  run.status = 'waiting'; run.events.push(waiting); run.emit(waiting); run.controller.close(); run.emit = null; run.controller = null;
  await settle(); await new Promise(resolve => setTimeout(resolve, 85));
  assert.match(h.$('run').textContent, /free daily allowance is exhausted/); assert.match(h.$('run').textContent, /Retry after Nov 29, 2026, 7:00 PM EST/);
  assert.equal(calls(api, 'run_continue').length, 0);
  h.$('new').click(); await settle(); h.doc.querySelector('[data-thread-id="' + run.thread_id + '"]').click(); await settle(); await new Promise(resolve => setTimeout(resolve, 85));
  assert.equal((h.$('run').textContent.match(/Retry after/g) || []).length, 1); assert.match(h.$('run').textContent, /Nov 29, 2026, 7:00 PM EST/);
  assert.equal(calls(api, 'run_continue').length, 0);
  [...h.$('run').querySelectorAll('button')].find(item => item.textContent === 'Continue').click(); await settle(); await new Promise(resolve => setTimeout(resolve, 85));
  assert.equal(calls(api, 'run_continue').length, 1); assert.equal(run.status, 'completed'); assert.doesNotMatch(h.$('run').textContent, /Retry after|free daily allowance is exhausted/);
});
test('an invalid retry timestamp is never rendered as a date or restored as executable markup', async t => {
  const api = fixture(); api.mode = 'hold'; const h = await harness(t, api); await h.send('Wait for free capacity.'); const run = api.runs[0];
  const waiting = { run_id: run.id, seq: ++run.last_seq, type: 'waiting', payload: { reason: 'PROVIDER_RATE_LIMITED', message: 'Wait before continuing.', retryable: true, retry_at: '<img src=x onerror=alert(1)>' } };
  run.status = 'waiting'; run.events.push(waiting); run.emit(waiting); run.controller.close(); run.emit = null; run.controller = null;
  await settle(); await new Promise(resolve => setTimeout(resolve, 85));
  assert.match(h.$('run').textContent, /Wait before continuing/); assert.doesNotMatch(h.$('run').textContent, /Retry after|Invalid Date|onerror/); assert.equal(h.$('run').querySelector('img'), null);
  assert.equal(calls(api, 'run_continue').length, 0);
});
test('legacy route labels reflect the saved routing policy during live updates and after hydration', async t => {
  const h = await harness(t), runId = id(91), threadId = id(92);
  for (const mode of ['auto_free', 'fixed_free', 'fixed_paid']) {
    const routing = mode === 'auto_free' ? { mode } : { mode, model_id: mode === 'fixed_free' ? 'test/free' : 'test/paid' };
    const model = routing.model_id || 'openrouter/free', cost = mode === 'fixed_paid' ? 'paid' : 'free';
    const route = { run_id: runId, seq: 2, type: 'route_selected', payload: { model_id: model, reason: 'Selected by you.', cost_kind: cost } };
    const expected = mode === 'auto_free' ? 'Selected automatically from verified free models for the task.' : 'Selected by you.';
    const runs = h.window.PureStudioModules.runs({ allowed: () => true, api: async action => {
      if (action === 'run_start') {
        const events = [{ run_id: runId, seq: 1, type: 'run_started', payload: { run: { id: runId, thread_id: threadId, routing } } }, route,
          { run_id: runId, seq: 3, type: 'waiting', payload: { reason: 'PROVIDER_RATE_LIMITED', retryable: true } }];
        return new Response(events.map(event => 'data: ' + JSON.stringify(event) + '\n\n').join(''), { headers: { 'Content-Type': 'text/event-stream' } });
      }
      // Older event history may lack the original routing policy until the saved run is accepted.
      return { run: { id: runId, thread_id: threadId, status: 'completed', last_seq: 2, routing }, events: [route] };
    } });
    await runs.start({ thread_id: threadId, routing }); assert.equal(runs.snapshot().route.reason, expected);
    assert.equal(runs.snapshot().route.model, model); assert.equal(runs.snapshot().route.cost_kind, cost);
    await runs.load(runId); assert.equal(runs.snapshot().route.reason, expected);
    assert.deepEqual(clone(runs.snapshot().routing), routing); runs.reset();
  }
});
test('missing model setup leaves projects/files/connections available while generation stays disabled', async t => {
  const api = fixture(); api.configured = false; const h = await harness(t, api); assert.equal(h.$('model-label').textContent, 'Auto · Free'); assert.equal(h.$('attach-open').hidden, false); assert.equal(h.$('mobile-workspace').hidden, false); await h.send('Draft for later.'); assert.equal(calls(api, 'run_start').length, 0); await h.panel('Connections'); assert.match(h.$('dialog-content').textContent, /Add MCP connection/);
});
test('an unconfigured timestamped empty catalogue shows connection guidance and cannot approve credits or lose the draft', async t => {
  const api = fixture(), fetch = api.fetch; api.configured = false; api.models = [];
  api.fetch = async (input, options) => {
    const response = await fetch(input, options);
    return new URL(input, 'https://getpurelabs.com').searchParams.get('studio') === 'models' ? new Response(JSON.stringify({ models: [], configured: false, updated_at: '2026-11-29T12:00:00Z' }), { headers: { 'content-type': 'application/json' } }) : response;
  };
  const h = await harness(t, api); await h.send('Keep this draft while I connect Venice.'); h.$('model-open').click();
  assert.match(h.$('dialog-content').textContent, /Connect Venice AI to load available models/);
  assert.doesNotMatch(h.$('dialog-content').textContent, /no verified zero-price|approve|credit-funded route/i);
  const credits = h.$('dialog-content').querySelector('[data-routing="auto_paid"]'); assert.equal(credits.disabled, true); credits.click();
  assert.equal(h.$('dialog-content').querySelector('form'), null); assert.equal(h.$('model-label').textContent, 'Auto · Free');
  h.$('dialog-close').click(); assert.equal(h.$('input').value, 'Keep this draft while I connect Venice.'); assert.equal(h.$('send').disabled, true);
  assert.equal(calls(api, 'run_start').length, 0); assert.equal(calls(api, 'thread_save').length, 0);
});

test('a tool action presents its exact arguments and only the chosen decision resumes the run', async t => {
  const api = fixture(); api.mode = 'hold'; const h = await harness(t, api); h.doc.querySelector('[data-mode=work]').click(); await h.send('Prepare the file.');
  api.wait(api.runs[0], { step_key: 'tool:0:0', name: 'write_file', args: { path: 'plan.md', content: '<script>untrusted text</script>' } }); await settle(); await new Promise(resolve => setTimeout(resolve, 85));
  assert.match(h.$('run').textContent, /plan.md/); assert.equal(h.$('run').querySelector('script'), null); assert.equal(calls(api, 'run_approve').length, 0);
  [...h.$('run').querySelectorAll('button')].find(item => item.textContent === 'Skip action').click(); await settle();
  assert.equal(calls(api, 'run_approve')[0].body.step_key, 'tool:0:0'); assert.equal(calls(api, 'run_approve')[0].body.decision, 'deny'); assert.equal(calls(api, 'run_continue').length, 1); assert.match(h.$('messages').textContent, /reviewed work is complete/);
});

test('saved event replay deduplicates sequence numbers and does not speak old replies again', async t => {
  const h = await harness(t, fixture(), true); await h.send('Save a response.'); const run = h.api.runs[0]; run.events.splice(3, 0, clone(run.events[2]));
  h.$('new').click(); await settle(); h.doc.querySelector('[data-thread-id="' + run.thread_id + '"]').click(); await settle(); await new Promise(resolve => setTimeout(resolve, 85));
  assert.equal(h.$('messages').querySelectorAll('.is-assistant').length, 1); assert.equal(h.api.spoken.length, 0); assert.equal(calls(h.api, 'run_start').length, 1);
});

test('paginated saved runs restore every step without appending old deltas to the current snapshot', async t => {
  const api = fixture(); api.mode = 'hold'; api.pageSize = 2; const h = await harness(t, api);
  await h.send('Keep working.'); const run = api.runs[0]; api.delta(run, 'First '); api.delta(run, 'second '); api.delta(run, 'third.'); await settle();
  api.threads[0].messages.push({ role: 'assistant', content: 'I will check the source.', status: 'completed', request_id: run.request_id });
  h.$('new').click(); await settle(); h.doc.querySelector('[data-thread-id="' + run.thread_id + '"]').click(); await settle();
  const messages = h.$('messages').querySelectorAll('.is-assistant .st-message-content'); assert.equal(messages[0].textContent, 'I will check the source.'); assert.equal(messages[1].textContent, 'First second third.'); assert.ok(calls(api, 'run_events').length >= 2);
  assert.equal(messages.length, 2); assert.equal(calls(api, 'run_start').length, 1);
});

test('late saved-run responses cannot restore an owner’s work after logout', async t => {
  const api = fixture(); const h = await harness(t, api); await h.send('Private work.'); const run = api.runs[0]; h.$('new').click(); await settle();
  api.holdRunRead = true; h.doc.querySelector('[data-thread-id="' + run.thread_id + '"]').click(); await settle(); assert.ok(api.releaseRunRead);
  await h.window.PureAdminAuth.logout(); api.releaseRunRead(); await settle();
  assert.equal(h.$('messages').textContent, ''); assert.equal(h.$('run').textContent, ''); assert.equal(h.$('app').hidden, true);
});
test('a saved active run blocks duplicate sends while its activity list is still loading', async t => {
  const api = fixture(); api.mode = 'hold'; const h = await harness(t, api); await h.send('Start the work.'); const run = api.runs[0]; h.$('new').click(); await settle();
  api.holdRunsList = true; h.doc.querySelector('[data-thread-id="' + run.thread_id + '"]').click(); await settle(); assert.ok(api.releaseRunsList);
  await h.send('Do not duplicate this work.'); assert.equal(calls(api, 'run_start').length, 1); assert.equal(h.$('input').value, 'Do not duplicate this work.'); assert.equal(h.$('send').disabled, true);
  api.releaseRunsList(); await settle(); assert.match(h.$('thread-list').textContent, /Active task/);
});

test('scheduled tasks are free-only, scoped, editable, and honest about background readiness', async t => {
  const api = fixture(); api.projects.push({ id: id(80), name: 'Operations', version: 2 }); api.connections.push({ id: id(81), name: 'Free research', state: 'connected', cost_kind: 'free' }, { id: id(82), name: 'Paid tools', state: 'connected', cost_kind: 'paid' });
  api.settings = { value: { default_project_id: id(80), enabled_connection_ids: [id(81), id(82)] }, version: 1 };
  const h = await harness(t, api); await h.panel('Tasks'); assert.match(h.$('dialog-content').textContent, /Background execution needs setup/); h.click('New task');
  let form = h.$('dialog-content').querySelector('form'); form.elements.name.value = 'Supplier review'; form.elements.prompt.value = 'Review changes and prepare a summary.'; form.elements.next_run_at.value = new Date(Date.now() + 86400000).toISOString().slice(0, 16);
  form.elements.repeat.value = 'interval'; form.elements.repeat.dispatchEvent(new h.window.Event('change')); form.elements.interval_hours.value = '6'; assert.equal(form.elements.project_id.value, id(80)); submit(h, form); await settle();
  const body = calls(api, 'schedule_save')[0].body; assert.equal(body.interval_minutes, 360); assert.equal(body.project_id, id(80)); assert.deepEqual(body.enabled_connection_ids, [id(81)]); assert.equal(body.enabled, true); assert.equal(Object.hasOwn(body, 'routing'), false); assert.equal(Object.hasOwn(body, 'allow_paid'), false);
  assert.match(h.$('dialog-content').textContent, /Every 6 hours/); h.click('Edit'); form = h.$('dialog-content').querySelector('form'); form.elements.name.value = 'Updated review'; submit(h, form); await settle(); assert.equal(calls(api, 'schedule_save')[1].body.version, 1); assert.equal(api.schedules[0].name, 'Updated review');
  api.backgroundReady = true; h.click('Refresh tasks'); await settle(); assert.match(h.$('dialog-content').textContent, /Enabled tasks can run while Studio is closed/);
  h.click('Delete'); const confirm = [...h.$('dialog-content').querySelectorAll('.st-notice button')].find(item => item.textContent === 'Delete'); confirm.click(); await settle(); assert.equal(api.schedules.length, 0);
});
