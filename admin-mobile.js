(() => {
  'use strict';
  const auth = window.PureAdminAuth, $ = id => document.getElementById(id), home = document.body.dataset.mobilePage === 'home';
  let generation = 0, loading = false;
  const number = new Intl.NumberFormat();
  function message(text) { $('pm-notice').textContent = text || ''; $('pm-notice').hidden = !text; }
  function money(cents, currency) { try { return new Intl.NumberFormat(undefined, { style: 'currency', currency, currencyDisplay: 'code' }).format(cents / 100); } catch { return number.format(cents / 100) + ' ' + currency; } }
  function clear() { generation++; loading = false; if (home) { $('pm-app').hidden = true; $('pm-login').hidden = false; $('pm-recent').replaceChildren(); for (const id of ['pm-paid','pm-orders','pm-fulfillment','pm-pending']) $(id).textContent = '—'; } else $('pm-menu').hidden = true; }
  function renderOrders(orders) {
    const list = $('pm-recent'); list.replaceChildren();
    for (const order of orders.filter(value => value.source !== 'research_subscription').slice(0, 5)) {
      const row = document.createElement('a'); row.className = 'pm-row'; row.href = '/admin-orders.html';
      const main = document.createElement('div'); main.className = 'pm-row-main';
      const title = document.createElement('strong'); title.textContent = order.order_number || 'Order';
      const subtitle = document.createElement('small'); subtitle.textContent = String(order.fulfillment_status || 'unfulfilled').replaceAll('_', ' ');
      const value = document.createElement('span'); value.className = 'pm-row-value'; value.textContent = money(order.total_cents || 0, order.currency || 'USD');
      main.append(title, subtitle); row.append(main, value); list.append(row);
    }
    if (!list.childElementCount) { const empty = document.createElement('p'); empty.className = 'pm-empty'; empty.textContent = 'No orders in this period.'; list.append(empty); }
  }
  async function load() {
    if (!home || loading || !auth.authenticated || !auth.canAccess('orders')) return;
    const ticket = generation; loading = true; $('pm-refresh').disabled = true; $('pm-range').disabled = true; message('');
    const query = new URLSearchParams({ status: 'all', page_size: '10', mobile_summary: '1' });
    const days = Number($('pm-range').value); if (days > 0) query.set('from', new Date(Date.now() - days * 86400000).toISOString());
    try {
      const response = await auth.fetch('/api/admin-orders?' + query); const data = await response.json();
      if (ticket !== generation || !auth.authenticated) return;
      if (!response.ok || !data.overview) throw new Error(data.error || 'Your overview could not load.');
      const value = data.overview;
      $('pm-orders').textContent = number.format(value.orders); $('pm-fulfillment').textContent = number.format(value.needs_fulfillment); $('pm-pending').textContent = number.format(value.pending_payment);
      $('pm-paid').replaceChildren();
      if (!value.paid_order_value.length) $('pm-paid').textContent = '—';
      for (const [index, total] of value.paid_order_value.entries()) { const item = document.createElement(index ? 'small' : 'span'); item.textContent = money(total.total_cents, total.currency); $('pm-paid').append(item); }
      renderOrders(data.orders || []); $('pm-updated').textContent = 'Updated ' + new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date());
    } catch (error) { if (ticket === generation && auth.authenticated) { message(error.message || 'Connection interrupted. Tap Refresh to try again.'); $('pm-updated').textContent = 'Refresh needed'; } }
    finally { if (ticket === generation) { loading = false; $('pm-refresh').disabled = false; $('pm-range').disabled = false; } }
  }
  async function open() {
    if (!auth.authenticated) return;
    if (home) { $('pm-login').hidden = true; $('pm-app').hidden = false; } else { $('pm-menu').hidden = false; $('pm-username').textContent = auth.username; $('pm-role').textContent = auth.role === 'ADMIN' ? 'Administrator' : 'Team'; }
    $('pm-profile').textContent = auth.username.slice(0, 2).toUpperCase();
    for (const node of document.querySelectorAll('[data-admin-workspace]')) node.hidden = !auth.canAccess(node.dataset.adminWorkspace);
    if (home) await load();
  }
  window.addEventListener('pure-admin-auth-change', () => { if (!auth.authenticated) { clear(); if (!home) location.replace('/admin-mobile-home.html'); } else void open(); });
  window.addEventListener('pure-studio-foreground', () => { void auth.refresh().then(() => { if (auth.authenticated) return open(); }).catch(() => message('Reconnect to refresh your workspace.')); });
  if (home) {
    auth.bindForm({ form: $('pm-login-form'), heading: $('pm-login-heading'), description: $('pm-login-description'), status: $('pm-login-status'), error: $('pm-login-error'), workspace: 'orders', onAuthenticated: open });
    $('pm-refresh').onclick = () => void load(); $('pm-range').onchange = () => { if (!loading) { generation++; void load(); } };
  } else {
    $('pm-logout').onclick = async () => { try { await auth.logout(); location.replace('/admin-mobile-home.html'); } catch (error) { message(error.message); } };
    auth.ready().then(value => value ? open() : location.replace('/admin-mobile-home.html')).catch(error => message(error.message));
  }
})();
