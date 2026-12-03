'use strict';

const fs = require('node:fs');
const path = require('node:path');

// Serialized into the account document before its first paint.
function setCheckoutAppearance() {
  const pathname = location.pathname.replace(/\/$/, '');
  const checkout = /^\/(?:bulk-orders\/)?checkout$/;
  const authentication = /^\/(?:my-account|account)\/(?:login|signup|reset-password)$/;
  let active = checkout.test(pathname);
  if (authentication.test(pathname)) {
    const target = new URLSearchParams(location.search).get('returnTo');
    if (target && target.startsWith('/') && !target.startsWith('//')) {
      try {
        const back = new URL(target, location.origin);
        active = back.origin === location.origin && checkout.test(back.pathname.replace(/\/$/, ''));
      } catch {
        // A malformed return address keeps the default account appearance.
      }
    }
  }
  if (active) document.documentElement.dataset.pureFinish = window === window.parent ? 'direct' : 'sheet';
}

module.exports = function finishCheckout(outputDir) {
  const target = path.join(outputDir, 'obsidian');
  fs.mkdirSync(target, {recursive: true});
  for (const file of ['checkout-finish.css', 'checkout-finish.js']) {
    fs.copyFileSync(path.join(__dirname, file), path.join(target, file));
  }

  const htmlPath = path.join(outputDir, 'account.html');
  const original = fs.readFileSync(htmlPath, 'utf8');
  if (original.includes('id="pure-checkout-finish"')) return;
  if (!original.includes('</head>') || !original.includes('<body')) {
    throw new Error('The published account shell is missing its checkout integration points.');
  }
  const skin = '<script id="pure-checkout-finish">(' + setCheckoutAppearance.toString() + ')()</script>';
  const assets = '<link rel="stylesheet" href="/obsidian/checkout-finish.css"><script defer src="/obsidian/checkout-finish.js"></script>';
  fs.writeFileSync(htmlPath, original.replace('</head>', skin + assets + '</head>'));
};
