/* Local sharing uses a public destination only; account and order URLs stay private. */
(() => {
  'use strict';

  const publicLink = 'https://getpurelabs.com/local';
  const payload = { title: 'PURE', text: 'Explore PURE local ordering and contact details.', url: publicLink };
  const busy = new WeakSet();

  function statusFor(root, button) {
    let status = root.querySelector('[data-local-share-status]');
    if (!status) {
      status = document.createElement('p');
      status.className = 'pure-local-status';
      status.dataset.localShareStatus = '';
      (button.closest('.pure-local-actions') || button).insertAdjacentElement('afterend', status);
    }
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    return status;
  }

  function manualCopy(root, status) {
    let field = root.querySelector('[data-local-share-link]');
    if (!field) {
      const label = document.createElement('label');
      label.className = 'pure-local-manual-copy';
      label.textContent = 'PURE local link';
      field = document.createElement('input');
      field.type = 'text';
      field.dataset.localShareLink = '';
      label.append(field);
      status.insertAdjacentElement('beforebegin', label);
    }
    field.value = publicLink;
    field.readOnly = true;
    field.hidden = false;
    field.setAttribute('aria-label', 'PURE local link');
    const fallback = field.closest('[data-local-copy-fallback]');
    if (fallback) fallback.hidden = false;
    try { field.focus({ preventScroll: true }); field.select(); } catch {}
    status.textContent = 'Link ready to copy. Use your device’s copy command.';
  }

  async function copy(root, status) {
    try {
      if (typeof navigator.clipboard?.writeText !== 'function') throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(publicLink);
      status.textContent = 'Link copied.';
    } catch {
      manualCopy(root, status);
    }
  }

  async function activate(button, copyOnly) {
    const root = button.closest('.pure-local');
    if (!root || busy.has(root)) return;
    busy.add(root);
    const controls = [...root.querySelectorAll('button[data-local-share], button[data-local-copy]')];
    const disabled = controls.map(control => control.disabled);
    controls.forEach(control => { control.disabled = true; });
    const status = statusFor(root, button);
    status.textContent = '';
    try {
      let shareable = !copyOnly && typeof navigator.share === 'function';
      if (shareable && typeof navigator.canShare === 'function') {
        try { shareable = navigator.canShare(payload); } catch { shareable = false; }
      }
      if (shareable) {
        try {
          await navigator.share(payload);
          // A resolved share promise does not confirm delivery to a recipient.
          status.textContent = 'Share options opened.';
          return;
        } catch (error) {
          if (error?.name === 'AbortError') {
            status.textContent = 'Sharing canceled.';
            return;
          }
        }
      }
      await copy(root, status);
    } finally {
      controls.forEach((control, index) => { control.disabled = disabled[index]; });
      busy.delete(root);
    }
  }

  function init() {
    document.querySelectorAll('.pure-local button[data-local-share], .pure-local button[data-local-copy]').forEach(button => {
      if (button.dataset.localEngagementBound) return;
      button.dataset.localEngagementBound = 'true';
      button.addEventListener('click', event => {
        event.preventDefault();
        void activate(button, button.hasAttribute('data-local-copy'));
      });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
