'use strict';

const fs = require('node:fs');
const path = require('node:path');

module.exports = function commerce() {
  return `<dialog class="oc-sheet" id="oc-workflow" aria-labelledby="oc-title">
    <header class="oc-bar">
      <div class="oc-bar-label"><img class="oc-commerce-brand" src="/assets/pure-wordmark.svg" alt="PURE" width="66" height="16"><h2 id="oc-title">Checkout</h2></div>
      <button type="button" class="oc-workflow-close" aria-label="Close and return to the storefront" autofocus><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
    </header>
    <div class="oc-body"><div class="oc-wait" role="status"><div class="oc-wait-material" hidden><img class="oc-wait-vial" alt="" width="1081" height="1455"></div><span data-oc-wait-label>Opening…</span></div></div>
  </dialog>
  <button type="button" data-action="cart" id="oc-native-cart" hidden tabindex="-1" aria-hidden="true">Open cart</button>`;
};

// Existing clients validate a payment destination before navigating. On an
// embedded storefront the PSP needs the top-level window for wallets and 3DS.
module.exports.prepareCheckout = function prepareCheckout(outputDir) {
  const clients = [
    ['checkout-reference.js', 'location.assign(destination)'],
    ['direct-checkout-client.js', 'location.assign(next)'],
    ['membership-checkout.js', 'location.assign(href)'],
    ['native-pay.js', 'location.assign(paymentDestination(result.redirect_url,model.gateway))'],
    ['monthly-orders.js', 'location.assign(data.payment_path)'],
  ];
  for (const [file, original] of clients) {
    const filename = path.join(outputDir, file);
    const code = fs.readFileSync(filename, 'utf8');
    const args = original.slice('location.assign'.length);
    const routed = '(window.PureStorefrontPaymentNavigate || location.assign.bind(location))' + args;
    if (code.includes(routed)) continue;
    if (code.split(original).length !== 2) throw new Error('Review the updated checkout navigation in ' + file);
    fs.writeFileSync(filename, code.replace(original, routed));
  }
};
