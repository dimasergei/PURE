'use strict';

// CDP carries the selected, owner-authorized Studio file into an isolated world.
// No provider filesystem, signed storage URL, or file bytes enter a tool receipt.
// https://html.spec.whatwg.org/multipage/input.html#dom-input-files
const { problem } = require('./studio-network');
const MAX_UPLOAD = 3 * 1024 * 1024;
const ERRORS = Object.freeze({
  BROWSER_STALE_REFERENCE: [409, 'This file input changed. Request a fresh browser snapshot.'],
  BROWSER_NOT_FILE_INPUT: [409, 'Choose a normal file input from a fresh browser snapshot.'],
  BROWSER_ELEMENT_OBSCURED: [409, 'This file input is hidden or unavailable. Refresh the browser view.'],
  BROWSER_HANDOFF_REQUIRED: [409, 'Continue this secure file field yourself, then return control to Studio.'],
  BROWSER_FILE_TYPE_NOT_ACCEPTED: [409, 'This website does not accept the selected file type. Choose a compatible Studio file.'],
  BROWSER_UPLOAD_TOO_LARGE: [413, 'Cloud browser uploads support files up to 3 MiB.'],
  BROWSER_UPLOAD_INVALID: [400, 'The selected Studio file has invalid metadata or bytes.'],
  BROWSER_UPLOAD_UNSUPPORTED: [409, 'This website requires a file picker this browser cannot fill. Use a normal file input or paired Chrome.'],
  BROWSER_UPLOAD_FAILED: [502, 'The browser did not confirm the file selection. Inspect the page before trying again.'],
  BROWSER_STOPPED: [409, 'The browser operation stopped.']
});
function reject(code, notStarted = true) {
  const [status, message] = ERRORS[code] || ERRORS.BROWSER_UPLOAD_FAILED;
  const error = problem(Object.hasOwn(ERRORS, code) ? code : 'BROWSER_UPLOAD_FAILED', message, status);
  if (notStarted) error.effect_not_started = true;
  throw error;
}

