(() => {
  'use strict';
  const auth = window.PureAdminAuth, $ = id => document.getElementById('st-' + id);
  if (!auth || !$('app')) return;
  const endpoint = '/api/customer-config?studio=';
  const focuses = { general: 'General', suppliers: 'Suppliers', logistics: 'Logistics', fulfillment: 'Fulfillment', strategy: 'Strategy' };
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const blank = () => ({ id: null, version: null, title: 'New conversation', focus: 'general', model: '', context: '', messages: [], active_request: null });
  const state = { mode: 'chat', modeRevision: 0, runRevision: 0, routing: { mode: 'auto_free' }, projectId: null, epoch: 0, selection: 0, identity: '', thread: blank(), threads: [], models: [], status: null, modelError: '', busy: false, loading: false, streaming: null, search: '', modal: 0, limits: { title: 120, context: 12000, message: 16000, assistant: 64000 } };
  const controllers = new Set(), drafts = new Map();
  let dialogTrigger = null, modelsUpdated = '', modelsConfigured = null, historyLoaded = false, modelDialogRefresh = null, dialogCleanup = null;
  let voice = null, runs = null, files = null, workspace = null;
  const enhanced = () => ['ready', 'needs_connection', 'error'].includes(state.status?.capabilities?.agent?.state);
  const node = (tag, cls, text) => { const value = document.createElement(tag); if (cls) value.className = cls; if (text !== undefined) value.textContent = text; return value; };
  const button = (text, cls, action) => { const value = node('button', cls || 'st-button', text); value.type = 'button'; if (action) value.addEventListener('click', action); return value; };
  const allowed = () => auth.authenticated && auth.role === 'ADMIN' && !auth.impersonating && auth.canAccess('studio');
  const alive = (epoch, selection) => epoch === state.epoch && allowed() && state.identity === auth.username && (selection === undefined || selection === state.selection);
  const readyToSend = () => state.status?.configured === true && state.status?.connected === true;
  const modelConnectionReady = () => readyToSend() && modelsConfigured !== false;
  const dualProvider = () => Array.isArray(state.status?.providers) && state.status.providers.some(p => p.id === 'openai');
  const providerReady = id => !dualProvider() ? readyToSend() : state.status.providers.some(p=>p.id===id&&p.connected);
  const providerName = id => id === 'openai' ? 'OpenAI' : id === 'both' ? 'OpenAI + Venice' : 'Venice';
  const creditLabel = () => state.routing.mode==='fixed_paid' ? (state.routing.model_id?.startsWith('openai/')?'OpenAI credits':'Venice credits') : dualProvider() ? providerName(state.routing.provider_scope || 'venice')+' credits' : 'Venice credits';
  const locked = () => Boolean(state.busy || state.loading || state.streaming || state.thread.active_request || state.thread.active_run_id || runs?.active());
  const currentDraftKey = () => state.thread.id || 'new';
  const modelName = id => state.models.find(model => model.id === id)?.name || id || 'Choose a model';

  const panelMedia = window.matchMedia?.('(max-width: 1000px)');
  // Mobile keyboards resize the visual viewport even when the layout viewport
  // remains unchanged. Keep the composer inside that usable height.
  function fitVisualViewport() {
    const viewport = window.visualViewport;
    if (!viewport || (Number.isFinite(viewport.scale) && Math.abs(viewport.scale - 1) > 0.05)) return;
    if (Number.isFinite(viewport.height) && viewport.height > 0) document.documentElement.style.setProperty('--st-viewport-height', Math.max(160, Math.round(viewport.height)) + 'px');
  }
  window.visualViewport?.addEventListener('resize', fitVisualViewport);
  window.addEventListener('resize', fitVisualViewport);
  fitVisualViewport();
  const panelKey = 'pure-studio-panels';
  let panelPrefs = {}, historyVisible = !panelMedia?.matches, summaryVisible = false, summaryFingerprint = '';
  try { const value = JSON.parse(localStorage.getItem(panelKey) || '{}'); if (value && typeof value === 'object') panelPrefs = value; } catch {}
  if (!panelMedia?.matches) { historyVisible = panelPrefs.history !== false; summaryVisible = panelPrefs.summary === true; }
  const panelMobile = () => Boolean(panelMedia?.matches);
  function savePanels() { if (!panelMobile()) { panelPrefs = { history: historyVisible, summary: summaryVisible }; try { localStorage.setItem(panelKey, JSON.stringify(panelPrefs)); } catch {} } }
  function closeAddMenu(restore = false) { $('add-menu').hidden = true; $('add-open').setAttribute('aria-expanded', 'false'); if (restore) $('add-open').focus(); }
  function applyPanels() {
    const mobile = panelMobile(), overlay = mobile && (historyVisible || summaryVisible);
    $('history').hidden = !historyVisible; $('history').inert = !historyVisible;
    $('summary').hidden = !summaryVisible; $('summary').inert = !summaryVisible;
    $('app').classList.toggle('st-history-hidden', !historyVisible); $('app').classList.toggle('st-summary-visible', summaryVisible);
    $('app').classList.toggle('st-panel-open', overlay);
    $('history-open').setAttribute('aria-expanded', String(historyVisible));
    $('history-open').setAttribute('aria-label', (historyVisible ? 'Close' : 'Open') + ' conversations sidebar');
    $('summary-open').setAttribute('aria-expanded', String(summaryVisible));
    $('panel-backdrop').hidden = !overlay;
    $('conversation').inert = overlay; $('app').querySelector('.st-app-header').inert = overlay;
    for (const id of ['history', 'summary']) { if (mobile && !$(id).hidden) { $(id).setAttribute('role', 'dialog'); $(id).setAttribute('aria-modal', 'true'); } else { $(id).removeAttribute('role'); $(id).removeAttribute('aria-modal'); } }
    if (summaryVisible) renderSummary();
  }
  function setPanel(which, open, focus = true, persist = true) {
    closeAddMenu();
    if (open && $('app').classList.contains('ap-navigation-open')) $('app').querySelector('.ap-nav-backdrop')?.click();
    if (which === 'history') { historyVisible = open; if (open && panelMobile()) summaryVisible = false; }
    else { summaryVisible = open; if (open && panelMobile()) historyVisible = false; }
    applyPanels(); if (persist) savePanels();
    if (focus) { if (open && panelMobile()) $(which + '-close').focus(); else if (!open) $(which + '-open').focus(); }
  }
  function closeMobilePanels() { if (panelMobile()) { historyVisible = false; summaryVisible = false; applyPanels(); } closeAddMenu(); }
  function summaryRow(label, value) { const row = node('div', 'st-summary-row'); row.append(node('dt', null, label), node('dd', null, value)); return row; }
  function renderSummary() {
    if (!summaryVisible) return;
    const run = runs?.snapshot(), project = workspace?.project(), selected = files?.selected() || [];
    const data = { title: state.thread.title, mode: state.mode, model: $('model-label').textContent, focus: focuses[state.thread.focus], project: project?.name || 'No project selected', context: state.thread.context || '', messages: state.thread.messages.length, connections: workspace?.enabledConnections?.().length || 0, files: selected.map(file => file.name), run: run ? { status: run.status, model_calls: run.model_calls, tools: run.steps?.length || run.tool_calls || 0, reason: run.reason || run.error || '' } : null, paid: paidRouting(), budget: state.routing.budget_usd || 0 };
    const fingerprint = JSON.stringify(data); if (fingerprint === summaryFingerprint) return; summaryFingerprint = fingerprint;
    const target = $('summary-content'); target.replaceChildren();
    const details = node('dl', 'st-summary-list');
    details.append(summaryRow('Project', data.project), summaryRow('Mode', data.mode === 'work' ? 'Work · connected tools' : 'Chat'), summaryRow('Model', data.model), summaryRow('Cost policy', data.paid ? creditLabel() + ' · up to  + Number(data.budget).toFixed(2) + ' per run' : 'Free models only'), summaryRow('Focus', data.focus), summaryRow('Messages', String(data.messages)), summaryRow('Enabled connections', String(data.connections)));
    target.append(details);
    if (data.run) { const status = node('section', 'st-summary-section'); status.append(node('h3', null, 'Current task'), node('p', null, data.run.status || 'Ready')); if (data.run.reason) status.append(node('p', 'st-muted', data.run.reason)); status.append(node('p', 'st-muted', data.run.tools + ' tool steps' + (Number.isFinite(data.run.model_calls) ? ' · ' + data.run.model_calls + ' model calls' : ''))); target.append(status); }
    const instructions = node('section', 'st-summary-section'); instructions.append(node('h3', null, 'Conversation instructions'), node('p', null, data.context ? data.context.slice(0, 800) + (data.context.length > 800 ? '…' : '') : 'Add background and preferences to guide this conversation.'));
    const edit = button('Customize conversation', 'st-text-button', () => { closeMobilePanels(); contextDialog(); }); edit.disabled = locked(); instructions.append(edit); target.append(instructions);
    if (data.files.length) { const section = node('section', 'st-summary-section'); section.append(node('h3', null, 'Files in your draft')); const list = node('ul'); for (const name of data.files) list.append(node('li', null, name)); section.append(list); target.append(section); }
  }
  function workspacePanel(tab, trigger) { if (!enhanced() || !workspace) return; closeMobilePanels(); workspace.open(tab, trigger); }
  function filesPanel(trigger) { if (!enhanced() || !files) return; closeMobilePanels(); files.open(trigger); }
  function settingsDialog() {
    closeMobilePanels();
    const content = openDialog('Studio settings', $('workspace-open'));
    const appearance = node('section', 'st-settings-section'); appearance.append(node('h3', null, 'Appearance'), node('p', 'st-dialog-description', 'Choose the appearance for every PURE dashboard tab.'));
    const themes = node('div', 'st-theme-choices');
    for (const [value, title] of [['light', 'Light'], ['dark', 'Dark']]) { const choice = button(title, 'st-button', () => { window.PureAdminTheme?.set(value); for (const item of themes.children) item.setAttribute('aria-pressed', String(item.dataset.theme === value)); }); choice.dataset.theme = value; choice.setAttribute('aria-pressed', String((window.PureAdminTheme?.get() || document.documentElement.dataset.adminTheme || 'dark') === value)); themes.append(choice); }
    appearance.append(themes); content.append(appearance);
    const workspaceOptions = node('section', 'st-settings-section'); workspaceOptions.append(node('h3', null, 'Workspace'));
    const options = node('div', 'st-options');
    for (const [tab, label] of [['projects', 'Projects and instructions'], ['memory', 'Saved memory'], ['tasks', 'Scheduled tasks'], ['connections', 'Connected accounts'], ['computer', 'Computer access']]) { const item = button(label, 'st-button', () => workspacePanel(tab, $('workspace-open'))); item.disabled = !enhanced(); options.append(item); }
    workspaceOptions.append(options); content.append(workspaceOptions);
    const voiceSettings = button('Voice and dictation', 'st-button', () => voice?.open($('workspace-open'))); voiceSettings.disabled = !voice; content.append(voiceSettings);
  }
  function voiceBlockReason() {
    if (!allowed()) return 'Sign in to Studio to start a voice conversation.';
    if ($('input').value.trim()) return 'Send or clear the existing message draft before starting a voice conversation.';
    if (locked()) return 'Finish or stop the current task before starting a voice conversation.';
    if (!readyToSend()) return 'Connect Venice AI before starting a voice conversation.';
    if (unavailableFreeRouting()) return 'No verified free Venice model is available. Choose a credit-funded route and approve its budget before starting voice.';
    if (files?.busy()) return 'Wait for the file upload to finish.';
    if (workspace?.canRun() === false) return 'Choose an active project before starting a voice conversation.';
    return '';
  }

  function notice(message = '', error = false) { $('notice').textContent = message; $('notice').hidden = !message; $('notice').classList.toggle('is-error', error); }
  function streamStatus(message = '') { $('stream-status').textContent = message; $('stream-status').hidden = !message; }
  function failure(error) { return error?.message || 'This action could not be completed. Try again.'; }
  function checkedThread(thread) {
    if (!thread || !uuidPattern.test(thread.id) || !Number.isSafeInteger(thread.version) || !Array.isArray(thread.messages)) throw new Error('Studio could not read this conversation. Reload it to try again.');
    return { ...thread, title: typeof thread.title === 'string' ? thread.title : 'New conversation', focus: Object.hasOwn(focuses, thread.focus) ? thread.focus : 'general', model: typeof thread.model === 'string' ? thread.model : '', context: typeof thread.context === 'string' ? thread.context : '', messages: thread.messages.filter(message => message && ['user', 'assistant'].includes(message.role) && typeof message.content === 'string') };
  }
  async function api(action, body, options = {}) {
    const epoch = state.epoch;
    if (!allowed()) throw new Error('Studio requires your ADMIN account.');
    const controller = new AbortController(); controllers.add(controller);
    try {
      const response = await auth.fetch(endpoint + action, { method: body ? 'POST' : 'GET', ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}), signal: options.signal || controller.signal });
      if (options.stream && response.ok) return response;
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 403 && alive(epoch)) await auth.refresh().catch(() => {});
        const error = new Error(typeof data.error === 'string' ? data.error : data.error?.message || data.message || 'Studio is temporarily unavailable.');
        error.status = response.status; error.code = data.code || data.error?.code; throw error;
      }
      return data;
    } finally { controllers.delete(controller); }
  }
  function upsert(thread) {
    const index = state.threads.findIndex(item => item.id === thread.id);
    const summary = { ...thread }; delete summary.messages;
    if (index < 0) state.threads.unshift(summary); else state.threads[index] = summary;
    state.threads.sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
  }
  function accept(thread) { state.thread = checkedThread(thread); upsert(state.thread); }
  function preserveDraft() { drafts.set(currentDraftKey(), $('input').value); }
  function connection() {
    const status = state.status;
    $('connection').hidden = readyToSend();
    $('connect-retry').hidden = !status;
    $('connection-title').textContent = !status ? 'Connecting to Studio…' : !status.configured ? 'Connect Venice AI' : 'The model connection needs attention';
    $('connection-detail').textContent = !status ? 'Loading your saved work and model catalogue.' : !status.configured ? 'Venice AI is not connected. You can prepare chats and context.' : status.error?.message || 'The provider could not be reached. Your saved conversations and context are still available.';
  }
  function resizeComposer() {
    const input = $('input'); input.style.height = 'auto';
    input.style.height = Math.max(40, Math.min(128, input.scrollHeight)) + 'px';
  }
  function controls() {
    const busy = locked(), model = state.thread.model, modern = enhanced(), running = modern && (runs?.active() || state.thread.active_run_id);
    $('send').disabled = busy || !readyToSend() || unavailableFreeRouting() || (modern && workspace?.canRun() === false) || (!modern && (!model || !state.models.some(item => item.id === model))) || (!$('input').value.trim() && !files?.selected().length) || files?.busy();
    $('send').hidden = Boolean(state.streaming || running); $('stop').hidden = !(state.streaming || running);
    $('stop').disabled = Boolean(state.streaming?.stopping || runs?.snapshot()?.cancelling || runs?.snapshot()?.cancel_requested || (running && !runs?.snapshot()?.id));
    $('input').disabled = Boolean(state.busy || state.loading);
    $('new').disabled = Boolean(state.busy || state.streaming); $('new-top').disabled = $('new').disabled;
    $('model-open').disabled = busy; $('context-open').disabled = busy;
    $('thread-options').disabled = !allowed();
    $('thread-title').textContent = state.thread.title;
    $('thread-title').title = state.thread.title;
    $('model-label').textContent = modern ? state.routing.mode === 'auto_free' ? 'Auto · Free' : state.routing.mode === 'auto_paid' ? 'Auto · '+creditLabel() : modelName(state.routing.model_id) + (paidRouting() ? ' · '+creditLabel() : ' · Free') : modelName(model);
    $('model-open').title = modern ? $('model-label').textContent : model || 'Choose a model';
    $('mode').hidden = !modern;
    for (const item of $('mode').querySelectorAll('button')) { item.setAttribute('aria-pressed', String(item.dataset.mode === state.mode)); item.disabled = busy; }
    $('attach-open').hidden = !modern; $('attach-open').disabled = busy;
    $('workspace-open').hidden = !modern; $('mobile-workspace').hidden = !modern; $('workspace-links').hidden = !modern;
    for (const item of $('add-menu').querySelectorAll('[data-st-files],[data-st-workspace]')) item.hidden = !modern;
    $('focus-label').textContent = focuses[state.thread.focus] || focuses.general;
    $('context-open').setAttribute('aria-label', 'Work focus: ' + (focuses[state.thread.focus] || focuses.general) + '. Edit context and instructions');
    $('save-status').textContent = state.loading ? 'Loading…' : state.busy ? 'Saving…' : state.streaming ? 'Writing…' : state.thread.active_request ? 'Reply running' : state.thread.id ? 'Saved' : 'Draft';
    $('save-status').dataset.state = state.loading || state.busy || state.streaming || state.thread.active_request ? 'busy' : state.thread.id ? 'saved' : 'new';
    $('input-help').textContent = modern && workspace?.canRun() === false ? 'This project is archived. Start a new chat or choose another project.' : !readyToSend() ? 'Draft now. Connect Venice AI to send.' : unavailableFreeRouting() ? (dualProvider() ? 'Choose OpenAI or Venice credits and approve a budget to send.' : 'Choose Venice credits and approve a budget to send.') : modern ? state.mode === 'work' ? paidRouting() ? 'Work uses enabled tools · Approved credit budget' : 'Work uses enabled tools · Free by default' : 'Chat uses no external tools' : !model ? 'Choose a model to send.' : !state.models.some(item => item.id === model) ? 'Refresh the catalogue or choose another model.' : 'Enter sends · Shift + Enter adds a line';
    for (const row of document.querySelectorAll('.st-thread-row')) row.disabled = Boolean(state.busy || state.streaming);
    resizeComposer(); renderSummary();
  }
  function historyList(container, query = state.search) {
    container.replaceChildren();
    const term = query.trim().toLowerCase();
    const list = state.threads.filter(thread => (!state.projectId || thread.project_id === state.projectId) && [thread.title, thread.focus, thread.model].join(' ').toLowerCase().includes(term));
    if (!list.length) container.append(node('p', 'st-history-empty', !historyLoaded ? 'Loading conversations…' : term ? 'No conversations match this search.' : 'Your conversations will appear here. Start a new chat when you’re ready.'));
    for (const thread of list) {
      const row = button('', 'st-thread-row', () => { closeDialog(); closeMobilePanels(); void selectThread(thread.id); });
      row.dataset.threadId = thread.id; row.setAttribute('aria-current', String(thread.id === state.thread.id));
      row.append(node('strong', null, thread.title || 'New conversation'));
      const date = new Date(thread.updated_at);
      row.append(node('span', null, (focuses[thread.focus] || 'General') + (thread.active_run_id ? ' · Active task' : '') + (Number.isNaN(date.valueOf()) ? '' : ' · ' + date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }))));
      row.disabled = Boolean(state.busy || state.streaming); container.append(row);
    }
  }
  function renderHistory() { $('thread-count').textContent = String(state.threads.length); historyList($('thread-list')); const list = $('dialog-content').querySelector('[data-history-list]'); if (list) historyList(list); }

  // Build Markdown with text nodes only. Raw HTML and remote images remain inert text.
  function inline(parent, text, depth = 0) {
    if (depth > 4) { parent.append(document.createTextNode(text)); return; }
    const pattern = /(`[^`\n]+`|\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*|\[[^\]\n]+\]\([^\s)]+\))/g;
    let start = 0, match;
    while ((match = pattern.exec(text))) {
      parent.append(document.createTextNode(text.slice(start, match.index)));
      const token = match[0]; let element;
      if (token.startsWith('`')) element = node('code', null, token.slice(1, -1));
      else if (token.startsWith('**') || token.startsWith('__')) { element = node('strong'); inline(element, token.slice(2, -2), depth + 1); }
      else if (token.startsWith('*')) { element = node('em'); inline(element, token.slice(1, -1), depth + 1); }
      else {
        const parts = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
        try {
          const url = new URL(parts[2]);
          if (!['https:', 'http:'].includes(url.protocol) || /[\u0000-\u0020]/.test(parts[2])) throw Error();
          element = node('a', null, parts[1]); element.href = url.href; element.target = '_blank'; element.rel = 'noopener noreferrer'; element.referrerPolicy = 'no-referrer';
        } catch { element = document.createTextNode(token); }
      }
      parent.append(element); start = pattern.lastIndex;
    }
    parent.append(document.createTextNode(text.slice(start)));
  }
  function markdown(target, content) {
    target.replaceChildren();
    const lines = content.replace(/\r\n?/g, '\n').split('\n');
    const cells = line => line.trim().replace(/^\||\|$/g, '').split('|').map(value => value.trim());
    for (let index = 0; index < lines.length;) {
      const line = lines[index];
      if (!line.trim()) { index++; continue; }
      if (/^\s*```/.test(line)) {
        const code = []; index++;
        while (index < lines.length && !/^\s*```/.test(lines[index])) code.push(lines[index++]);
        index++; const pre = node('pre'); pre.append(node('code', null, code.join('\n'))); target.append(pre); continue;
      }
      if (index + 1 < lines.length && line.includes('|') && /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(lines[index + 1])) {
        const wrapper = node('div', 'st-table-wrap'), table = node('table'), head = node('thead'), row = node('tr'), body = node('tbody');
        for (const text of cells(line)) { const th = node('th'); th.scope = 'col'; inline(th, text); row.append(th); }
        head.append(row); table.append(head, body); index += 2;
        while (index < lines.length && lines[index].includes('|') && lines[index].trim()) { const tr = node('tr'); for (const text of cells(lines[index++])) { const td = node('td'); inline(td, text); tr.append(td); } body.append(tr); }
        wrapper.append(table); target.append(wrapper); continue;
      }
      const heading = /^(#{1,6})\s+(.+)$/.exec(line);
      if (heading) { const title = node('h' + Math.min(heading[1].length + 1, 4)); inline(title, heading[2]); target.append(title); index++; continue; }
      if (/^\s*(---+|\*\*\*+)\s*$/.test(line)) { target.append(node('hr')); index++; continue; }
      if (/^\s*>\s?/.test(line)) { const quote = node('blockquote'); while (index < lines.length && /^\s*>/.test(lines[index])) { const p = node('p'); inline(p, lines[index++].replace(/^\s*>\s?/, '')); quote.append(p); } target.append(quote); continue; }
      const list = /^\s*(?:[-*+] |\d+\. )/.exec(line);
      if (list) { const ordered = /^\s*\d+\./.test(line), ul = node(ordered ? 'ol' : 'ul'); while (index < lines.length && (ordered ? /^\s*\d+\. / : /^\s*[-*+] /).test(lines[index])) { const li = node('li'); inline(li, lines[index++].replace(/^\s*(?:[-*+] |\d+\. )/, '')); ul.append(li); } target.append(ul); continue; }
      const paragraph = node('p');
      do { if (paragraph.childNodes.length) paragraph.append(node('br')); inline(paragraph, lines[index++]); }
      while (index < lines.length && lines[index].trim() && !/^\s*(#{1,6} |```|>|[-*+] |\d+\. )/.test(lines[index]) && !(index + 1 < lines.length && lines[index + 1].includes('---') && lines[index].includes('|')));
      target.append(paragraph);
    }
  }
  async function copyText(text, source) {
    const epoch = state.epoch;
    try { await navigator.clipboard.writeText(text); if (alive(epoch) && source?.isConnected) { const previous = source.textContent; source.textContent = 'Copied'; setTimeout(() => { if (alive(epoch) && source.isConnected) source.textContent = previous; }, 1600); } }
    catch { if (!alive(epoch)) return; const content = openDialog('Copy conversation', source); content.append(node('p', 'st-dialog-description', 'Select the text below and copy it.')); const area = node('textarea'); area.value = text; area.readOnly = true; area.rows = 12; area.className = 'st-copy-fallback'; content.append(area); area.focus(); area.select(); }
  }
  function retryMessage(message) {
    if (locked()) return;
    const index = state.thread.messages.indexOf(message), previous = state.thread.messages.slice(0, index + 1).reverse().find(item => item.role === 'user');
    if (previous) void send(previous.content);
  }
  function renderMessages(scroll = false) {
    const timeline = $('timeline'), atBottom = timeline.scrollHeight - timeline.scrollTop - timeline.clientHeight < 100;
    const messages = state.thread.messages; $('empty').hidden = messages.length > 0 || state.loading; $('messages').replaceChildren();
    for (const [index, message] of messages.entries()) {
      const article = node('article', 'st-message' + (message.role === 'user' ? ' is-user' : ' is-assistant')), head = node('div', 'st-message-head'), content = node('div', 'st-message-content');
      if (message.request_id) article.dataset.requestId = message.request_id;
      head.append(node('strong', null, message.role === 'user' ? 'You' : 'Studio'));
      if (message.role === 'assistant' && message.model) head.append(node('span', 'st-message-model', modelName(message.model)));
      if (message.content) { const copy = button('Copy', 'st-text-button st-message-copy'); copy.setAttribute('aria-label', 'Copy ' + (message.role === 'user' ? 'your message' : 'Studio response')); copy.onclick = () => void copyText(message.content, copy); head.append(copy); }
      if (message.role === 'user') content.textContent = message.content; else markdown(content, message.content || (message.status === 'pending' ? 'Thinking…' : ''));
      article.append(head, content);
      if (['failed', 'error', 'stopped', 'interrupted'].includes(message.status)) {
        article.append(node('p', 'st-message-note', message.status === 'stopped' ? 'Response stopped. Any partial response has been kept.' : message.error_message || 'The response was interrupted. You can try again.'));
        if (index === messages.length - 1) { const retry = button('Retry response', 'st-button st-message-retry', () => retryMessage(message)); retry.disabled = locked() || !readyToSend(); article.append(retry); }
      }
      $('messages').append(article);
    }
    if (scroll || atBottom) timeline.scrollTop = timeline.scrollHeight;
  }
  function render(scroll = false) { connection(); controls(); renderHistory(); renderMessages(scroll); renderRun(); }

  function closeDialog(restore = true) {
    const cleanup = dialogCleanup; dialogCleanup = null; cleanup?.();
    state.modal++; modelDialogRefresh = null; if ($('dialog').open) $('dialog').close(); $('dialog-content').replaceChildren(); $('app').inert = false;
    if (restore && allowed()) { if (dialogTrigger?.isConnected && !dialogTrigger.closest('[hidden],[inert]')) dialogTrigger.focus(); else $('history-open').focus(); } dialogTrigger = null;
  }
  function openDialog(title, trigger) {
    closeAddMenu();
    const cleanup = dialogCleanup; dialogCleanup = null; cleanup?.();
    state.modal++; modelDialogRefresh = null; $('dialog-content').replaceChildren(); $('dialog').className = 'st-dialog'; $('dialog-title').textContent = title;
    dialogTrigger = trigger || document.activeElement; $('app').inert = true;
    if (!$('dialog').open) $('dialog').showModal(); $('dialog-close').focus(); return $('dialog-content');
  }
  function dialogError(container, error, action) {
    let message = container.querySelector('.st-notice'); if (!message) { message = node('p', 'st-notice is-error'); message.setAttribute('role', 'status'); container.prepend(message); }
    message.textContent = failure(error);
    if (error.status === 409 && !container.querySelector('[data-reload]')) { const reload = button('Reload latest conversation', 'st-text-button', () => { closeDialog(); void selectThread(state.thread.id, true); }); reload.dataset.reload = ''; container.append(reload); }
    if (action) action.disabled = false;
  }
  function formError(epoch, modal, content, error, action) {
    if (!alive(epoch)) return;
    if (state.modal === modal) dialogError(content, error, action); else notice(failure(error), true);
  }
  async function persist(changes = {}) {
    const epoch = state.epoch, selection = state.selection, thread = state.thread;
    const body = { thread_id: thread.id, version: thread.version, title: thread.title, focus: thread.focus, model: thread.model, context: thread.context, ...changes };
    const data = await api('thread_save', body);
    if (!alive(epoch, selection)) return null;
    const oldKey = currentDraftKey(); accept(data.thread);
    if (oldKey !== currentDraftKey()) { drafts.set(currentDraftKey(), drafts.get(oldKey) || $('input').value); drafts.delete(oldKey); }
    return state.thread;
  }
  async function selectThread(id, reload = false) {
    if (!id || state.busy || state.streaming || (!reload && state.thread.id === id)) return;
    voice?.stop(); preserveDraft(); runs?.detach(); files?.clearSelection(); const epoch = state.epoch, selection = ++state.selection;
    state.loading = true; state.thread = blank(); state.thread.id = id; state.thread.title = state.threads.find(item => item.id === id)?.title || 'Conversation'; $('input').value = ''; notice(); streamStatus(); render();
    try { const data = await api('thread&id=' + encodeURIComponent(id)); if (!alive(epoch, selection)) return; accept(data.thread); $('input').value = drafts.get(id) || ''; if (enhanced()) { state.routing = { mode: 'auto_free' }; workspace?.useProject(state.thread.project_id || null, false); void restoreRun(id); files?.load(); } }
    catch (error) { if (alive(epoch, selection)) { notice(failure(error), true); state.thread = blank(); } }
    finally { if (alive(epoch, selection)) { state.loading = false; render(true); if (state.thread.active_request) showRemoteRequest(); } }
  }
  async function newThread() {
    if (state.busy || state.streaming) return;
    voice?.stop(); closeMobilePanels(); preserveDraft(); closeDialog(); runs?.detach(); files?.clearSelection(); state.routing = { mode: 'auto_free' }; state.selection++; state.loading = false; state.thread = blank(); $('input').value = ''; notice(); streamStatus();
    const epoch = state.epoch, selection = state.selection; state.busy = true; render();
    try { await persist(); if (alive(epoch, selection)) $('input').focus(); }
    catch (error) { if (alive(epoch, selection)) notice(failure(error), true); }
    finally { if (alive(epoch, selection)) { state.busy = false; render(true); } }
  }
  function showRemoteRequest() {
    $('stream-status').replaceChildren(document.createTextNode('A response is still running for this conversation. ')); $('stream-status').hidden = false;
    $('stream-status').append(button('Reload conversation', 'st-text-button', () => void selectThread(state.thread.id, true)));
  }
  function historyDialog() {
    const content = openDialog('Conversations', $('history-open')); $('dialog').classList.add('st-history-dialog');
    const label = node('label', 'st-search'), input = node('input'); input.type = 'search'; input.placeholder = 'Search conversations'; input.setAttribute('aria-label', 'Search saved conversations'); input.value = state.search; label.append(input);
    const list = node('div', 'st-thread-list'); list.dataset.historyList = ''; content.append(label, list, button('+ New conversation', 'st-button', () => void newThread()));
    input.oninput = () => { state.search = input.value; $('history-search').value = input.value; renderHistory(); }; historyList(list); input.focus();
  }
  function capabilities(model) {
    const features = ['Text chat'], params = model.supported_parameters || [], modalities = model.architecture?.input_modalities || [];
    if (params.includes('reasoning') || params.includes('include_reasoning')) features.push('Reasoning');
    if (params.includes('tools')) features.push('Tools'); if (modalities.includes('image')) features.push('Vision'); if (modalities.includes('audio')) features.push('Audio');
    return features.join(' · ');
  }
  function price(value) { const amount = Number(value); return value === null || value === undefined || value === '' || !Number.isFinite(amount) || amount < 0 ? 'Unavailable' : '$' + (amount * 1000000).toLocaleString('en-US', { maximumFractionDigits: 4 }); }
  function modelDialog() {
    if (enhanced()) { routingDialog(); return; }
    const content = openDialog('Choose a model', $('model-open')), modal = state.modal, epoch = state.epoch;
    content.append(node('p', 'st-dialog-description', 'Search the live Venice AI catalogue by model or capability. This workspace sends text; model capabilities are shown for reference.'));
    const label = node('label', 'st-search'), search = node('input'); search.type = 'search'; search.placeholder = 'Search models and providers'; search.setAttribute('aria-label', 'Search models and providers'); label.append(search);
    const summary = node('div', 'st-model-summary'), count = node('span'), refresh = button('Refresh catalogue', 'st-text-button'); summary.append(count, refresh);
    const list = node('div', 'st-model-list'); content.append(label, summary, list);
    function results() {
      list.replaceChildren(); const term = search.value.trim().toLowerCase();
      const models = state.models.filter(model => [model.id, model.name, capabilities(model)].join(' ').toLowerCase().includes(term));
      count.textContent = models.length + ' models' + (modelsUpdated ? ' · Live catalogue' : '');
      if (!models.length) list.append(node('p', 'st-history-empty', state.modelError || (term ? 'No models match this search.' : 'The model catalogue is loading.')));
      for (const model of models) {
        const item = button('', 'st-model-option'); item.dataset.model = model.id; item.setAttribute('aria-pressed', String(state.thread.model === model.id));
        item.append(node('strong', null, model.name || model.id), node('span', 'st-model-id', model.id));
        const meta = node('div', 'st-model-meta'), context = Number(model.context_length || model.top_provider?.context_length || 0);
        meta.append(node('span', null, context ? context.toLocaleString() + ' token context' : 'Context unavailable'));
        if (model.pricing?.dynamic) meta.append(node('span', null, 'Dynamic pricing'));
        else meta.append(node('span', null, 'Input ' + price(model.pricing?.prompt) + ' / 1M'), node('span', null, 'Output ' + price(model.pricing?.completion) + ' / 1M'));
        item.append(meta, node('span', 'st-model-capabilities', capabilities(model)));
        item.onclick = async () => {
          if (locked()) return; state.busy = true; for (const option of list.querySelectorAll('button')) option.disabled = true; controls();
          try { await persist({ model: model.id }); if (alive(epoch) && state.modal === modal) closeDialog(); }
          catch (error) { formError(epoch, modal, content, error); }
          finally { if (alive(epoch)) { state.busy = false; render(); if (state.modal === modal) results(); } }
        }; list.append(item);
      }
    }
    search.oninput = results; refresh.onclick = async () => { refresh.disabled = true; await loadModels(); if (alive(epoch) && state.modal === modal) { refresh.disabled = false; results(); } };
    modelDialogRefresh = () => { if (alive(epoch) && state.modal === modal) results(); };
    results(); search.focus();
  }
  function contextDialog() {
    const content = openDialog('Work context', $('context-open')), modal = state.modal, epoch = state.epoch;
    content.append(node('p', 'st-dialog-description', 'Give this conversation a focus, useful background, and instructions. Saved context is included with each message in this thread.'));
    const form = node('form', 'st-form'), focusLabel = node('label', null, 'Work focus'), focus = node('select'); focus.name = 'focus';
    for (const [value, name] of Object.entries(focuses)) { const option = node('option', null, name); option.value = value; focus.append(option); } focus.value = state.thread.focus; focusLabel.append(focus);
    const contextLabel = node('label', null, 'Context and instructions'), context = node('textarea'); context.name = 'context'; context.maxLength = state.limits.context; context.rows = 8; context.value = state.thread.context; context.placeholder = 'Relevant background, constraints, tone, or how you want responses structured…'; contextLabel.append(context);
    const actions = node('div', 'st-dialog-actions'), save = button('Save context', 'st-button st-primary'); save.type = 'submit'; actions.append(save);
    form.append(focusLabel, contextLabel, node('p', 'st-form-help', 'Only add the information you want to share with the selected model. Studio does not pull private order data into the conversation.'), actions); content.append(form);
    form.onsubmit = async event => {
      event.preventDefault(); if (locked() || !form.reportValidity()) return; state.busy = true; save.disabled = true; controls();
      try { await persist({ focus: focus.value, context: context.value }); if (alive(epoch) && state.modal === modal) closeDialog(); }
      catch (error) { formError(epoch, modal, content, error, save); }
      finally { if (alive(epoch)) { state.busy = false; render(); } }
    }; focus.focus();
  }
  function transcript() {
    return '# ' + state.thread.title + '\n\nWork focus: ' + focuses[state.thread.focus] + '\nModel: ' + (state.thread.model || 'Not selected') + '\n' + (state.thread.context ? '\n## Work context\n\n' + state.thread.context + '\n' : '') + state.thread.messages.map(message => '\n## ' + (message.role === 'user' ? 'You' : 'Studio') + '\n\n' + message.content + (['failed', 'stopped', 'error'].includes(message.status) ? '\n\n[' + message.status + ']' : '') + '\n').join('');
  }
  function exportThread() {
    const blob = new Blob([transcript()], { type: 'text/markdown;charset=utf-8' }), url = URL.createObjectURL(blob), link = node('a');
    link.href = url; link.download = (state.thread.title.replace(/[^a-z0-9_-]+/gi, '-').slice(0, 80) || 'studio-conversation') + '.md'; document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 0); closeDialog(); notice('Conversation exported as Markdown.');
  }
  function renameDialog() {
    const content = openDialog('Rename conversation', $('thread-options')), epoch = state.epoch, modal = state.modal, form = node('form', 'st-form'), label = node('label', null, 'Conversation title'), input = node('input');
    input.name = 'title'; input.maxLength = state.limits.title; input.required = true; input.value = state.thread.title; label.append(input);
    const save = button('Save title', 'st-button st-primary'); save.type = 'submit'; form.append(label, save); content.append(form);
    form.onsubmit = async event => { event.preventDefault(); if (locked() || !input.value.trim() || !form.reportValidity()) return; state.busy = true; save.disabled = true; controls(); try { await persist({ title: input.value.trim() }); if (alive(epoch) && state.modal === modal) closeDialog(); } catch (error) { formError(epoch, modal, content, error, save); } finally { if (alive(epoch)) { state.busy = false; render(); } } }; input.focus(); input.select();
  }
  function deleteDialog() {
    const content = openDialog('Delete conversation?', $('thread-options')), epoch = state.epoch, modal = state.modal, id = state.thread.id;
    content.append(node('p', 'st-dialog-description', '“' + state.thread.title + '” and its messages will be deleted. This cannot be undone.'));
    const actions = node('div', 'st-dialog-actions'), cancel = button('Keep conversation', 'st-button', () => closeDialog()), remove = button('Delete conversation', 'st-button st-primary'); actions.append(cancel, remove); content.append(actions);
    remove.onclick = async () => { if (locked()) return; state.busy = true; remove.disabled = true; controls(); try { await api('thread_delete', { thread_id: id, version: state.thread.version }); if (!alive(epoch)) return; state.threads = state.threads.filter(thread => thread.id !== id); drafts.delete(id); state.selection++; state.thread = blank(); $('input').value = ''; if (state.modal === modal) closeDialog(); notice('Conversation deleted.'); } catch (error) { formError(epoch, modal, content, error, remove); } finally { if (alive(epoch)) { state.busy = false; render(); } } }; cancel.focus();
  }
  function optionsDialog() {
    if (!allowed()) return;
    const content = openDialog('Conversation options', $('thread-options')), options = node('div', 'st-options');
    const copy = button('Copy conversation', 'st-button'); copy.onclick = () => void copyText(transcript(), copy);
    const rename = button('Rename conversation', 'st-button', renameDialog), reload = button('Reload conversation', 'st-button', () => { closeDialog(); void selectThread(state.thread.id, true); }), remove = button('Delete conversation', 'st-button st-danger', deleteDialog), exportButton = button('Export Markdown', 'st-button', exportThread);
    for (const item of [rename, reload, remove]) item.disabled = !state.thread.id || locked();
    copy.disabled = exportButton.disabled = !state.thread.id && !state.thread.messages.length;
    const customize = button('Customize conversation', 'st-button', contextDialog); customize.disabled = locked();
    options.append(rename, copy, exportButton, reload, customize, button('Settings', 'st-button', settingsDialog), remove); content.append(options);
  }

  function isFree(model) {
    if (typeof model.free_eligible === 'boolean') return model.free_eligible;
    if (model.cost_kind) return model.cost_kind === 'free';
    const p = model.pricing;
    return p && !p.dynamic && p.prompt !== null && p.prompt !== undefined && p.prompt !== '' && p.completion !== null && p.completion !== undefined && p.completion !== '' && Number(p.prompt) === 0 && Number(p.completion) === 0;
  }
  function paidRouting() { return ['fixed_paid', 'auto_paid'].includes(state.routing.mode); }
  function unavailableFreeRouting() { return Boolean(enhanced() && modelConnectionReady() && state.routing.mode === 'auto_free' && modelsUpdated && !state.models.some(isFree)); }
  async function chooseRouting(routing) {
    const epoch = state.epoch, selection = state.selection; state.busy = true; controls();
    try { await persist({ model: routing.model_id || '' }); if (!alive(epoch, selection)) return; state.routing = routing; closeDialog(); }
    catch (error) { if (alive(epoch, selection)) notice(failure(error), true); }
    finally { if (alive(epoch, selection)) { state.busy = false; render(); } }
  }
  function paidModelDialog(model = null, scope = null) {
    if (!modelConnectionReady()) { notice(dualProvider()?'Connect an AI provider to load available models.':'Connect Venice AI to load available models.', true); return; }
    const selectedScope = model ? (model.id.startsWith('openai/')?'openai':'venice') : scope || 'venice';
    const name = providerName(selectedScope);
    const content = openDialog(model ? 'Use '+name+' credits' : 'Automatic '+name+' routing', $('model-open')), form = node('form', 'st-form');
    const description = model ? (model.name || model.id) + ' uses '+name+' API credits. Input ' + price(model.pricing?.prompt) + ' / 1M tokens; output ' + price(model.pricing?.completion) + ' / 1M tokens.' : 'Studio chooses a compatible '+name+' model for the task using its capabilities and published pricing. Priced inference uses your approved API credits, including any included or prepaid balance.';
    content.append(node('p', 'st-paid-note', description + ' The limit below applies to each run and covers the model plus any enabled paid tools, including image generation. Studio stops before a step would exceed the approved budget.'));
    const label = node('label', 'st-field', 'Maximum per run (USD)'), budget = node('input'); budget.type = 'number'; budget.min = '0.01'; budget.max = '5'; budget.step = '0.01'; budget.value = '1'; budget.required = true; budget.name = 'budget_usd'; label.append(budget);
    const choose = button(model ? 'Use '+name+' credits' : 'Use automatic '+name+' routing', 'st-button st-primary'); choose.type = 'submit'; form.append(label, choose); content.append(form);
    modelDialogRefresh = () => { choose.disabled = !modelConnectionReady(); };
    form.onsubmit = event => { event.preventDefault(); const amount = Number(budget.value); if (!modelConnectionReady() || !form.reportValidity() || !Number.isFinite(amount) || amount <= 0 || amount > 5 || locked()) return; choose.disabled = true; void chooseRouting({ mode: model ? 'fixed_paid' : 'auto_paid', ...(model ? { model_id: model.id } : (dualProvider()?{provider_scope:selectedScope}:{})), allow_paid: true, budget_usd: amount }); };
  }
  function routingDialog() {
    const content = openDialog('Models and routing', $('model-open'));
    const description = node('p', 'st-dialog-description'); content.append(description);
    const auto = button('Auto · Free', 'st-model-option', () => void chooseRouting({ mode: 'auto_free' })); auto.dataset.routing = 'auto_free'; auto.setAttribute('aria-pressed', String(state.routing.mode === 'auto_free'));
    const creditAuto = button('Auto · Venice credits', 'st-model-option', () => { if (!locked()) paidModelDialog(); }); creditAuto.dataset.routing = 'auto_paid'; creditAuto.setAttribute('aria-pressed', String(state.routing.mode === 'auto_paid'));
    const openaiAuto = button('Auto · OpenAI credits', 'st-model-option', () => { if (!locked()) paidModelDialog(null,'openai'); });
    const bothAuto = button('Auto · OpenAI + Venice credits', 'st-model-option', () => { if (!locked()) paidModelDialog(null,'both'); });
    const providerStatus = node('div','st-dialog-description'); providerStatus.hidden=true;
    const availability = node('p', 'st-notice'); availability.setAttribute('role', 'status'); availability.hidden = true; content.append(providerStatus,auto,creditAuto,openaiAuto,bothAuto,availability);
    const filter = node('label', 'st-field', 'Browse models'), category = node('select');
    for (const [value, text] of [['free', 'Free models'], ['all', 'All models, including paid'], ...(dualProvider()?[['openai','OpenAI'],['venice','Venice AI']]:[])]) { const option = node('option', null, text); option.value = value; category.append(option); } filter.append(category);
    const searchLabel = node('label', 'st-search'), search = node('input'); search.type = 'search'; search.placeholder = 'Search models and providers'; search.setAttribute('aria-label', 'Search models and providers'); searchLabel.append(search);
    const list = node('div', 'st-model-list'); content.append(filter, searchLabel, list); let categoryChosen = false;
    function results() {
      list.replaceChildren(); const term = search.value.trim().toLowerCase();
      const connected = modelConnectionReady(), noFree = Boolean(connected && modelsUpdated && !state.models.some(isFree));
      description.textContent = connected ? 'Auto · Free uses verified zero-price Venice models. Auto · Venice credits chooses a compatible model within your approved per-run budget. Work mode also requires tool support.' : 'Connect Venice AI to load available models.';
      const dual=dualProvider(); providerStatus.hidden=!dual;
      if(dual){providerStatus.replaceChildren();for(const p of state.status.providers){const line=node('p',null,p.name+': '+(p.connected?(p.id==='openai'?'Model catalogue verified':'Inference access verified'):p.configured?(p.error?.message||'Unavailable'):'Not configured'));providerStatus.append(line);}description.textContent=connected?'Choose a provider or let Studio select a compatible model within your approved task budget.':'Neither provider is ready. Check the connection status above.';}
      auto.disabled = noFree; creditAuto.disabled = !connected || !providerReady('venice');
      openaiAuto.hidden=!dual;openaiAuto.disabled=!connected||!providerReady('openai');bothAuto.hidden=!dual;bothAuto.disabled=!connected||!providerReady('openai')||!providerReady('venice');
      creditAuto.setAttribute('aria-pressed',String(state.routing.mode==='auto_paid'&&(!state.routing.provider_scope||state.routing.provider_scope==='venice')));
      openaiAuto.setAttribute('aria-pressed',String(state.routing.mode==='auto_paid'&&state.routing.provider_scope==='openai'));bothAuto.setAttribute('aria-pressed',String(state.routing.mode==='auto_paid'&&state.routing.provider_scope==='both'));
      availability.hidden = !noFree;
      availability.textContent = noFree ? 'This Venice catalogue has no verified zero-price models. Choose Auto · Venice credits or a specific model and approve a per-run budget to continue. Included account credits do not change a model’s published price.' : '';
      if (dual && noFree) availability.textContent='These API models consume credits. Choose OpenAI or Venice and approve a per-run budget; no paid inference starts automatically.';
      if (!categoryChosen && noFree) category.value = 'all';
      const choices = state.models.filter(model => (category.value === 'all' || category.value === 'free' && isFree(model) || category.value === 'openai' && model.id.startsWith('openai/') || category.value === 'venice' && !model.id.startsWith('openai/')) && [model.id, model.name, model.provider, capabilities(model)].join(' ').toLowerCase().includes(term));
      if (!choices.length) list.append(node('p', 'st-history-empty', !connected ? 'Your draft and saved conversations are still available.' : state.modelError || (term ? 'No models match this search.' : !modelsUpdated ? 'The Venice catalogue is loading.' : category.value === 'free' ? 'No verified zero-price models are available. Browse all models to choose a credit-funded route.' : 'No eligible models are available. Refresh the catalogue to check again.')));
      for (const model of choices) {
        const free = isFree(model), option = button('', 'st-model-option', () => { if (locked()) return; if (free) void chooseRouting({ mode: 'fixed_free', model_id: model.id }); else paidModelDialog(model); }); option.dataset.model = model.id;
        option.disabled = !free && !connected;
        option.append(node('strong', null, model.name || model.id), node('span', 'st-model-id', model.id + ' · ' + (free ? 'Free' : model.id.startsWith('openai/')?'OpenAI credits':'Venice credits')), node('span', 'st-model-capabilities', capabilities(model)), node('span', 'st-model-meta', Number(model.context_length || 0).toLocaleString() + ' token context · Input ' + price(model.pricing?.prompt) + ' / 1M · Output ' + price(model.pricing?.completion) + ' / 1M')); list.append(option);
      }
    }
    search.oninput = results; category.onchange = () => { categoryChosen = true; results(); }; modelDialogRefresh = results;
    content.append(button('Refresh catalogue', 'st-text-button', () => void loadModels())); results();
  }

  function renderRun() {
    const run = runs?.snapshot(), target = $('run'); if (!run) { target.hidden = true; target.replaceChildren(); return; }
    const expanded = target.querySelector('details')?.open || false; target.hidden = false; target.replaceChildren();
    const heading = node('div', 'st-run-heading'), labels = { starting: 'Starting', queued: 'Queued', running: run.mode === 'work' ? 'Working' : 'Writing', waiting: 'Waiting', completed: 'Completed', failed: 'Could not finish', cancelled: 'Stopped' };
    heading.append(node('strong', null, (run.cancelling || run.cancel_requested) && !['completed', 'failed', 'cancelled'].includes(run.status) ? 'Stopping…' : labels[run.status] || run.status || 'Working'));
    if (run.status === 'waiting' && run.retryable !== false && !run.approval) heading.append(button('Continue', 'st-text-button', () => void runs.resume()));
    target.append(heading);
    const route = run.route || (run.selected_model ? { model: run.selected_model } : null);
    if (route) target.append(node('p', 'st-run-route', modelName(route.model) + (route.cost_kind ? ' · ' + route.cost_kind : '') + (route.reason ? ' — ' + route.reason : '')));
    if (run.reason || run.error) target.append(node('p', 'st-run-status', run.reason || run.error));
    if (run.approval) {
      const review = node('section', 'st-notice'), actions = node('div', 'st-dialog-actions');
      review.append(node('strong', null, 'Review action: ' + run.approval.name), node('pre', 'st-setup-code', JSON.stringify(run.approval.args, null, 2)));
      for (const [decision, label] of [['deny', 'Skip action'], ['approve', 'Approve action']]) { const action = button(label, decision === 'approve' ? 'st-button st-primary' : 'st-button', () => void runs.approve(decision)); action.disabled = Boolean(run.approving); actions.append(action); } review.append(actions); target.append(review);
    }
    if (run.steps?.length) {
      const details = node('details'), summary = node('summary', null, run.steps.length + ' tool ' + (run.steps.length === 1 ? 'step' : 'steps')); details.open = expanded; details.append(summary);
      for (const step of run.steps) { const row = node('div', 'st-step'); row.append(node('strong', null, step.name + ' · ' + step.status)); if (step.summary) row.append(node('p', null, step.summary)); if (step.content) { const result = node('details'); result.append(node('summary', null, 'Result'), node('pre', null, step.content.slice(0, 12000))); row.append(result); } details.append(row); } target.append(details);
    }
  }
  async function restoreRun(threadId) {
    if (!enhanced() || !runs) return;
    const epoch = state.epoch, selection = state.selection, modeRevision = state.modeRevision, runRevision = state.runRevision;
    const current = () => alive(epoch, selection) && state.runRevision === runRevision;
    try { const result = await api('runs&thread_id=' + encodeURIComponent(threadId)); if (!current()) return; const list = result.runs || []; const run = list.find(item => !['completed', 'failed', 'cancelled'].includes(item.status)) || list[0]; if (run) { if (state.modeRevision === modeRevision && ['chat', 'work'].includes(run.mode)) state.mode = run.mode; await runs.load(run.id); } else renderRun(); }
    catch (error) { if (current()) notice('Saved work activity could not be loaded. ' + failure(error), true); }
  }
  async function sendRun(retryText) {
    const entered = typeof retryText === 'string' ? retryText : $('input').value.trim(), attachments = files?.selected() || [];
    if ((!entered && !attachments.length) || locked() || !allowed() || !readyToSend() || files?.busy()) return false;
    if (unavailableFreeRouting()) { notice('No verified free model is available. Open Models and routing to approve a credit budget; your draft is still in the composer.', true); return false; }
    if (workspace?.canRun() === false) { notice('This project is archived. Start a new chat or choose another project to continue.', true); return false; }
    const message = entered || 'Please review the attached ' + (attachments.length === 1 ? 'file.' : 'files.');
    if ([...message].length > state.limits.message) { notice('Keep this message within ' + state.limits.message.toLocaleString() + ' characters.', true); return false; }
    const epoch = state.epoch, selection = state.selection, mode = state.mode; let workContext = null; state.runRevision++; state.busy = true; notice(); controls();
    try {
      if (mode === 'work') {
        if (!workspace?.prepareRun) throw new Error('Workspace connection settings are unavailable. Reload Studio before starting work.');
        workContext = await workspace.prepareRun();
        if (!alive(epoch, selection)) return false;
      }
      if (!state.thread.id || state.thread.title === 'New conversation') await persist({ title: (message || attachments[0].name).replace(/\s+/g, ' ').slice(0, 72) });
    }
    catch (error) { if (alive(epoch, selection)) { state.busy = false; notice(failure(error), true); controls(); } return false; }
    if (!alive(epoch, selection)) return false;
    const requestId = crypto.randomUUID(), body = { request_id: requestId, thread_id: state.thread.id, thread_version: state.thread.version, mode, message: { text: message, attachment_ids: attachments.map(file => file.id) }, routing: { ...state.routing }, enabled_connection_ids: mode === 'work' ? workContext.enabled_connection_ids : [] };
    const project = mode === 'work' ? workContext.project : workspace?.project(); if (project) { body.project_id = project.id; body.project_version = project.version; }
    state.busy = false; $('input').value = ''; drafts.delete(currentDraftKey()); files?.clearSelection();
    state.thread.messages.push({ role: 'user', content: message || 'Attached: ' + attachments.map(file => file.name).join(', '), request_id: requestId, status: 'completed' }, { role: 'assistant', content: '', status: 'pending', request_id: requestId }); render(true);
    await runs.start(body); return true;
  }

  async function readEvents(response, callback, controller) {
    if (!response.body?.getReader) throw new Error('Streaming is not available in this browser.');
    const reader = response.body.getReader(), decoder = new TextDecoder(); let pending = '', finished = false;
    try {
      while (true) {
        const { value, done } = await reader.read(); pending += decoder.decode(value || new Uint8Array(), { stream: !done });
        if (pending.length > 1048576) throw new Error('The response exceeded the streaming limit.');
        let boundary;
        while ((boundary = /\r?\n\r?\n/.exec(pending))) {
          const block = pending.slice(0, boundary.index); pending = pending.slice(boundary.index + boundary[0].length);
          let event = 'message'; const data = [];
          for (const line of block.split(/\r?\n/)) { if (line.startsWith('event:')) event = line.slice(6).trim(); else if (line.startsWith('data:')) data.push(line.slice(5).trimStart()); }
          if (data.length) callback(event, JSON.parse(data.join('\n')));
        }
        if (done) { finished = true; break; }
      }
    } finally {
      if (!finished) { controller.abort(); await reader.cancel().catch(() => {}); }
      reader.releaseLock();
    }
  }
  async function reconcile(threadId, epoch, selection) {
    const result = await api('thread&id=' + encodeURIComponent(threadId));
    if (!alive(epoch, selection)) return false;
    if (result.thread?.id !== threadId) throw new Error('The saved response did not match this conversation.');
    accept(result.thread); return true;
  }
  async function send(retryText) {
    if (enhanced()) return sendRun(retryText);
    const message = typeof retryText === 'string' ? retryText : $('input').value.trim();
    if (!message || locked() || !allowed()) return false;
    if (!readyToSend()) { notice('Connect Venice AI on the server before sending. You can still prepare this conversation.'); return false; }
    if (!state.models.some(model => model.id === state.thread.model)) { modelDialog(); return false; }
    if ([...message].length > state.limits.message) { notice('Keep this message within ' + state.limits.message.toLocaleString() + ' characters.', true); return false; }
    const epoch = state.epoch, selection = state.selection; state.busy = true; notice(); controls();
    try {
      if (!state.thread.id || state.thread.title === 'New conversation') await persist({ title: message.replace(/\s+/g, ' ').slice(0, Math.min(72, state.limits.title)) });
    } catch (error) { if (alive(epoch, selection)) { state.busy = false; notice(failure(error), true); render(); } return false; }
    if (!alive(epoch, selection)) return false;
    const requestId = crypto.randomUUID(), threadId = state.thread.id, model = state.thread.model, controller = new AbortController();
    const attempt = { controller, requestId, threadId, stopping: false, done: false, error: null };
    const body = { thread_id: threadId, version: state.thread.version, request_id: requestId, message, model };
    const assistant = { role: 'assistant', content: '', status: 'pending', model, request_id: requestId };
    state.busy = false; state.streaming = attempt; $('input').value = ''; drafts.delete(currentDraftKey());
    state.thread.messages.push({ role: 'user', content: message, status: 'complete', request_id: requestId }, assistant);
    streamStatus('Connecting to ' + modelName(model) + '…'); render(true);
    const active = () => alive(epoch, selection) && state.streaming === attempt;
    function paint() {
      attempt.paint = null; if (!active()) return;
      const target = $('messages').querySelector('.is-assistant[data-request-id="' + requestId + '"] .st-message-content');
      const timeline = $('timeline'), atBottom = timeline.scrollHeight - timeline.scrollTop - timeline.clientHeight < 100;
      if (target) markdown(target, assistant.content); else renderMessages();
      if (atBottom) timeline.scrollTop = timeline.scrollHeight;
    }
    const clearPaint = () => { if (attempt.paint) clearTimeout(attempt.paint); attempt.paint = null; };
    try {
      const response = await api('chat', body, { stream: true, signal: controller.signal });
      if (!active()) { controller.abort(); return; }
      await readEvents(response, (event, data) => {
        if (!active()) return;
        if (data.request_id && data.request_id !== requestId) throw new Error('The response did not match this request.');
        if (event === 'start') { if (data.thread_id !== threadId) throw new Error('The response did not match this conversation.'); streamStatus('Writing a response…'); }
        else if (event === 'delta') {
          if (typeof data.text !== 'string') return;
          if (assistant.content.length + data.text.length > state.limits.assistant * 2) throw new Error('The response reached the conversation limit.');
          assistant.content += data.text; if (!attempt.paint) attempt.paint = setTimeout(paint, 70);
        } else if (event === 'done') { if (data.thread?.id !== threadId) throw new Error('The response did not match this conversation.'); accept(data.thread); attempt.done = true; renderMessages(); }
        else if (event === 'error') { if (data.thread) accept(data.thread); attempt.error = new Error(data.message || 'The model could not complete this response.'); attempt.error.code = data.code; throw attempt.error; }
      }, controller);
      if (!attempt.done) throw new Error('The connection ended before the response was complete.');
      if (active()) streamStatus('Response saved.');
    } catch (error) {
      if (!active()) return;
      const stopped = attempt.stopping;
      assistant.status = stopped ? 'stopped' : 'error'; assistant.error_message = stopped ? '' : failure(error);
      try {
        await reconcile(threadId, epoch, selection);
        if (!active()) return;
        // The first read can race the server's abort cleanup. Give it one bounded retry.
        if (stopped && state.thread.active_request) {
          await new Promise(resolve => setTimeout(resolve, 300));
          if (!active()) return;
          await reconcile(threadId, epoch, selection);
          if (!active()) return;
        }
        if (state.thread.active_request) showRemoteRequest();
        else {
          const saved = state.thread.messages.find(item => item.request_id === requestId && item.role === 'assistant');
          if (!saved) { $('input').value = message; notice(stopped ? 'Stopped. Your message is ready if you want to try again.' : failure(error), !stopped); }
          else if (!stopped && ['failed', 'error', 'stopped'].includes(saved.status)) notice(failure(error), true);
          streamStatus(stopped ? 'Response stopped.' : saved && !['failed', 'error', 'stopped'].includes(saved.status) ? 'Response recovered from saved history.' : 'The response could not be completed.');
        }
      } catch {
        if (!active()) return;
        state.thread.active_request = requestId;
        notice('The connection was interrupted. Reload this conversation to check the saved response before sending again.', true); showRemoteRequest();
      }
    } finally {
      clearPaint();
      if (active()) { state.streaming = null; render(); if (state.thread.active_request) showRemoteRequest(); else if (attempt.done) voice?.completed([...state.thread.messages].reverse().find(item => item.role === 'assistant')?.content || ''); else voice?.settle?.({ status: attempt.stopping ? 'cancelled' : 'failed', message: assistant.error_message || '' }); }
    }
    return true;
  }
  function stop() { if (enhanced() && runs?.active()) { void runs.cancel(); return; } if (state.streaming && !state.streaming.stopping) { state.streaming.stopping = true; state.streaming.controller.abort(); streamStatus('Stopping and checking the saved response…'); controls(); } }

  async function loadModels() {
    const epoch = state.epoch;
    try { const data = await api('models'); if (!alive(epoch)) return; state.models = Array.isArray(data.models) ? data.models.filter(model => model && typeof model.id === 'string') : []; state.modelError = ''; modelsUpdated = data.updated_at || ''; modelsConfigured = typeof data.configured === 'boolean' ? data.configured : null; }
    catch (error) { if (alive(epoch)) state.modelError = failure(error); }
    finally { if (alive(epoch)) { controls(); modelDialogRefresh?.(); } }
  }
  async function loadStatus() {
    const epoch = state.epoch; $('connect-retry').disabled = true;
    try { const status = await api('status'); if (!alive(epoch)) return; state.status = status; for (const key of Object.keys(state.limits)) if (Number.isSafeInteger(status.limits?.[key]) && status.limits[key] > 0) state.limits[key] = status.limits[key]; $('input').maxLength = state.limits.message; }
    catch (error) { if (alive(epoch)) state.status = { configured: true, connected: false, error: { message: failure(error) } }; }
    finally { if (alive(epoch)) { $('connect-retry').disabled = false; connection(); controls(); modelDialogRefresh?.(); if (enhanced()) { void workspace?.load(); void files?.load(); } } }
  }
  async function loadThreads() {
    const epoch = state.epoch;
    try { const result = await api('threads'); if (!alive(epoch)) return; state.threads = Array.isArray(result.threads) ? result.threads.filter(thread => thread && uuidPattern.test(thread.id)) : []; historyLoaded = true; renderHistory(); }
    catch (error) { if (alive(epoch)) { historyLoaded = true; notice(failure(error), true); $('notice').append(document.createTextNode(' '), button('Retry loading conversations', 'st-text-button', () => { notice(); void loadThreads(); })); renderHistory(); } }
  }
  function reset() {
    if (runPaint) clearTimeout(runPaint); runPaint = null; spokenRuns.clear(); $('run').replaceChildren(); $('run').hidden = true;
    state.epoch++; state.selection++; voice?.reset(); runs?.reset(); files?.reset(); workspace?.reset(); state.routing = { mode: 'auto_free' }; state.mode = 'chat'; state.projectId = null; state.streaming?.controller.abort(); state.streaming = null;
    for (const controller of controllers) controller.abort(); controllers.clear(); drafts.clear(); closeDialog(false);
    state.identity = ''; state.thread = blank(); state.threads = []; state.models = []; state.status = null; state.modelError = ''; state.busy = false; state.loading = false; state.search = ''; historyLoaded = false; modelsUpdated = ''; modelsConfigured = null;
    closeMobilePanels(); summaryFingerprint = ''; $('summary-content').replaceChildren(); $('input').value = ''; $('history-search').value = ''; $('messages').replaceChildren(); $('thread-list').replaceChildren(); $('notice').textContent = ''; notice(); streamStatus(); $('app').hidden = true; $('login').hidden = false; render();
  }
  async function unlock() {
    if (!allowed()) { if (state.identity) reset(); return; }
    $('app').hidden = false; $('login').hidden = true;
    if (state.identity === auth.username) return;
    reset(); state.identity = auth.username; $('app').hidden = false; $('login').hidden = true; render();
    const epoch = state.epoch;
    await Promise.allSettled([loadStatus(), loadModels(), loadThreads()]);
    if (alive(epoch) && enhanced() && location.hash === '#connections') { history.replaceState(null, '', location.pathname + location.search); workspace?.open('connections', $('mobile-workspace')); }
  }
  const moduleContext = {
    node, button, api, allowed, alive, epoch: () => state.epoch, openDialog, closeDialog,
    setDialogCleanup: cleanup => { dialogCleanup = cleanup; }, notice, controls,
    thread: () => state.thread, projectId: () => state.projectId, status: () => state.status,
    ensureThread: async () => { if (!state.thread.id) await persist(); return state.thread; },
    onProject: id => { state.projectId = id || null; renderHistory(); files?.clearSelection(); void files?.load(); },
    openRun: async id => { const epoch = state.epoch; const result = await api('run&id=' + encodeURIComponent(id)); if (!alive(epoch)) return; if (!uuidPattern.test(result.run?.thread_id || '')) throw new Error('This task’s conversation is unavailable.'); closeDialog(); await selectThread(result.run.thread_id, true); },
    locked, onNotice: notice
  };
  if (window.PureStudioModules?.voice) voice = window.PureStudioModules.voice({ ...moduleContext,
    onTranscript: text => { $('input').value = [$('input').value.trim(), text].filter(Boolean).join('\n'); preserveDraft(); controls(); $('input').focus(); },
    latestReply: () => [...state.thread.messages].reverse().find(message => message.role === 'assistant')?.content || '',
    canSendVoice: () => !voiceBlockReason(), voiceBlockReason,
    sendVoice: async text => { if (voiceBlockReason() || typeof text !== 'string' || !text.trim()) return false; return await send(text) === true; },
    onState: value => { $('voice-stop').hidden = !(value.listening || value.speaking); $('voice-open').setAttribute('aria-pressed', String(value.readReplies)); $('voice-conversation').setAttribute('aria-pressed', String(Boolean(value.conversation))); $('voice-conversation').dataset.phase = value.phase || ''; }
  });
  if (window.PureStudioModules?.files) files = window.PureStudioModules.files({ ...moduleContext, attachments: $('attachments'), artifacts: $('artifacts') });
  if (window.PureStudioModules?.workspace) workspace = window.PureStudioModules.workspace({ ...moduleContext, projectField: $('project-field'), projectSelect: $('project-select'), openFiles: trigger => files?.open(trigger) });
  let runPaint = null; const spokenRuns = new Set();
  if (window.PureStudioModules?.runs) runs = window.PureStudioModules.runs({ ...moduleContext,
    onChange: run => { if (['waiting', 'failed', 'cancelled'].includes(run?.status)) voice?.settle?.({ status: run.status, message: run.reason || run.error || '' }); if (run?.id && run.thread_id === state.thread.id) { const activeId = ['completed', 'failed', 'cancelled'].includes(run.status) ? null : run.id; if (state.thread.active_run_id !== activeId) { state.thread.active_run_id = activeId; upsert(state.thread); renderHistory(); } } controls(); if (!runPaint) runPaint = setTimeout(() => { runPaint = null; if (allowed()) renderRun(); }, 70); },
    onText: (text, run) => {
      if (run.thread_id && run.thread_id !== state.thread.id) return;
      let message = state.thread.messages.findLast(item => item.role === 'assistant' && item.request_id === run.request_id && item.status === 'pending');
      if (!message) { message = { role: 'assistant', content: '', status: 'pending', request_id: run.request_id }; state.thread.messages.push(message); renderMessages(); }
      message.content = text; message.model = run.route?.model || run.selected_model || '';
      const article = [...$('messages').querySelectorAll('.is-assistant')].findLast(item => item.dataset.requestId === run.request_id);
      if (article) markdown(article.querySelector('.st-message-content'), text);
    },
    onArtifact: artifact => files?.addArtifact(artifact),
    onError: error => { voice?.settle?.({ status: 'failed', message: failure(error) }); notice(failure(error), true); void selectThread(state.thread.id, true); },
    onFinished: async (run, savedThread, options = {}) => {
      const epoch = state.epoch, selection = state.selection, id = state.thread.id;
      try { const result = savedThread ? { thread: savedThread } : await api('thread&id=' + encodeURIComponent(id)); if (!alive(epoch, selection)) return; accept(result.thread); render(); renderRun(); void files?.load(); if (run.status === 'completed' && !spokenRuns.has(run.id)) { spokenRuns.add(run.id); if (!options.replay) voice?.completed([...state.thread.messages].reverse().find(message => message.role === 'assistant' && message.request_id === run.request_id)?.content || run.text || ''); } }
      catch (error) { if (alive(epoch, selection)) { const message = 'Reload this conversation to check the saved response. ' + failure(error); voice?.settle?.({ status: 'failed', message }); notice(message, true); } }
    }
  });
  $('voice-open').hidden = !voice; $('voice-open').onclick = () => voice?.open($('voice-open')); $('voice-stop').onclick = () => voice?.stop();
  $('voice-conversation').hidden = !voice?.openConversation; $('voice-conversation').onclick = () => voice?.openConversation?.($('voice-conversation'));
  $('attach-open').onclick = () => filesPanel($('attach-open'));
  $('workspace-open').onclick = settingsDialog;
  $('mobile-workspace').onclick = () => workspacePanel('projects', $('mobile-workspace'));
  for (const item of document.querySelectorAll('[data-st-workspace]')) item.onclick = () => workspacePanel(item.dataset.stWorkspace, item);
  for (const item of document.querySelectorAll('[data-st-files]')) item.onclick = () => filesPanel(item);
  for (const item of $('mode').querySelectorAll('button')) item.onclick = () => { if (!locked()) { state.modeRevision++; state.mode = item.dataset.mode; controls(); } };

  const starters = [
    ['suppliers', 'Compare supplier options', 'Turn quotes into a clear comparison', 'Help me compare supplier options. Ask me for the quotes, lead times, minimum quantities, and quality requirements, then build a practical comparison.'],
    ['logistics', 'Plan a shipment', 'Work through timing and constraints', 'Help me plan a shipment. Start by asking about origin, destination, contents, timeline, and constraints. Make any assumptions explicit.'],
    ['fulfillment', 'Improve a handoff', 'Draft a clear packing and dispatch SOP', 'Help me draft a fulfillment handoff checklist. Ask about our current packing, verification, dispatch, and exception steps before suggesting changes.'],
    ['strategy', 'Pressure-test a plan', 'Explore tradeoffs and next steps', 'Help me pressure-test a business plan. Ask about the goal, constraints, assumptions, and how success will be measured, then identify tradeoffs and next steps.']
  ];
  for (const [focus, title, description, prompt] of starters) {
    const item = button('', 'st-starter'); item.append(node('strong', null, title), node('span', null, description));
    item.onclick = () => { if (locked()) return; $('input').value = prompt; if (!state.thread.id) state.thread.focus = focus; preserveDraft(); controls(); $('input').focus(); }; $('starters').append(item);
  }
  $('history-search').oninput = () => { state.search = $('history-search').value; renderHistory(); };
  $('history-open').onclick = () => setPanel('history', !historyVisible); $('history-close').onclick = () => setPanel('history', false);
  $('summary-open').onclick = () => setPanel('summary', !summaryVisible); $('summary-close').onclick = () => setPanel('summary', false);
  $('panel-backdrop').onclick = () => setPanel(historyVisible ? 'history' : 'summary', false);
  $('new').onclick = $('new-top').onclick = () => void newThread();
  $('model-open').onclick = modelDialog; $('context-open').onclick = contextDialog; $('thread-options').onclick = optionsDialog;
  $('connect-retry').onclick = () => void Promise.allSettled([loadStatus(), loadModels(), loadThreads()]);
  $('dialog-close').onclick = () => closeDialog(); $('dialog').addEventListener('cancel', event => { event.preventDefault(); closeDialog(); });
  $('dialog').addEventListener('close', () => { $('app').inert = false; });
  $('dialog').addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    const controls = [...$('dialog').querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href]')].filter(item => !item.closest('[hidden]') && item.getClientRects().length), first = controls[0], last = controls.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  });
  $('input').oninput = () => { preserveDraft(); controls(); };
  $('input').onkeydown = event => { if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && !event.altKey && !event.ctrlKey && !event.metaKey) { event.preventDefault(); if (!$('send').disabled) void send(); } };
  $('composer').onsubmit = event => { event.preventDefault(); void send(); }; $('stop').onclick = stop;
  $('logout').onclick = async () => { try { await auth.logout(); } catch (error) { notice(failure(error), true); } };
  window.addEventListener('pure-admin-auth-change', event => { if (!event.detail?.authenticated || !allowed() || (state.identity && state.identity !== auth.username)) reset(); if (allowed()) void unlock(); });
  window.addEventListener('pagehide', () => { voice?.stop(); runs?.detach(false); if (state.streaming) state.streaming.controller.abort(); });
  window.addEventListener('resize', resizeComposer);
  $('add-open').onclick = () => { const open = $('add-menu').hidden; $('add-menu').hidden = !open; $('add-open').setAttribute('aria-expanded', String(open)); if (open) $('add-menu').querySelector('button:not([hidden]):not(:disabled)')?.focus(); };
  $('add-menu').addEventListener('keydown', event => { const items = [...$('add-menu').querySelectorAll('button:not([hidden]):not(:disabled)')]; if (['ArrowDown', 'ArrowUp'].includes(event.key)) { event.preventDefault(); const delta = event.key === 'ArrowDown' ? 1 : -1, current = items.indexOf(document.activeElement); items[(current + delta + items.length) % items.length]?.focus(); } else if (event.key === 'Escape') { event.preventDefault(); closeAddMenu(true); } });
  document.addEventListener('pointerdown', event => { if (!event.target.closest('.st-add-container')) closeAddMenu(); });
  document.addEventListener('keydown', event => {
    if (!allowed() || $('dialog').open) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setPanel('history', true, false); $('history-search').focus(); return; }
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'o') { event.preventDefault(); void newThread(); return; }
    const panel = panelMobile() ? historyVisible ? 'history' : summaryVisible ? 'summary' : null : null;
    if (!panel) return;
    if (event.key === 'Escape') { event.preventDefault(); setPanel(panel, false); }
    if (event.key === 'Tab') { const items = [...$(panel).querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),a[href]')].filter(item => !item.closest('[hidden]') && item.getClientRects().length), first = items[0], last = items.at(-1); if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); } }
  });
  $('admin-toggle-slot').addEventListener('click', () => { if (panelMobile()) { historyVisible = false; summaryVisible = false; applyPanels(); } });
  panelMedia?.addEventListener('change', () => { historyVisible = panelMobile() ? false : panelPrefs.history !== false; summaryVisible = !panelMobile() && panelPrefs.summary === true; applyPanels(); });
  window.addEventListener('storage', event => { if (event.key !== panelKey || panelMobile()) return; try { const parsed = JSON.parse(event.newValue || '{}'); panelPrefs = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? { history: parsed.history !== false, summary: parsed.summary === true } : {}; historyVisible = panelPrefs.history !== false; summaryVisible = panelPrefs.summary === true; applyPanels(); } catch {} });
  applyPanels();

  auth.bindForm({ form: $('login-form'), heading: $('login-heading'), description: $('login-description'), status: $('login-status'), error: $('login-error'), workspace: 'studio', onAuthenticated: unlock });
  render();
})();
 + Number(data.budget).toFixed(2) + ' per run' : 'Free models only'), summaryRow('Focus', data.focus), summaryRow('Messages', String(data.messages)), summaryRow('Enabled connections', String(data.connections)));
    target.append(details);
    if (data.run) { const status = node('section', 'st-summary-section'); status.append(node('h3', null, 'Current task'), node('p', null, data.run.status || 'Ready')); if (data.run.reason) status.append(node('p', 'st-muted', data.run.reason)); status.append(node('p', 'st-muted', data.run.tools + ' tool steps' + (Number.isFinite(data.run.model_calls) ? ' · ' + data.run.model_calls + ' model calls' : ''))); target.append(status); }
    const instructions = node('section', 'st-summary-section'); instructions.append(node('h3', null, 'Conversation instructions'), node('p', null, data.context ? data.context.slice(0, 800) + (data.context.length > 800 ? '…' : '') : 'Add background and preferences to guide this conversation.'));
    const edit = button('Customize conversation', 'st-text-button', () => { closeMobilePanels(); contextDialog(); }); edit.disabled = locked(); instructions.append(edit); target.append(instructions);
    if (data.files.length) { const section = node('section', 'st-summary-section'); section.append(node('h3', null, 'Files in your draft')); const list = node('ul'); for (const name of data.files) list.append(node('li', null, name)); section.append(list); target.append(section); }
  }
  function workspacePanel(tab, trigger) { if (!enhanced() || !workspace) return; closeMobilePanels(); workspace.open(tab, trigger); }
  function filesPanel(trigger) { if (!enhanced() || !files) return; closeMobilePanels(); files.open(trigger); }
  function settingsDialog() {
    closeMobilePanels();
    const content = openDialog('Studio settings', $('workspace-open'));
    const appearance = node('section', 'st-settings-section'); appearance.append(node('h3', null, 'Appearance'), node('p', 'st-dialog-description', 'Choose the appearance for every PURE dashboard tab.'));
    const themes = node('div', 'st-theme-choices');
    for (const [value, title] of [['light', 'Light'], ['dark', 'Dark']]) { const choice = button(title, 'st-button', () => { window.PureAdminTheme?.set(value); for (const item of themes.children) item.setAttribute('aria-pressed', String(item.dataset.theme === value)); }); choice.dataset.theme = value; choice.setAttribute('aria-pressed', String((window.PureAdminTheme?.get() || document.documentElement.dataset.adminTheme || 'dark') === value)); themes.append(choice); }
    appearance.append(themes); content.append(appearance);
    const workspaceOptions = node('section', 'st-settings-section'); workspaceOptions.append(node('h3', null, 'Workspace'));
    const options = node('div', 'st-options');
    for (const [tab, label] of [['projects', 'Projects and instructions'], ['memory', 'Saved memory'], ['tasks', 'Scheduled tasks'], ['connections', 'Connected accounts'], ['computer', 'Computer access']]) { const item = button(label, 'st-button', () => workspacePanel(tab, $('workspace-open'))); item.disabled = !enhanced(); options.append(item); }
    workspaceOptions.append(options); content.append(workspaceOptions);
    const voiceSettings = button('Voice and dictation', 'st-button', () => voice?.open($('workspace-open'))); voiceSettings.disabled = !voice; content.append(voiceSettings);
  }
  function voiceBlockReason() {
    if (!allowed()) return 'Sign in to Studio to start a voice conversation.';
    if ($('input').value.trim()) return 'Send or clear the existing message draft before starting a voice conversation.';
    if (locked()) return 'Finish or stop the current task before starting a voice conversation.';
    if (!readyToSend()) return 'Connect Venice AI before starting a voice conversation.';
    if (unavailableFreeRouting()) return 'No verified free Venice model is available. Choose a credit-funded route and approve its budget before starting voice.';
    if (files?.busy()) return 'Wait for the file upload to finish.';
    if (workspace?.canRun() === false) return 'Choose an active project before starting a voice conversation.';
    return '';
  }

  function notice(message = '', error = false) { $('notice').textContent = message; $('notice').hidden = !message; $('notice').classList.toggle('is-error', error); }
  function streamStatus(message = '') { $('stream-status').textContent = message; $('stream-status').hidden = !message; }
  function failure(error) { return error?.message || 'This action could not be completed. Try again.'; }
  function checkedThread(thread) {
    if (!thread || !uuidPattern.test(thread.id) || !Number.isSafeInteger(thread.version) || !Array.isArray(thread.messages)) throw new Error('Studio could not read this conversation. Reload it to try again.');
    return { ...thread, title: typeof thread.title === 'string' ? thread.title : 'New conversation', focus: Object.hasOwn(focuses, thread.focus) ? thread.focus : 'general', model: typeof thread.model === 'string' ? thread.model : '', context: typeof thread.context === 'string' ? thread.context : '', messages: thread.messages.filter(message => message && ['user', 'assistant'].includes(message.role) && typeof message.content === 'string') };
  }
  async function api(action, body, options = {}) {
    const epoch = state.epoch;
    if (!allowed()) throw new Error('Studio requires your ADMIN account.');
    const controller = new AbortController(); controllers.add(controller);
    try {
      const response = await auth.fetch(endpoint + action, { method: body ? 'POST' : 'GET', ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}), signal: options.signal || controller.signal });
      if (options.stream && response.ok) return response;
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 403 && alive(epoch)) await auth.refresh().catch(() => {});
        const error = new Error(typeof data.error === 'string' ? data.error : data.error?.message || data.message || 'Studio is temporarily unavailable.');
        error.status = response.status; error.code = data.code || data.error?.code; throw error;
      }
      return data;
    } finally { controllers.delete(controller); }
  }
  function upsert(thread) {
    const index = state.threads.findIndex(item => item.id === thread.id);
    const summary = { ...thread }; delete summary.messages;
    if (index < 0) state.threads.unshift(summary); else state.threads[index] = summary;
    state.threads.sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
  }
  function accept(thread) { state.thread = checkedThread(thread); upsert(state.thread); }
  function preserveDraft() { drafts.set(currentDraftKey(), $('input').value); }
  function connection() {
    const status = state.status;
    $('connection').hidden = readyToSend();
    $('connect-retry').hidden = !status;
    $('connection-title').textContent = !status ? 'Connecting to Studio…' : !status.configured ? 'Connect Venice AI' : 'The model connection needs attention';
    $('connection-detail').textContent = !status ? 'Loading your saved work and model catalogue.' : !status.configured ? 'Venice AI is not connected. You can prepare chats and context.' : status.error?.message || 'The provider could not be reached. Your saved conversations and context are still available.';
  }
  function resizeComposer() {
    const input = $('input'); input.style.height = 'auto';
    input.style.height = Math.max(40, Math.min(128, input.scrollHeight)) + 'px';
  }
  function controls() {
    const busy = locked(), model = state.thread.model, modern = enhanced(), running = modern && (runs?.active() || state.thread.active_run_id);
    $('send').disabled = busy || !readyToSend() || unavailableFreeRouting() || (modern && workspace?.canRun() === false) || (!modern && (!model || !state.models.some(item => item.id === model))) || (!$('input').value.trim() && !files?.selected().length) || files?.busy();
    $('send').hidden = Boolean(state.streaming || running); $('stop').hidden = !(state.streaming || running);
    $('stop').disabled = Boolean(state.streaming?.stopping || runs?.snapshot()?.cancelling || runs?.snapshot()?.cancel_requested || (running && !runs?.snapshot()?.id));
    $('input').disabled = Boolean(state.busy || state.loading);
    $('new').disabled = Boolean(state.busy || state.streaming); $('new-top').disabled = $('new').disabled;
    $('model-open').disabled = busy; $('context-open').disabled = busy;
    $('thread-options').disabled = !allowed();
    $('thread-title').textContent = state.thread.title;
    $('thread-title').title = state.thread.title;
    $('model-label').textContent = modern ? state.routing.mode === 'auto_free' ? 'Auto · Free' : state.routing.mode === 'auto_paid' ? 'Auto · Venice credits' : modelName(state.routing.model_id) + (paidRouting() ? ' · Venice credits' : ' · Free') : modelName(model);
    $('model-open').title = modern ? $('model-label').textContent : model || 'Choose a model';
    $('mode').hidden = !modern;
    for (const item of $('mode').querySelectorAll('button')) { item.setAttribute('aria-pressed', String(item.dataset.mode === state.mode)); item.disabled = busy; }
    $('attach-open').hidden = !modern; $('attach-open').disabled = busy;
    $('workspace-open').hidden = !modern; $('mobile-workspace').hidden = !modern; $('workspace-links').hidden = !modern;
    for (const item of $('add-menu').querySelectorAll('[data-st-files],[data-st-workspace]')) item.hidden = !modern;
    $('focus-label').textContent = focuses[state.thread.focus] || focuses.general;
    $('context-open').setAttribute('aria-label', 'Work focus: ' + (focuses[state.thread.focus] || focuses.general) + '. Edit context and instructions');
    $('save-status').textContent = state.loading ? 'Loading…' : state.busy ? 'Saving…' : state.streaming ? 'Writing…' : state.thread.active_request ? 'Reply running' : state.thread.id ? 'Saved' : 'Draft';
    $('save-status').dataset.state = state.loading || state.busy || state.streaming || state.thread.active_request ? 'busy' : state.thread.id ? 'saved' : 'new';
    $('input-help').textContent = modern && workspace?.canRun() === false ? 'This project is archived. Start a new chat or choose another project.' : !readyToSend() ? 'Draft now. Connect Venice AI to send.' : unavailableFreeRouting() ? 'Choose Venice credits and approve a budget to send.' : modern ? state.mode === 'work' ? paidRouting() ? 'Work uses enabled tools · Approved credit budget' : 'Work uses enabled tools · Free by default' : 'Chat uses no external tools' : !model ? 'Choose a model to send.' : !state.models.some(item => item.id === model) ? 'Refresh the catalogue or choose another model.' : 'Enter sends · Shift + Enter adds a line';
    for (const row of document.querySelectorAll('.st-thread-row')) row.disabled = Boolean(state.busy || state.streaming);
    resizeComposer(); renderSummary();
  }
  function historyList(container, query = state.search) {
    container.replaceChildren();
    const term = query.trim().toLowerCase();
    const list = state.threads.filter(thread => (!state.projectId || thread.project_id === state.projectId) && [thread.title, thread.focus, thread.model].join(' ').toLowerCase().includes(term));
    if (!list.length) container.append(node('p', 'st-history-empty', !historyLoaded ? 'Loading conversations…' : term ? 'No conversations match this search.' : 'Your conversations will appear here. Start a new chat when you’re ready.'));
    for (const thread of list) {
      const row = button('', 'st-thread-row', () => { closeDialog(); closeMobilePanels(); void selectThread(thread.id); });
      row.dataset.threadId = thread.id; row.setAttribute('aria-current', String(thread.id === state.thread.id));
      row.append(node('strong', null, thread.title || 'New conversation'));
      const date = new Date(thread.updated_at);
      row.append(node('span', null, (focuses[thread.focus] || 'General') + (thread.active_run_id ? ' · Active task' : '') + (Number.isNaN(date.valueOf()) ? '' : ' · ' + date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }))));
      row.disabled = Boolean(state.busy || state.streaming); container.append(row);
    }
  }
  function renderHistory() { $('thread-count').textContent = String(state.threads.length); historyList($('thread-list')); const list = $('dialog-content').querySelector('[data-history-list]'); if (list) historyList(list); }

  // Build Markdown with text nodes only. Raw HTML and remote images remain inert text.
  function inline(parent, text, depth = 0) {
    if (depth > 4) { parent.append(document.createTextNode(text)); return; }
    const pattern = /(`[^`\n]+`|\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*|\[[^\]\n]+\]\([^\s)]+\))/g;
    let start = 0, match;
    while ((match = pattern.exec(text))) {
      parent.append(document.createTextNode(text.slice(start, match.index)));
      const token = match[0]; let element;
      if (token.startsWith('`')) element = node('code', null, token.slice(1, -1));
      else if (token.startsWith('**') || token.startsWith('__')) { element = node('strong'); inline(element, token.slice(2, -2), depth + 1); }
      else if (token.startsWith('*')) { element = node('em'); inline(element, token.slice(1, -1), depth + 1); }
      else {
        const parts = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
        try {
          const url = new URL(parts[2]);
          if (!['https:', 'http:'].includes(url.protocol) || /[\u0000-\u0020]/.test(parts[2])) throw Error();
          element = node('a', null, parts[1]); element.href = url.href; element.target = '_blank'; element.rel = 'noopener noreferrer'; element.referrerPolicy = 'no-referrer';
        } catch { element = document.createTextNode(token); }
      }
      parent.append(element); start = pattern.lastIndex;
    }
    parent.append(document.createTextNode(text.slice(start)));
  }
  function markdown(target, content) {
    target.replaceChildren();
    const lines = content.replace(/\r\n?/g, '\n').split('\n');
    const cells = line => line.trim().replace(/^\||\|$/g, '').split('|').map(value => value.trim());
    for (let index = 0; index < lines.length;) {
      const line = lines[index];
      if (!line.trim()) { index++; continue; }
      if (/^\s*```/.test(line)) {
        const code = []; index++;
        while (index < lines.length && !/^\s*```/.test(lines[index])) code.push(lines[index++]);
        index++; const pre = node('pre'); pre.append(node('code', null, code.join('\n'))); target.append(pre); continue;
      }
      if (index + 1 < lines.length && line.includes('|') && /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(lines[index + 1])) {
        const wrapper = node('div', 'st-table-wrap'), table = node('table'), head = node('thead'), row = node('tr'), body = node('tbody');
        for (const text of cells(line)) { const th = node('th'); th.scope = 'col'; inline(th, text); row.append(th); }
        head.append(row); table.append(head, body); index += 2;
        while (index < lines.length && lines[index].includes('|') && lines[index].trim()) { const tr = node('tr'); for (const text of cells(lines[index++])) { const td = node('td'); inline(td, text); tr.append(td); } body.append(tr); }
        wrapper.append(table); target.append(wrapper); continue;
      }
      const heading = /^(#{1,6})\s+(.+)$/.exec(line);
      if (heading) { const title = node('h' + Math.min(heading[1].length + 1, 4)); inline(title, heading[2]); target.append(title); index++; continue; }
      if (/^\s*(---+|\*\*\*+)\s*$/.test(line)) { target.append(node('hr')); index++; continue; }
      if (/^\s*>\s?/.test(line)) { const quote = node('blockquote'); while (index < lines.length && /^\s*>/.test(lines[index])) { const p = node('p'); inline(p, lines[index++].replace(/^\s*>\s?/, '')); quote.append(p); } target.append(quote); continue; }
      const list = /^\s*(?:[-*+] |\d+\. )/.exec(line);
      if (list) { const ordered = /^\s*\d+\./.test(line), ul = node(ordered ? 'ol' : 'ul'); while (index < lines.length && (ordered ? /^\s*\d+\. / : /^\s*[-*+] /).test(lines[index])) { const li = node('li'); inline(li, lines[index++].replace(/^\s*(?:[-*+] |\d+\. )/, '')); ul.append(li); } target.append(ul); continue; }
      const paragraph = node('p');
      do { if (paragraph.childNodes.length) paragraph.append(node('br')); inline(paragraph, lines[index++]); }
      while (index < lines.length && lines[index].trim() && !/^\s*(#{1,6} |```|>|[-*+] |\d+\. )/.test(lines[index]) && !(index + 1 < lines.length && lines[index + 1].includes('---') && lines[index].includes('|')));
      target.append(paragraph);
    }
  }
  async function copyText(text, source) {
    const epoch = state.epoch;
    try { await navigator.clipboard.writeText(text); if (alive(epoch) && source?.isConnected) { const previous = source.textContent; source.textContent = 'Copied'; setTimeout(() => { if (alive(epoch) && source.isConnected) source.textContent = previous; }, 1600); } }
    catch { if (!alive(epoch)) return; const content = openDialog('Copy conversation', source); content.append(node('p', 'st-dialog-description', 'Select the text below and copy it.')); const area = node('textarea'); area.value = text; area.readOnly = true; area.rows = 12; area.className = 'st-copy-fallback'; content.append(area); area.focus(); area.select(); }
  }
  function retryMessage(message) {
    if (locked()) return;
    const index = state.thread.messages.indexOf(message), previous = state.thread.messages.slice(0, index + 1).reverse().find(item => item.role === 'user');
    if (previous) void send(previous.content);
  }
  function renderMessages(scroll = false) {
    const timeline = $('timeline'), atBottom = timeline.scrollHeight - timeline.scrollTop - timeline.clientHeight < 100;
    const messages = state.thread.messages; $('empty').hidden = messages.length > 0 || state.loading; $('messages').replaceChildren();
    for (const [index, message] of messages.entries()) {
      const article = node('article', 'st-message' + (message.role === 'user' ? ' is-user' : ' is-assistant')), head = node('div', 'st-message-head'), content = node('div', 'st-message-content');
      if (message.request_id) article.dataset.requestId = message.request_id;
      head.append(node('strong', null, message.role === 'user' ? 'You' : 'Studio'));
      if (message.role === 'assistant' && message.model) head.append(node('span', 'st-message-model', modelName(message.model)));
      if (message.content) { const copy = button('Copy', 'st-text-button st-message-copy'); copy.setAttribute('aria-label', 'Copy ' + (message.role === 'user' ? 'your message' : 'Studio response')); copy.onclick = () => void copyText(message.content, copy); head.append(copy); }
      if (message.role === 'user') content.textContent = message.content; else markdown(content, message.content || (message.status === 'pending' ? 'Thinking…' : ''));
      article.append(head, content);
      if (['failed', 'error', 'stopped', 'interrupted'].includes(message.status)) {
        article.append(node('p', 'st-message-note', message.status === 'stopped' ? 'Response stopped. Any partial response has been kept.' : message.error_message || 'The response was interrupted. You can try again.'));
        if (index === messages.length - 1) { const retry = button('Retry response', 'st-button st-message-retry', () => retryMessage(message)); retry.disabled = locked() || !readyToSend(); article.append(retry); }
      }
      $('messages').append(article);
    }
    if (scroll || atBottom) timeline.scrollTop = timeline.scrollHeight;
  }
  function render(scroll = false) { connection(); controls(); renderHistory(); renderMessages(scroll); renderRun(); }

  function closeDialog(restore = true) {
    const cleanup = dialogCleanup; dialogCleanup = null; cleanup?.();
    state.modal++; modelDialogRefresh = null; if ($('dialog').open) $('dialog').close(); $('dialog-content').replaceChildren(); $('app').inert = false;
    if (restore && allowed()) { if (dialogTrigger?.isConnected && !dialogTrigger.closest('[hidden],[inert]')) dialogTrigger.focus(); else $('history-open').focus(); } dialogTrigger = null;
  }
  function openDialog(title, trigger) {
    closeAddMenu();
    const cleanup = dialogCleanup; dialogCleanup = null; cleanup?.();
    state.modal++; modelDialogRefresh = null; $('dialog-content').replaceChildren(); $('dialog').className = 'st-dialog'; $('dialog-title').textContent = title;
    dialogTrigger = trigger || document.activeElement; $('app').inert = true;
    if (!$('dialog').open) $('dialog').showModal(); $('dialog-close').focus(); return $('dialog-content');
  }
  function dialogError(container, error, action) {
    let message = container.querySelector('.st-notice'); if (!message) { message = node('p', 'st-notice is-error'); message.setAttribute('role', 'status'); container.prepend(message); }
    message.textContent = failure(error);
    if (error.status === 409 && !container.querySelector('[data-reload]')) { const reload = button('Reload latest conversation', 'st-text-button', () => { closeDialog(); void selectThread(state.thread.id, true); }); reload.dataset.reload = ''; container.append(reload); }
    if (action) action.disabled = false;
  }
  function formError(epoch, modal, content, error, action) {
    if (!alive(epoch)) return;
    if (state.modal === modal) dialogError(content, error, action); else notice(failure(error), true);
  }
  async function persist(changes = {}) {
    const epoch = state.epoch, selection = state.selection, thread = state.thread;
    const body = { thread_id: thread.id, version: thread.version, title: thread.title, focus: thread.focus, model: thread.model, context: thread.context, ...changes };
    const data = await api('thread_save', body);
    if (!alive(epoch, selection)) return null;
    const oldKey = currentDraftKey(); accept(data.thread);
    if (oldKey !== currentDraftKey()) { drafts.set(currentDraftKey(), drafts.get(oldKey) || $('input').value); drafts.delete(oldKey); }
    return state.thread;
  }
  async function selectThread(id, reload = false) {
    if (!id || state.busy || state.streaming || (!reload && state.thread.id === id)) return;
    voice?.stop(); preserveDraft(); runs?.detach(); files?.clearSelection(); const epoch = state.epoch, selection = ++state.selection;
    state.loading = true; state.thread = blank(); state.thread.id = id; state.thread.title = state.threads.find(item => item.id === id)?.title || 'Conversation'; $('input').value = ''; notice(); streamStatus(); render();
    try { const data = await api('thread&id=' + encodeURIComponent(id)); if (!alive(epoch, selection)) return; accept(data.thread); $('input').value = drafts.get(id) || ''; if (enhanced()) { state.routing = { mode: 'auto_free' }; workspace?.useProject(state.thread.project_id || null, false); void restoreRun(id); files?.load(); } }
    catch (error) { if (alive(epoch, selection)) { notice(failure(error), true); state.thread = blank(); } }
    finally { if (alive(epoch, selection)) { state.loading = false; render(true); if (state.thread.active_request) showRemoteRequest(); } }
  }
  async function newThread() {
    if (state.busy || state.streaming) return;
    voice?.stop(); closeMobilePanels(); preserveDraft(); closeDialog(); runs?.detach(); files?.clearSelection(); state.routing = { mode: 'auto_free' }; state.selection++; state.loading = false; state.thread = blank(); $('input').value = ''; notice(); streamStatus();
    const epoch = state.epoch, selection = state.selection; state.busy = true; render();
    try { await persist(); if (alive(epoch, selection)) $('input').focus(); }
    catch (error) { if (alive(epoch, selection)) notice(failure(error), true); }
    finally { if (alive(epoch, selection)) { state.busy = false; render(true); } }
  }
  function showRemoteRequest() {
    $('stream-status').replaceChildren(document.createTextNode('A response is still running for this conversation. ')); $('stream-status').hidden = false;
    $('stream-status').append(button('Reload conversation', 'st-text-button', () => void selectThread(state.thread.id, true)));
  }
  function historyDialog() {
    const content = openDialog('Conversations', $('history-open')); $('dialog').classList.add('st-history-dialog');
    const label = node('label', 'st-search'), input = node('input'); input.type = 'search'; input.placeholder = 'Search conversations'; input.setAttribute('aria-label', 'Search saved conversations'); input.value = state.search; label.append(input);
    const list = node('div', 'st-thread-list'); list.dataset.historyList = ''; content.append(label, list, button('+ New conversation', 'st-button', () => void newThread()));
    input.oninput = () => { state.search = input.value; $('history-search').value = input.value; renderHistory(); }; historyList(list); input.focus();
  }
  function capabilities(model) {
    const features = ['Text chat'], params = model.supported_parameters || [], modalities = model.architecture?.input_modalities || [];
    if (params.includes('reasoning') || params.includes('include_reasoning')) features.push('Reasoning');
    if (params.includes('tools')) features.push('Tools'); if (modalities.includes('image')) features.push('Vision'); if (modalities.includes('audio')) features.push('Audio');
    return features.join(' · ');
  }
  function price(value) { const amount = Number(value); return value === null || value === undefined || value === '' || !Number.isFinite(amount) || amount < 0 ? 'Unavailable' : '$' + (amount * 1000000).toLocaleString('en-US', { maximumFractionDigits: 4 }); }
  function modelDialog() {
    if (enhanced()) { routingDialog(); return; }
    const content = openDialog('Choose a model', $('model-open')), modal = state.modal, epoch = state.epoch;
    content.append(node('p', 'st-dialog-description', 'Search the live Venice AI catalogue by model or capability. This workspace sends text; model capabilities are shown for reference.'));
    const label = node('label', 'st-search'), search = node('input'); search.type = 'search'; search.placeholder = 'Search models and providers'; search.setAttribute('aria-label', 'Search models and providers'); label.append(search);
    const summary = node('div', 'st-model-summary'), count = node('span'), refresh = button('Refresh catalogue', 'st-text-button'); summary.append(count, refresh);
    const list = node('div', 'st-model-list'); content.append(label, summary, list);
    function results() {
      list.replaceChildren(); const term = search.value.trim().toLowerCase();
      const models = state.models.filter(model => [model.id, model.name, capabilities(model)].join(' ').toLowerCase().includes(term));
      count.textContent = models.length + ' models' + (modelsUpdated ? ' · Live catalogue' : '');
      if (!models.length) list.append(node('p', 'st-history-empty', state.modelError || (term ? 'No models match this search.' : 'The model catalogue is loading.')));
      for (const model of models) {
        const item = button('', 'st-model-option'); item.dataset.model = model.id; item.setAttribute('aria-pressed', String(state.thread.model === model.id));
        item.append(node('strong', null, model.name || model.id), node('span', 'st-model-id', model.id));
        const meta = node('div', 'st-model-meta'), context = Number(model.context_length || model.top_provider?.context_length || 0);
        meta.append(node('span', null, context ? context.toLocaleString() + ' token context' : 'Context unavailable'));
        if (model.pricing?.dynamic) meta.append(node('span', null, 'Dynamic pricing'));
        else meta.append(node('span', null, 'Input ' + price(model.pricing?.prompt) + ' / 1M'), node('span', null, 'Output ' + price(model.pricing?.completion) + ' / 1M'));
        item.append(meta, node('span', 'st-model-capabilities', capabilities(model)));
        item.onclick = async () => {
          if (locked()) return; state.busy = true; for (const option of list.querySelectorAll('button')) option.disabled = true; controls();
          try { await persist({ model: model.id }); if (alive(epoch) && state.modal === modal) closeDialog(); }
          catch (error) { formError(epoch, modal, content, error); }
          finally { if (alive(epoch)) { state.busy = false; render(); if (state.modal === modal) results(); } }
        }; list.append(item);
      }
    }
    search.oninput = results; refresh.onclick = async () => { refresh.disabled = true; await loadModels(); if (alive(epoch) && state.modal === modal) { refresh.disabled = false; results(); } };
    modelDialogRefresh = () => { if (alive(epoch) && state.modal === modal) results(); };
    results(); search.focus();
  }
  function contextDialog() {
    const content = openDialog('Work context', $('context-open')), modal = state.modal, epoch = state.epoch;
    content.append(node('p', 'st-dialog-description', 'Give this conversation a focus, useful background, and instructions. Saved context is included with each message in this thread.'));
    const form = node('form', 'st-form'), focusLabel = node('label', null, 'Work focus'), focus = node('select'); focus.name = 'focus';
    for (const [value, name] of Object.entries(focuses)) { const option = node('option', null, name); option.value = value; focus.append(option); } focus.value = state.thread.focus; focusLabel.append(focus);
    const contextLabel = node('label', null, 'Context and instructions'), context = node('textarea'); context.name = 'context'; context.maxLength = state.limits.context; context.rows = 8; context.value = state.thread.context; context.placeholder = 'Relevant background, constraints, tone, or how you want responses structured…'; contextLabel.append(context);
    const actions = node('div', 'st-dialog-actions'), save = button('Save context', 'st-button st-primary'); save.type = 'submit'; actions.append(save);
    form.append(focusLabel, contextLabel, node('p', 'st-form-help', 'Only add the information you want to share with the selected model. Studio does not pull private order data into the conversation.'), actions); content.append(form);
    form.onsubmit = async event => {
      event.preventDefault(); if (locked() || !form.reportValidity()) return; state.busy = true; save.disabled = true; controls();
      try { await persist({ focus: focus.value, context: context.value }); if (alive(epoch) && state.modal === modal) closeDialog(); }
      catch (error) { formError(epoch, modal, content, error, save); }
      finally { if (alive(epoch)) { state.busy = false; render(); } }
    }; focus.focus();
  }
  function transcript() {
    return '# ' + state.thread.title + '\n\nWork focus: ' + focuses[state.thread.focus] + '\nModel: ' + (state.thread.model || 'Not selected') + '\n' + (state.thread.context ? '\n## Work context\n\n' + state.thread.context + '\n' : '') + state.thread.messages.map(message => '\n## ' + (message.role === 'user' ? 'You' : 'Studio') + '\n\n' + message.content + (['failed', 'stopped', 'error'].includes(message.status) ? '\n\n[' + message.status + ']' : '') + '\n').join('');
  }
  function exportThread() {
    const blob = new Blob([transcript()], { type: 'text/markdown;charset=utf-8' }), url = URL.createObjectURL(blob), link = node('a');
    link.href = url; link.download = (state.thread.title.replace(/[^a-z0-9_-]+/gi, '-').slice(0, 80) || 'studio-conversation') + '.md'; document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 0); closeDialog(); notice('Conversation exported as Markdown.');
  }
  function renameDialog() {
    const content = openDialog('Rename conversation', $('thread-options')), epoch = state.epoch, modal = state.modal, form = node('form', 'st-form'), label = node('label', null, 'Conversation title'), input = node('input');
    input.name = 'title'; input.maxLength = state.limits.title; input.required = true; input.value = state.thread.title; label.append(input);
    const save = button('Save title', 'st-button st-primary'); save.type = 'submit'; form.append(label, save); content.append(form);
    form.onsubmit = async event => { event.preventDefault(); if (locked() || !input.value.trim() || !form.reportValidity()) return; state.busy = true; save.disabled = true; controls(); try { await persist({ title: input.value.trim() }); if (alive(epoch) && state.modal === modal) closeDialog(); } catch (error) { formError(epoch, modal, content, error, save); } finally { if (alive(epoch)) { state.busy = false; render(); } } }; input.focus(); input.select();
  }
  function deleteDialog() {
    const content = openDialog('Delete conversation?', $('thread-options')), epoch = state.epoch, modal = state.modal, id = state.thread.id;
    content.append(node('p', 'st-dialog-description', '“' + state.thread.title + '” and its messages will be deleted. This cannot be undone.'));
    const actions = node('div', 'st-dialog-actions'), cancel = button('Keep conversation', 'st-button', () => closeDialog()), remove = button('Delete conversation', 'st-button st-primary'); actions.append(cancel, remove); content.append(actions);
    remove.onclick = async () => { if (locked()) return; state.busy = true; remove.disabled = true; controls(); try { await api('thread_delete', { thread_id: id, version: state.thread.version }); if (!alive(epoch)) return; state.threads = state.threads.filter(thread => thread.id !== id); drafts.delete(id); state.selection++; state.thread = blank(); $('input').value = ''; if (state.modal === modal) closeDialog(); notice('Conversation deleted.'); } catch (error) { formError(epoch, modal, content, error, remove); } finally { if (alive(epoch)) { state.busy = false; render(); } } }; cancel.focus();
  }
  function optionsDialog() {
    if (!allowed()) return;
    const content = openDialog('Conversation options', $('thread-options')), options = node('div', 'st-options');
    const copy = button('Copy conversation', 'st-button'); copy.onclick = () => void copyText(transcript(), copy);
    const rename = button('Rename conversation', 'st-button', renameDialog), reload = button('Reload conversation', 'st-button', () => { closeDialog(); void selectThread(state.thread.id, true); }), remove = button('Delete conversation', 'st-button st-danger', deleteDialog), exportButton = button('Export Markdown', 'st-button', exportThread);
    for (const item of [rename, reload, remove]) item.disabled = !state.thread.id || locked();
    copy.disabled = exportButton.disabled = !state.thread.id && !state.thread.messages.length;
    const customize = button('Customize conversation', 'st-button', contextDialog); customize.disabled = locked();
    options.append(rename, copy, exportButton, reload, customize, button('Settings', 'st-button', settingsDialog), remove); content.append(options);
  }

  function isFree(model) {
    if (typeof model.free_eligible === 'boolean') return model.free_eligible;
    if (model.cost_kind) return model.cost_kind === 'free';
    const p = model.pricing;
    return p && !p.dynamic && p.prompt !== null && p.prompt !== undefined && p.prompt !== '' && p.completion !== null && p.completion !== undefined && p.completion !== '' && Number(p.prompt) === 0 && Number(p.completion) === 0;
  }
  function paidRouting() { return ['fixed_paid', 'auto_paid'].includes(state.routing.mode); }
  function unavailableFreeRouting() { return Boolean(enhanced() && modelConnectionReady() && state.routing.mode === 'auto_free' && modelsUpdated && !state.models.some(isFree)); }
  async function chooseRouting(routing) {
    const epoch = state.epoch, selection = state.selection; state.busy = true; controls();
    try { await persist({ model: routing.model_id || '' }); if (!alive(epoch, selection)) return; state.routing = routing; closeDialog(); }
    catch (error) { if (alive(epoch, selection)) notice(failure(error), true); }
    finally { if (alive(epoch, selection)) { state.busy = false; render(); } }
  }
  function paidModelDialog(model = null) {
    if (!modelConnectionReady()) { notice('Connect Venice AI to load available models.', true); return; }
    const content = openDialog(model ? 'Use Venice credits' : 'Automatic Venice routing', $('model-open')), form = node('form', 'st-form');
    const description = model ? (model.name || model.id) + ' uses Venice API credits. Input ' + price(model.pricing?.prompt) + ' / 1M tokens; output ' + price(model.pricing?.completion) + ' / 1M tokens.' : 'Studio chooses a compatible Venice model for the task using its capabilities and published pricing. Priced inference uses your Venice API credits, including any included or prepaid balance.';
    content.append(node('p', 'st-paid-note', description + ' The limit below applies to each run and covers the model plus any enabled paid tools, including image generation. Studio stops before a step would exceed the approved budget.'));
    const label = node('label', 'st-field', 'Maximum per run (USD)'), budget = node('input'); budget.type = 'number'; budget.min = '0.01'; budget.max = '5'; budget.step = '0.01'; budget.value = '1'; budget.required = true; budget.name = 'budget_usd'; label.append(budget);
    const choose = button(model ? 'Use Venice credits' : 'Use automatic Venice routing', 'st-button st-primary'); choose.type = 'submit'; form.append(label, choose); content.append(form);
    modelDialogRefresh = () => { choose.disabled = !modelConnectionReady(); };
    form.onsubmit = event => { event.preventDefault(); const amount = Number(budget.value); if (!modelConnectionReady() || !form.reportValidity() || !Number.isFinite(amount) || amount <= 0 || amount > 5 || locked()) return; choose.disabled = true; void chooseRouting({ mode: model ? 'fixed_paid' : 'auto_paid', ...(model ? { model_id: model.id } : {}), allow_paid: true, budget_usd: amount }); };
  }
  function routingDialog() {
    const content = openDialog('Models and routing', $('model-open'));
    const description = node('p', 'st-dialog-description'); content.append(description);
    const auto = button('Auto · Free', 'st-model-option', () => void chooseRouting({ mode: 'auto_free' })); auto.dataset.routing = 'auto_free'; auto.setAttribute('aria-pressed', String(state.routing.mode === 'auto_free'));
    const creditAuto = button('Auto · Venice credits', 'st-model-option', () => { if (!locked()) paidModelDialog(); }); creditAuto.dataset.routing = 'auto_paid'; creditAuto.setAttribute('aria-pressed', String(state.routing.mode === 'auto_paid'));
    const availability = node('p', 'st-notice'); availability.setAttribute('role', 'status'); availability.hidden = true; content.append(auto, creditAuto, availability);
    const filter = node('label', 'st-field', 'Browse models'), category = node('select');
    for (const [value, text] of [['free', 'Free models'], ['all', 'All models, including paid']]) { const option = node('option', null, text); option.value = value; category.append(option); } filter.append(category);
    const searchLabel = node('label', 'st-search'), search = node('input'); search.type = 'search'; search.placeholder = 'Search models and providers'; search.setAttribute('aria-label', 'Search models and providers'); searchLabel.append(search);
    const list = node('div', 'st-model-list'); content.append(filter, searchLabel, list); let categoryChosen = false;
    function results() {
      list.replaceChildren(); const term = search.value.trim().toLowerCase();
      const connected = modelConnectionReady(), noFree = Boolean(connected && modelsUpdated && !state.models.some(isFree));
      description.textContent = connected ? 'Auto · Free uses verified zero-price Venice models. Auto · Venice credits chooses a compatible model within your approved per-run budget. Work mode also requires tool support.' : 'Connect Venice AI to load available models.';
      auto.disabled = noFree; creditAuto.disabled = !connected; availability.hidden = !noFree;
      availability.textContent = noFree ? 'This Venice catalogue has no verified zero-price models. Choose Auto · Venice credits or a specific model and approve a per-run budget to continue. Included account credits do not change a model’s published price.' : '';
      if (!categoryChosen && noFree) category.value = 'all';
      const choices = state.models.filter(model => (category.value === 'all' || isFree(model)) && [model.id, model.name, capabilities(model)].join(' ').toLowerCase().includes(term));
      if (!choices.length) list.append(node('p', 'st-history-empty', !connected ? 'Your draft and saved conversations are still available.' : state.modelError || (term ? 'No models match this search.' : !modelsUpdated ? 'The Venice catalogue is loading.' : category.value === 'free' ? 'No verified zero-price models are available. Browse all models to choose a credit-funded route.' : 'No eligible models are available. Refresh the catalogue to check again.')));
      for (const model of choices) {
        const free = isFree(model), option = button('', 'st-model-option', () => { if (locked()) return; if (free) void chooseRouting({ mode: 'fixed_free', model_id: model.id }); else paidModelDialog(model); }); option.dataset.model = model.id;
        option.disabled = !free && !connected;
        option.append(node('strong', null, model.name || model.id), node('span', 'st-model-id', model.id + ' · ' + (free ? 'Free' : 'Venice credits')), node('span', 'st-model-capabilities', capabilities(model)), node('span', 'st-model-meta', Number(model.context_length || 0).toLocaleString() + ' token context · Input ' + price(model.pricing?.prompt) + ' / 1M · Output ' + price(model.pricing?.completion) + ' / 1M')); list.append(option);
      }
    }
    search.oninput = results; category.onchange = () => { categoryChosen = true; results(); }; modelDialogRefresh = results;
    content.append(button('Refresh catalogue', 'st-text-button', () => void loadModels())); results();
  }

  function renderRun() {
    const run = runs?.snapshot(), target = $('run'); if (!run) { target.hidden = true; target.replaceChildren(); return; }
    const expanded = target.querySelector('details')?.open || false; target.hidden = false; target.replaceChildren();
    const heading = node('div', 'st-run-heading'), labels = { starting: 'Starting', queued: 'Queued', running: run.mode === 'work' ? 'Working' : 'Writing', waiting: 'Waiting', completed: 'Completed', failed: 'Could not finish', cancelled: 'Stopped' };
    heading.append(node('strong', null, (run.cancelling || run.cancel_requested) && !['completed', 'failed', 'cancelled'].includes(run.status) ? 'Stopping…' : labels[run.status] || run.status || 'Working'));
    if (run.status === 'waiting' && run.retryable !== false && !run.approval) heading.append(button('Continue', 'st-text-button', () => void runs.resume()));
    target.append(heading);
    const route = run.route || (run.selected_model ? { model: run.selected_model } : null);
    if (route) target.append(node('p', 'st-run-route', modelName(route.model) + (route.cost_kind ? ' · ' + route.cost_kind : '') + (route.reason ? ' — ' + route.reason : '')));
    if (run.reason || run.error) target.append(node('p', 'st-run-status', run.reason || run.error));
    if (run.approval) {
      const review = node('section', 'st-notice'), actions = node('div', 'st-dialog-actions');
      review.append(node('strong', null, 'Review action: ' + run.approval.name), node('pre', 'st-setup-code', JSON.stringify(run.approval.args, null, 2)));
      for (const [decision, label] of [['deny', 'Skip action'], ['approve', 'Approve action']]) { const action = button(label, decision === 'approve' ? 'st-button st-primary' : 'st-button', () => void runs.approve(decision)); action.disabled = Boolean(run.approving); actions.append(action); } review.append(actions); target.append(review);
    }
    if (run.steps?.length) {
      const details = node('details'), summary = node('summary', null, run.steps.length + ' tool ' + (run.steps.length === 1 ? 'step' : 'steps')); details.open = expanded; details.append(summary);
      for (const step of run.steps) { const row = node('div', 'st-step'); row.append(node('strong', null, step.name + ' · ' + step.status)); if (step.summary) row.append(node('p', null, step.summary)); if (step.content) { const result = node('details'); result.append(node('summary', null, 'Result'), node('pre', null, step.content.slice(0, 12000))); row.append(result); } details.append(row); } target.append(details);
    }
  }
  async function restoreRun(threadId) {
    if (!enhanced() || !runs) return;
    const epoch = state.epoch, selection = state.selection, modeRevision = state.modeRevision, runRevision = state.runRevision;
    const current = () => alive(epoch, selection) && state.runRevision === runRevision;
    try { const result = await api('runs&thread_id=' + encodeURIComponent(threadId)); if (!current()) return; const list = result.runs || []; const run = list.find(item => !['completed', 'failed', 'cancelled'].includes(item.status)) || list[0]; if (run) { if (state.modeRevision === modeRevision && ['chat', 'work'].includes(run.mode)) state.mode = run.mode; await runs.load(run.id); } else renderRun(); }
    catch (error) { if (current()) notice('Saved work activity could not be loaded. ' + failure(error), true); }
  }
  async function sendRun(retryText) {
    const entered = typeof retryText === 'string' ? retryText : $('input').value.trim(), attachments = files?.selected() || [];
    if ((!entered && !attachments.length) || locked() || !allowed() || !readyToSend() || files?.busy()) return false;
    if (unavailableFreeRouting()) { notice('No verified free Venice model is available. Open Models and routing to approve a credit budget; your draft is still in the composer.', true); return false; }
    if (workspace?.canRun() === false) { notice('This project is archived. Start a new chat or choose another project to continue.', true); return false; }
    const message = entered || 'Please review the attached ' + (attachments.length === 1 ? 'file.' : 'files.');
    if ([...message].length > state.limits.message) { notice('Keep this message within ' + state.limits.message.toLocaleString() + ' characters.', true); return false; }
    const epoch = state.epoch, selection = state.selection, mode = state.mode; let workContext = null; state.runRevision++; state.busy = true; notice(); controls();
    try {
      if (mode === 'work') {
        if (!workspace?.prepareRun) throw new Error('Workspace connection settings are unavailable. Reload Studio before starting work.');
        workContext = await workspace.prepareRun();
        if (!alive(epoch, selection)) return false;
      }
      if (!state.thread.id || state.thread.title === 'New conversation') await persist({ title: (message || attachments[0].name).replace(/\s+/g, ' ').slice(0, 72) });
    }
    catch (error) { if (alive(epoch, selection)) { state.busy = false; notice(failure(error), true); controls(); } return false; }
    if (!alive(epoch, selection)) return false;
    const requestId = crypto.randomUUID(), body = { request_id: requestId, thread_id: state.thread.id, thread_version: state.thread.version, mode, message: { text: message, attachment_ids: attachments.map(file => file.id) }, routing: { ...state.routing }, enabled_connection_ids: mode === 'work' ? workContext.enabled_connection_ids : [] };
    const project = mode === 'work' ? workContext.project : workspace?.project(); if (project) { body.project_id = project.id; body.project_version = project.version; }
    state.busy = false; $('input').value = ''; drafts.delete(currentDraftKey()); files?.clearSelection();
    state.thread.messages.push({ role: 'user', content: message || 'Attached: ' + attachments.map(file => file.name).join(', '), request_id: requestId, status: 'completed' }, { role: 'assistant', content: '', status: 'pending', request_id: requestId }); render(true);
    await runs.start(body); return true;
  }

  async function readEvents(response, callback, controller) {
    if (!response.body?.getReader) throw new Error('Streaming is not available in this browser.');
    const reader = response.body.getReader(), decoder = new TextDecoder(); let pending = '', finished = false;
    try {
      while (true) {
        const { value, done } = await reader.read(); pending += decoder.decode(value || new Uint8Array(), { stream: !done });
        if (pending.length > 1048576) throw new Error('The response exceeded the streaming limit.');
        let boundary;
        while ((boundary = /\r?\n\r?\n/.exec(pending))) {
          const block = pending.slice(0, boundary.index); pending = pending.slice(boundary.index + boundary[0].length);
          let event = 'message'; const data = [];
          for (const line of block.split(/\r?\n/)) { if (line.startsWith('event:')) event = line.slice(6).trim(); else if (line.startsWith('data:')) data.push(line.slice(5).trimStart()); }
          if (data.length) callback(event, JSON.parse(data.join('\n')));
        }
        if (done) { finished = true; break; }
      }
    } finally {
      if (!finished) { controller.abort(); await reader.cancel().catch(() => {}); }
      reader.releaseLock();
    }
  }
  async function reconcile(threadId, epoch, selection) {
    const result = await api('thread&id=' + encodeURIComponent(threadId));
    if (!alive(epoch, selection)) return false;
    if (result.thread?.id !== threadId) throw new Error('The saved response did not match this conversation.');
    accept(result.thread); return true;
  }
  async function send(retryText) {
    if (enhanced()) return sendRun(retryText);
    const message = typeof retryText === 'string' ? retryText : $('input').value.trim();
    if (!message || locked() || !allowed()) return false;
    if (!readyToSend()) { notice('Connect Venice AI on the server before sending. You can still prepare this conversation.'); return false; }
    if (!state.models.some(model => model.id === state.thread.model)) { modelDialog(); return false; }
    if ([...message].length > state.limits.message) { notice('Keep this message within ' + state.limits.message.toLocaleString() + ' characters.', true); return false; }
    const epoch = state.epoch, selection = state.selection; state.busy = true; notice(); controls();
    try {
      if (!state.thread.id || state.thread.title === 'New conversation') await persist({ title: message.replace(/\s+/g, ' ').slice(0, Math.min(72, state.limits.title)) });
    } catch (error) { if (alive(epoch, selection)) { state.busy = false; notice(failure(error), true); render(); } return false; }
    if (!alive(epoch, selection)) return false;
    const requestId = crypto.randomUUID(), threadId = state.thread.id, model = state.thread.model, controller = new AbortController();
    const attempt = { controller, requestId, threadId, stopping: false, done: false, error: null };
    const body = { thread_id: threadId, version: state.thread.version, request_id: requestId, message, model };
    const assistant = { role: 'assistant', content: '', status: 'pending', model, request_id: requestId };
    state.busy = false; state.streaming = attempt; $('input').value = ''; drafts.delete(currentDraftKey());
    state.thread.messages.push({ role: 'user', content: message, status: 'complete', request_id: requestId }, assistant);
    streamStatus('Connecting to ' + modelName(model) + '…'); render(true);
    const active = () => alive(epoch, selection) && state.streaming === attempt;
    function paint() {
      attempt.paint = null; if (!active()) return;
      const target = $('messages').querySelector('.is-assistant[data-request-id="' + requestId + '"] .st-message-content');
      const timeline = $('timeline'), atBottom = timeline.scrollHeight - timeline.scrollTop - timeline.clientHeight < 100;
      if (target) markdown(target, assistant.content); else renderMessages();
      if (atBottom) timeline.scrollTop = timeline.scrollHeight;
    }
    const clearPaint = () => { if (attempt.paint) clearTimeout(attempt.paint); attempt.paint = null; };
    try {
      const response = await api('chat', body, { stream: true, signal: controller.signal });
      if (!active()) { controller.abort(); return; }
      await readEvents(response, (event, data) => {
        if (!active()) return;
        if (data.request_id && data.request_id !== requestId) throw new Error('The response did not match this request.');
        if (event === 'start') { if (data.thread_id !== threadId) throw new Error('The response did not match this conversation.'); streamStatus('Writing a response…'); }
        else if (event === 'delta') {
          if (typeof data.text !== 'string') return;
          if (assistant.content.length + data.text.length > state.limits.assistant * 2) throw new Error('The response reached the conversation limit.');
          assistant.content += data.text; if (!attempt.paint) attempt.paint = setTimeout(paint, 70);
        } else if (event === 'done') { if (data.thread?.id !== threadId) throw new Error('The response did not match this conversation.'); accept(data.thread); attempt.done = true; renderMessages(); }
        else if (event === 'error') { if (data.thread) accept(data.thread); attempt.error = new Error(data.message || 'The model could not complete this response.'); attempt.error.code = data.code; throw attempt.error; }
      }, controller);
      if (!attempt.done) throw new Error('The connection ended before the response was complete.');
      if (active()) streamStatus('Response saved.');
    } catch (error) {
      if (!active()) return;
      const stopped = attempt.stopping;
      assistant.status = stopped ? 'stopped' : 'error'; assistant.error_message = stopped ? '' : failure(error);
      try {
        await reconcile(threadId, epoch, selection);
        if (!active()) return;
        // The first read can race the server's abort cleanup. Give it one bounded retry.
        if (stopped && state.thread.active_request) {
          await new Promise(resolve => setTimeout(resolve, 300));
          if (!active()) return;
          await reconcile(threadId, epoch, selection);
          if (!active()) return;
        }
        if (state.thread.active_request) showRemoteRequest();
        else {
          const saved = state.thread.messages.find(item => item.request_id === requestId && item.role === 'assistant');
          if (!saved) { $('input').value = message; notice(stopped ? 'Stopped. Your message is ready if you want to try again.' : failure(error), !stopped); }
          else if (!stopped && ['failed', 'error', 'stopped'].includes(saved.status)) notice(failure(error), true);
          streamStatus(stopped ? 'Response stopped.' : saved && !['failed', 'error', 'stopped'].includes(saved.status) ? 'Response recovered from saved history.' : 'The response could not be completed.');
        }
      } catch {
        if (!active()) return;
        state.thread.active_request = requestId;
        notice('The connection was interrupted. Reload this conversation to check the saved response before sending again.', true); showRemoteRequest();
      }
    } finally {
      clearPaint();
      if (active()) { state.streaming = null; render(); if (state.thread.active_request) showRemoteRequest(); else if (attempt.done) voice?.completed([...state.thread.messages].reverse().find(item => item.role === 'assistant')?.content || ''); else voice?.settle?.({ status: attempt.stopping ? 'cancelled' : 'failed', message: assistant.error_message || '' }); }
    }
    return true;
  }
  function stop() { if (enhanced() && runs?.active()) { void runs.cancel(); return; } if (state.streaming && !state.streaming.stopping) { state.streaming.stopping = true; state.streaming.controller.abort(); streamStatus('Stopping and checking the saved response…'); controls(); } }

  async function loadModels() {
    const epoch = state.epoch;
    try { const data = await api('models'); if (!alive(epoch)) return; state.models = Array.isArray(data.models) ? data.models.filter(model => model && typeof model.id === 'string') : []; state.modelError = ''; modelsUpdated = data.updated_at || ''; modelsConfigured = typeof data.configured === 'boolean' ? data.configured : null; }
    catch (error) { if (alive(epoch)) state.modelError = failure(error); }
    finally { if (alive(epoch)) { controls(); modelDialogRefresh?.(); } }
  }
  async function loadStatus() {
    const epoch = state.epoch; $('connect-retry').disabled = true;
    try { const status = await api('status'); if (!alive(epoch)) return; state.status = status; for (const key of Object.keys(state.limits)) if (Number.isSafeInteger(status.limits?.[key]) && status.limits[key] > 0) state.limits[key] = status.limits[key]; $('input').maxLength = state.limits.message; }
    catch (error) { if (alive(epoch)) state.status = { configured: true, connected: false, error: { message: failure(error) } }; }
    finally { if (alive(epoch)) { $('connect-retry').disabled = false; connection(); controls(); modelDialogRefresh?.(); if (enhanced()) { void workspace?.load(); void files?.load(); } } }
  }
  async function loadThreads() {
    const epoch = state.epoch;
    try { const result = await api('threads'); if (!alive(epoch)) return; state.threads = Array.isArray(result.threads) ? result.threads.filter(thread => thread && uuidPattern.test(thread.id)) : []; historyLoaded = true; renderHistory(); }
    catch (error) { if (alive(epoch)) { historyLoaded = true; notice(failure(error), true); $('notice').append(document.createTextNode(' '), button('Retry loading conversations', 'st-text-button', () => { notice(); void loadThreads(); })); renderHistory(); } }
  }
  function reset() {
    if (runPaint) clearTimeout(runPaint); runPaint = null; spokenRuns.clear(); $('run').replaceChildren(); $('run').hidden = true;
    state.epoch++; state.selection++; voice?.reset(); runs?.reset(); files?.reset(); workspace?.reset(); state.routing = { mode: 'auto_free' }; state.mode = 'chat'; state.projectId = null; state.streaming?.controller.abort(); state.streaming = null;
    for (const controller of controllers) controller.abort(); controllers.clear(); drafts.clear(); closeDialog(false);
    state.identity = ''; state.thread = blank(); state.threads = []; state.models = []; state.status = null; state.modelError = ''; state.busy = false; state.loading = false; state.search = ''; historyLoaded = false; modelsUpdated = ''; modelsConfigured = null;
    closeMobilePanels(); summaryFingerprint = ''; $('summary-content').replaceChildren(); $('input').value = ''; $('history-search').value = ''; $('messages').replaceChildren(); $('thread-list').replaceChildren(); $('notice').textContent = ''; notice(); streamStatus(); $('app').hidden = true; $('login').hidden = false; render();
  }
  async function unlock() {
    if (!allowed()) { if (state.identity) reset(); return; }
    $('app').hidden = false; $('login').hidden = true;
    if (state.identity === auth.username) return;
    reset(); state.identity = auth.username; $('app').hidden = false; $('login').hidden = true; render();
    const epoch = state.epoch;
    await Promise.allSettled([loadStatus(), loadModels(), loadThreads()]);
    if (alive(epoch) && enhanced() && location.hash === '#connections') { history.replaceState(null, '', location.pathname + location.search); workspace?.open('connections', $('mobile-workspace')); }
  }
  const moduleContext = {
    node, button, api, allowed, alive, epoch: () => state.epoch, openDialog, closeDialog,
    setDialogCleanup: cleanup => { dialogCleanup = cleanup; }, notice, controls,
    thread: () => state.thread, projectId: () => state.projectId, status: () => state.status,
    ensureThread: async () => { if (!state.thread.id) await persist(); return state.thread; },
    onProject: id => { state.projectId = id || null; renderHistory(); files?.clearSelection(); void files?.load(); },
    openRun: async id => { const epoch = state.epoch; const result = await api('run&id=' + encodeURIComponent(id)); if (!alive(epoch)) return; if (!uuidPattern.test(result.run?.thread_id || '')) throw new Error('This task’s conversation is unavailable.'); closeDialog(); await selectThread(result.run.thread_id, true); },
    locked, onNotice: notice
  };
  if (window.PureStudioModules?.voice) voice = window.PureStudioModules.voice({ ...moduleContext,
    onTranscript: text => { $('input').value = [$('input').value.trim(), text].filter(Boolean).join('\n'); preserveDraft(); controls(); $('input').focus(); },
    latestReply: () => [...state.thread.messages].reverse().find(message => message.role === 'assistant')?.content || '',
    canSendVoice: () => !voiceBlockReason(), voiceBlockReason,
    sendVoice: async text => { if (voiceBlockReason() || typeof text !== 'string' || !text.trim()) return false; return await send(text) === true; },
    onState: value => { $('voice-stop').hidden = !(value.listening || value.speaking); $('voice-open').setAttribute('aria-pressed', String(value.readReplies)); $('voice-conversation').setAttribute('aria-pressed', String(Boolean(value.conversation))); $('voice-conversation').dataset.phase = value.phase || ''; }
  });
  if (window.PureStudioModules?.files) files = window.PureStudioModules.files({ ...moduleContext, attachments: $('attachments'), artifacts: $('artifacts') });
  if (window.PureStudioModules?.workspace) workspace = window.PureStudioModules.workspace({ ...moduleContext, projectField: $('project-field'), projectSelect: $('project-select'), openFiles: trigger => files?.open(trigger) });
  let runPaint = null; const spokenRuns = new Set();
  if (window.PureStudioModules?.runs) runs = window.PureStudioModules.runs({ ...moduleContext,
    onChange: run => { if (['waiting', 'failed', 'cancelled'].includes(run?.status)) voice?.settle?.({ status: run.status, message: run.reason || run.error || '' }); if (run?.id && run.thread_id === state.thread.id) { const activeId = ['completed', 'failed', 'cancelled'].includes(run.status) ? null : run.id; if (state.thread.active_run_id !== activeId) { state.thread.active_run_id = activeId; upsert(state.thread); renderHistory(); } } controls(); if (!runPaint) runPaint = setTimeout(() => { runPaint = null; if (allowed()) renderRun(); }, 70); },
    onText: (text, run) => {
      if (run.thread_id && run.thread_id !== state.thread.id) return;
      let message = state.thread.messages.findLast(item => item.role === 'assistant' && item.request_id === run.request_id && item.status === 'pending');
      if (!message) { message = { role: 'assistant', content: '', status: 'pending', request_id: run.request_id }; state.thread.messages.push(message); renderMessages(); }
      message.content = text; message.model = run.route?.model || run.selected_model || '';
      const article = [...$('messages').querySelectorAll('.is-assistant')].findLast(item => item.dataset.requestId === run.request_id);
      if (article) markdown(article.querySelector('.st-message-content'), text);
    },
    onArtifact: artifact => files?.addArtifact(artifact),
    onError: error => { voice?.settle?.({ status: 'failed', message: failure(error) }); notice(failure(error), true); void selectThread(state.thread.id, true); },
    onFinished: async (run, savedThread, options = {}) => {
      const epoch = state.epoch, selection = state.selection, id = state.thread.id;
      try { const result = savedThread ? { thread: savedThread } : await api('thread&id=' + encodeURIComponent(id)); if (!alive(epoch, selection)) return; accept(result.thread); render(); renderRun(); void files?.load(); if (run.status === 'completed' && !spokenRuns.has(run.id)) { spokenRuns.add(run.id); if (!options.replay) voice?.completed([...state.thread.messages].reverse().find(message => message.role === 'assistant' && message.request_id === run.request_id)?.content || run.text || ''); } }
      catch (error) { if (alive(epoch, selection)) { const message = 'Reload this conversation to check the saved response. ' + failure(error); voice?.settle?.({ status: 'failed', message }); notice(message, true); } }
    }
  });
  $('voice-open').hidden = !voice; $('voice-open').onclick = () => voice?.open($('voice-open')); $('voice-stop').onclick = () => voice?.stop();
  $('voice-conversation').hidden = !voice?.openConversation; $('voice-conversation').onclick = () => voice?.openConversation?.($('voice-conversation'));
  $('attach-open').onclick = () => filesPanel($('attach-open'));
  $('workspace-open').onclick = settingsDialog;
  $('mobile-workspace').onclick = () => workspacePanel('projects', $('mobile-workspace'));
  for (const item of document.querySelectorAll('[data-st-workspace]')) item.onclick = () => workspacePanel(item.dataset.stWorkspace, item);
  for (const item of document.querySelectorAll('[data-st-files]')) item.onclick = () => filesPanel(item);
  for (const item of $('mode').querySelectorAll('button')) item.onclick = () => { if (!locked()) { state.modeRevision++; state.mode = item.dataset.mode; controls(); } };

  const starters = [
    ['suppliers', 'Compare supplier options', 'Turn quotes into a clear comparison', 'Help me compare supplier options. Ask me for the quotes, lead times, minimum quantities, and quality requirements, then build a practical comparison.'],
    ['logistics', 'Plan a shipment', 'Work through timing and constraints', 'Help me plan a shipment. Start by asking about origin, destination, contents, timeline, and constraints. Make any assumptions explicit.'],
    ['fulfillment', 'Improve a handoff', 'Draft a clear packing and dispatch SOP', 'Help me draft a fulfillment handoff checklist. Ask about our current packing, verification, dispatch, and exception steps before suggesting changes.'],
    ['strategy', 'Pressure-test a plan', 'Explore tradeoffs and next steps', 'Help me pressure-test a business plan. Ask about the goal, constraints, assumptions, and how success will be measured, then identify tradeoffs and next steps.']
  ];
  for (const [focus, title, description, prompt] of starters) {
    const item = button('', 'st-starter'); item.append(node('strong', null, title), node('span', null, description));
    item.onclick = () => { if (locked()) return; $('input').value = prompt; if (!state.thread.id) state.thread.focus = focus; preserveDraft(); controls(); $('input').focus(); }; $('starters').append(item);
  }
  $('history-search').oninput = () => { state.search = $('history-search').value; renderHistory(); };
  $('history-open').onclick = () => setPanel('history', !historyVisible); $('history-close').onclick = () => setPanel('history', false);
  $('summary-open').onclick = () => setPanel('summary', !summaryVisible); $('summary-close').onclick = () => setPanel('summary', false);
  $('panel-backdrop').onclick = () => setPanel(historyVisible ? 'history' : 'summary', false);
  $('new').onclick = $('new-top').onclick = () => void newThread();
  $('model-open').onclick = modelDialog; $('context-open').onclick = contextDialog; $('thread-options').onclick = optionsDialog;
  $('connect-retry').onclick = () => void Promise.allSettled([loadStatus(), loadModels(), loadThreads()]);
  $('dialog-close').onclick = () => closeDialog(); $('dialog').addEventListener('cancel', event => { event.preventDefault(); closeDialog(); });
  $('dialog').addEventListener('close', () => { $('app').inert = false; });
  $('dialog').addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    const controls = [...$('dialog').querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href]')].filter(item => !item.closest('[hidden]') && item.getClientRects().length), first = controls[0], last = controls.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  });
  $('input').oninput = () => { preserveDraft(); controls(); };
  $('input').onkeydown = event => { if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && !event.altKey && !event.ctrlKey && !event.metaKey) { event.preventDefault(); if (!$('send').disabled) void send(); } };
  $('composer').onsubmit = event => { event.preventDefault(); void send(); }; $('stop').onclick = stop;
  $('logout').onclick = async () => { try { await auth.logout(); } catch (error) { notice(failure(error), true); } };
  window.addEventListener('pure-admin-auth-change', event => { if (!event.detail?.authenticated || !allowed() || (state.identity && state.identity !== auth.username)) reset(); if (allowed()) void unlock(); });
  window.addEventListener('pagehide', () => { voice?.stop(); runs?.detach(false); if (state.streaming) state.streaming.controller.abort(); });
  window.addEventListener('resize', resizeComposer);
  $('add-open').onclick = () => { const open = $('add-menu').hidden; $('add-menu').hidden = !open; $('add-open').setAttribute('aria-expanded', String(open)); if (open) $('add-menu').querySelector('button:not([hidden]):not(:disabled)')?.focus(); };
  $('add-menu').addEventListener('keydown', event => { const items = [...$('add-menu').querySelectorAll('button:not([hidden]):not(:disabled)')]; if (['ArrowDown', 'ArrowUp'].includes(event.key)) { event.preventDefault(); const delta = event.key === 'ArrowDown' ? 1 : -1, current = items.indexOf(document.activeElement); items[(current + delta + items.length) % items.length]?.focus(); } else if (event.key === 'Escape') { event.preventDefault(); closeAddMenu(true); } });
  document.addEventListener('pointerdown', event => { if (!event.target.closest('.st-add-container')) closeAddMenu(); });
  document.addEventListener('keydown', event => {
    if (!allowed() || $('dialog').open) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setPanel('history', true, false); $('history-search').focus(); return; }
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'o') { event.preventDefault(); void newThread(); return; }
    const panel = panelMobile() ? historyVisible ? 'history' : summaryVisible ? 'summary' : null : null;
    if (!panel) return;
    if (event.key === 'Escape') { event.preventDefault(); setPanel(panel, false); }
    if (event.key === 'Tab') { const items = [...$(panel).querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),a[href]')].filter(item => !item.closest('[hidden]') && item.getClientRects().length), first = items[0], last = items.at(-1); if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); } }
  });
  $('admin-toggle-slot').addEventListener('click', () => { if (panelMobile()) { historyVisible = false; summaryVisible = false; applyPanels(); } });
  panelMedia?.addEventListener('change', () => { historyVisible = panelMobile() ? false : panelPrefs.history !== false; summaryVisible = !panelMobile() && panelPrefs.summary === true; applyPanels(); });
  window.addEventListener('storage', event => { if (event.key !== panelKey || panelMobile()) return; try { const parsed = JSON.parse(event.newValue || '{}'); panelPrefs = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? { history: parsed.history !== false, summary: parsed.summary === true } : {}; historyVisible = panelPrefs.history !== false; summaryVisible = panelPrefs.summary === true; applyPanels(); } catch {} });
  applyPanels();

  auth.bindForm({ form: $('login-form'), heading: $('login-heading'), description: $('login-description'), status: $('login-status'), error: $('login-error'), workspace: 'studio', onAuthenticated: unlock });
  render();
})();
