(() => {
  'use strict';
  const modules = window.PureStudioModules = window.PureStudioModules || {};
  const terminal = status => ['completed', 'failed', 'cancelled', 'stopped'].includes(status);
  const activities = new Set(['read_files', 'edit_file', 'run_commands', 'inspect_page', 'browser_action', 'search', 'connections', 'tools', 'create_file', 'generate_image', 'inspect_image', 'analyze', 'read_records', 'update_records', 'schedule', 'memory', 'computer', 'tool']);
  const apps = new Set(['github', 'vercel', 'supabase', 'gmail', 'stripe', 'tavily', 'chrome', 'chromium', 'venice', 'openai']);
  const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
  modules.runs = ctx => {
    let current = null, generation = 0, controller = null, timer = null, pending = false, hydrating = false;
    const snapshot = () => current;
    const active = () => Boolean(pending || (current && !terminal(current.status)));
    const live = ticket => ticket === generation && ctx.allowed();
    function detach(clear = true) {
      generation++; if (controller) controller.abort(); controller = null; if (timer) clearTimeout(timer); timer = null; pending = false; hydrating = false;
      if (clear) current = null;
    }
    function notify() { ctx.onChange?.(current, pending); }
    function routeReason(reason) { return current?.routing?.mode === 'auto_free' && reason === 'Selected by you.' ? 'Selected automatically from verified free models for the task.' : reason; }
    function accept(run, replaceText = false) {
      if (!run || !uuid.test(run.id || run.run_id || '')) return;
      const text = replaceText && typeof run.output_text === 'string' ? run.output_text : current?.text || '';
      current = { ...(current || { seq: 0, steps: [], artifacts: [] }), ...run, text, id: run.id || run.run_id };
      if (current.route) current.route.reason = routeReason(current.route.reason);
      const seq = run.last_seq ?? run.last_event_seq; if (Number.isSafeInteger(seq)) current.advertised_seq = seq;
    }
    function waitingMessage(data) {
      const value = data.retry_at, time = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value) ? Date.parse(value) : NaN;
      current.retry_at = Number.isFinite(time) ? new Date(time).toISOString() : null;
      const reasons = { approval_required: 'Review the request below to continue.', awaiting_tool: 'Waiting for the connected tool to finish this step.', execution_window: 'Your saved progress is queued to continue.', SLICE_LIMIT: 'Your saved progress is queued to continue.', trying_another_free_model: 'Trying another compatible free model.', model_limit: 'This task reached its model-call limit. Review the saved progress before starting another task.' };
      const message = data.message || reasons[data.reason] || 'Your task is saved and waiting for the next step.';
      if (!current.retry_at) return message;
      const local = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(time));
      return message + ' Retry after ' + local + '.';
    }
    function event(value, ticket) {
      if (!live(ticket) || !value || !uuid.test(value.run_id || '') || !Number.isSafeInteger(value.seq) || value.seq < 1) return;
      if (current?.id && value.run_id !== current.id) throw new Error('The work update did not match this run.');
      if (!current) current = { id: value.run_id, status: 'running', seq: 0, text: '', steps: [], artifacts: [] };
      if (value.seq <= current.seq) return;
      current.id = value.run_id; current.seq = value.seq;
      const data = value.payload || {}, type = value.type;
      if (type === 'run_started') { accept(data.run); current.status = 'running'; current.thread_id = data.thread_id || current.thread_id; }
      else if (type === 'route_selected') { current.status = 'running'; current.reason = ''; current.retry_at = null; current.text = ''; current.route = { model: data.model_id || data.model, reason: routeReason(data.reason || ''), cost_kind: data.cost_kind || '' }; if (!hydrating) ctx.onText?.('', current); }
      else if (type === 'text_delta' && typeof data.text === 'string') {
        if (current.text.length + data.text.length > 262144) throw new Error('This run reached the display limit. Reload the saved response.');
        current.text += data.text; if (!hydrating) ctx.onText?.(current.text, current);
      } else if (type === 'tool_started' || type === 'tool_result') {
        const id = String(data.step_id || data.name || value.seq), index = current.steps.findIndex(step => step.id === id);
        const previous = index >= 0 ? current.steps[index] : {};
        const step = { ...previous, id, name: data.name || previous.name || 'Tool', activity: activities.has(data.activity) ? data.activity : activities.has(previous.activity) ? previous.activity : 'tool', summary: typeof data.summary === 'string' ? data.summary : previous.summary || '', status: type === 'tool_started' ? 'running' : data.error ? 'failed' : 'completed', content: typeof data.content === 'string' ? data.content : previous.content || '', truncated: data.truncated === true };
        if (apps.has(data.app)) step.app = data.app;
        else if (data.app !== undefined && !apps.has(data.app)) delete step.app;
        if (index < 0) current.steps.push(step); else current.steps[index] = step;
      } else if (type === 'artifact') {
        const artifact = data.artifact || data;
        if (artifact.id && !current.artifacts.some(item => item.id === artifact.id)) current.artifacts.push(artifact);
        ctx.onArtifact?.(artifact);
      } else if (type === 'waiting') { current.status = 'waiting'; current.wait_reason = data.reason; current.reason = waitingMessage(data); current.retryable = data.retryable === true; current.approval = data.approval || null; }
      else if (type === 'tool_approval' && data.kind === 'mcp_input' && current.approval?.kind === 'mcp_input' && current.approval.nonce === data.nonce) { current.approval = null; }
      else if (['run_completed', 'run_failed', 'run_cancelled'].includes(type)) {
        accept(data.run, true); if (typeof data.output_text === 'string') current.text = data.output_text; current.status = type === 'run_completed' ? 'completed' : type === 'run_failed' ? 'failed' : 'cancelled';
        current.reason = ''; current.retry_at = null; current.error = data.message || data.code || ''; if (!hydrating) ctx.onFinished?.(current, data.thread || null);
      }
      if (type !== 'text_delta') current.activity_revision = (current.activity_revision || 0) + 1;
      notify();
    }
    async function stream(response, ticket) {
      if (!response.body?.getReader) throw new Error('Live updates are unavailable in this browser.');
      const reader = response.body.getReader(), decoder = new TextDecoder(); let buffer = '', finished = false;
      try {
        while (live(ticket)) {
          const next = await reader.read(); buffer += decoder.decode(next.value || new Uint8Array(), { stream: !next.done });
          if (buffer.length > 1048576) throw new Error('The work update exceeded its size limit.');
          let boundary;
          while ((boundary = /\r?\n\r?\n/.exec(buffer))) {
            const block = buffer.slice(0, boundary.index); buffer = buffer.slice(boundary.index + boundary[0].length);
            const lines = block.split(/\r?\n/), data = lines.filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
            if (!data) continue;
            const parsed = JSON.parse(data);
            if (!parsed.type) parsed.type = lines.find(line => line.startsWith('event:'))?.slice(6).trim();
            event(parsed, ticket);
          }
          if (next.done) { finished = true; break; }
        }
      } finally { if (!finished) { controller?.abort(); await reader.cancel().catch(() => {}); } reader.releaseLock(); }
    }
    async function updates(ticket) {
      if (!live(ticket) || !current?.id || (terminal(current.status) && current.seq >= (current.advertised_seq || 0))) return;
      try {
        const result = await ctx.api('run_events&id=' + encodeURIComponent(current.id) + '&after_seq=' + (current.seq || 0));
        if (!live(ticket)) return;
        const wasTerminal = terminal(current.status), beforeSeq = current.seq;
        for (const item of result.events || []) event(item, ticket);
        if (result.run) accept(result.run); notify();
        if (!wasTerminal && terminal(current.status) && !(result.events || []).some(item => item.seq > beforeSeq && ['run_completed', 'run_failed', 'run_cancelled'].includes(item.type))) ctx.onFinished?.(current, null);
      } catch (error) { if (live(ticket)) ctx.onNotice?.('Live updates paused. Your saved work can be reloaded.', true); }
      if (live(ticket) && current && (current.seq < (current.advertised_seq || 0) || (!terminal(current.status) && (current.status !== 'waiting' || current.cancel_requested)))) timer = setTimeout(() => { timer = null; void updates(ticket); }, 1800);
    }
    async function execute(action, body) {
      if (pending || !ctx.allowed()) return;
      if (action === 'run_start') { detach(); current = { id: null, thread_id: body.thread_id, request_id: body.request_id, status: 'starting', seq: 0, text: '', steps: [], artifacts: [] }; }
      const ticket = generation; pending = true; controller = new AbortController(); if (current) current.status = 'running'; notify();
      try {
        const response = await ctx.api(action, body, { stream: true, signal: controller.signal });
        if (!live(ticket)) return;
        if ((response.headers?.get('content-type') || '').includes('text/event-stream')) await stream(response, ticket);
        else { const result = await response.json(); if (live(ticket)) { for (const item of result.events || []) event(item, ticket); accept(result.run); } }
      } catch (error) {
        if (!live(ticket)) return;
        if (current?.id) ctx.onNotice?.('The live connection was interrupted. Checking saved work…');
        else { current = null; ctx.onError?.(error); }
      } finally {
        if (live(ticket)) {
          pending = false; controller = null; notify();
          if (current?.id && current.status === 'waiting' && ['awaiting_tool', 'execution_window', 'SLICE_LIMIT'].includes(current.wait_reason)) timer = setTimeout(() => { timer = null; if (live(ticket)) void execute('run_continue', { run_id: current.id, request_id: crypto.randomUUID(), after_seq: current.seq || 0 }); }, 2000);
          else if (current?.id && !terminal(current.status) && current.status !== 'waiting') void updates(ticket);
        }
      }
    }
    async function load(id) {
      detach(); if (!uuid.test(id || '') || !ctx.allowed()) return;
      const ticket = generation, wasActive = ctx.thread?.()?.active_run_id === id; pending = true; notify();
      try {
        const result = await ctx.api('run&id=' + encodeURIComponent(id)); if (!live(ticket)) return;
        hydrating = true;
        try {
          for (const item of result.events || []) event(item, ticket); accept(result.run);
          for (let page = 0; live(ticket) && current && current.seq < (current.advertised_seq || 0) && page < 200; page++) {
            const before = current.seq, next = await ctx.api('run_events&id=' + encodeURIComponent(id) + '&after_seq=' + before);
            if (!live(ticket)) return;
            for (const item of next.events || []) event(item, ticket); accept(next.run);
            if (current.seq <= before) throw new Error('Saved work is still being synchronized. Reload it in a moment.');
          }
          const savedSeq = result.run?.last_seq ?? result.run?.last_event_seq;
          if (current && current.seq === savedSeq && typeof result.run.output_text === 'string') current.text = result.run.output_text;
        } finally { if (live(ticket)) hydrating = false; }
        if (live(ticket) && current) { if (!terminal(current.status) && current.text) ctx.onText?.(current.text, current); else if (wasActive && terminal(current.status)) ctx.onFinished?.(current, null, { replay: true }); }
        notify();
      } catch (error) { if (live(ticket)) ctx.onError?.(error); }
      finally { if (live(ticket)) { pending = false; notify(); if (current && (!terminal(current.status) || current.seq < (current.advertised_seq || 0))) void updates(ticket); } }
    }
    async function cancel() {
      if (!current?.id || terminal(current.status) || !ctx.allowed()) return;
      const ticket = generation; current.cancelling = true; notify();
      try {
        const result = await ctx.api('run_cancel', { run_id: current.id, request_id: crypto.randomUUID() });
        if (!live(ticket)) return;
        for (const item of result.events || []) event(item, ticket); if (result.run) accept(result.run);
        if (terminal(current.status)) { controller?.abort(); ctx.onFinished?.(current, result.thread || null); }
        else if (!pending && ['queued', 'waiting'].includes(current.status)) { if (timer) clearTimeout(timer); timer = null; await execute('run_continue', { run_id: current.id, request_id: crypto.randomUUID(), after_seq: current.seq || 0 }); }
        else await updates(ticket);
      } catch (error) { if (live(ticket)) ctx.onError?.(error); }
      finally { if (live(ticket) && current) { current.cancelling = false; notify(); } }
    }
    async function approve(decision) {
      if (!current?.approval?.step_key || current.approval.kind === 'mcp_input' || current.approving || !['approve', 'deny'].includes(decision)) return;
      const ticket = generation; current.approving = true; notify();
      try { const result = await ctx.api('run_approve', { run_id: current.id, request_id: crypto.randomUUID(), step_key: current.approval.step_key, decision }); if (!live(ticket)) return; current.approval = null; accept(result.run); await execute('run_continue', { run_id: current.id, request_id: crypto.randomUUID(), after_seq: current.seq || 0 }); }
      catch (error) { if (live(ticket)) ctx.onError?.(error); }
      finally { if (live(ticket) && current) { current.approving = false; notify(); } }
    }
    async function respondElicitation(inputResponses, nonce) {
      const approval = current?.approval;
      if (!ctx.allowed() || current?.status !== 'waiting' || approval?.kind !== 'mcp_input' || approval.nonce !== nonce || current.approving || current.cancelling || current.cancel_requested) return;
      const ids = (approval.forms || []).map(form => form.id);
      if (!inputResponses || !ids.length || Object.keys(inputResponses).length !== ids.length || ids.some(id => !Object.hasOwn(inputResponses, id) || !['accept', 'decline', 'cancel'].includes(inputResponses[id]?.action))) return;
      const ticket = generation; current.approving = true; notify();
      try {
        const result = await ctx.api('run_approve', { run_id: current.id, request_id: crypto.randomUUID(), step_key: approval.step_key, nonce, input_responses: inputResponses });
        if (!live(ticket)) return;
        current.approval = null; accept(result.run);
        if (!terminal(current.status) && !current.cancelling && !current.cancel_requested) await execute('run_continue', { run_id: current.id, request_id: crypto.randomUUID(), after_seq: current.seq || 0 });
      } catch (error) {
        if (!live(ticket)) return;
        // A saved answer and its acknowledgement event commit together. Read
        // them back after a lost HTTP response; never resend answers blindly.
        let reconciled = false, finishedEvent = false;
        try {
          for (let page = 0; page < 10 && live(ticket); page++) {
            const before = current.seq || 0, result = await ctx.api('run_events&id=' + encodeURIComponent(current.id) + '&after_seq=' + before);
            if (!live(ticket)) return;
            for (const item of result.events || []) { event(item, ticket); if (['run_completed', 'run_failed', 'run_cancelled'].includes(item.type)) finishedEvent = true; }
            if (result.run) accept(result.run);
            if (current.seq <= before || current.seq >= (current.advertised_seq || 0)) break;
          }
          reconciled = current.approval?.nonce !== nonce || terminal(current.status);
          if (reconciled) {
            notify();
            if (terminal(current.status)) { if (!finishedEvent) ctx.onFinished?.(current, null); }
            else if (!current.approval && !current.cancelling && !current.cancel_requested && ['waiting', 'queued'].includes(current.status)) await execute('run_continue', { run_id: current.id, request_id: crypto.randomUUID(), after_seq: current.seq || 0 });
            else if (!current.approval) void updates(ticket);
          }
        } catch {}
        if (live(ticket) && !reconciled) ctx.onNotice?.(error.message || 'Your response could not be saved. Try again.', true);
      }
      finally { if (live(ticket) && current) { current.approving = false; notify(); } }
    }
    return { snapshot, active, detach, reset: detach, load, cancel, approve, respondElicitation, start: body => execute('run_start', body), resume: () => current?.id && execute('run_continue', { run_id: current.id, request_id: crypto.randomUUID(), after_seq: current.seq || 0 }) };
  };
})();
