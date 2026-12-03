(async () => {
  const title = document.querySelector('#confirm-title');
  const message = document.querySelector('#confirm-message');
  const details = document.querySelector('#order-details');
  const orderId = document.querySelector('#order-id');
  const paymentStatus = document.querySelector('#payment-status');
  const orderTotal = document.querySelector('#order-total');

  document.querySelector('#year').textContent = new Date().getFullYear();

  const sessionId = new URLSearchParams(location.search).get('session_id');

  if (!sessionId) {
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

  function setAction(id, label, url) {
    const link = document.getElementById(id);
    if (link) {
      link.textContent = label;
      link.href = url;
    }
  }

  const showPaid = (data) => {
    title.textContent = 'Payment successful';
    message.textContent =
      'Your order is confirmed. Look for the confirmation email at the address you used at checkout.';
    setAction('receipt-secondary', 'Track order', '/account/purchases?view=tracking');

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
    title.textContent = 'Payment confirmation pending';
    message.textContent =
      'We are still confirming your payment. Please do not submit the order again. Your cart has been retained.';
  };

  const showFailed = (status) => {
    title.textContent =
      status === 'expired' ? 'Checkout expired' : 'Payment unsuccessful';

    message.textContent =
      'Your checkout session has ended. Open your cart to review the items and try again.';
    setAction('receipt-primary', 'Return to cart', '/cart');
  };

  const showUnavailable = () => {
    title.textContent = 'Receipt unavailable';
    message.textContent = 'We could not verify this checkout reference. Check your order email or contact order support before placing another order.';
  };

  let confirmedPending = false;
  for (let attempt = 0; attempt < 15; attempt += 1) {
    try {
      const response = await fetch(
        `/api/order-status?session_id=${encodeURIComponent(sessionId)}`
      );

      if (response.status === 400 || response.status === 404) {
        showUnavailable();
        return;
      }
      if (!response.ok) {
        throw new Error('Status unavailable');
      }

      const data = await response.json();
      confirmedPending = data.status === 'pending' || data.status === 'processing';

      if (confirmedPending && title.textContent !== 'Payment confirmation pending') showPending();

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
  else showUnavailable();
})();
