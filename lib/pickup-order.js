'use strict';

const PICKUP_FULFILLMENT_MESSAGE = 'This is a local pickup order. Carrier shipping and supplier dispatch are unavailable.';

function isPickupOrder(order) {
  return order?.pricing?.pickup?.location_id === 'waterloo' ||
    order?.request_data?.pickup?.location_id === 'waterloo' ||
    order?.request_data?.checkout?.delivery?.shipping === 'pickup';
}

// Read the checkout snapshot, independent of billing address or payment currency.
async function requireShippableInvoice(db, id) {
  const {data, error} = await db.from('commerce_invoices').select('request_data,pricing').eq('id', id).maybeSingle();
  if (error) throw Object.assign(new Error('Order lookup is unavailable.'), {status:503});
  if (!data) throw Object.assign(new Error('Order not found.'), {status:404});
  if (isPickupOrder(data)) throw Object.assign(new Error(PICKUP_FULFILLMENT_MESSAGE), {status:409, code:'local_pickup'});
}

module.exports = {isPickupOrder, requireShippableInvoice, PICKUP_FULFILLMENT_MESSAGE};
