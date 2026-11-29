(() => {
  'use strict';
  const auth = window.PureAdminAuth, $ = id => document.getElementById('st-' + id);
  if (!auth || !$('app')) return;
  const endpoint = '/api/customer-config?studio=';
  const focuses = { general: 'General', suppliers: 'Suppliers', logistics: 'Logistics', fulfillment: 'Fulfillment', strategy: 'Strategy' };
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const blank = () => ({ id: null, version: null, title: 'New conversation', focus: 'general', model: '', context: '', messages: [], active_request: null });
  const state = { mode: 'chat', modeRevision: 0, runRevision: 0, routingRevision: 0, routing: { mode: 'auto_free' }, projectId: null, epoch: 0, selection: 0, identity: '', thread: blank(), threads: [], models: [], status: null, modelError: '', busy: false, loading: false, streaming: null, search: '', modal: 0, limits: { title: 120, context: 12000, message: 16000, assistant: 64000 } };
  const controllers = new Set(), drafts = new Map(), routingChoices = new Map();
  let dialogTrigger = null, modelsUpdated = '', modelsConfigured = null, modelsLoading = false, modelsRevision = 0, historyLoaded = false, modelDialogRefresh = null, dialogCleanup = null;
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
  function compactModelName(id) {
    const text = modelName(id).replace(/^[^/:]+\/(?=[^/]+$)/, '').replace(/^[^:]{1,32}:\s+/, '').replace(/^GPT[-\s]+/i, '').replace(/^Claude[-\s]+/i, '').replace(/^(\d+(?:\.\d+)?)[-\s]+(sol|astra|luna|terra)\b/i, (_match, version, family) => version + ' ' + family[0].toUpperCase() + family.slice(1).toLowerCase()).replace(/\s*(?:\(free\)|:free)$/i, '').replace(/\s+/g, ' ').trim();
    if (text.length <= 28) return text;
    let short = text.slice(0, 27); const boundary = short.lastIndexOf(' '); if (boundary >= 15) short = short.slice(0, boundary);
    return short.trimEnd() + '…';
  }
  function routingDescription() {
    if (enhanced() && state.routing.mode === 'auto_free') return 'Auto · Free';
    if (enhanced() && state.routing.mode === 'auto_paid') return 'Auto · ' + creditLabel();
    const id = enhanced() ? state.routing.model_id : state.thread.model, name = modelName(id);
    if (enhanced() && state.routing.mode === 'unconfirmed') return name + (id && id !== name ? ' · ' + id : '');
    return name + (id && id !== name ? ' · ' + id : '') + (enhanced() ? paidRouting() ? ' · ' + creditLabel() : ' · Free' : '');
  }

  const panelMedia = window.matchMedia?.('(max-width: 1000px)');
  function buildRail() {
    const rail = $('rail'), shortcuts = node('div', 'st-rail-shortcuts'), footer = node('div', 'st-rail-footer');
    const shortcut = (id, source, label) => {
      const control = button('', 'st-icon-button st-rail-action'); control.id = 'st-' + id; control.title = label; control.setAttribute('aria-label', label);
      const icon = source.querySelector('svg'); if (icon) control.append(icon.cloneNode(true)); control.append(node('span', 'st-sr', label)); return control;
    };
    const toggle = shortcut('rail-history', $('history-open'), 'Keep sidebar open'); toggle.setAttribute('aria-controls', 'st-history'); toggle.setAttribute('aria-expanded', 'false');
    shortcuts.append(shortcut('rail-new', $('new'), 'New chat'), shortcut('rail-search', $('history-search').parentElement, 'Search conversations'));
    const workspaceShortcuts = node('div', 'st-rail-workspace');
    for (const [index, source] of [...$('workspace-links').querySelectorAll('button')].entries()) {
      const control = shortcut('rail-workspace-' + index, source, source.textContent.trim()); control.setAttribute('aria-haspopup', 'dialog');
      if (source.dataset.stWorkspace) control.dataset.stWorkspace = source.dataset.stWorkspace;
      if (source.hasAttribute('data-st-files')) control.setAttribute('data-st-files', '');
      workspaceShortcuts.append(control);
    }
    shortcuts.append(workspaceShortcuts); const settings = shortcut('rail-settings', $('workspace-open'), 'Studio settings'); settings.setAttribute('aria-haspopup', 'dialog'); footer.append(settings); rail.append(toggle, shortcuts, footer);
  }
  buildRail();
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
  let panelPrefs = {}, historyPinned = false, historyPreview = false, historyVisible = false, summaryVisible = false, summaryFingerprint = '';
  let historyOpenTimer = null, historyCloseTimer = null, railPointer = false, historyPointer = false, suppressPreviewFocus = false;
  try { const value = JSON.parse(localStorage.getItem(panelKey) || '{}'); if (value && typeof value === 'object') panelPrefs = value; } catch {}
  if (!panelMedia?.matches) { historyPinned = panelPrefs.history === true; historyVisible = historyPinned; summaryVisible = panelPrefs.summary === true; }
  const panelMobile = () => Boolean(panelMedia?.matches);
  function savePanels() { if (!panelMobile()) { panelPrefs = { history: historyPinned, summary: summaryVisible }; try { localStorage.setItem(panelKey, JSON.stringify(panelPrefs)); } catch {} } }
  function clearHistoryTimers() { if (historyOpenTimer) clearTimeout(historyOpenTimer); if (historyCloseTimer) clearTimeout(historyCloseTimer); historyOpenTimer = historyCloseTimer = null; }
  function focusHistoryToggle() { suppressPreviewFocus = true; (panelMobile() ? $('history-open') : $('rail-history')).focus(); suppressPreviewFocus = false; }
  function previewHistory(open, restore = false) {
    clearHistoryTimers(); if (panelMobile() || historyPinned) return;
    historyPreview = open; historyVisible = open; applyPanels(); if (restore) focusHistoryToggle();
  }
  function dismissHistoryLater() {
    if (historyCloseTimer) clearTimeout(historyCloseTimer);
    historyCloseTimer = setTimeout(() => { historyCloseTimer = null; if (railPointer || historyPointer || $('rail').contains(document.activeElement) || $('history').contains(document.activeElement)) return; previewHistory(false); }, 240);
  }
  function closeAddMenu(restore = false) { $('add-menu').hidden = true; $('add-open').setAttribute('aria-expanded', 'false'); if (restore) $('add-open').focus(); }
  function applyPanels() {
    const mobile = panelMobile(), overlay = mobile && (historyVisible || summaryVisible);
    $('rail').hidden = mobile; $('history-open').hidden = !mobile; $('history-pin').hidden = mobile;
    $('history').hidden = !historyVisible; $('history').inert = !historyVisible;
    $('summary').hidden = !summaryVisible; $('summary').inert = !summaryVisible;
    $('app').classList.toggle('st-history-hidden', !historyVisible); $('app').classList.toggle('st-summary-visible', summaryVisible);
    $('app').classList.toggle('st-history-pinned', !mobile && historyPinned); $('app').classList.toggle('st-history-preview', !mobile && historyPreview && !historyPinned);
    $('app').classList.toggle('st-panel-open', overlay);
    $('history-open').setAttribute('aria-expanded', String(historyVisible));
    $('history-open').setAttribute('aria-label', (historyVisible ? 'Close' : 'Open') + ' conversations sidebar');
    $('rail-history').setAttribute('aria-expanded', String(historyVisible)); $('rail-history').setAttribute('aria-label', historyPinned ? 'Collapse sidebar' : 'Keep sidebar open'); $('rail-history').title = historyPinned ? 'Collapse sidebar' : 'Keep sidebar open';
    $('history-pin').setAttribute('aria-pressed', String(historyPinned)); $('history-pin').setAttribute('aria-label', historyPinned ? 'Unpin sidebar' : 'Keep sidebar open'); $('history-pin').title = historyPinned ? 'Unpin sidebar' : 'Keep sidebar open';
    $('summary-open').setAttribute('aria-expanded', String(summaryVisible));
    $('panel-backdrop').hidden = !overlay;
    $('conversation').inert = overlay; $('app').querySelector('.st-app-header').inert = overlay;
    for (const id of ['history', 'summary']) { if (mobile && !$(id).hidden) { $(id).setAttribute('role', 'dialog'); $(id).setAttribute('aria-modal', 'true'); } else { $(id).removeAttribute('role'); $(id).removeAttribute('aria-modal'); } }
    if (summaryVisible) renderSummary();
  }
  function setPanel(which, open, focus = true, persist = true) {
    closeAddMenu();
    if (open && $('app').classList.contains('ap-navigation-open')) $('app').querySelector('.ap-nav-backdrop')?.click();
    if (which === 'history') { clearHistoryTimers(); if (panelMobile()) { historyVisible = open; historyPreview = false; if (open) summaryVisible = false; } else { if (persist) historyPinned = open; historyPreview = open && !historyPinned; historyVisible = historyPinned || historyPreview; } }
    else { summaryVisible = open; if (open && panelMobile()) historyVisible = false; }
    applyPanels(); if (persist) savePanels();
    if (focus) { if (open && panelMobile()) $(which + '-close').focus(); else if (!open) { if (which === 'history') focusHistoryToggle(); else $(which + '-open').focus(); } }
  }
  function closeMobilePanels() { if (panelMobile()) { historyVisible = false; summaryVisible = false; applyPanels(); } else if (historyPreview) previewHistory(false); closeAddMenu(); }
  function summaryRow(label, value) { const row = node('div', 'st-summary-row'); row.append(node('dt', null, label), node('dd', null, value)); return row; }
  function renderSummary() {
    if (!summaryVisible) return;
    const run = runs?.snapshot(), project = workspace?.project(), selected = files?.selected() || [];
    const data = { title: state.thread.title, mode: state.mode, model: routingDescription(), focus: focuses[state.thread.focus], project: project?.name || 'No project selected', context: state.thread.context || '', messages: state.thread.messages.length, connections: workspace?.enabledConnections?.().length || 0, files: selected.map(file => file.name), run: run ? { status: run.status, model_calls: run.model_calls, tools: run.steps?.length || run.tool_calls || 0, reason: run.reason || run.error || '' } : null, paid: paidRouting(), budget: state.routing.budget_usd || 0 };
    const fingerprint = JSON.stringify(data); if (fingerprint === summaryFingerprint) return; summaryFingerprint = fingerprint;
    const target = $('summary-content'); target.replaceChildren();
    const details = node('dl', 'st-summary-list');
    details.append(summaryRow('Project', data.project), summaryRow('Mode', data.mode === 'work' ? 'Work · connected tools' : 'Chat'), summaryRow('Model', data.model), summaryRow('Cost policy', data.paid ? creditLabel() + ' · provider billing' : 'Free models only'), summaryRow('Focus', data.focus), summaryRow('Messages', String(data.messages)), summaryRow('Enabled connections', String(data.connections)));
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
    if (files?.selected().length) return 'Send or remove the attached files before starting a voice conversation.';
    if (locked()) return 'Finish or stop the current task before starting a voice conversation.';
    if (!readyToSend()) return 'Connect Venice AI before starting a voice conversation.';
    if (unavailableFreeRouting() || unavailableFixedRouting()) return 'Select an available model before starting voice.';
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
    // Preparation must not hold the composer indefinitely. Streaming inference
    // and file upload/extraction have separate lifecycles and are not capped here.
    // thread_save intentionally keeps its original lifecycle: an uncertain save
    // needs retry-safe reconciliation before a deadline can safely release it.
    const bounded = !options.stream && ['projects', 'settings', 'connections', 'settings_save'].includes(action.split('&')[0]);
    const expired = Object.assign(new Error('Studio did not respond in time. Check the connection and try again.'), { code: 'REQUEST_TIMEOUT', retryable: true });
    let timer = null, timedOut = false;
    const abort = () => controller.abort();
    if (!options.stream && options.signal) { if (options.signal.aborted) abort(); else options.signal.addEventListener('abort', abort, { once: true }); }
    try {
      const request = (async () => {
        const response = await auth.fetch(endpoint + action, { method: body ? 'POST' : 'GET', ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}), signal: options.stream ? options.signal || controller.signal : controller.signal });
        if (timedOut) throw expired;
        if (options.stream && response.ok) return response;
        const data = await response.json().catch(() => ({}));
        if (timedOut) throw expired;
        if (!response.ok) {
          if (response.status === 403 && alive(epoch)) await auth.refresh().catch(() => {});
          const error = new Error(typeof data.error === 'string' ? data.error : data.error?.message || data.message || 'Studio is temporarily unavailable.');
          error.status = response.status; error.code = data.code || data.error?.code; throw error;
        }
        return data;
      })();
      if (!bounded) return await request;
      const deadline = new Promise((_, reject) => { timer = setTimeout(() => { timedOut = true; controller.abort(); reject(expired); }, 20000); });
      return await Promise.race([request, deadline]);
    } catch (error) { if (timedOut) throw expired; throw error; }
    finally { if (timer !== null) clearTimeout(timer); if (!options.stream) options.signal?.removeEventListener('abort', abort); controllers.delete(controller); }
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
    const input = $('input'), composer = $('composer'), hasText = Boolean(input.value);
    composer.classList.remove('is-expanded'); input.style.height = 'auto';
    const minimum = Number.parseFloat(getComputedStyle(input).minHeight) || 36;
    input.style.height = minimum + 'px';
    const expanded = hasText && (input.value.includes('\n') || input.scrollHeight > 48);
    composer.classList.toggle('is-expanded', expanded); input.style.height = 'auto';
    input.style.height = (hasText ? Math.max(minimum, Math.min(180, input.scrollHeight)) : minimum) + 'px';
    input.style.overflowY = hasText && input.scrollHeight > input.clientHeight + 1 ? 'auto' : 'hidden';
  }
  function controls() {
    const busy = locked(), model = state.thread.model, modern = enhanced(), running = modern && (runs?.active() || state.thread.active_run_id);
    const responding = Boolean(state.streaming || running), hasDraft = Boolean($('input').value.trim() || files?.selected().length || files?.busy()), canOpenVoice = Boolean(voice?.openConversation), needsModel = modern && (unavailableFreeRouting() || unavailableFixedRouting());
    $('send').disabled = busy || !readyToSend() || (modern && workspace?.canRun() === false) || (!modern && (!model || !state.models.some(item => item.id === model))) || (!$('input').value.trim() && !files?.selected().length) || files?.busy();
    $('send').hidden = responding || (!hasDraft && canOpenVoice); $('stop').hidden = !responding;
    $('voice-conversation').hidden = responding || hasDraft || !canOpenVoice;
    $('voice-conversation').disabled = !allowed() || Boolean(state.busy || state.loading);
    $('composer').dataset.primaryAction = responding ? 'stop' : hasDraft || !canOpenVoice ? 'send' : 'voice';
    $('stop').disabled = Boolean(state.streaming?.stopping || runs?.snapshot()?.cancelling || runs?.snapshot()?.cancel_requested || (running && !runs?.snapshot()?.id));
    $('input').disabled = Boolean(state.busy || state.loading);
    $('conversation').setAttribute('aria-busy', String(Boolean(state.loading)));
    $('new').disabled = Boolean(state.busy || state.streaming); $('new-top').disabled = $('rail-new').disabled = $('new').disabled;
    $('model-open').disabled = busy;
    $('thread-options').disabled = !allowed();
    $('thread-title').textContent = state.thread.title;
    $('thread-title').title = state.thread.title;
    $('model-label').textContent = modern ? state.routing.mode === 'auto_free' ? 'Auto · Free' : state.routing.mode === 'auto_paid' ? 'Auto · ' + (state.routing.provider_scope === 'both' ? 'Both' : providerName(state.routing.provider_scope || 'venice')) : compactModelName(state.routing.model_id) : compactModelName(model);
    $('model-open').title = (needsModel ? 'Select an available model. Current: ' : '') + routingDescription(); $('model-open').setAttribute('aria-label', 'Models. ' + (needsModel ? 'Select an available model. ' : '') + 'Current: ' + routingDescription());
    $('send').title = needsModel ? 'Select a model to send' : 'Send with ' + routingDescription();
    $('send').setAttribute('aria-label', needsModel ? 'Select a model to send' : 'Send message');
    $('mode').hidden = !modern;
    for (const item of $('mode').querySelectorAll('button')) { item.setAttribute('aria-pressed', String(item.dataset.mode === state.mode)); item.disabled = busy; }
    $('attach-open').hidden = !modern; $('attach-open').disabled = busy;
    $('workspace-open').hidden = !modern; $('mobile-workspace').hidden = !modern; $('workspace-links').hidden = !modern;
    $('rail-settings').hidden = !modern; for (const item of $('rail').querySelectorAll('[data-st-files],[data-st-workspace]')) item.hidden = !modern;
    for (const item of $('add-menu').querySelectorAll('[data-st-files],[data-st-workspace]')) item.hidden = !modern;
    $('save-status').textContent = state.loading ? 'Loading…' : state.busy ? 'Saving…' : state.streaming ? 'Writing…' : state.thread.active_request ? 'Reply running' : state.thread.id ? 'Saved' : 'Draft';
    $('save-status').dataset.state = state.loading || state.busy || state.streaming || state.thread.active_request ? 'busy' : state.thread.id ? 'saved' : 'new';
    $('input-help').textContent = modern && workspace?.canRun() === false ? 'This project is archived. Start a new chat or choose another project.' : !readyToSend() ? 'Draft now. Connect Venice AI to send.' : modern ? state.mode === 'work' ? 'Work uses enabled tools' : 'Chat uses no external tools' : !model ? 'Choose a model to send.' : !state.models.some(item => item.id === model) ? 'Refresh the catalogue or choose another model.' : 'Enter sends · Shift + Enter adds a line';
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
    if (restore && allowed()) { if (dialogTrigger?.isConnected && !dialogTrigger.closest('[hidden],[inert]')) dialogTrigger.focus(); else focusHistoryToggle(); } dialogTrigger = null;
  }
  function openDialog(title, trigger) {
    closeAddMenu();
    const candidate = trigger || document.activeElement;
    const returnFocus = candidate && $('dialog').contains(candidate) ? dialogTrigger : candidate;
    const cleanup = dialogCleanup; dialogCleanup = null; cleanup?.();
    state.modal++; modelDialogRefresh = null; $('dialog-content').replaceChildren(); $('dialog-content').scrollTop = 0; $('dialog').className = 'st-dialog'; $('dialog-title').textContent = title;
    dialogTrigger = returnFocus; $('app').inert = true;
    if (!$('dialog').open) $('dialog').showModal(); $('dialog-close').focus(); return $('dialog-content');
  }
  function dialogError(container, error, action) {
    let message = container.querySelector('[data-dialog-error]'); if (!message) { message = node('p', 'st-notice is-error'); message.dataset.dialogError = ''; message.setAttribute('role', 'alert'); container.prepend(message); }
    message.hidden = false; message.textContent = failure(error);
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
    voice?.stop(); preserveDraft(); runs?.detach(); files?.clearSelection(); state.routingRevision++; const epoch = state.epoch, selection = ++state.selection;
    state.loading = true; state.thread = blank(); state.thread.id = id; state.thread.title = state.threads.find(item => item.id === id)?.title || 'Conversation'; $('input').value = ''; notice(); streamStatus(); render();
    try { const data = await api('thread&id=' + encodeURIComponent(id)); if (!alive(epoch, selection)) return; accept(data.thread); $('input').value = drafts.get(id) || ''; if (enhanced()) { if (routingChoices.get(id)?.model_id !== state.thread.model) routingChoices.delete(id); state.routing = routingChoices.get(id) || (state.thread.model ? { mode: 'unconfirmed', model_id: state.thread.model } : { mode: 'auto_free' }); workspace?.useProject(state.thread.project_id || null, false); void restoreRun(id); files?.load(); } }
    catch (error) { if (alive(epoch, selection)) { notice(failure(error), true); state.thread = blank(); } }
    finally { if (alive(epoch, selection)) { state.loading = false; render(true); if (state.thread.active_request) showRemoteRequest(); } }
  }
  async function newThread() {
    if (state.busy || state.streaming) return;
    voice?.stop(); closeMobilePanels(); preserveDraft(); closeDialog(); runs?.detach(); files?.clearSelection(); state.routingRevision++; state.routing = { mode: 'auto_free' }; state.selection++; state.loading = false; state.thread = blank(); $('input').value = ''; notice(); streamStatus();
    const epoch = state.epoch, selection = state.selection; let created = false; state.busy = true; render();
    try { await persist(); created = alive(epoch, selection); }
    catch (error) { if (alive(epoch, selection)) notice(failure(error), true); }
    finally { if (alive(epoch, selection)) { state.busy = false; render(true); if (created) $('input').focus(); } }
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
    const modern = enhanced(), content = openDialog('Models', $('model-open')), modal = state.modal, epoch = state.epoch;
    $('dialog').classList.add('st-model-dialog');
    const filter = node('label', 'st-field st-model-filter'), category = node('select'); category.setAttribute('aria-label', 'Filter models'); filter.append(node('span', 'st-sr', 'Filter models'));
    for (const [value, name] of [['free', 'Free'], ['all', 'All'], ['openai', 'OpenAI'], ['venice', 'Venice']]) { const option = node('option', null, name); option.value = value; category.append(option); } filter.append(category);
    category.value = modern ? paidRouting() || state.routing.mode === 'unconfirmed' ? state.routing.model_id?.startsWith('openai/') || state.routing.provider_scope === 'openai' ? 'openai' : 'venice' : 'free' : 'all';
    const label = node('label', 'st-search'), search = node('input'); search.type = 'search'; search.placeholder = 'Search models'; search.setAttribute('aria-label', 'Search models'); label.append(search);
    const summary = node('div', 'st-model-summary'), count = node('span'), refresh = button('Refresh', 'st-text-button', () => { if (!modelsLoading) void loadModels(); }); count.setAttribute('role', 'status'); summary.append(count, refresh);
    const catalogueError = node('p', 'st-notice is-error'); catalogueError.setAttribute('role', 'status'); catalogueError.hidden = true;
    const list = node('div', 'st-model-list'); content.append(filter, label, catalogueError, list, summary);
    function results() {
      const busy = locked(), connected = modelConnectionReady(), term = search.value.trim().toLowerCase();
      refresh.disabled = modelsLoading || busy; refresh.textContent = modelsLoading ? 'Refreshing…' : 'Refresh'; category.disabled = search.disabled = busy;
      catalogueError.hidden = !state.modelError; catalogueError.textContent = state.modelError ? 'Models could not be refreshed. ' + state.modelError : '';
      list.replaceChildren(); list.setAttribute('aria-busy', String(modelsLoading));
      const models = state.models.filter(model => (category.value === 'all' || category.value === 'free' && isFree(model) || category.value === 'openai' && model.id.startsWith('openai/') || category.value === 'venice' && !model.id.startsWith('openai/')) && [model.id, model.name, model.provider, capabilities(model)].join(' ').toLowerCase().includes(term));
      count.textContent = modelsLoading ? 'Loading models…' : models.length + (models.length === 1 ? ' model' : ' models');
      if (!models.length) list.append(node('p', 'st-history-empty', modelsLoading ? 'Loading models…' : term ? 'No models match this search.' : category.value === 'free' && connected ? 'No free models available.' : 'No models available.'));
      for (const model of models) {
        const item = button('', 'st-model-option'), free = isFree(model), provider = model.id.startsWith('openai/') ? 'openai' : 'venice', context = Number(model.context_length || model.top_provider?.context_length || 0), pricing = free ? 'Free' : model.pricing?.dynamic ? 'Dynamic pricing' : 'Input ' + price(model.pricing?.prompt) + ' / 1M · Output ' + price(model.pricing?.completion) + ' / 1M';
        item.dataset.model = model.id; item.disabled = busy || !connected || modern && !providerReady(provider); item.setAttribute('aria-pressed', String(modern ? ['fixed_free', 'fixed_paid'].includes(state.routing.mode) && state.routing.model_id === model.id : state.thread.model === model.id));
        item.title = (model.name || model.id) + '\n' + model.id + '\n' + (context ? context.toLocaleString() + ' token context' : 'Context unavailable') + '\n' + pricing + '\n' + capabilities(model); item.setAttribute('aria-label', item.title.replace(/\n/g, '. '));
        item.append(node('strong', null, model.name || model.id), node('span', 'st-model-id st-sr', model.id), node('span', 'st-model-meta', (provider === 'openai' ? 'OpenAI' : 'Venice') + ' · ' + pricing));
        item.onclick = async () => {
          if (locked() || item.disabled) return;
          if (modern) { if (free) void chooseRouting({ mode: 'fixed_free', model_id: model.id }); else selectPaidModel(model); return; }
          state.busy = true; for (const option of list.querySelectorAll('button')) option.disabled = true; controls();
          try { await persist({ model: model.id }); if (alive(epoch) && state.modal === modal) closeDialog(); }
          catch (error) { formError(epoch, modal, content, error); }
          finally { if (alive(epoch)) { state.busy = false; render(); if (state.modal === modal) results(); } }
        }; list.append(item);
      }
    }
    search.oninput = category.onchange = results;
    modelDialogRefresh = () => { if (alive(epoch) && state.modal === modal) results(); };
    results(); search.focus();
  }
  function contextDialog() {
    const content = openDialog('Work context', document.activeElement), modal = state.modal, epoch = state.epoch;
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
    const content = openDialog('Conversation options', $('thread-options')), options = node('div', 'st-options'); $('dialog').classList.add('st-options-dialog');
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
  function unavailableFixedRouting() {
    if (!enhanced()) return false;
    if (state.routing.mode === 'unconfirmed') return true;
    if (!['fixed_free', 'fixed_paid'].includes(state.routing.mode) || !modelsUpdated) return false;
    const model = state.models.find(item => item.id === state.routing.model_id);
    return !model || !providerReady(model.id.startsWith('openai/') ? 'openai' : 'venice') || state.routing.mode === 'fixed_free' && !isFree(model);
  }
  async function chooseRouting(routing) {
    if (locked()) return;
    const epoch = state.epoch, selection = state.selection, modal = state.modal, content = $('dialog-content'); let selectionClosedDialog = false; state.routingRevision++; state.busy = true; controls(); modelDialogRefresh?.();
    try { await persist({ model: routing.model_id || '' }); if (!alive(epoch, selection)) return; state.routing = routing; routingChoices.set(state.thread.id, { ...routing }); if (state.modal === modal) { closeDialog(false); selectionClosedDialog = true; } }
    catch (error) { if (alive(epoch, selection)) formError(epoch, modal, content, error); }
    finally { if (alive(epoch, selection)) { state.busy = false; render(); if (state.modal === modal) modelDialogRefresh?.(); if (selectionClosedDialog && state.modal === modal + 1 && !$('dialog').open) $('model-open').focus(); } }
  }
  function selectPaidModel(model) {
    if (locked() || !model || !modelConnectionReady() || !providerReady(model.id.startsWith('openai/') ? 'openai' : 'venice')) return;
    void chooseRouting({ mode: 'fixed_paid', model_id: model.id, allow_paid: true });
  }
  const activityLabels = {
    read_files: ['Reading files', 'Read files', 'Read files'],
    edit_file: ['Editing a file', 'Edited a file', 'Edit a file'],
    run_commands: ['Running commands', 'Ran commands', 'Run commands'],
    inspect_page: ['Inspecting a page', 'Inspected a page', 'Inspect a page'],
    browser_action: ['Using the browser', 'Used the browser', 'Browser action'],
    search: ['Searching', 'Searched', 'Search'],
    connections: ['Checking connections', 'Checked connections', 'Check connections'],
    tools: ['Finding tools', 'Found tools', 'Find tools'],
    create_file: ['Creating a file', 'Created a file', 'Create a file'],
    generate_image: ['Generating an image', 'Generated an image', 'Generate an image'],
    inspect_image: ['Inspecting an image', 'Inspected an image', 'Inspect an image'],
    analyze: ['Analyzing', 'Analyzed', 'Analysis'],
    read_records: ['Reading records', 'Read records', 'Read records'],
    update_records: ['Updating records', 'Updated records', 'Update records'],
    schedule: ['Managing scheduled tasks', 'Managed scheduled tasks', 'Scheduled tasks'],
    memory: ['Working with memory', 'Worked with memory', 'Memory'],
    computer: ['Using the computer', 'Used the computer', 'Computer action'],
    tool: ['Running a tool', 'Tool completed', 'Tool execution']
  };
  const activityPaths = {
    read_files: ['M14 2H6v20h14V8zM14 2v6h6M8 12h8M8 16h6'],
    edit_file: ['M12 3H3v18h18v-9M16 3a2 2 0 0 1 3 3l-9 9-4 1 1-4zM14 5l3 3'],
    run_commands: ['M3 4h18v16H3z', 'm7 8 4 4-4 4m7 0h3'],
    inspect_page: ['M3 4h18v16H3zM3 8h18M7 6h.01M10 6h.01M7 12h10v5H7zM10 12v5'],
    browser_action: ['M10 20H3V4h18v7M3 8h18M7 6h.01', 'm13 12 8 5-4 1-2 4z'],
    search: ['M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0M14.5 14.5 21 21'],
    connections: ['M9 3v5m6-5v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4'],
    tools: ['M14 6a5 5 0 0 0-6 6L3 17a3 3 0 0 0 4 4l5-5a5 5 0 0 0 6-6l-3 3-4-4z'],
    create_file: ['M14 2H6v20h14V8zM14 2v6h6M12 11v7m-3-3.5h6'],
    generate_image: ['M19 12v8H3V4h9M3 17l5-5 4 4 3-3 4 4', 'm18 2 1.5 3.5L23 7l-3.5 1.5L18 12l-1.5-3.5L13 7l3.5-1.5z'],
    inspect_image: ['M10 21H3V3h18v7M3 16l5-5 4 4M8 7h.01', 'M20 16a4 4 0 1 1-8 0 4 4 0 0 1 8 0m-1 3 3 3'],
    analyze: ['M4 3v17h17M8 14l4-5 4 3 5-7'],
    read_records: ['M20 6c0 2-3.6 3-8 3S4 8 4 6s3.6-3 8-3 8 1 8 3zM4 6v12c0 2 3.6 3 8 3s8-1 8-3V6M4 12c0 2 3.6 3 8 3s8-1 8-3'],
    update_records: ['M14 5H3v15h11M6 9h5M6 13h4M6 17h3', 'm18 3 3 3-9 9-4 1 1-4z'],
    schedule: ['M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2'],
    memory: ['M5 3h14v19l-7-4-7 4zM9 7h6M9 11h6'],
    computer: ['M3 3h18v13H3zM12 16v5M7 21h10'],
    tool: ['m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5z'],
    completed: ['m5 12 4 4L19 6'], failed: ['m12 3 10 18H2zM12 9v5m0 3h.01'], waiting: ['M9 5v14M15 5v14'], cancelled: ['M5 5h14v14H5z']
  };
  function activityIcon(activity, className) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    for (const [name, value] of Object.entries({ class: className, viewBox: '0 0 24 24', width: '18', height: '18', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.7', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false' })) svg.setAttribute(name, value);
    for (const value of activityPaths[activity] || activityPaths.tool) { const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('d', value); svg.append(path); }
    return svg;
  }
  function activityStepState(step, run) {
    if (step.status === 'completed') return { state: 'completed', meta: 'Completed' };
    if (step.status === 'failed') return { state: 'failed', meta: 'Failed' };
    if (['cancelled', 'stopped'].includes(run.status)) return { state: 'cancelled', meta: 'Stopped' };
    if (['completed', 'failed'].includes(run.status)) return { state: 'waiting', meta: 'Interrupted' };
    if (run.cancelling || run.cancel_requested) return { state: 'waiting', meta: 'Stopping' };
    if (run.status === 'waiting' && run.wait_reason !== 'awaiting_tool') return { state: 'waiting', meta: 'Paused' };
    if (run.status === 'queued' || run.status === 'starting') return { state: 'waiting', meta: 'Waiting' };
    return { state: 'running', meta: 'Running' };
  }
  let runViewKey = '', providerApprovalView = null;
  function providerApproval(run) {
    const approval = run.approval, key = JSON.stringify([run.id, approval.step_key, approval.nonce, approval.forms]);
    if (!providerApprovalView || providerApprovalView.key !== key) {
      const section = node('section', 'st-notice st-provider-approval'), heading = node('div', 'st-provider-approval-heading'), form = node('form', 'st-provider-approval-form'), error = node('p', 'st-provider-approval-error'), progress = node('p', 'st-form-help st-provider-approval-progress'), actions = node('div', 'st-dialog-actions');
      const app = window.PureStudioModules.apps?.get(approval.provider), logo = app ? window.PureStudioModules.apps.icon(approval.provider) : null;
      if (logo) heading.append(logo); heading.append(node('strong', null, (app?.name || 'Connected service') + ' needs your confirmation'));
      section.append(heading, node('p', 'st-form-help', 'Review the request and choose how to respond. Your answer applies to this request.'), form);
      form.noValidate = true; error.hidden = true; error.setAttribute('role', 'alert'); progress.hidden = true; progress.setAttribute('role', 'status');
      const groups = []; let supported = Array.isArray(approval.forms) && approval.forms.length > 0 && approval.forms.length <= 8, fieldIndex = 0;
      const problem = (message, control) => { error.textContent = message; error.hidden = false; control?.focus(); };
      for (const request of Array.isArray(approval.forms) ? approval.forms.slice(0, 8) : []) {
        const group = node('fieldset', 'st-provider-request'), fields = [], schema = request.schema;
        group.dataset.providerFormId = request.id;
        if (schema?.title) group.append(node('legend', null, schema.title));
        if (request.message) { const message = node('div', 'st-provider-message'); markdown(message, request.message); group.append(message); }
        if (schema?.description) group.append(node('p', 'st-form-help', schema.description));
        const properties = schema?.type === 'object' && schema.properties && typeof schema.properties === 'object' && !Array.isArray(schema.properties) ? Object.entries(schema.properties) : null;
        if (!properties || properties.length > 32) { supported = false; groups.push({ id: request.id, fields }); form.append(group); continue; }
        for (const [name, definition] of properties) {
          const required = Array.isArray(schema.required) && schema.required.includes(name), title = definition?.title || name, field = node('div', 'st-provider-field'), id = 'st-provider-field-' + (++fieldIndex), label = node('label', 'st-provider-field-label', title);
          let control, read;
          label.htmlFor = id;
          if (required) label.append(node('span', 'st-provider-required', 'Required'));
          const options = (select, values, labels) => {
            const placeholder = node('option', null, 'Choose an option'); placeholder.value = ''; select.append(placeholder);
            values.forEach((value, index) => { const option = node('option', null, labels?.[index] || String(value)); option.value = String(index); select.append(option); });
            return () => select.value === '' ? undefined : values[Number(select.value)];
          };
          if (definition?.type === 'string' && Array.isArray(definition.enum)) {
            control = node('select'); read = options(control, definition.enum, definition.enumNames);
          } else if (definition?.type === 'boolean') {
            control = node('select'); read = options(control, [true, false], ['Yes', 'No']);
          } else if (definition?.type === 'string') {
            control = node(definition.maxLength > 512 ? 'textarea' : 'input'); if (control.tagName === 'TEXTAREA') control.rows = 3; else control.type = 'text';
            if (Number.isInteger(definition.minLength)) control.minLength = definition.minLength;
            if (Number.isInteger(definition.maxLength)) control.maxLength = definition.maxLength;
            control.autocomplete = 'off'; read = () => control.value === '' ? undefined : control.value;
          } else if (definition?.type === 'number' || definition?.type === 'integer') {
            control = node('input'); control.type = 'number'; control.step = definition.type === 'integer' ? '1' : 'any';
            if (Number.isFinite(definition.minimum)) control.min = String(definition.minimum);
            if (Number.isFinite(definition.maximum)) control.max = String(definition.maximum);
            read = () => control.value === '' ? undefined : Number(control.value);
          } else if (definition?.type === 'array' && definition.items?.type === 'string' && Array.isArray(definition.items.enum)) {
            control = node('fieldset', 'st-provider-choices'); control.tabIndex = -1; const legend = node('legend', 'st-provider-field-label', title); if (required) legend.append(node('span', 'st-provider-required', 'Required')); control.append(legend);
            const choices = definition.items.enum.map((value, index) => { const row = node('label', 'st-toggle-row'), input = node('input'); input.type = 'checkbox'; input.value = String(index); input.dataset.runAction = id + '-' + index; row.append(input, node('span', null, definition.items.enumNames?.[index] || value)); control.append(row); return { input, value }; });
            read = () => { const values = choices.filter(choice => choice.input.checked).map(choice => choice.value); return values.length || required ? values : undefined; };
          } else { supported = false; continue; }
          control.id = id; control.dataset.providerField = name; control.dataset.runAction = id; control.name = request.id + '.' + name;
          if (control.tagName !== 'FIELDSET') { control.required = required; field.append(label); }
          field.append(control);
          if (definition.description) { const help = node('p', 'st-form-help', definition.description); help.id = id + '-help'; control.setAttribute('aria-describedby', help.id); field.append(help); }
          fields.push({ name, definition, required, title, control, read }); group.append(field);
        }
        groups.push({ id: request.id, fields }); form.append(group);
      }
      const respond = action => {
        if (section.getAttribute('aria-busy') === 'true') return;
        const responses = Object.create(null);
        for (const group of groups) responses[group.id] = { action };
        void runs.respondElicitation(responses, approval.nonce);
      };
      const cancel = button('Cancel request', 'st-text-button', () => respond('cancel')), decline = button('Decline', 'st-button', () => respond('decline')), allow = button('Allow', 'st-button st-primary'); allow.type = 'submit';
      cancel.dataset.runAction = 'provider-cancel'; decline.dataset.runAction = 'provider-decline'; allow.dataset.runAction = 'provider-allow';
      actions.append(cancel, decline, allow); form.append(error, progress, actions);
      form.addEventListener('keydown', event => { if (event.key === 'Enter' && event.target.tagName !== 'TEXTAREA' && event.target.tagName !== 'BUTTON') event.preventDefault(); });
      form.addEventListener('submit', event => {
        event.preventDefault(); if (!supported || section.getAttribute('aria-busy') === 'true') return;
        error.hidden = true; const responses = Object.create(null);
        for (const group of groups) {
          const content = Object.create(null);
          for (const item of group.fields) {
            const value = item.read(), definition = item.definition; let invalid = item.required && value === undefined;
            if (typeof value === 'string') invalid ||= Number.isInteger(definition.minLength) && [...value].length < definition.minLength || Number.isInteger(definition.maxLength) && [...value].length > definition.maxLength;
            if (typeof value === 'number') invalid ||= !Number.isFinite(value) || definition.type === 'integer' && !Number.isInteger(value) || Number.isFinite(definition.minimum) && value < definition.minimum || Number.isFinite(definition.maximum) && value > definition.maximum;
            if (Array.isArray(value)) invalid ||= Number.isInteger(definition.minItems) && value.length < definition.minItems || Number.isInteger(definition.maxItems) && value.length > definition.maxItems;
            if (invalid) { problem('Check “' + item.title + '” before allowing this request.', item.control); return; }
            if (value !== undefined) content[item.name] = value;
          }
          responses[group.id] = { action: 'accept', content };
        }
        if (!form.reportValidity()) return;
        void runs.respondElicitation(responses, approval.nonce);
      });
      if (!supported) problem('This request uses a form Studio cannot display. Decline or cancel it to continue.');
      providerApprovalView = { key, section, update(busy) { section.setAttribute('aria-busy', String(busy)); for (const control of form.querySelectorAll('input,select,textarea,button')) control.disabled = busy; allow.disabled = busy || !supported; progress.hidden = !busy; progress.textContent = busy ? 'Sending your response…' : ''; } };
    }
    providerApprovalView.update(Boolean(run.approving || run.cancelling || run.cancel_requested));
    return providerApprovalView.section;
  }
  function renderRun() {
    const run = runs?.snapshot(), target = $('run'); if (!run) { runViewKey = ''; providerApprovalView = null; target.hidden = true; target.replaceChildren(); delete target.dataset.runId; return; }
    const route = run.route || (run.selected_model ? { model: run.selected_model } : null);
    const viewKey = JSON.stringify([run.id, run.status, run.mode, run.activity_revision || 0, run.cancelling, run.cancel_requested, run.approving, run.retryable, run.wait_reason, run.reason, run.error, run.approval, route && [modelName(route.model), route.cost_kind, route.reason]]);
    // Keep focus, open results, and animation nodes stable during token streaming and identical polls.
    if (viewKey === runViewKey && target.firstChild) return;
    runViewKey = viewKey;
    const sameRun = target.dataset.runId === run.id;
    const expandedSteps = new Set(sameRun ? [...target.querySelectorAll('details[data-step-id][open]')].map(item => item.dataset.stepId) : []);
    const focused = sameRun && target.contains(document.activeElement) ? document.activeElement.dataset.runAction : null;
    const previousScroll = target.querySelector('.st-activity-steps')?.scrollTop || 0;
    target.hidden = false; target.dataset.runId = run.id || ''; target.replaceChildren();
    const activity = node('div', 'st-activity'); activity.style.setProperty('--st-activity-phase', '-' + (Date.now() % 1600) + 'ms');
    const heading = node('div', 'st-run-heading'), status = node('div', 'st-activity-status');
    const labels = { starting: 'Starting', queued: 'Queued', running: run.mode === 'work' ? 'Working' : 'Writing', waiting: run.approval ? 'Waiting for your approval' : 'Paused', completed: 'Completed', failed: 'Could not finish', cancelled: 'Stopped', stopped: 'Stopped' };
    const liveStep = [...(run.steps || [])].reverse().find(step => activityStepState(step, run).state === 'running');
    let statusState = ['starting', 'queued', 'waiting'].includes(run.status) ? 'waiting' : run.status === 'stopped' ? 'cancelled' : run.status || 'running', label = labels[run.status] || 'Working', icon = statusState;
    if (run.status === 'running' || run.status === 'waiting' && run.wait_reason === 'awaiting_tool') { statusState = 'running'; icon = 'tool'; label = liveStep ? 'Working' : run.status === 'waiting' ? 'Waiting for the connected tool' : labels.running; }
    if ((run.cancelling || run.cancel_requested) && !['completed', 'failed', 'cancelled', 'stopped'].includes(run.status)) { statusState = 'waiting'; label = 'Stopping…'; icon = 'waiting'; }
    status.dataset.state = statusState; status.dataset.hasActiveStep = String(Boolean(liveStep)); status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite'); status.setAttribute('aria-atomic', 'true'); status.append(activityIcon(icon, 'st-activity-icon'), node('span', 'st-activity-label', label)); heading.append(status);
    if (run.status === 'waiting' && run.retryable !== false && !run.approval) { const resume = button('Continue', 'st-text-button', () => void runs.resume()); resume.dataset.runAction = 'continue'; resume.disabled = Boolean(run.cancelling || run.cancel_requested); heading.append(resume); }
    activity.append(heading);
    if (route) activity.append(node('p', 'st-run-route', modelName(route.model) + (route.cost_kind ? ' · ' + route.cost_kind : '') + (route.reason ? ' — ' + route.reason : '')));
    if (run.reason || run.error) activity.append(node('p', 'st-run-status', run.reason || run.error));
    if (run.approval?.kind === 'mcp_input' && !['completed', 'failed', 'cancelled', 'stopped'].includes(run.status)) activity.append(providerApproval(run));
    else if (run.approval && !['completed', 'failed', 'cancelled', 'stopped'].includes(run.status)) {
      providerApprovalView = null;
      const review = node('section', 'st-notice'), actions = node('div', 'st-dialog-actions');
      review.append(node('strong', null, 'Review action: ' + run.approval.name), node('pre', 'st-setup-code', JSON.stringify(run.approval.args, null, 2)));
      for (const [decision, label] of [['deny', 'Skip action'], ['approve', 'Approve action']]) { const action = button(label, decision === 'approve' ? 'st-button st-primary' : 'st-button', () => void runs.approve(decision)); action.disabled = Boolean(run.approving); action.dataset.runAction = decision; actions.append(action); } review.append(actions); activity.append(review);
    } else providerApprovalView = null;
    if (run.steps?.length) {
      const steps = node('div', 'st-activity-steps'); steps.setAttribute('aria-label', 'Tool activity');
      for (const [index, step] of run.steps.entries()) {
        const row = node('details', 'st-step'), stepState = activityStepState(step, run), kind = Object.hasOwn(activityLabels, step.activity) ? step.activity : 'tool', words = activityLabels[kind];
        row.dataset.stepId = String(step.id || index); row.dataset.status = stepState.state; row.dataset.activity = kind; row.open = expandedSteps.has(row.dataset.stepId);
        const summary = node('summary', 'st-step-heading'); summary.dataset.runAction = 'result-' + row.dataset.stepId;
        const labelText = words[stepState.state === 'running' ? 0 : stepState.state === 'completed' ? 1 : 2], label = node('span', 'st-step-label'), app = window.PureStudioModules.apps?.get(step.app), logo = app ? window.PureStudioModules.apps?.icon(step.app) : null;
        if (logo) label.append(logo); label.append(node('span', null, labelText));
        summary.setAttribute('aria-label', labelText + (app ? ' · ' + app.name : '') + ' · ' + stepState.meta);
        summary.append(activityIcon(kind, 'st-step-icon'), label);
        const details = node('div', 'st-step-details');
        const explanation = window.PureStudioModules.activity?.describe(step, stepState.state) || (stepState.state === 'running' ? 'This action is in progress.' : stepState.state === 'completed' ? 'This action finished.' : stepState.state === 'failed' ? 'This action could not finish.' : 'This action is paused.');
        details.append(node('p', 'st-step-description', explanation));
        row.append(summary, details); steps.append(row);
      }
      activity.append(steps);
    }
    target.append(activity);
    if (sameRun && previousScroll) { const steps = target.querySelector('.st-activity-steps'); if (steps) steps.scrollTop = previousScroll; }
    if (focused) [...target.querySelectorAll('[data-run-action]')].find(item => item.dataset.runAction === focused && !item.disabled)?.focus({ preventScroll: true });
  }
  async function restoreRun(threadId) {
    if (!enhanced() || !runs) return;
    const epoch = state.epoch, selection = state.selection, modeRevision = state.modeRevision, runRevision = state.runRevision, routingRevision = state.routingRevision;
    const current = () => alive(epoch, selection) && state.runRevision === runRevision;
    try {
      const result = await api('runs&thread_id=' + encodeURIComponent(threadId)); if (!current()) return;
      const list = result.runs || [], run = list.find(item => !['completed', 'failed', 'cancelled'].includes(item.status)) || list[0];
      if (state.routingRevision === routingRevision && !routingChoices.has(threadId)) {
        const saved = list[0]?.routing;
        // Threads do not store a routing-policy revision. Restore only the
        // latest matching free policy; a saved paid run cannot prove that a
        // later unsent selection still permits paid inference. Current-session
        // explicit choices stay valid and always win over late history reads.
        if (saved?.mode === 'fixed_free' && saved.allow_paid !== true && saved.model_id && saved.model_id === state.thread.model) { state.routing = { mode: 'fixed_free', model_id: saved.model_id }; routingChoices.set(threadId, { ...state.routing }); controls(); modelDialogRefresh?.(); }
      }
      if (run) { if (state.modeRevision === modeRevision && ['chat', 'work'].includes(run.mode)) state.mode = run.mode; await runs.load(run.id); } else renderRun();
    }
    catch (error) { if (current()) notice('Saved work activity could not be loaded. ' + failure(error), true); }
  }
  async function sendRun(retryText) {
    const entered = typeof retryText === 'string' ? retryText : $('input').value.trim(), attachments = files?.selected() || [];
    if ((!entered && !attachments.length) || locked() || !allowed() || !readyToSend() || files?.busy()) return false;
    if (unavailableFreeRouting() || unavailableFixedRouting()) { modelDialog(); return false; }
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
    catch (error) { if (alive(epoch, selection)) { state.busy = false; notice(failure(error) + (error.code === 'REQUEST_TIMEOUT' ? ' Your message was not submitted; your draft is still here.' : ''), true); controls(); } return false; }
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
    const body = { thread_id: threadId, version: state.thread.version, request_id: requestId, message, model, ...(!isFree(state.models.find(item => item.id === model)) ? { allow_paid: true } : {}) };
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
    const epoch = state.epoch, revision = ++modelsRevision; modelsLoading = true; modelDialogRefresh?.();
    const current = () => alive(epoch) && revision === modelsRevision;
    try { const data = await api('models'); if (!current()) return; state.models = Array.isArray(data.models) ? data.models.filter(model => model && typeof model.id === 'string') : []; state.modelError = ''; modelsUpdated = data.updated_at || ''; modelsConfigured = typeof data.configured === 'boolean' ? data.configured : null; }
    catch (error) { if (current()) state.modelError = failure(error); }
    finally { if (current()) { modelsLoading = false; controls(); modelDialogRefresh?.(); } }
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
    clearHistoryTimers(); railPointer = historyPointer = false; providerApprovalView = null;
    if (runPaint) clearTimeout(runPaint); runPaint = null; spokenRuns.clear(); $('run').replaceChildren(); $('run').hidden = true;
    state.epoch++; state.selection++; voice?.reset(); runs?.reset(); files?.reset(); workspace?.reset(); state.routing = { mode: 'auto_free' }; state.mode = 'chat'; state.projectId = null; state.streaming?.controller.abort(); state.streaming = null;
    for (const controller of controllers) controller.abort(); controllers.clear(); drafts.clear(); routingChoices.clear(); state.routingRevision++; closeDialog(false);
    state.identity = ''; state.thread = blank(); state.threads = []; state.models = []; state.status = null; state.modelError = ''; state.busy = false; state.loading = false; state.search = ''; historyLoaded = false; modelsUpdated = ''; modelsConfigured = null; modelsLoading = false; modelsRevision++;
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
    onState: value => { $('voice-stop').hidden = !(value.listening || value.speaking); $('voice-open').setAttribute('aria-pressed', String(value.readReplies)); $('voice-conversation').setAttribute('aria-pressed', String(Boolean(value.conversation))); $('voice-conversation').dataset.phase = value.phase || ''; controls(); }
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
      if (article) { const timeline = $('timeline'), follow = timeline.scrollHeight - timeline.scrollTop - timeline.clientHeight < 100; markdown(article.querySelector('.st-message-content'), text); if (follow) timeline.scrollTop = timeline.scrollHeight; }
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
  $('voice-conversation').onclick = () => voice?.openConversation?.($('voice-conversation'));
  $('dictate-menu').hidden = !voice; $('dictate-menu').onclick = () => voice?.open($('dictate-menu'));
  $('attach-open').onclick = () => filesPanel($('attach-open'));
  $('workspace-open').onclick = $('rail-settings').onclick = settingsDialog;
  $('mobile-workspace').onclick = () => workspacePanel('projects', $('mobile-workspace'));
  for (const item of document.querySelectorAll('[data-st-workspace]')) item.onclick = () => workspacePanel(item.dataset.stWorkspace, item);
  for (const item of document.querySelectorAll('[data-st-files]')) item.onclick = () => filesPanel(item);
  for (const item of $('mode').querySelectorAll('button')) item.onclick = () => { if (!locked()) { state.modeRevision++; state.mode = item.dataset.mode; controls(); } };

  $('history-search').oninput = () => { state.search = $('history-search').value; renderHistory(); };
  $('history-open').onclick = () => setPanel('history', panelMobile() ? !historyVisible : !historyPinned); $('history-close').onclick = () => setPanel('history', false);
  $('rail-history').onclick = () => setPanel('history', !historyPinned);
  $('rail-search').onclick = () => { setPanel('history', true, false, false); $('history-search').focus(); };
  $('history-pin').onclick = () => { historyPinned = !historyPinned; historyPreview = !historyPinned; historyVisible = true; clearHistoryTimers(); applyPanels(); savePanels(); };
  for (const [element, rail] of [[$('rail'), true], [$('history'), false]]) {
    element.addEventListener('pointerenter', event => { if (panelMobile() || event.pointerType === 'touch') return; if (rail) railPointer = true; else historyPointer = true; clearHistoryTimers(); if (!historyVisible) historyOpenTimer = setTimeout(() => { historyOpenTimer = null; previewHistory(true); }, 120); });
    element.addEventListener('pointerleave', event => { if (event.pointerType === 'touch') return; if (rail) railPointer = false; else historyPointer = false; if (historyOpenTimer) clearTimeout(historyOpenTimer); historyOpenTimer = null; if (!panelMobile()) dismissHistoryLater(); });
    element.addEventListener('focusin', () => { if (!suppressPreviewFocus && !panelMobile()) previewHistory(true); });
    element.addEventListener('focusout', () => { if (!panelMobile()) dismissHistoryLater(); });
  }
  $('rail').addEventListener('keydown', event => { const items = [...$('rail').querySelectorAll('button:not(:disabled):not([hidden])')], index = items.indexOf(document.activeElement); if (index < 0) return; if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) { event.preventDefault(); const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; items[next]?.focus(); } else if (event.key === 'ArrowRight') { event.preventDefault(); setPanel('history', true, false, false); $('history-search').focus(); } });
  $('summary-open').onclick = () => setPanel('summary', !summaryVisible); $('summary-close').onclick = () => setPanel('summary', false);
  $('panel-backdrop').onclick = () => setPanel(historyVisible ? 'history' : 'summary', false);
  $('new').onclick = $('new-top').onclick = $('rail-new').onclick = () => void newThread();
  $('model-open').onclick = modelDialog; $('thread-options').onclick = optionsDialog;
  $('connect-retry').onclick = () => void Promise.allSettled([loadStatus(), loadModels(), loadThreads()]);
  $('dialog-close').onclick = () => closeDialog(); $('dialog').addEventListener('cancel', event => { event.preventDefault(); closeDialog(); });
  let backdropPress = false;
  const outsideDialog = event => { const rect = $('dialog').getBoundingClientRect(); return event.target === $('dialog') && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom); };
  $('dialog').addEventListener('pointerdown', event => { backdropPress = outsideDialog(event); });
  $('dialog').addEventListener('click', event => { if (backdropPress && outsideDialog(event)) closeDialog(); backdropPress = false; });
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
  window.addEventListener('pagehide', () => { clearHistoryTimers(); voice?.stop(); runs?.detach(false); if (state.streaming) state.streaming.controller.abort(); });
  window.addEventListener('resize', resizeComposer);
  $('add-open').onclick = () => { const open = $('add-menu').hidden; $('add-menu').hidden = !open; $('add-open').setAttribute('aria-expanded', String(open)); if (open) $('add-menu').querySelector('button:not([hidden]):not(:disabled)')?.focus(); };
  $('add-open').addEventListener('keydown', event => { if (['ArrowDown', 'ArrowUp'].includes(event.key)) { event.preventDefault(); if ($('add-menu').hidden) $('add-open').click(); if (event.key === 'ArrowUp') [...$('add-menu').querySelectorAll('button:not([hidden]):not(:disabled)')].at(-1)?.focus(); } });
  $('add-menu').addEventListener('keydown', event => { const items = [...$('add-menu').querySelectorAll('button:not([hidden]):not(:disabled)')]; if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) { event.preventDefault(); const current = items.indexOf(document.activeElement), index = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; items[index]?.focus(); } else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeAddMenu(true); } else if (event.key === 'Tab') { event.preventDefault(); closeAddMenu(); (event.shiftKey ? $('add-open') : $('input')).focus(); } });
  $('mode').addEventListener('keydown', event => { if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key) || locked()) return; const items = [...$('mode').querySelectorAll('button:not(:disabled)')], current = items.indexOf(document.activeElement); if (current < 0) return; event.preventDefault(); const index = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (current + (event.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length; items[index]?.click(); items[index]?.focus(); });
  document.addEventListener('pointerdown', event => { if (!event.target.closest('.st-add-container')) closeAddMenu(); if (historyPreview && !event.target.closest('#st-rail,#st-history')) previewHistory(false); });
  document.addEventListener('keydown', event => {
    if (!allowed() || $('dialog').open) return;
    if (event.key === 'Escape' && !$('add-menu').hidden) { event.preventDefault(); closeAddMenu(true); return; }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setPanel('history', true, false, false); $('history-search').focus(); return; }
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'o') { event.preventDefault(); void newThread(); return; }
    if (event.key === 'Escape' && historyPreview && !panelMobile()) { event.preventDefault(); previewHistory(false, true); return; }
    const panel = panelMobile() ? historyVisible ? 'history' : summaryVisible ? 'summary' : null : null;
    if (!panel) return;
    if (event.key === 'Escape') { event.preventDefault(); setPanel(panel, false); }
    if (event.key === 'Tab') { const items = [...$(panel).querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),a[href]')].filter(item => !item.closest('[hidden]') && item.getClientRects().length), first = items[0], last = items.at(-1); if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); } }
  });
  $('admin-toggle-slot').addEventListener('click', () => { if (panelMobile()) { historyVisible = false; summaryVisible = false; applyPanels(); } });
  panelMedia?.addEventListener('change', () => { clearHistoryTimers(); railPointer = historyPointer = historyPreview = false; historyPinned = !panelMobile() && panelPrefs.history === true; historyVisible = historyPinned; summaryVisible = !panelMobile() && panelPrefs.summary === true; applyPanels(); });
  window.addEventListener('storage', event => { if (event.key !== panelKey || panelMobile()) return; try { const parsed = JSON.parse(event.newValue || '{}'); panelPrefs = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? { history: parsed.history === true, summary: parsed.summary === true } : {}; clearHistoryTimers(); historyPreview = false; historyPinned = panelPrefs.history === true; historyVisible = historyPinned; summaryVisible = panelPrefs.summary === true; applyPanels(); } catch {} });
  applyPanels();

  auth.bindForm({ form: $('login-form'), heading: $('login-heading'), description: $('login-description'), status: $('login-status'), error: $('login-error'), workspace: 'studio', onAuthenticated: unlock });
  render();
})();
