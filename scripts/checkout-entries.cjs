'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');

const entries = [
  {file:'retail-order-review.html', route:'/checkout', title:'Checkout', back:'/cart', label:'Your cart', status:'Loading your cart and delivery options…'},
  {file:'bulk-order-review.html', route:'/bulk-orders/checkout', title:'Bulk checkout', back:'/bulk-orders', label:'Bulk orders', status:'Loading your bulk selections and delivery options…'},
];

function publishCheckoutEntries(out) {
  const shell = fs.readFileSync(path.join(out,'account.html'),'utf8');
  for (const entry of entries) {
    const dom = new JSDOM(shell);
    const doc = dom.window.document;
    const root = doc.getElementById('account-root');
    if (!root || !doc.querySelector('script[src*="checkout-reference.js"]') || !doc.querySelector('script[src*="account.js"]')) {
      throw Error('The compiled checkout runtime is incomplete.');
    }
    doc.body.classList.add('ap-checkout-page');
    doc.title = entry.title + ' | PURE';
    const canonical = new URL(entry.route,'https://getpurelabs.com').href;
    doc.querySelector('link[rel="canonical"]')?.setAttribute('href',canonical);
    doc.querySelector('meta[property="og:url"]')?.setAttribute('content',canonical);
    for (const meta of doc.querySelectorAll('meta[property="og:title"],meta[name="twitter:title"]')) meta.content = doc.title;
    for (const meta of doc.querySelectorAll('meta[name="description"],meta[property="og:description"],meta[name="twitter:description"]')) meta.content = entry.title+' for your PURE order.';
    root.innerHTML = '<section id="direct-checkout-root"><div class="pl-checkout-start"><nav aria-label="Checkout navigation"><a href="'+entry.back+'">← '+entry.label+'</a></nav><h1>'+entry.title+'</h1><p data-checkout-loading role="status">'+entry.status+'</p></div></section>';
    fs.writeFileSync(path.join(out,entry.file),dom.serialize());
    dom.window.close();
  }
}

if (require.main === module) publishCheckoutEntries(path.resolve(process.argv[2] || 'public-build'));
module.exports = {publishCheckoutEntries};
