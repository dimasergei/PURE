'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

module.exports = function finishPaymentSurfaces(output) {
  fs.copyFileSync(path.join(__dirname,'payment-surfaces.css'), path.join(output,'obsidian','payment-surfaces.css'));
  for (const name of ['pay', 'guest-interac-pay', 'checkout-result']) {
    const file = path.join(output, name + '.html');
    const dom = new JSDOM(fs.readFileSync(file,'utf8'));
    const doc = dom.window.document;
    if (doc.body.classList.contains('op-payment')) { dom.window.close(); continue; }
    doc.body.classList.add('op-payment');
    const theme = doc.createElement('link');
    theme.rel = 'stylesheet';
    theme.href = '/obsidian/payment-surfaces.css';
    doc.head.append(theme);
    doc.querySelector('meta[name="theme-color"]')?.setAttribute('content','#050505');
    const logo = '<img class="op-wordmark" src="/assets/pure-wordmark.svg" width="94" height="22" alt="PURE">';
    if (name === 'checkout-result') {
      const brand = doc.querySelector('a.brand');
      brand.innerHTML = logo;
      brand.setAttribute('aria-label', 'PURE home');
      for (const a of doc.querySelectorAll('a[href="/shop"]')) a.href = '/#catalog';
      doc.querySelector('a[href="/#faq"]')?.setAttribute('href','/faq');
    } else {
      const main = doc.querySelector('main');
      main.insertAdjacentHTML('beforebegin','<header class="op-topbar"><a href="/#hero" aria-label="PURE home">'+logo+'</a></header>');
      main.querySelector('a[href="/shop"]')?.setAttribute('href','/#catalog');
    }
    fs.writeFileSync(file,dom.serialize());
    dom.window.close();
  }
};
