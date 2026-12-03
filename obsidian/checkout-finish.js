(() => {
  'use strict';
  const page = document.documentElement;
  if (!page.hasAttribute('data-pure-finish')) return;
  const anchor = document.getElementById('ap-main-account');
  if (!anchor) return;

  if (page.dataset.pureFinish === 'direct') {
    const bar = document.createElement('header');
    bar.className = 'ck-bar';
    bar.innerHTML = '<div><a class="ck-home" href="/" aria-label="PURE home"><img width="92" height="22" src="/assets/pure-wordmark.svg" alt="PURE"></a><a class="ck-return" href="/#catalog"><span aria-hidden="true">←</span> Return to catalog</a></div>';
    anchor.before(bar);
  }

  // Only invalid events from the checkout's own native validation reveal error
  // states. Editing, browser autofill and IME never trigger a new render.
  anchor.addEventListener('invalid', event => {
    if (event.target.matches('input, select, textarea')) event.target.classList.add('ck-checked');
  }, true);
})();
