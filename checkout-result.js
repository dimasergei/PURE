(async () => {
  const title = document.querySelector('#confirm-title');
  const message = document.querySelector('#confirm-message');
  const card = document.querySelector('.confirm-card');
  const primary = document.querySelector('#receipt-primary');
  const details = document.querySelector('#order-details');
  const orderId = document.querySelector('#order-id');
  const paymentStatus = document.querySelector('#payment-status');
  const orderTotal = document.querySelector('#order-total');

  document.querySelector('#year').textContent = new Date().getFullYear();

  const sessionId = new URLSearchParams(location.search).get('session_id');

  if (!sessionId) {
    card.dataset.receiptState = 'missing';
    title.textContent = 'Missing checkout reference';
    message.textContent =
      'We could not find the checkout session associated with this order.';
    return;
  }

  const formatMoney = (cents, currency = 'USD') =>
    new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency
    }).format(cents / 100);

  const showPaid = (data) => {
    card.dataset.receiptState = 'paid';
    title.textContent = 'Payment successful';
    message.textContent =
      'Your payment is confirmed. Keep your order number for tracking and support.';

    orderId.textContent =
      data.order_number || data.order_id || 'Confirmed';

    paymentStatus.textContent = 'Paid';

    orderTotal.textContent = formatMoney(
      data.total_cents,
      data.currency || 'USD'
    );

    details.hidden = false;
  };

  const showPending = () => {
    card.dataset.receiptState = 'pending';
    title.textContent = 'Payment confirmation pending';
    message.textContent =
      'We are still confirming your payment. Please do not submit the order again. Your cart has been retained.';
  };

  const showFailed = (status) => {
    card.dataset.receiptState = status;
    primary.href = '/cart';
    primary.textContent = 'Return to cart';
    title.textContent =
      status === 'expired' ? 'Checkout expired' : 'Payment unsuccessful';

    message.textContent =
      'Your checkout session is no longer active. Your cart has been retained, so you can return to the shop and try again.';
  };

  function unavailable() {
    card.dataset.receiptState = 'unavailable';
    title.textContent = 'Receipt unavailable';
    message.textContent = 'We could not verify this checkout reference here. Check your order email or contact order support before placing another order.';
  }

  let confirmedPending = false;
  for (let attempt = 0; attempt < 15; attempt += 1) {
    try {
      const response = await fetch(
        `/api/order-status?session_id=${encodeURIComponent(sessionId)}`
      );

      if (response.status === 400 || response.status === 404) {
        unavailable();
        return;
      }
      if (!response.ok) {
        throw new Error('Status unavailable');
      }

      const data = await response.json();

      confirmedPending = data.status === 'pending' || data.status === 'processing';

      if (data.status === 'paid') {
        showPaid(data);
        return;
      }

      if (data.status === 'failed' || data.status === 'expired') {
        showFailed(data.status);
        return;
      }
    } catch (error) {
      // Continue polling while Stripe processes the payment.
    }

    await new Promise((resolve) => setTimeout(resolve, 2000));
  }

  if (confirmedPending) showPending();
  else unavailable();
})();
