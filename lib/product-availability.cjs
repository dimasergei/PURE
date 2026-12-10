'use strict';

// This is a dated owner confirmation, not a live inventory count. Its exact
// pairs are deliberately independent of the current catalog and future sizes.
const snapshot = require('../config/catalog-availability-20261209.json');
const key = (productId, size) => JSON.stringify([productId, size]);
const confirmed = new Set(snapshot.variants.map(variant => key(variant.product_id, variant.size)));
if (confirmed.size !== snapshot.variants.length || snapshot.availability !== 'https://schema.org/InStock') {
  throw Error('Invalid owner-confirmed availability snapshot.');
}

function availabilityFor(productId, size) {
  return confirmed.has(key(productId, size)) ? snapshot.availability : null;
}

module.exports = {availabilityFor, availabilityConfirmedOn: snapshot.confirmed_on};
