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

function storefrontStock(productId, variant) {
  if (variant.stock_status) return {stock:variant.stock_status, confirmedOn:null};
  if (availabilityFor(productId, variant.size)) return {stock:'in_stock', confirmedOn:snapshot.confirmed_on};
  return {stock:null, confirmedOn:null};
}

function stockText(status) {
  if (status === 'in_stock') return 'Available to order';
  if (status === 'out_of_stock') return 'Out of stock';
  return status ? 'Unavailable' : 'Stock unconfirmed';
}

module.exports = {availabilityFor, availabilityConfirmedOn:snapshot.confirmed_on, storefrontStock, stockText};