// This function is serialized into the page's existing isolated execution world.
// Re-check the exact snapshot reference inside the same synchronous evaluation
// that changes files, so a navigation or input replacement cannot redirect bytes.
function selectFile(input) {
  const fail = code => ({ ok: false, code });
  const snapshot = globalThis.__pureStudioSnapshot;
  if (!snapshot || snapshot.nonce !== input.nonce || snapshot.href !== location.href || snapshot.origin !== performance.timeOrigin) return fail('BROWSER_STALE_REFERENCE');
  const entry = snapshot.references.get(input.ref), el = entry?.el;
  if (!el?.isConnected || el.ownerDocument !== document || el.getRootNode() !== document || el.disabled || el.matches(':disabled')) return fail('BROWSER_STALE_REFERENCE');
  const clean = text => String(text || '').replace(/\s+/g, ' ').trim().slice(0, 180);
  const name = clean(el.getAttribute('aria-label') || (el.labels && [...el.labels].map(item => item.textContent).join(' ')) || el.getAttribute('title') || el.getAttribute('placeholder') || el.getAttribute('name') || el.localName);
  if (name !== entry.name || String(el.type || el.localName || '') !== entry.type) return fail('BROWSER_STALE_REFERENCE');
  if (el.localName !== 'input' || el.type !== 'file') return fail('BROWSER_NOT_FILE_INPUT');
  const sensitive = entry.sensitive || /(?:one-time-code|cc-|password|passcode|verification.?code|secret|token|api.?key|cvv|social.?security)/i.test([el.autocomplete, el.name, el.id, el.getAttribute('aria-label')].join(' '));
  if (sensitive && !input.human) return fail('BROWSER_HANDOFF_REQUIRED');
  const rect = el.getBoundingClientRect(), style = getComputedStyle(el);
  if (rect.width <= 0 || rect.height <= 0 || style.visibility === 'hidden' || style.display === 'none' || el.closest('[inert],[hidden]') || el.getAttribute('aria-disabled') === 'true') return fail('BROWSER_ELEMENT_OBSCURED');
  if (el.webkitdirectory || el.hasAttribute('webkitdirectory') || el.hasAttribute('directory')) return fail('BROWSER_UPLOAD_UNSUPPORTED');
  const file = input.file;
  if (!file || typeof file.name !== 'string' || !file.name.trim() || [...file.name].length > 240 || /[\\/\u0000-\u001f\u007f]/.test(file.name) || typeof file.mime !== 'string' || file.mime.length > 150 || !/^[a-z0-9][a-z0-9.+-]*\/[a-z0-9][a-z0-9.+-]*$/.test(file.mime) || !Number.isSafeInteger(file.size) || file.size < 0) return fail('BROWSER_UPLOAD_INVALID');
  if (file.size > 3 * 1024 * 1024) return fail('BROWSER_UPLOAD_TOO_LARGE');
  const accept = String(el.getAttribute('accept') || '').trim().toLowerCase();
  if (accept.length > 2048) return fail('BROWSER_FILE_TYPE_NOT_ACCEPTED');
  if (accept) {
    const tokens = accept.split(',').map(value => value.trim()).filter(Boolean);
    const accepted = tokens.length <= 100 && tokens.some(token => {
      if (/^\.[a-z0-9][a-z0-9._+-]{0,63}$/.test(token)) return file.name.toLowerCase().endsWith(token);
      if (/^(?:audio|video|image)\/\*$/.test(token)) return file.mime.startsWith(token.slice(0, -1));
      return /^[a-z0-9][a-z0-9.+-]*\/[a-z0-9][a-z0-9.+-]*$/.test(token) && file.mime === token;
    });
    if (!accepted) return fail('BROWSER_FILE_TYPE_NOT_ACCEPTED');
  }
  if (typeof File !== 'function' || typeof DataTransfer !== 'function' || !Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'files')?.set) return fail('BROWSER_UPLOAD_UNSUPPORTED');
  if (!input.commit) return { ok: true };
  if (typeof input.base64 !== 'string' || input.base64.length !== Math.ceil(file.size / 3) * 4 || input.base64.length > 4 * 1024 * 1024 || !/^[A-Za-z0-9+/]*={0,2}$/.test(input.base64)) return fail('BROWSER_UPLOAD_INVALID');
  let binary;
  try { binary = atob(input.base64); } catch { return fail('BROWSER_UPLOAD_INVALID'); }
  if (binary.length !== file.size) return fail('BROWSER_UPLOAD_INVALID');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const selected = new File([bytes], file.name, { type: file.mime, lastModified: Date.now() }), transfer = new DataTransfer();
  transfer.items.add(selected);
  // Use the browser's native setter rather than a website's instance override.
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'files').set.call(el, transfer.files);
  if (el.files?.length !== 1 || el.files[0].name !== file.name || el.files[0].size !== file.size || el.files[0].type !== file.mime) return fail('BROWSER_UPLOAD_FAILED');
  el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return { ok: true, uploaded: true };
}

async function uploadFile(page, { snapshotId, ref, file, bytes, human = false, signal, onEffect = () => {} } = {}) {
  if (!page || typeof page.evaluate !== 'function' || !/^[A-Za-z0-9_-]{24}$/.test(snapshotId || '') || !/^\d{1,4}$/.test(ref || '')) reject('BROWSER_STALE_REFERENCE');
  if (!file || !Buffer.isBuffer(bytes) || !Number.isSafeInteger(file.size) || file.size < 0 || bytes.length !== file.size || typeof file.name !== 'string' || !file.name.trim() || [...file.name].length > 240 || /[\\/\u0000-\u001f\u007f]/.test(file.name) || typeof file.mime !== 'string' || file.mime.length > 150 || !/^[a-z0-9][a-z0-9.+-]*\/[a-z0-9][a-z0-9.+-]*$/.test(file.mime)) reject('BROWSER_UPLOAD_INVALID');
  if (bytes.length > MAX_UPLOAD) reject('BROWSER_UPLOAD_TOO_LARGE');
  if (signal?.aborted) reject('BROWSER_STOPPED');
  const metadata = { name: file.name, mime: file.mime, size: file.size };
  const input = { nonce: snapshotId, ref, file: metadata, human: human === true };
  const ready = await page.evaluate(selectFile, input);
  if (!ready?.ok) reject(ready?.code);
  if (signal?.aborted) reject('BROWSER_STOPPED');
  // Once this request leaves the server, a lost response is an uncertain effect.
  // The caller owns the receipt; neither this module nor the caller may retry it.
  onEffect();
  const result = await page.evaluate(selectFile, { ...input, commit: true, base64: bytes.toString('base64') });
  if (!result?.ok || result.uploaded !== true) reject(result?.code, result?.code !== 'BROWSER_UPLOAD_FAILED');
  return { uploaded: true, ...metadata };
}

module.exports = { uploadFile, MAX_UPLOAD };
