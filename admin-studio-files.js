(() => {
  'use strict';
  const modules = window.PureStudioModules = window.PureStudioModules || {};
  modules.files = ctx => {
    const { node, button, api } = ctx;
    let records = [], picked = new Map(), uploading = 0, generation = 0, loadSequence = 0, scope = 'conversation', refreshDialog = null, loading = false, loadError = null;
    const controllers = new Set();
    const imageFile = file => /^image\/(png|jpeg|webp)$/.test(file.mime);
    const htmlFile = file => file.mime === 'text/html';
    const previewable = file => imageFile(file) || htmlFile(file);
    const readable = file => file.status === 'ready' && (file.extraction?.status === 'ready' || imageFile(file));
    const bytes = value => { const size = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN; return !Number.isFinite(size) || size < 0 ? 'Size unavailable' : size === 0 ? '0 B' : size >= 1048576 ? (size / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(size / 1024)) + ' KB'; };
    const summary = file => file.status === 'pending' ? 'Uploading / processing' : file.status === 'failed' ? 'Upload or processing failed' : readable(file) ? (file.extraction?.truncated ? 'Ready · extraction truncated' : 'Ready') : 'Stored · this format cannot be read by the available tools';
    function render() {
      ctx.attachments.replaceChildren(); ctx.attachments.hidden = !picked.size;
      for (const file of picked.values()) { const chip = node('div', 'st-file-chip'), title = node('span', null, file.name + ' · ' + summary(file)); title.title = title.textContent; const remove = button('×', '', () => { picked.delete(file.id); render(); }); remove.setAttribute('aria-label', 'Remove ' + file.name + ' from message'); chip.append(title, remove); ctx.attachments.append(chip); }
      ctx.artifacts.replaceChildren();
      const artifacts = records.filter(file => file.kind === 'artifact' && file.thread_id === ctx.thread().id && file.status === 'ready'); ctx.artifacts.hidden = !artifacts.length;
      for (const file of artifacts) { const row = node('div', 'st-artifact'), copy = node('div', 'st-resource-copy'), actions = node('div', 'st-resource-actions'); copy.append(node('strong', null, file.name), node('p', null, file.mime + ' · ' + bytes(file.size))); if (previewable(file)) actions.append(button('Preview', 'st-button', event => void preview(file, event.currentTarget))); actions.append(button('Download', 'st-button', () => void download(file))); row.append(copy, actions); ctx.artifacts.append(row); }
      ctx.controls(); refreshDialog?.();
    }
    function reset() { generation++; for (const controller of controllers) controller.abort(); controllers.clear(); uploading = 0; loading = false; loadError = null; scope = 'conversation'; records = []; picked.clear(); refreshDialog = null; ctx.attachments.replaceChildren(); ctx.attachments.hidden = true; ctx.artifacts.replaceChildren(); ctx.artifacts.hidden = true; }
    function clearSelection() { generation++; for (const controller of controllers) controller.abort(); controllers.clear(); uploading = 0; loading = false; loadError = null; scope = 'conversation'; picked.clear(); render(); }
    async function load() {
      const ticket = generation, loadTicket = ++loadSequence, epoch = ctx.epoch(), thread = ctx.thread().id, project = ctx.projectId();
      const current = () => ticket === generation && loadTicket === loadSequence && ctx.alive(epoch) && ctx.thread().id === thread && ctx.projectId() === project;
      loading = true; loadError = null; refreshDialog?.();
      ctx.artifacts.replaceChildren(); ctx.artifacts.hidden = true;
      const query = scope === 'workspace' ? '' : scope === 'project' && project ? '&project_id=' + encodeURIComponent(project) : thread ? '&thread_id=' + encodeURIComponent(thread) : project ? '&project_id=' + encodeURIComponent(project) : '';
      try {
        const result = await api('files' + query); if (!current()) return;
        loading = false;
        records = result.files || [];
        for (const [id] of picked) { const saved = records.find(file => file.id === id); if (saved) picked.set(id, saved); }
        render();
      } catch (error) { if (current()) { loading = false; loadError = error.message; refreshDialog?.(); ctx.notice('Files could not be loaded. ' + error.message, true); } }
    }
    async function download(file) {
      const epoch = ctx.epoch();
      try { const result = await api('file_download', { id: file.id }); if (!ctx.alive(epoch)) return; const url = new URL(result.url, location.origin); if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error('The file link is invalid.'); const link = node('a'); link.href = url.href; link.download = file.name; link.rel = 'noopener noreferrer'; link.target = '_blank'; document.body.append(link); link.click(); link.remove(); }
      catch (error) { if (ctx.alive(epoch)) ctx.notice(error.message, true); }
    }
    async function preview(file, trigger) {
      if (!previewable(file) || file.status !== 'ready') return;
      const isHtml = htmlFile(file), limit = isHtml ? 1024 * 1024 : 20 * 1024 * 1024;
      const content = ctx.openDialog(file.name, trigger), epoch = ctx.epoch(), ticket = generation, controller = new AbortController(), status = node('p', 'st-notice', 'Loading preview…');
      let objectUrl = null, frame = null, closed = false; controllers.add(controller); content.append(status);
      ctx.setDialogCleanup(() => { closed = true; controller.abort(); controllers.delete(controller); frame?.remove(); if (objectUrl) URL.revokeObjectURL(objectUrl); });
      const current = () => !closed && ticket === generation && ctx.alive(epoch);
      try {
        const result = await api('file_download', { id: file.id }); if (!current()) return;
        const url = new URL(result.url, location.origin); if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error('The preview link is invalid.');
        const response = await fetch(url.href, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: controller.signal });
        if (!response.ok) throw new Error('The preview could not be loaded. Try downloading the file.');
        const mime = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        if ((isHtml ? mime !== 'text/html' : !/^image\/(png|jpeg|webp)$/.test(mime)) || Number(response.headers.get('content-length') || 0) > limit) { controller.abort(); throw new Error('This file cannot be safely previewed in this format or size.'); }
        let blob;
        if (response.body?.getReader) {
          const reader = response.body.getReader(), parts = []; let size = 0, finished = false;
          try { for (;;) { const next = await reader.read(); if (next.done) { finished = true; break; } size += next.value.byteLength; if (size > limit) throw new Error('This file exceeds the preview size limit. Download it to open locally.'); parts.push(next.value); } blob = new Blob(parts, { type: mime }); }
          finally { if (!finished) { controller.abort(); await reader.cancel().catch(() => {}); } reader.releaseLock(); }
        } else blob = await response.blob();
        if (!current()) return; if (blob.size > limit) throw new Error('This file exceeds the preview size limit. Download it to open locally.');
        if (isHtml) {
          const source = await blob.text(); if (!current()) return;
          frame = node('iframe', 'st-html-preview'); frame.title = 'Interactive preview of ' + file.name; frame.setAttribute('sandbox', 'allow-scripts'); frame.setAttribute('referrerpolicy', 'no-referrer'); frame.setAttribute('allow', "camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'; payment 'none'");
          const policy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'; object-src 'none'";
          frame.srcdoc = '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' + policy + '"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body>' + source + '</body></html>';
          status.hidden = true; content.append(frame, button('Download HTML', 'st-button', () => void download(file))); return;
        }
        objectUrl = URL.createObjectURL(blob); const image = node('img', 'st-image-preview'); image.alt = file.name; image.src = objectUrl; image.decoding = 'async';
        image.onerror = () => { if (current()) { status.hidden = false; status.textContent = 'The image could not be decoded. Try downloading it.'; image.remove(); } };
        status.hidden = true; content.append(image, button('Download image', 'st-button', () => void download(file)));
      } catch (error) { if (current()) { status.hidden = false; status.textContent = error.message; } }
      finally { controllers.delete(controller); }
    }
    async function upload(file, message) {
      const epoch = ctx.epoch(), ticket = generation, limit = ctx.status()?.limits?.upload_bytes || 20 * 1024 * 1024;
      if (!file.size || file.size > limit) { message.textContent = 'Choose a non-empty file up to ' + bytes(limit) + '.'; return; }
      uploading++; render(); const controller = new AbortController(); controllers.add(controller);
      try {
        const thread = await ctx.ensureThread(); if (ticket !== generation || !ctx.alive(epoch)) return;
        const body = { request_id: crypto.randomUUID(), name: file.name, ...(file.type ? { mime: file.type } : {}), size: file.size, thread_id: thread.id };
        if (ctx.projectId()) body.project_id = ctx.projectId();
        message.textContent = 'Preparing ' + file.name + '…';
        const prepared = await api('upload_init', body); if (ticket !== generation || !ctx.alive(epoch)) return;
        const saved = prepared.file; if (!saved?.id || !prepared.upload?.url) throw new Error('The upload could not be prepared.');
        records.unshift(saved); picked.set(saved.id, saved); render();
        const target = new URL(prepared.upload.url, location.origin); if (!['https:', 'http:'].includes(target.protocol)) throw new Error('The upload address is invalid.');
        message.textContent = 'Uploading ' + file.name + '…';
        const response = await fetch(target.href, { method: 'PUT', headers: { 'Content-Type': saved.mime || file.type || 'application/octet-stream' }, body: file, signal: controller.signal, credentials: 'omit' });
        if (!response.ok) throw new Error('The file upload failed. Try again.');
        if (ticket !== generation || !ctx.alive(epoch)) return;
        message.textContent = 'Processing ' + file.name + '…'; const completed = await api('upload_complete', { id: saved.id });
        if (ticket !== generation || !ctx.alive(epoch)) return;
        if (completed.file) { records = records.map(item => item.id === saved.id ? completed.file : item); picked.set(saved.id, completed.file); }
        message.textContent = file.name + ' · ' + summary(completed.file || saved); await load();
      } catch (error) { if (ticket === generation && ctx.alive(epoch)) { message.textContent = error.name === 'AbortError' ? 'Upload stopped.' : error.message; for (const [id, item] of picked) if (item.name === file.name && item.status === 'pending') picked.set(id, { ...item, status: 'failed' }); } }
      finally { controllers.delete(controller); if (ticket === generation) { uploading = Math.max(0, uploading - 1); render(); } }
    }
    function open(trigger) {
      const content = ctx.openDialog('Files', trigger), epoch = ctx.epoch();
      content.append(node('p', 'st-dialog-description', 'Upload to this conversation or reuse a saved file. Ready files are sent as readable content or supported images; unsupported files remain stored for download.'));
      const scopeField = node('label', 'st-field', 'Browse files'), scopeInput = node('select'); scopeInput.name = 'file_scope';
      for (const [id, label] of [['conversation', 'This conversation'], ...(ctx.projectId() ? [['project', 'This project']] : []), ['workspace', 'All workspace files']]) { const option = node('option', null, label); option.value = id; scopeInput.append(option); }
      scopeInput.value = scope; if (!scopeInput.value) scope = scopeInput.value = 'conversation'; scopeInput.onchange = () => { scope = scopeInput.value; void load(); }; scopeField.append(scopeInput); content.append(scopeField);
      const input = node('input'); input.type = 'file'; input.multiple = true; input.setAttribute('aria-label', 'Upload files'); input.className = 'st-file-input';
      const status = node('p', 'st-notice'); status.hidden = true; status.setAttribute('role', 'status');
      input.onchange = async () => { const values = [...input.files], batch = generation; input.value = ''; if (!values.length) return; status.hidden = false; input.disabled = true; for (const file of values) { if (!ctx.alive(epoch) || batch !== generation) break; await upload(file, status); } if (ctx.alive(epoch)) input.disabled = false; };
      const list = node('div', 'st-resource-list'); content.append(input, status, list, button('Refresh files', 'st-text-button', () => void load()));
      function results() {
        if (!content.isConnected || !ctx.alive(epoch)) return; list.replaceChildren();
        list.setAttribute('aria-busy', String(loading));
        if (loading) { list.append(node('p', 'st-muted', 'Loading files…')); return; }
        if (loadError) { list.append(node('p', 'st-notice is-error', 'Files could not be loaded. ' + loadError), button('Try again', 'st-button', () => void load())); return; }
        if (!records.length) list.append(node('p', 'st-muted', 'No files saved in this scope yet.'));
        for (const file of records) {
          const row = node('div', 'st-resource-row'), copy = node('div', 'st-resource-copy'), actions = node('div', 'st-resource-actions');
          copy.append(node('strong', null, file.name), node('p', null, bytes(file.size) + ' · ' + summary(file)));
          const selected = picked.has(file.id), attach = button(selected ? 'Detach' : 'Attach', 'st-button', () => { if (picked.has(file.id)) picked.delete(file.id); else picked.set(file.id, file); render(); }); attach.disabled = (!readable(file) && !selected) || ctx.locked(); attach.setAttribute('aria-pressed', String(selected)); attach.setAttribute('aria-label', (selected ? 'Detach ' : 'Attach ') + file.name);
          actions.append(attach); if (previewable(file) && file.status === 'ready') actions.append(button('Preview', 'st-text-button', event => void preview(file, event.currentTarget)));
          const downloadFile = button('Download', 'st-text-button', () => void download(file)); downloadFile.disabled = file.status !== 'ready'; if (downloadFile.disabled) downloadFile.title = 'Available when this file is ready'; actions.append(downloadFile);
          const remove = button('Delete', 'st-text-button', () => {
            list.querySelector('.st-inline-confirm')?.remove();
            const warning = node('div', 'st-notice st-inline-confirm'), controls = node('div', 'st-dialog-actions'); warning.setAttribute('role', 'alert');
            const keep = button('Keep', 'st-button', () => { warning.remove(); remove.focus(); }), confirm = button('Delete file', 'st-button st-danger', async () => {
              if (confirm.disabled) return; confirm.disabled = true; keep.disabled = true; confirm.textContent = 'Deleting…';
              try { await api('file_delete', { id: file.id, version: file.version }); if (!ctx.alive(epoch)) return; picked.delete(file.id); warning.remove(); await load(); }
              catch (error) { if (ctx.alive(epoch)) { status.hidden = false; status.textContent = error.message; confirm.disabled = false; keep.disabled = false; confirm.textContent = 'Delete file'; } }
            });
            controls.append(keep, confirm); warning.append(node('p', null, 'Delete “' + file.name + '” from Studio?'), controls); row.append(warning); keep.focus();
          }); actions.append(remove);
          row.append(copy, actions); list.append(row);
        }
      }
      refreshDialog = results; ctx.setDialogCleanup(() => { refreshDialog = null; }); results(); void load();
    }
    function addArtifact(file) { if (file?.id) { if (!file.status || !file.name) { void load(); return; } const existing = records.findIndex(item => item.id === file.id); const value = { ...file, kind: 'artifact', thread_id: file.thread_id || ctx.thread().id }; if (existing < 0) records.push(value); else records[existing] = value; render(); } }
    return { load, open, reset, clearSelection, addArtifact, selected: () => [...picked.values()].filter(readable), busy: () => uploading > 0 || [...picked.values()].some(file => !readable(file)), download };
  };
})();
