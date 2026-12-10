'use strict';

/**
 * Presentation around the retained operational application. The application
 * remains the only owner of forms, account state and the #account-root subtree.
 */
function transformNativePresentation({document, route}) {
  const pathname = String(route || '').split('?')[0].replace(/\/+$/, '') || '/';
  if (pathname === '/contact') document.body.classList.add('pure-native-contact');

  if (!/^\/(?:account|my-account|checkout)(?:\/|$)/.test(pathname)) return;
  const root = document.getElementById('account-root');
  const shell = root?.parentElement;
  if (!shell?.classList.contains('account-shell')) return;
  shell.classList.add('pure-auth-shell');
  if (shell.querySelector(':scope > .pure-auth-visual')) return;

  // The native login, signup and recovery views set ap-auth-page on the body.
  // CSS reveals this decorative sibling only in that existing state. Leaving
  // the root in place preserves native listeners, IDs and signed-in routing.
  const aside = document.createElement('aside');
  aside.className = 'pure-auth-visual';
  aside.setAttribute('aria-hidden', 'true');
  const copy = document.createElement('div');
  copy.className = 'pure-auth-visual-copy';
  const brand = document.createElement('span');
  brand.className = 'pure-auth-visual-brand';
  brand.textContent = 'PURE';
  const line = document.createElement('span');
  line.className = 'pure-auth-visual-line';
  line.textContent = 'Cutting Edge Purity';
  copy.append(brand, line);
  const stage = document.createElement('div');
  stage.className = 'pure-auth-visual-stage';
  const image = document.createElement('img');
  image.src = '/assets/pure-design/c3742c5dd04a786d.webp';
  image.alt = '';
  image.width = 740;
  image.height = 1000;
  image.decoding = 'async';
  image.setAttribute('loading', 'lazy');
  stage.append(image);
  aside.append(copy, stage);
  shell.insertBefore(aside, root);
}

module.exports = {transformNativePresentation};
