'use strict';

const proof = require('./preview-offer-proof.json');

// A preview can display the verified campaign while its isolated checkout
// lacks credentials. This proof never enters a cart, invoice, or order request.
module.exports = function attachPreviewOffer(document) {
  if (require('../config/checkout.json').promotions.paused) return;
  if (process.env.VERCEL_ENV === 'production') return;
  const expires = Date.parse(proof.endsAt);
  if (!Number.isFinite(expires) || expires <= Date.now()) return;
  const tag = document.createElement('script');
  tag.type = 'application/json';
  tag.id = 'ob-preview-offer-proof';
  tag.setAttribute('data-obsidian', '');
  tag.textContent = JSON.stringify(proof).replace(/</g, '\\u003c');
  document.head.append(tag);
};
