'use strict';

// Values describe recorded orders, not processor settlements or net revenue.
function summarizeMobileOrders(orders) {
  const actual = orders.filter(order => order.source !== 'research_subscription');
  const totals = new Map();
  let paid = 0, pending = 0, fulfillment = 0;
  for (const order of actual) {
    if (order.payment_status === 'paid') {
      paid++;
      const currency = String(order.currency || 'USD').toUpperCase();
      if (/^[A-Z]{3}$/.test(currency) && Number.isSafeInteger(order.total_cents) && order.total_cents >= 0) totals.set(currency, (totals.get(currency) || 0) + order.total_cents);
      if (!order.archived && ['unfulfilled', 'processing', 'awaiting_supplier', 'partially_shipped'].includes(order.fulfillment_status)) fulfillment++;
    }
    if (!order.archived && order.payment_status === 'pending' && order.fulfillment_status !== 'canceled') pending++;
  }
  return { orders: actual.length, paid_orders: paid, pending_payment: pending, needs_fulfillment: fulfillment, paid_order_value: [...totals].sort(([a], [b]) => a.localeCompare(b)).map(([currency, total_cents]) => ({ currency, total_cents })) };
}

module.exports = { summarizeMobileOrders };
