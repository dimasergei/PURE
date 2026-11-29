(() => {
  'use strict';
  const modules = window.PureStudioModules = window.PureStudioModules || {};
  modules.workspace = ctx => {
    const { node, button, api } = ctx;
    let projects = [], projectsLoaded = false, connections = [], enabled = new Set(), sequence = 0, currentTab = 'projects', settings = { value: {}, version: 0 }, chosen = false, saving = Promise.resolve(), preferenceError = null, preferenceRevision = 0, loadSequence = 0;
    const project = () => projects.find(item => item.id === (ctx.projectId() || ctx.thread().project_id) && !item.archived) || null;
    const canRun = () => !projectsLoaded || !ctx.thread().project_id || Boolean(project());
    function reset() { sequence++; loadSequence++; preferenceRevision++; projects = []; projectsLoaded = false; connections = []; enabled.clear(); settings = { value: {}, version: 0 }; chosen = false; saving = Promise.resolve(); preferenceError = null; ctx.projectSelect.replaceChildren(node('option', null, 'All conversations')); ctx.projectField.hidden = true; }
    function options() {
      const selected = ctx.projectId(); ctx.projectSelect.replaceChildren();
      const all = node('option', null, 'All conversations'); all.value = ''; ctx.projectSelect.append(all);
      for (const item of projects.filter(item => !item.archived)) { const option = node('option', null, item.name); option.value = item.id; ctx.projectSelect.append(option); }
      ctx.projectSelect.value = selected || ''; ctx.projectField.hidden = false; ctx.controls(); if (!canRun()) ctx.notice('This project is archived. Start a new chat or choose another project to continue.');
    }
    async function load({ throwOnError = false } = {}) {
      const epoch = ctx.epoch(), ticket = ++loadSequence, revision = preferenceRevision;
      const current = () => ctx.alive(epoch) && ticket === loadSequence && revision === preferenceRevision;
      try { const [result, preferences, linked] = await Promise.all([api('projects'), api('settings'), api('connections')]); if (!current()) return false; projects = result.projects || []; projectsLoaded = true; settings = preferences.settings || { value: {}, version: 0 }; connections = linked.connections || []; enabled = new Set(Array.isArray(settings.value?.enabled_connection_ids) ? settings.value.enabled_connection_ids : []); preferenceError = null; if (!chosen && projects.some(item => item.id === settings.value?.default_project_id)) ctx.onProject(settings.value.default_project_id); options(); return true; }
      catch (error) { if (current()) { ctx.notice('Workspace settings could not be loaded. ' + error.message, true); if (throwOnError) throw error; } return false; }
    }
    function preferences(changes) {
      const epoch = ctx.epoch();
      preferenceRevision++;
      saving = saving.catch(() => {}).then(async () => { if (!ctx.alive(epoch)) return; const result = await api('settings_save', { version: settings.version, value: { ...(settings.value || {}), ...changes } }); if (ctx.alive(epoch)) { settings = result.settings; preferenceError = null; } }).catch(error => { if (ctx.alive(epoch)) { preferenceError = error; ctx.notice('Workspace preferences could not be saved. ' + error.message, true); } });
    }
    const enabledConnections = () => [...enabled].filter(id => connections.some(item => item.id === id && item.state === 'connected' && item.cost_kind === 'free'));
    async function prepareRun() {
      const epoch = ctx.epoch();
      let pendingSave;
      do { pendingSave = saving; await pendingSave; if (!ctx.alive(epoch)) return null; } while (pendingSave !== saving);
      const failedSave = preferenceError;
      if (!await load({ throwOnError: true })) throw new Error('Workspace settings changed while this task was preparing. Try sending again.');
      if (failedSave) throw new Error('Workspace preferences could not be saved. Review your enabled connections and try again.');
      if (!canRun()) throw new Error('This project is archived. Start a new chat or choose another project to continue.');
      return { enabled_connection_ids: enabledConnections(), project: project() };
    }
    function useProject(id, persist = true) { chosen = true; ctx.onProject(id); options(); if (persist) preferences({ default_project_id: id || null }); }
    ctx.projectSelect.onchange = () => useProject(ctx.projectSelect.value || null);
    function field(form, label, name, value = '', kind = 'input') {
      const wrapper = node('label', 'st-field', label), input = node(kind); input.name = name; input.value = value; if (kind === 'textarea') input.rows = 5;
      wrapper.append(input); form.append(wrapper); return input;
    }
    function select(form, label, name, values, value) {
      const input = field(form, label, name, '', 'select');
      for (const [id, text] of values) { const option = node('option', null, text); option.value = id; input.append(option); } input.value = value; return input;
    }
    function toggle(form, label, value) { const wrapper = node('label', 'st-toggle-row'), input = node('input'); input.type = 'checkbox'; input.checked = value; wrapper.append(input, node('span', null, label)); form.append(wrapper); return input; }
    function resource(name, description) { const row = node('div', 'st-resource-row'), copy = node('div', 'st-resource-copy'), actions = node('div', 'st-resource-actions'); copy.append(node('strong', null, name), node('p', null, description)); row.append(copy, actions); return { row, copy, actions }; }
    function external(text, href) { const link = node('a', 'st-button', text), url = new URL(href, location.origin); if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return node('span', null, 'Setup link unavailable'); link.href = url.href; link.target = '_blank'; link.rel = 'noopener noreferrer'; return link; }
    function open(tab = currentTab, trigger) {
      currentTab = tab; const content = ctx.openDialog('Workspace', trigger), ticket = ++sequence, epoch = ctx.epoch();
      const alive = () => ticket === sequence && ctx.alive(epoch), tabs = node('div', 'st-workspace-tabs'), body = node('section');
      for (const [id, label] of [['projects', 'Projects'], ['memory', 'Memory'], ['tasks', 'Tasks'], ['connections', 'Connections'], ['computer', 'Computer']]) { const item = button(label, '', () => open(id, trigger)); item.setAttribute('aria-pressed', String(id === tab)); tabs.append(item); }
      const message = node('p', 'st-notice'); message.hidden = true; message.setAttribute('role', 'status'); content.append(tabs, message, body);
      const say = (text, error = false) => { if (!alive()) return; message.textContent = text; message.hidden = !text; message.classList.toggle('is-error', error); };
      async function request(action, payload) { const result = await api(action, payload); if (!alive()) return null; return result; }
      async function perform(action, payload, success) { say('Saving…'); try { const result = await request(action, payload); if (!result) return; say(success || 'Saved.'); return result; } catch (error) { say(error.message, true); return null; } }
      function confirm(label, action, verb = 'Delete') { const box = node('div', 'st-notice'), actions = node('div', 'st-dialog-actions'); box.append(node('p', null, label)); actions.append(button('Keep', 'st-button', () => box.remove()), button(verb, 'st-button st-danger', async () => { if (await action()) { box.remove(); open(tab, trigger); } })); box.append(actions); body.prepend(box); }
      ctx.setDialogCleanup(() => { sequence++; for (const input of content.querySelectorAll('input[type=password]')) input.value = ''; });
      if (tab === 'projects') {
        body.append(node('p', 'st-dialog-description', 'Keep conversations, instructions, and files together. Select a project before starting work.'));
        const list = node('div', 'st-resource-list'); body.append(list);
        function edit(item = null) {
          const form = node('form', 'st-form'); body.replaceChildren(node('h3', null, item ? 'Edit project' : 'New project'), form);
          const name = field(form, 'Project name', 'name', item?.name || ''); name.maxLength = 120; name.required = true;
          const instructions = field(form, 'Project instructions', 'instructions', item?.instructions || '', 'textarea'); instructions.maxLength = 12000;
          const save = button('Save project', 'st-button st-primary'); save.type = 'submit'; form.append(save);
          form.onsubmit = async event => { event.preventDefault(); if (!form.reportValidity()) return; save.disabled = true; const result = await perform('project_save', { id: item?.id || null, version: item?.version || null, name: name.value.trim(), instructions: instructions.value, archived: item?.archived || false }); if (!alive()) return; save.disabled = false; if (result) { await load(); if (!alive()) return; if (result.project?.id) useProject(result.project.id); open('projects', trigger); } };
        }
        body.append(button('New project', 'st-button st-primary', () => edit()), button('Files', 'st-button', () => ctx.openFiles(trigger)));
        void request('projects').then(result => { if (!result) return; projects = result.projects || []; projectsLoaded = true; options(); if (!projects.length) list.append(node('p', 'st-muted', 'No projects yet. Create one to organize your work.')); for (const item of projects) { const row = resource(item.name, item.instructions || 'No project instructions.'); row.actions.append(button('Use', 'st-button', () => { useProject(item.id); ctx.closeDialog(); }), button('Edit', 'st-text-button', () => edit(item)), button('Archive', 'st-text-button', () => confirm('Archive “' + item.name + '”? Its conversations and files stay saved.', async () => { const result = await perform('project_delete', { id: item.id, version: item.version }, 'Project archived.'); if (result && ctx.projectId() === item.id) useProject(null); return result; }, 'Archive'))); list.append(row.row); } }).catch(error => say(error.message, true));
      } else if (tab === 'memory') {
        body.append(node('p', 'st-dialog-description', 'Save reusable facts and instructions. Notes belong to the whole workspace or the selected project, and can be edited or deleted.'));
        const list = node('div', 'st-resource-list'); body.append(list);
        function edit(item = null) {
          const form = node('form', 'st-form'); body.replaceChildren(node('h3', null, item ? 'Edit memory' : 'New memory'), form);
          const title = field(form, 'Title', 'title', item?.title || ''); title.maxLength = 120; title.required = true;
          const scope = select(form, 'Scope', 'project_id', [['', 'Workspace'], ...projects.map(value => [value.id, value.name])], item?.project_id || ctx.projectId() || '');
          const text = field(form, 'Memory', 'content', item?.content || '', 'textarea'); text.maxLength = 4000; text.required = true;
          const save = button('Save memory', 'st-button st-primary'); save.type = 'submit'; form.append(save);
          form.onsubmit = async event => { event.preventDefault(); if (!form.reportValidity()) return; save.disabled = true; const result = await perform('memory_save', { id: item?.id || null, version: item?.version || null, project_id: scope.value || null, title: title.value.trim(), content: text.value }); if (alive()) { save.disabled = false; if (result) open('memory', trigger); } };
        }
        body.append(button('New memory', 'st-button st-primary', () => edit()));
        void request('memories' + (ctx.projectId() ? '&project_id=' + encodeURIComponent(ctx.projectId()) : '')).then(result => { if (!result) return; const entries = result.memories || []; if (!entries.length) list.append(node('p', 'st-muted', 'No saved memory in this scope.')); for (const item of entries) { const row = resource(item.title, item.content); row.actions.append(button('Edit', 'st-text-button', () => edit(item)), button('Delete', 'st-text-button', () => confirm('Delete this saved memory?', () => perform('memory_delete', { id: item.id, version: item.version }, 'Memory deleted.')))); list.append(row.row); } }).catch(error => say(error.message, true));
      } else if (tab === 'tasks') {
        body.append(node('p', 'st-dialog-description', 'Schedule free-only Work tasks once or at a fixed interval. Execution requires a verified zero-price Venice model; scheduled tasks cannot use your credit balance. Each run saves its conversation, progress, and files.'));
        const readiness = node('p', 'st-notice', 'Checking background execution…'), list = node('div', 'st-resource-list'); body.append(readiness, list);
        function localTime(value) { const date = new Date(value || Date.now() + 3600000); return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16); }
        function edit(item = null) {
          const form = node('form', 'st-form'); body.replaceChildren(node('h3', null, item ? 'Edit task' : 'New task'), readiness, form);
          const name = field(form, 'Task name', 'name', item?.name || ''); name.maxLength = 120; name.required = true;
          const prompt = field(form, 'Task instructions', 'prompt', item?.prompt || '', 'textarea'); prompt.maxLength = 12000; prompt.required = true;
          const next = field(form, 'Next run · local time', 'next_run_at', localTime(item?.next_run_at)); next.type = 'datetime-local'; next.required = true; next.min = localTime(Date.now() + 60000); next.max = localTime(Date.now() + 2 * 365 * 86400000);
          form.append(node('p', 'st-form-help', 'Time zone: ' + (Intl.DateTimeFormat().resolvedOptions().timeZone || 'your browser’s local time') + '. Repeating tasks use elapsed hours, so the local time may shift when daylight saving time changes.'));
          const repeat = select(form, 'Repeat', 'repeat', [['once', 'One time'], ['interval', 'Repeat every X hours']], item?.interval_minutes ? 'interval' : 'once');
          const hours = field(form, 'Every how many hours?', 'interval_hours', String(item?.interval_minutes ? item.interval_minutes / 60 : 24)); hours.type = 'number'; hours.min = '.25'; hours.max = '168'; hours.step = '.25'; hours.required = true;
          const repeatChanged = () => { hours.parentElement.hidden = repeat.value !== 'interval'; hours.disabled = repeat.value !== 'interval'; }; repeat.onchange = repeatChanged; repeatChanged();
          const scope = select(form, 'Project', 'project_id', [['', 'Workspace'], ...projects.filter(value => !value.archived).map(value => [value.id, value.name])], item ? item.project_id || '' : ctx.projectId() || '');
          const selected = new Set(item?.enabled_connection_ids || [...enabled]);
          const connectionFields = node('fieldset', 'st-task-connections'); connectionFields.append(node('legend', null, 'Connections'));
          const available = connections.filter(value => value.state === 'connected' && value.cost_kind === 'free');
          if (!available.length) connectionFields.append(node('p', 'st-form-help', 'No free connections are enabled. Built-in free tools remain available.'));
          for (const item of available) { const use = toggle(connectionFields, item.name, selected.has(item.id)); use.onchange = () => { if (use.checked) selected.add(item.id); else selected.delete(item.id); }; }
          form.append(connectionFields, node('p', 'st-form-help', 'Scheduled tasks always use Auto Free and pause if Venice has no verified zero-price model. Connections with paid or unknown charges are excluded. Actions that need approval pause for your review.'));
          const enabledTask = toggle(form, 'Enable this task', item ? item.enabled === true : true), save = button('Save task', 'st-button st-primary'); save.type = 'submit'; form.append(save);
          const requestId = crypto.randomUUID();
          form.onsubmit = async event => {
            event.preventDefault(); if (!form.reportValidity()) return;
            const when = new Date(next.value), interval = repeat.value === 'interval' ? Number(hours.value) * 60 : null;
            if (!Number.isFinite(when.valueOf()) || when.valueOf() <= Date.now()) { say('Choose a future run time.', true); return; }
            if (interval !== null && (!Number.isInteger(interval) || interval < 15 || interval > 10080)) { say('Choose an interval from 15 minutes to 168 hours.', true); return; }
            save.disabled = true;
            const result = await perform('schedule_save', { id: item?.id || null, version: item?.version || null, request_id: requestId, name: name.value.trim(), prompt: prompt.value.trim(), next_run_at: when.toISOString(), interval_minutes: interval, enabled: enabledTask.checked, project_id: scope.value || null, enabled_connection_ids: available.filter(value => selected.has(value.id)).map(value => value.id) });
            if (alive()) { save.disabled = false; if (result) open('tasks', trigger); }
          };
        }
        body.append(button('New task', 'st-button st-primary', () => edit()), button('Refresh tasks', 'st-text-button', () => open('tasks', trigger)));
        void request('schedules').then(result => {
          if (!result) return;
          readiness.textContent = result.background_ready ? 'Background execution is ready. Enabled tasks can run while Studio is closed.' : 'Background execution needs setup. You can save tasks now; they can run after the server worker connects.';
          const entries = result.schedules || [];
          if (!entries.length) list.append(node('p', 'st-muted', 'No scheduled tasks yet.'));
          for (const item of entries) {
            const when = item.next_run_at ? new Date(item.next_run_at).toLocaleString() : 'No next run', repeat = item.interval_minutes ? 'Every ' + item.interval_minutes / 60 + ' hours' : 'One time';
            const row = resource(item.name, (item.enabled ? 'Enabled' : 'Paused') + ' · ' + repeat + ' · ' + when); row.copy.append(node('p', null, item.prompt));
            if (item.last_error) row.copy.append(node('p', 'st-task-error', item.last_error));
            if (item.last_run_id) row.actions.append(button('Open latest run', 'st-button', async () => { try { await ctx.openRun(item.last_run_id); } catch (error) { say(error.message, true); } }));
            row.actions.append(button('Edit', 'st-text-button', () => edit(item)), button('Delete', 'st-text-button', () => confirm('Delete the scheduled task “' + item.name + '”?', () => perform('schedule_delete', { id: item.id, version: item.version }, 'Task deleted.')))); list.append(row.row);
          }
        }).catch(error => { if (alive()) { readiness.textContent = 'Background execution status is unavailable.'; say(error.message, true); } });
      } else if (tab === 'connections') {
        body.append(node('p', 'st-dialog-description', 'Connect a public HTTPS MCP server, then choose which connections Work can use. Account authorization belongs to this Studio workspace.'));
        const list = node('div', 'st-resource-list'); body.append(list);
        function edit(item = null) {
          const form = node('form', 'st-form'); body.replaceChildren(node('h3', null, item?.id ? 'Edit connection' : 'Connect an MCP server'), form);
          const name = field(form, 'Name', 'name', item?.name || ''); name.required = true; name.maxLength = 100;
          const endpoint = field(form, 'HTTPS MCP endpoint', 'endpoint', item?.endpoint || ''); endpoint.type = 'url'; endpoint.required = true; endpoint.placeholder = 'https://service.example/mcp';
          const auth = select(form, 'Authentication', 'auth_type', [['oauth', 'Sign in with OAuth'], ['bearer', 'Bearer token'], ['none', 'No authentication']], item?.auth_type || 'oauth');
          const secret = field(form, 'Bearer token', 'bearer_token', ''); secret.type = 'password'; secret.maxLength = 16000; secret.autocomplete = 'new-password'; secret.placeholder = item?.id ? 'Leave blank to keep the existing token' : 'Stored securely on the server'; const showSecret = () => { secret.parentElement.hidden = auth.value !== 'bearer'; }; auth.onchange = showSecret; showSecret();
          const cost = select(form, 'Service charges', 'cost_kind', [['unknown', 'Unknown — excluded from free runs'], ['free', 'This server’s tools are free'], ['paid', 'This server may charge']], item?.cost_kind || 'unknown');
          const writes = toggle(form, 'Allow this connection to change external data', item?.allow_writes === true);
          const save = button('Save and test connection', 'st-button st-primary'); save.type = 'submit'; form.append(save);
          form.onsubmit = async event => { event.preventDefault(); if (!form.reportValidity()) return; const payload = { id: item?.id || null, version: item?.version || null, name: name.value.trim(), endpoint: endpoint.value.trim(), auth_type: auth.value, allow_writes: writes.checked, cost_kind: cost.value }; if (secret.value && auth.value === 'bearer') payload.bearer_token = secret.value; secret.value = ''; save.disabled = true; const result = await perform('connection_save', payload); if (alive()) { save.disabled = false; if (result) open('connections', trigger); } };
        }
        const presets = node('div', 'st-resource-actions'); presets.append(button('GitHub', 'st-button', () => edit({ name: 'GitHub', endpoint: 'https://api.githubcopilot.com/mcp/', auth_type: 'bearer', cost_kind: 'unknown' })), button('Vercel', 'st-button', () => edit({ name: 'Vercel', endpoint: 'https://mcp.vercel.com/', auth_type: 'oauth', cost_kind: 'unknown' })), button('Add MCP connection', 'st-button st-primary', () => edit())); body.append(presets);
        void request('connections').then(result => { if (!result) return; connections = result.connections || []; if (!connections.length) list.append(node('p', 'st-muted', 'No connected accounts. Add an MCP endpoint to begin its real authorization flow.')); for (const item of connections) { const row = resource(item.name, item.error || item.endpoint), state = node('span', 'st-state-tag', item.state === 'connected' ? 'Connected · ' + item.tool_count + ' tools' : item.state === 'needs_authorization' ? 'Needs authorization' : 'Connection error'); row.copy.append(state); if (item.state === 'connected') { if (item.cost_kind !== 'free') row.copy.append(node('p', null, 'Tool execution is paused: paid or unknown service fees need a verified cost policy.')); const use = toggle(row.copy, 'Enable for Work', item.cost_kind === 'free' && enabled.has(item.id)); use.disabled = item.cost_kind !== 'free'; use.onchange = () => { if (use.checked) enabled.add(item.id); else enabled.delete(item.id); preferences({ enabled_connection_ids: [...enabled] }); }; } if (item.state === 'needs_authorization' && item.auth_type === 'oauth') row.actions.append(button('Authorize', 'st-button', async () => { const result = await perform('connection_authorize', { id: item.id, version: item.version }, 'Continue authorization in the connected service.'); if (result?.authorization_url) { const link = external('Continue authorization', result.authorization_url); row.actions.append(link); } })); row.actions.append(button('Test', 'st-text-button', async () => { if (await perform('connection_test', { id: item.id }, 'Connection checked.')) open('connections', trigger); }), button('Edit', 'st-text-button', () => edit(item)), button('Delete', 'st-text-button', () => confirm('Disconnect “' + item.name + '”?', () => perform('connection_delete', { id: item.id, version: item.version }, 'Disconnected.')))); list.append(row.row); } }).catch(error => say(error.message, true));
      } else {
        body.append(node('p', 'st-dialog-description', 'Install the companion on your computer and explicitly choose a working folder. Devices appear online only after the installed companion connects. Shell and browser access are optional permissions.'));
        const setup = node('div', 'st-resource-actions'), list = node('div', 'st-resource-list'); body.append(setup, list);
        const form = node('form', 'st-form'), name = field(form, 'Computer name', 'name', 'My computer'); name.required = true; name.maxLength = 100;
        const shell = toggle(form, 'Allow shell commands as your computer’s signed-in user', false), browser = toggle(form, 'Allow a separate local browser profile', false);
        const pair = button('Create pairing code', 'st-button st-primary'); pair.type = 'submit'; form.append(pair); body.append(form);
        form.onsubmit = async event => { event.preventDefault(); if (!form.reportValidity()) return; pair.disabled = true; const result = await perform('device_pair_start', { name: name.value.trim(), allow_files: true, allow_shell: shell.checked, allow_browser: browser.checked }, 'Pairing code created. Run the command on your own computer.'); if (!alive()) return; pair.disabled = false; if (!result) return; const instruction = node('div', 'st-notice'); instruction.append(node('strong', null, 'Pairing code: ' + result.pairing_code), node('p', null, 'One use · Expires ' + new Date(result.expires_at).toLocaleTimeString()), node('pre', 'st-setup-code', result.command)); instruction.append(button('Copy command', 'st-button', async () => { try { await navigator.clipboard.writeText(result.command); say('Command copied.'); } catch { say('Select and copy the command above.'); } })); form.replaceChildren(instruction); };
        body.append(button('Refresh devices', 'st-text-button', () => open('computer', trigger)));
        void request('devices').then(result => { if (!result) return; setup.append(external('Download companion', result.download_url), external('Setup instructions', result.setup_url)); const devices = result.devices || []; if (!devices.length) list.append(node('p', 'st-muted', 'No paired computer. Download and install the companion, then use a pairing code.')); for (const item of devices) { const row = resource(item.name, (item.platform || 'Computer') + ' · ' + item.state + ' · ' + (item.capabilities || []).join(', ')); if (item.roots?.length) row.copy.append(node('p', null, 'Folders: ' + item.roots.join(', '))); row.actions.append(button('Unpair', 'st-text-button', () => confirm('Unpair “' + item.name + '”?', () => perform('device_delete', { id: item.id, version: item.version }, 'Computer unpaired.')))); list.append(row.row); } }).catch(error => say(error.message, true));
      }
    }
    return { load, open, reset, project, canRun, useProject, enabledConnections, prepareRun };
  };
})();
