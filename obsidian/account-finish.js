function finishAccountChrome() {
  const html = document.documentElement;
  if (!html.hasAttribute('data-pure-account')) return;
  const brand = document.querySelector('.ap-header .ap-brand');
  if (brand) {
    const logo = new Image(94, 22);
    logo.src = '/assets/pure-wordmark.svg';
    logo.alt = 'PURE';
    brand.replaceChildren(logo);
  }

  // Native document navigation retains OAuth, fragment links and Back.
  // The mobile selector also dismisses when focus or a pointer leaves it.
  function closeMenu(target) {
    const toggle = document.querySelector('.account-nav-toggle[aria-expanded=true]');
    if (toggle && !toggle.closest('nav').contains(target)) toggle.setAttribute('aria-expanded','false');
  }
  document.addEventListener('pointerdown', event => closeMenu(event.target));
  document.addEventListener('focusin', event => closeMenu(event.target));
  window.addEventListener('pageshow', event => {
    if (event.persisted) closeMenu(document.body);
  });
}
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', finishAccountChrome, {once:true});
} else {
  finishAccountChrome();
}
