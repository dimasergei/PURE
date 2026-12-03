'use strict';

const {isPickupOrder} = require('./pickup-order');

// Project only the public collection details from the recorded order. The buyer's
// contact or billing address is never a pickup destination.
function pickupInfo(order) {
  if (!isPickupOrder(order)) return null;
  const {ADDRESS, TIMEZONE, slotLabel} = require('./local-pickup');
  const snapshot = [order.request_data?.pickup, order.pricing?.pickup]
    .find(value => value?.location_id === 'waterloo') || {};
  const start = snapshot.start || snapshot.scheduled_at;
  const window = snapshot.label || (start && Number.isFinite(Date.parse(start)) && slotLabel(start));
  return {
    name: 'Free Waterloo pickup',
    label: window ? String(window) + (/Toronto|Eastern|\bE[SD]?T\b/i.test(window) ? '' : ' (Toronto time)') : 'Pickup time unavailable',
    address: typeof snapshot.address === 'string' && snapshot.address.trim() ? snapshot.address : ADDRESS,
    timezone: TIMEZONE
  };
}

module.exports = {pickupInfo};
