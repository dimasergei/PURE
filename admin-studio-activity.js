(() => {
  'use strict';
  const modules = window.PureStudioModules = window.PureStudioModules || {};
  const MAX_CONTENT = 65536;
  const apps = Object.freeze({ github: 'GitHub', vercel: 'Vercel', supabase: 'Supabase', gmail: 'Gmail', stripe: 'Stripe', tavily: 'Tavily', chrome: 'Google Chrome', chromium: 'Chromium', venice: 'Venice AI', openai: 'OpenAI' });
  // Purpose text is distinct from a claim that an action worked. Only the
  // small, known result schemas below produce outcome statements.
  const activities = Object.freeze({
    read_files: ['Reading the selected files.', 'This step reads selected files to provide context for the task.'],
    edit_file: ['Updating the selected file.', 'This step updates a selected file.'],
    run_commands: ['Running a command on the connected computer.', 'This step runs a command on the connected computer.'],
    inspect_page: ['Inspecting the current browser page.', 'This step inspects the current browser page.'],
    browser_action: ['Working in the connected browser.', 'This step interacts with the connected browser.'],
    search: ['Looking for information relevant to the task.', 'This step searches for information relevant to the task.'],
    connections: ['Reviewing the account connections enabled for this task.', 'This step reviews the saved settings of the connections enabled for this task.'],
    tools: ['Looking up the available account tools.', 'This step looks up the tools available through an enabled connection.'],
    create_file: ['Preparing a downloadable file.', 'This step creates a file for download.'],
    generate_image: ['Generating an image.', 'This step requests a generated image.'],
    inspect_image: ['Examining the selected image.', 'This step examines the selected image.'],
    analyze: ['Working through the requested analysis.', 'This step asks for analysis to support the task.'],
    read_records: ['Reading the selected account records.', 'This step reads selected account records.'],
    update_records: ['Updating the selected account records.', 'This step requests changes to selected account records.'],
    schedule: ['Working with the scheduled tasks.', 'This step reviews or updates scheduled tasks.'],
    memory: ['Working with the saved workspace context.', 'This step works with saved workspace context.'],
    computer: ['Working on the paired computer.', 'This step uses the paired computer.'],
    tool: ['Working on this part of the task.', 'This step uses an available tool to help with the task.']
  });
  const native = Object.freeze({ list_connections: 'connections', find_connection_tools: 'tools', workspace_files: 'read_files', search_files: 'read_files', read_file: 'read_files', project_reference: 'read_files', create_artifact: 'create_file', generate_image: 'generate_image', generate_image_paid: 'generate_image', inspect_image: 'inspect_image', delegate_analysis: 'analyze', list_scheduled_tasks: 'schedule', schedule_task: 'schedule', cancel_scheduled_task: 'schedule', remember: 'memory', list_computers: 'computer', computer_action: 'computer' });
  const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
  const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
  const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const count = value => Number.isSafeInteger(value) && value >= 0 && value <= 1000000000;
  const number = value => value <= 12 ? words[value] : String(value);
  const capital = value => value[0].toUpperCase() + value.slice(1);
  const noun = (value, singular, plural = singular + 's') => number(value) + ' ' + (value === 1 ? singular : plural);
  const file = value => object(value) && typeof value.id === 'string' && typeof value.name === 'string' && typeof value.mime === 'string';
  const failure = 'This action reported an error. Successful completion has not been confirmed.';
  const cancelled = 'This action was stopped. Its final outcome has not been confirmed.';
  const waiting = 'This action is paused while Studio waits to continue.';

  function size(text) {
    if (text.length > MAX_CONTENT) return MAX_CONTENT + 1;
    let bytes = 0;
    for (let index = 0; index < text.length && bytes <= MAX_CONTENT; index++) {
      const code = text.charCodeAt(index);
      if (code < 128) bytes++;
      else if (code < 2048) bytes += 2;
      else if (code >= 0xd800 && code <= 0xdbff && text.charCodeAt(index + 1) >= 0xdc00 && text.charCodeAt(index + 1) <= 0xdfff) { bytes += 4; index++; }
      else bytes += 3;
    }
    return bytes;
  }
  function result(content) {
    let budget = MAX_CONTENT;
    function parse(text) {
      if (typeof text !== 'string') return null;
      const bytes = size(text); if (bytes > budget) return null;
      if (!text.trim()) return null;
      budget -= bytes;
      try { return JSON.parse(text); } catch { return null; }
    }
    let value = parse(content);
    for (let depth = 0; depth < 4; depth++) {
      if (!object(value)) return { value };
      if (value.isError === true || (own(value, 'error') && Boolean(value.error)) || value.status === 'failed') return { problem: failure };
      if (value.status === 'cancelled' || value.status === 'canceled' || value.stopped === true || (typeof value.signal === 'string' && value.signal)) return { problem: cancelled };
      if (value.pending === true || value.input_required === true || value.resultType === 'input_required' || ['queued', 'waiting', 'running'].includes(value.status)) return { problem: waiting };
      if (value.structured_truncated === true) return { incomplete: true };
      // Only MCP content blocks are an envelope. Arbitrary file text, provider
      // prose and command output are never interpreted as instructions.
      if (!Array.isArray(value.content)) return { value };
      if (value.content.length > 40 || value.content.some(block => !object(block) || typeof block.type !== 'string')) return {};
      if (object(value.structuredContent) || Array.isArray(value.structuredContent)) { value = value.structuredContent; continue; }
      if (value.content.length === 1 && value.content[0].type === 'text') { value = parse(value.content[0].text); continue; }
      return {};
    }
    return {};
  }
  function connections(value) {
    if (!Array.isArray(value) || value.length > 100 || value.some(row => !object(row) || typeof row.id !== 'string' || typeof row.state !== 'string' || typeof row.allow_writes !== 'boolean' || row.enabled === false)) return null;
    if (!value.length) return 'No account connections are enabled for this task.';
    const connected = value.filter(row => row.state === 'connected').length;
    const writable = value.filter(row => row.allow_writes).length, readonly = value.length - writable;
    const status = connected === value.length ? (connected === 1 ? 'it is marked connected' : 'all are marked connected') : connected ? number(connected) + (connected === 1 ? ' is' : ' are') + ' marked connected' : 'none are marked connected';
    const permission = !writable ? (readonly === 1 ? 'It is' : 'All are') + ' read-only in Studio.' : !readonly ? (writable === 1 ? 'It allows' : 'All allow') + ' writes in Studio.' : capital(number(writable)) + (writable === 1 ? ' allows' : ' allow') + ' writes in Studio and ' + number(readonly) + (readonly === 1 ? ' is' : ' are') + ' read-only.';
    return 'Reviewed ' + noun(value.length, 'enabled connection') + '; ' + status + '. ' + permission;
  }
  function tools(value, app) {
    if (!object(value) || !Array.isArray(value.tools) || value.tools.length > 500 || value.tools.some(row => !object(row) || typeof row.name !== 'string') || !count(value.total) || value.total < value.tools.length || !(value.next_offset === null || (count(value.next_offset) && value.next_offset <= value.total))) return null;
    const where = app ? ' for ' + app : '';
    if (!value.total) return 'No tools matched this lookup' + where + '. Clear the search to view the available catalog.';
    if (!value.tools.length) return 'This page contains no tools' + where + '. There ' + (value.total === 1 ? 'is ' : 'are ') + noun(value.total, 'matching tool') + ' in total.';
    return 'Listed ' + (value.total === value.tools.length ? noun(value.tools.length, 'matching tool') : number(value.tools.length) + ' of ' + noun(value.total, 'matching tool')) + where + '.' + (value.next_offset !== null ? ' More are available on the next page.' : '');
  }
  function excerpt(value, key, documentation) {
    if (!object(value) || typeof value[key] !== 'string' || !count(value.offset) || !(value.next_offset === null || (count(value.next_offset) && value.next_offset > value.offset))) return null;
    if (!value[key].length) return documentation ? 'This documentation section contains no text.' : 'No extracted file text was returned for this section.';
    return 'Read ' + noun([...value[key]].length, 'character') + (documentation ? ' from the deployed project documentation.' : ' from the selected file.') + (value.next_offset !== null ? ' More text remains.' : '');
  }
  function completed(step, value, category, app) {
    if (step.name === 'list_connections') return connections(value);
    if (step.name === 'find_connection_tools') return tools(value, app);
    if (step.name === 'workspace_files' && Array.isArray(value) && value.length <= 100 && value.every(file)) return value.length ? 'Listed ' + noun(value.length, 'workspace file') + '.' : 'No files were returned for this workspace.';
    if (step.name === 'read_file' && object(value) && file(value.file)) return excerpt(value, 'text', false);
    if (step.name === 'project_reference' && object(value) && value.source?.kind === 'deployed_repository_snapshot') {
      if (Array.isArray(value.documents) && value.documents.length <= 500 && value.documents.every(row => object(row) && typeof row.available === 'boolean')) {
        const available = value.documents.filter(row => row.available).length;
        return 'Listed ' + noun(value.documents.length, 'project reference') + '; ' + number(available) + (available === 1 ? ' is' : ' are') + ' available in this deployed snapshot.';
      }
      return excerpt(value, 'text', true);
    }
    if (step.name === 'create_artifact' && object(value) && value.created === true && file(value.file) && value.file.status === 'ready') return 'Created a file that is ready to download.';
    if (['generate_image', 'generate_image_paid'].includes(step.name) && object(value) && file(value.file) && value.file.status === 'ready' && /^image\//.test(value.file.mime)) return 'Generated an image that is ready to download.';
    if (step.name === 'list_scheduled_tasks' && object(value) && Array.isArray(value.tasks) && value.tasks.length <= 100 && value.tasks.every(object)) return 'Listed ' + noun(value.tasks.length, 'scheduled task') + '.';
    if (step.name === 'computer_action') {
      const local = object(value) && object(value.result) ? value.result : value;
      if (!object(local)) return null;
      if (local.error || local.status === 'failed') return failure;
      if (local.stopped === true || (typeof local.signal === 'string' && local.signal) || ['cancelled', 'canceled'].includes(local.status)) return cancelled;
      if (local.pending === true || ['queued', 'waiting', 'running'].includes(local.status)) return waiting;
      if (category === 'run_commands' && Number.isInteger(local.exit_code) && local.exit_code >= 0 && local.exit_code <= 65535) return local.exit_code === 0 ? 'The command finished with exit code zero.' : 'The command ended with exit code ' + local.exit_code + '. Successful completion has not been confirmed.';
      if (category === 'edit_file' && local.written === true && count(local.bytes)) return 'Saved ' + noun(local.bytes, 'byte') + ' to the selected file.';
      if (category === 'read_files') {
        if (Array.isArray(local.entries) && local.entries.length <= 300 && local.entries.every(row => object(row) && ['file', 'directory', 'symlink'].includes(row.type))) return 'Listed ' + noun(local.entries.length, 'entry', 'entries') + ' on the connected computer.' + (local.truncated === true ? ' More entries were omitted.' : '');
        if (typeof local.path === 'string' && count(local.size)) return excerpt(local, 'content', false);
      }
    }
    return null;
  }
  function describe(step, state) {
    step = object(step) ? step : {};
    const category = own(activities, step.activity) ? step.activity : own(native, step.name) ? native[step.name] : 'tool';
    const app = own(apps, step.app) ? apps[step.app] : null;
    if (state === 'cancelled' || step.status === 'cancelled') return cancelled;
    if (state === 'failed' || step.status === 'failed') return failure;
    if (state === 'waiting') return waiting;
    if (state === 'running') return activities[category][0];
    const fallback = activities[category][1];
    if (state !== 'completed') return fallback;
    if (step.truncated === true) return 'The returned details were shortened. ' + fallback;
    const parsed = result(step.content);
    if (parsed.problem) return parsed.problem;
    if (parsed.incomplete) return 'The returned details were shortened. ' + fallback;
    const description = completed(step, parsed.value, category, app);
    return description && description.length <= 260 ? description : fallback;
  }
  modules.activity = Object.freeze({ describe });
})();
