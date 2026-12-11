(() => {
  'use strict';
  const control = document.querySelector('[data-product-share]');
  if (!control) return;
  const summary = control.querySelector('summary');
  const field = control.querySelector('textarea');
  const copy = control.querySelector('[data-copy-share]');
  const status = control.querySelector('[role="status"]');
  const size = document.querySelector('#detail-size');

  // Only include the selected catalog size. Do not pass referral parameters,
  // cart quantities, review fragments or other contents of the current URL.
  function prepare() {
    const url = new URL(control.dataset.shareUrl);
    if (size?.selectedIndex > 0) url.searchParams.set('size', size.value);
    const text = control.dataset.shareCaption;
    field.value = text + '\n' + url.href;
    status.textContent = '';
    return {text, url: url.href};
  }
  function selectCaption() {
    field.focus();
    field.select();
    status.textContent = 'Copy the selected caption and link.';
  }

  summary.addEventListener('click', async event => {
    if (control.open) return;
    const share = prepare();
    if (typeof navigator.share !== 'function') return;
    event.preventDefault();
    try {
      await navigator.share(share);
    } catch (error) {
      if (error.name === 'AbortError') return;
      control.open = true;
    }
  });
  copy.hidden = false;
  copy.addEventListener('click', async () => {
    prepare();
    try {
      await navigator.clipboard.writeText(field.value);
      status.textContent = 'Caption and link copied.';
    } catch {
      selectCaption();
    }
  });
  size?.addEventListener('change', () => { if (control.open) prepare(); });
  field.addEventListener('click', () => field.select());
})();
