(() => {
  'use strict';
  const ACTIVE = new Set(['queued', 'running', 'retrying']);
  const TIERS = new Set(['T0', 'T1', 'T2', 'T3', 'T4']);
  const TERMINAL = new Set(['completed', 'failed', 'cancelled', 'capped', 'lint_dead', 'waiting_approval']);
  const own = (value, key) => value && Object.prototype.hasOwnProperty.call(value, key);
  const text = value => value === null || value === undefined ? 'Unknown' : typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  const cost = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) && Number(value) >= 0
    ? '$' + Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 }) + ' USD' : 'Cost unknown';
  const label = value => typeof value === 'string' ? value.replace(/[-_]/g, ' ').replace(/^./, part => part.toUpperCase()) : 'Unknown';

  window.PureStudioModules = window.PureStudioModules || {};
  window.PureStudioModules.operator = context => {
    const { auth, allowed, node, button, onChatRun = () => {}, onChange = () => {} } = context;
    const $ = id => document.getElementById('st-' + id);
    const work = $('operator-work'), queue = $('operator-queue'), badge = $('queue-count');
    if (!work || !queue || !badge) throw new Error('Studio operator surfaces are missing.');
    let generation = 0, revision = 0, threadRevision = 0, mode = 'chat', loaded = false, refreshing = false, mutation = false;
    let selectedJob = '', activeChat = null, snapshot = { jobs: [], runs: [], approvals: [], queue: null };
    let readController = null, threadController = null, historyThread = null, pollTimer = null, errorMessage = '', paused = false, suspended = false, renderFingerprint = '', chatRowFingerprint = '';
    const rollbackTokens = new Map(), sentChats = new Map(), rejectionDrafts = new Map(), chatFingerprints = new Map(), threadRuns = new Map();
    const current = ticket => ticket === generation && allowed();
    const live = () => !suspended && document.visibilityState !== 'hidden' && allowed();
    const ready = () => loaded && snapshot.jobs.some(job => job.id === 'chat') && snapshot.queue?.halted !== true && !paused;
    const chatPending = () => Boolean(activeChat && (activeChat.submitting || ACTIVE.has(activeChat.status)));
    const tierChip = tier => {
      const chip = node('span', 'st-tier-chip', TIERS.has(tier) ? tier : 'Tier unknown');
      chip.dataset.tier = TIERS.has(tier) ? tier : 'unknown';
      chip.setAttribute('aria-label', TIERS.has(tier) ? 'Tier ' + tier : 'Tier unknown');
      return chip;
    };
    const stopPolling = () => { if (pollTimer !== null) clearTimeout(pollTimer); pollTimer = null; };
    function schedule() {
      stopPolling();
      if (!live() || !loaded || paused || refreshing) return;
      const busy = chatPending() || snapshot.runs.some(run => ACTIVE.has(run.status));
      if (!busy && mode === 'chat') return;
      pollTimer = setTimeout(() => { pollTimer = null; void refresh(false); }, busy ? 2500 : 10000);
    }
    async function request(path, body, signal) {
      const response = await auth.fetch(path, { method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store',
        ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), ...(signal ? { signal } : {}) });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data || typeof data !== 'object') {
        const problem = new Error(typeof data?.error === 'string' ? data.error : data?.error?.message || data?.message || 'Studio could not confirm the request.');
        problem.status = response.status; problem.code = data?.code || data?.error?.code; throw problem;
      }
      return data;
    }
    function rememberRun(run, force = false, historyOnly = false) {
      if (!run || typeof run.id !== 'string') return;
      if (!historyOnly) {
        const index = snapshot.runs.findIndex(item => item.id === run.id);
        if (index < 0) snapshot.runs.unshift(run); else snapshot.runs[index] = run;
      }
      if (run.thread_id && run.thread_id === historyThread) threadRuns.set(run.id, run);
      const saved = sentChats.get(run.id);
      if (saved || run.job_id === 'chat') {
        const merged = { ...run, ...(saved || {}) }, fingerprint = JSON.stringify([merged.thread_id, merged.request_id, merged.input_message, merged.status, merged.output, merged.model, merged.cost_usd]);
        if (force || chatFingerprints.get(run.id) !== fingerprint) { chatFingerprints.set(run.id, fingerprint); onChatRun(merged); }
      }
      if (activeChat?.id === run.id) {
        activeChat = { ...activeChat, ...run, submitting: false };
        if (TERMINAL.has(run.status)) activeChat = null;
      }
    }
    function accept(data) {
      if (Array.isArray(data.jobs)) snapshot.jobs = data.jobs.filter(job => job && typeof job.id === 'string');
      if (Array.isArray(data.runs)) {
        snapshot.runs = data.runs.filter(run => run && typeof run.id === 'string');
        for (const run of [...snapshot.runs].reverse()) rememberRun(run);
      }
      if (Array.isArray(data.approvals)) snapshot.approvals = data.approvals.filter(row => row && typeof row.id === 'string');
      if (own(data, 'queue')) snapshot.queue = data.queue;
      if (data.run) rememberRun(data.run);
      if (data.approval?.id) {
        const index = snapshot.approvals.findIndex(item => item.id === data.approval.id);
        if (index < 0) snapshot.approvals.unshift(data.approval); else snapshot.approvals[index] = data.approval;
      }
      for (const approval of snapshot.approvals) if (typeof approval.rollback_token === 'string') rollbackTokens.set(approval.id, approval.rollback_token);
      const jobs = snapshot.jobs.filter(job => job.id !== 'chat');
      if (!jobs.some(job => job.id === selectedJob)) selectedJob = jobs[0]?.id || '';
    }
    function message(container, value, isError = false) {
      const line = node('p', isError ? 'st-notice is-error' : 'st-operator-empty', value);
      if (isError) line.setAttribute('role', 'alert');
      container.append(line);
      return line;
    }
    function runRow(run, compact = false) {
      const row = node('article', 'st-operator-run'); row.dataset.operatorRun = run.id;
      const top = node('div', 'st-operator-run-heading'), info = node('div', 'st-operator-run-name');
      info.append(tierChip(run.tier), node('strong', null, label(run.job_id)));
      const amount = node('span', 'st-run-cost', cost(run.cost_usd) + (run.cost_basis === 'reservation' ? ' · reserved' : '')); amount.dataset.runCost = ''; top.append(info, amount); row.append(top);
      const meta = node('div', 'st-operator-run-meta'), status = node('span', 'st-operator-status', run.cancel_requested && ACTIVE.has(run.status) ? 'Stopping' : label(run.status)); status.dataset.status = run.status || 'unknown';
      meta.append(status);
      if (typeof run.model === 'string' && run.model) meta.append(node('span', 'st-operator-model', run.model));
      const date = typeof run.created_at === 'string' ? new Date(run.created_at) : null;
      if (date && Number.isFinite(date.valueOf())) { const time = node('time', null, date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })); time.dateTime = date.toISOString(); meta.append(time); }
      row.append(meta);
      if (run.reason) message(row, text(run.reason), ['failed', 'capped', 'lint_dead'].includes(run.status));
      if (!compact && typeof run.output === 'string' && run.output) {
        const details = node('details', 'st-operator-output'), summary = node('summary', null, 'Output');
        details.append(summary, node('pre', null, run.output)); row.append(details);
      }
      if (ACTIVE.has(run.status)) { const cancel = button(run.cancel_requested ? 'Stopping…' : 'Stop', 'st-text-button', () => void mutate('/api/run?cancel=1', { id: run.id }, run.id)); cancel.disabled = mutation || run.cancel_requested === true; row.append(cancel); }
      return row;
    }
    function approvalCard(approval) {
      const card = node('article', 'st-approval-card'); card.dataset.approvalId = approval.id;
      const heading = node('div', 'st-operator-run-heading'); heading.append(node('strong', null, label(approval.tool)), node('span', 'st-operator-status', label(approval.status))); card.append(heading);
      if (approval.executable === false) message(card, 'Execution blocked. ' + (approval.execution_block_reason || 'This action requires a verified execution adapter.'), true);
      const fields = node('dl', 'st-approval-fields');
      const payload = approval.payload_json && typeof approval.payload_json === 'object' ? approval.payload_json : {};
      const before = own(approval, 'before_json') ? approval.before_json : own(payload, 'current_value') ? payload.current_value : payload.before;
      const after = own(approval, 'after_json') ? approval.after_json : own(payload, 'new_value') ? payload.new_value : payload.after;
      for (const [name, value] of [['Target', approval.target ?? payload.target], ['Before', before], ['After', after], ['Expected effect', approval.expected_effect]]) {
        fields.append(node('dt', null, name)); const detail = node('dd'); detail.append(node(name === 'Before' || name === 'After' ? 'pre' : 'span', null, text(value))); fields.append(detail);
      }
      card.append(fields);
      if (approval.reason) message(card, text(approval.reason), ['stale', 'failed', 'uncertain', 'rollback_uncertain'].includes(approval.status));
      const rollback = node('details', 'st-operator-output'); rollback.append(node('summary', null, 'Rollback plan'), node('pre', null, text(approval.rollback_json))); card.append(rollback);
      const actions = node('div', 'st-approval-actions');
      const pending = approval.status === 'pending', token = rollbackTokens.get(approval.id);
      const approve = button('Approve', 'st-button st-primary', () => void mutate('/api/approve', { id: approval.id }, approval.id));
      const reject = button('Reject', 'st-button', () => showReject(card, approval));
      const reverse = button('Rollback', 'st-button', () => { if (token) void mutate('/api/rollback', { token }, approval.id); });
      approve.dataset.approvalAction = 'approve'; reject.dataset.approvalAction = 'reject'; reverse.dataset.approvalAction = 'rollback';
      reject.disabled = mutation || !pending;
      approve.disabled = mutation || !pending || approval.executable === false;
      reverse.disabled = mutation || !token || approval.executable === false || approval.rollback_available === false || !['approved', 'executed'].includes(approval.status);
      if (!token) reverse.title = 'Available after the server confirms this action and supplies its rollback token.';
      actions.append(approve, reject, reverse); card.append(actions);
      return card;
    }
    function showReject(card, approval, focus = true) {
      if (mutation || card.querySelector('form')) return;
      const form = node('form', 'st-reject-form'), label = node('label', null, 'Rejection note'), input = node('textarea');
      input.name = 'note'; input.maxLength = 1000; input.rows = 2; input.placeholder = 'Optional'; input.setAttribute('aria-label', 'Rejection note'); label.append(input);
      input.value = rejectionDrafts.get(approval.id) || ''; rejectionDrafts.set(approval.id, input.value); input.oninput = () => rejectionDrafts.set(approval.id, input.value);
      const actions = node('div', 'st-approval-actions'), submit = button('Reject action', 'st-button'), cancel = button('Keep pending', 'st-text-button', () => { rejectionDrafts.delete(approval.id); form.remove(); }); submit.type = 'submit'; actions.append(submit, cancel); form.append(label, actions); card.append(form);
      form.onsubmit = event => { event.preventDefault(); if (!mutation) void mutate('/api/reject', { id: approval.id, note: input.value.trim() }, approval.id); };
      if (focus) input.focus();
    }
    function render() {
      const pending = Number.isSafeInteger(snapshot.queue?.pending_count) && snapshot.queue.pending_count >= 0 ? snapshot.queue.pending_count : snapshot.approvals.filter(approval => approval.status === 'pending').length;
      badge.textContent = String(pending); badge.hidden = pending === 0; badge.setAttribute('aria-label', pending + ' pending approvals');
      const fingerprint = JSON.stringify([snapshot, loaded, mutation, errorMessage, paused, selectedJob, [...rollbackTokens]]);
      if (fingerprint === renderFingerprint) { sync(); return; }
      renderFingerprint = fingerprint;
      const focused = document.activeElement, focusId = focused?.id, approvalFocus = focused?.closest('[data-approval-id]')?.dataset.approvalId;
      const focusedAction = focused?.dataset.approvalAction, focusedNote = focused?.name === 'note', selection = focusedNote ? [focused.selectionStart, focused.selectionEnd] : null;
      const openRuns = new Set([...work.querySelectorAll('[data-operator-run] details[open]')].map(details => details.closest('[data-operator-run]').dataset.operatorRun));
      const openRollbacks = new Set([...queue.querySelectorAll('[data-approval-id] details[open]')].map(details => details.closest('[data-approval-id]').dataset.approvalId));
      work.replaceChildren(); queue.replaceChildren();
      const toolbar = node('div', 'st-operator-toolbar'), jobLabel = node('label', 'st-job-picker'), select = node('select');
      select.id = 'st-job-select'; select.setAttribute('aria-label', 'Job');
      for (const job of snapshot.jobs.filter(job => job.id !== 'chat')) { const option = node('option', null, label(job.id) + ' · ' + (TIERS.has(job.tier) ? job.tier : 'Tier unknown')); option.value = job.id; select.append(option); }
      if (!select.options.length) { const option = node('option', null, loaded ? 'No jobs available' : 'Loading jobs…'); option.value = ''; select.append(option); }
      select.value = selectedJob; select.disabled = mutation || !loaded; select.onchange = () => { selectedJob = select.value; sync(); };
      jobLabel.append(node('span', 'st-sr', 'Job'), select);
      const start = button(mutation ? 'Submitting…' : 'Run job', 'st-button st-primary', () => void startJob()); start.id = 'st-job-run'; start.disabled = mutation || !loaded || !selectedJob || snapshot.queue?.halted === true || paused;
      const reload = button(refreshing ? 'Refreshing…' : 'Refresh', 'st-text-button', () => void refresh(true)); reload.disabled = refreshing || mutation;
      toolbar.append(jobLabel, start, reload); work.append(toolbar);
      if (errorMessage) { message(work, errorMessage, true); message(queue, errorMessage, true); }
      if (snapshot.queue?.halted === true) { const reason = 'Queue halted. ' + text(snapshot.queue.reason); message(work, reason, true); message(queue, reason, true); }
      const list = node('div', 'st-operator-runs'); list.setAttribute('aria-label', 'Operator runs');
      if (!snapshot.runs.length) message(list, loaded ? 'No runs yet.' : 'Loading runs…');
      for (const run of snapshot.runs) { const row = runRow(run); if (openRuns.has(run.id) && row.querySelector('details')) row.querySelector('details').open = true; list.append(row); } work.append(list);
      const queueHeader = node('div', 'st-operator-toolbar'); queueHeader.append(node('h2', null, pending + (pending === 1 ? ' pending approval' : ' pending approvals')));
      if (snapshot.queue?.halted === true) {
        const resume = button('Resume queue', 'st-button', () => void mutate('/api/queue', { action: 'resume' }, null));
        resume.id = 'st-queue-resume'; resume.disabled = mutation; resume.title = 'Verifies the current balance before resuming.'; queueHeader.append(resume);
      }
      const queueReload = button('Refresh', 'st-text-button', () => void refresh(true)); queueReload.disabled = refreshing || mutation; queueHeader.append(queueReload); queue.prepend(queueHeader);
      if (!snapshot.approvals.length) message(queue, loaded ? 'No actions awaiting review.' : 'Loading approvals…');
      for (const approval of snapshot.approvals) {
        const card = approvalCard(approval); queue.append(card);
        if (openRollbacks.has(approval.id)) card.querySelector('details').open = true;
        if (approval.status === 'pending' && rejectionDrafts.has(approval.id) && !mutation) showReject(card, approval, false);
        if (approval.id === approvalFocus) {
          const restore = focusedNote ? card.querySelector('textarea') : [...card.querySelectorAll('[data-approval-action]')].find(item => item.dataset.approvalAction === focusedAction);
          if (restore && !restore.disabled) { restore.focus({ preventScroll: true }); if (selection && restore.setSelectionRange) restore.setSelectionRange(...selection); }
        }
      }
      if (focusId === 'st-job-select') $('job-select')?.focus({ preventScroll: true });
      sync(); onChange();
    }
    function sync() {
      work.hidden = mode !== 'work'; queue.hidden = mode !== 'queue';
      $('timeline').hidden = mode !== 'chat'; $('stream-status').hidden = mode !== 'chat' || !chatPending();
      if (chatPending()) $('stream-status').textContent = activeChat.submitting ? 'Starting Chat…' : 'Working…';
      const dock = $('composer').closest('.st-composer-dock'); if (dock) dock.hidden = mode !== 'chat';
      $('app').dataset.operatorMode = mode;
      for (const item of $('mode').querySelectorAll('[data-mode]')) { item.setAttribute('aria-pressed', String(item.dataset.mode === mode)); item.setAttribute('aria-selected', String(item.dataset.mode === mode)); item.tabIndex = item.dataset.mode === mode ? 0 : -1; }
      $('mode').hidden = false;
      $('model-open').hidden = true;
      const route = $('job-route'), job = snapshot.jobs.find(item => item.id === (mode === 'chat' ? 'chat' : selectedJob));
      if (route) { route.hidden = mode !== 'chat'; route.textContent = 'Chat · ' + (TIERS.has(job?.tier) ? job.tier : 'Tier unknown'); route.title = 'Routing is controlled by the registered job.'; }
    }
    async function refresh(manual = true) {
      if (!allowed() || mutation || (refreshing && !manual)) return false;
      const ticket = generation, version = ++revision; readController?.abort(); readController = new AbortController();
      const controller = readController; refreshing = true; stopPolling(); if (manual) { paused = false; errorMessage = ''; }
      try {
        let data;
        for (let attempt = 0; attempt < 2; attempt++) {
          try { data = await request('/api/run', undefined, controller.signal); break; }
          catch (error) { if (controller.signal.aborted || error.status === 401 || error.status === 403 || attempt === 1) throw error; }
        }
        if (!current(ticket) || version !== revision || controller.signal.aborted) return false;
        accept(data);
        if (activeChat?.id && !snapshot.runs.some(run => run.id === activeChat.id)) {
          let active;
          for (let attempt = 0; attempt < 2; attempt++) {
            try { active = await request('/api/run?id=' + encodeURIComponent(activeChat.id), undefined, controller.signal); break; }
            catch (error) { if (controller.signal.aborted || error.status === 401 || error.status === 403 || attempt === 1) throw error; }
          }
          if (!current(ticket) || version !== revision || controller.signal.aborted) return false;
          if (active.run) rememberRun(active.run);
        }
        loaded = true; errorMessage = ''; paused = false; return true;
      } catch (error) {
        if (current(ticket) && version === revision && !controller.signal.aborted) { errorMessage = error.message; paused = true; }
        return false;
      } finally { if (current(ticket) && version === revision) { refreshing = false; readController = null; render(); schedule(); } }
    }
    async function mutate(path, payload, id) {
      if (!allowed() || mutation) return false;
      const ticket = generation; mutation = true; stopPolling(); readController?.abort(); ++revision; refreshing = false; errorMessage = ''; render();
      try {
        const data = await request(path, payload);
        if (!current(ticket)) return false;
        if (typeof data.rollback_token === 'string') rollbackTokens.set(id, data.rollback_token);
        accept(data);
        if (path === '/api/reject') { rollbackTokens.delete(id); rejectionDrafts.delete(id); }
        if (path === '/api/rollback') rollbackTokens.delete(id);
        return true;
      } catch (error) {
        if (current(ticket)) { errorMessage = error.message + ' Refresh to check the saved status before retrying.'; paused = true; }
        return false;
      } finally {
        if (current(ticket)) { mutation = false; render(); if (!paused) await refresh(false); }
      }
    }
    async function startJob() {
      if (!selectedJob || !loaded || mutation || paused || snapshot.queue?.halted === true) return false;
      return mutate('/api/run', { job_id: selectedJob }, null);
    }
    async function sendChat(input) {
      if (!ready() || mutation || chatPending() || !input?.message?.trim()) return false;
      const ticket = generation; activeChat = { submitting: true, status: 'queued', request_id: input.request_id, thread_id: input.thread_id };
      mutation = true; stopPolling(); readController?.abort(); ++revision; refreshing = false; errorMessage = ''; onChange();
      try {
        const data = await request('/api/run', { job_id: 'chat', message: input.message, thread_id: input.thread_id, request_id: input.request_id,
          ...(Array.isArray(input.attachment_ids) && input.attachment_ids.length ? { attachment_ids: [...input.attachment_ids] } : {}) });
        if (!current(ticket)) return false;
        if (!data.run?.id) throw new Error('The server did not return a saved run.');
        sentChats.set(data.run.id, { thread_id: input.thread_id, request_id: input.request_id, input_message: input.message });
        activeChat = { ...activeChat, id: data.run.id, submitting: false };
        accept(data); return true;
      } catch (error) {
        if (current(ticket)) { activeChat = null; errorMessage = error.message + ' Check Work before retrying; the run may already be saved.'; paused = true; context.notice(errorMessage, true); }
        return false;
      } finally { if (current(ticket)) { mutation = false; render(); if (!paused) await refresh(false); } }
    }
    function setMode(value) { if (!['chat', 'work', 'queue'].includes(value)) return; mode = value; sync(); if (loaded) schedule(); if (!loaded || paused) void refresh(); }
    function currentThreadRuns(threadId) {
      const rows = new Map([...threadRuns.values(), ...snapshot.runs].filter(run => run.job_id === 'chat' && (run.thread_id === threadId || sentChats.get(run.id)?.thread_id === threadId)).map(run => [run.id, run]));
      return [...rows.values()].sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    }
    function restoreThread(threadId) {
      if (threadId !== historyThread) { threadRevision++; threadController?.abort(); threadController = null; historyThread = threadId; threadRuns.clear(); }
      const matches = currentThreadRuns(threadId);
      const running = matches.find(run => ACTIVE.has(run.status));
      activeChat = running ? { ...running, submitting: false } : activeChat?.submitting && activeChat.thread_id === threadId ? activeChat : null;
      for (const run of [...matches].reverse()) rememberRun(run, true, true);
    }
    async function loadThread(threadId) {
      restoreThread(threadId);
      if (!threadId || !allowed()) return false;
      const ticket = generation, version = ++threadRevision; threadController?.abort(); const controller = new AbortController(); threadController = controller;
      try {
        let data;
        for (let attempt = 0; attempt < 2; attempt++) {
          try { data = await request('/api/run?thread_id=' + encodeURIComponent(threadId), undefined, controller.signal); break; }
          catch (error) { if (controller.signal.aborted || error.status === 401 || error.status === 403 || attempt === 1) throw error; }
        }
        if (!current(ticket) || version !== threadRevision || controller.signal.aborted || context.thread()?.id !== threadId) return false;
        for (const run of [...(Array.isArray(data.runs) ? data.runs : [])].reverse()) if (run?.thread_id === threadId) rememberRun(run, true, true);
        restoreThread(threadId); renderChat(); onChange(); schedule(); return true;
      } catch (error) {
        if (current(ticket) && version === threadRevision && !controller.signal.aborted && context.thread()?.id === threadId) context.notice('Saved Chat runs could not be loaded. ' + error.message, true);
        return false;
      } finally { if (version === threadRevision) threadController = null; }
    }
    function renderChat() {
      const run = currentThreadRuns(context.thread()?.id)[0];
      const target = $('run'), fingerprint = JSON.stringify([context.thread()?.id, run?.id, run?.tier, run?.status, run?.cancel_requested, run?.model, run?.cost_usd, run?.cost_basis, run?.reason, mutation]);
      if (fingerprint === chatRowFingerprint && (run ? target.childElementCount : !target.childElementCount)) return;
      chatRowFingerprint = fingerprint; target.replaceChildren(); target.hidden = !run; if (run) target.append(runRow(run, true));
    }
    function reset() {
      generation++; revision++; threadRevision++; readController?.abort(); threadController?.abort(); readController = threadController = null; historyThread = null; stopPolling(); loaded = refreshing = mutation = paused = false;
      selectedJob = ''; activeChat = null; errorMessage = ''; mode = 'chat'; renderFingerprint = chatRowFingerprint = ''; rollbackTokens.clear(); sentChats.clear(); rejectionDrafts.clear(); chatFingerprints.clear(); threadRuns.clear(); snapshot = { jobs: [], runs: [], approvals: [], queue: null }; render();
    }
    const foreground = () => { suspended = false; if (live() && loaded && !paused) void refresh(false); };
    window.addEventListener('pagehide', () => { suspended = true; stopPolling(); readController?.abort(); threadController?.abort(); });
    window.addEventListener('pageshow', foreground);
    window.addEventListener('online', foreground);
    window.addEventListener('pure-studio-foreground', foreground);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { stopPolling(); readController?.abort(); } else foreground(); });
    return { ready, chatPending, refresh, sendChat, reset, setMode, sync, restoreThread, loadThread, renderChat,
      snapshot: () => snapshot, error: () => errorMessage,
      canCancel: () => Boolean(activeChat?.id && ACTIVE.has(activeChat.status) && !activeChat.cancel_requested && !mutation),
      cancel: () => activeChat?.id ? mutate('/api/run?cancel=1', { id: activeChat.id }, activeChat.id) : false,
      showJobs: () => { context.onMode?.('work'); setMode('work'); $('job-select')?.focus(); } };
  };
})();
