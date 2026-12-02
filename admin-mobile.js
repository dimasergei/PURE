(() => {
  'use strict';
  const auth = window.PureAdminAuth, $ = id => document.getElementById(id), home = document.body.dataset.mobilePage === 'home';
  const root = document.documentElement;
  if (!root.dataset.adminInputMode) {
    root.dataset.adminInputMode = 'keyboard';
    document.addEventListener('pointerdown', () => { if (root.dataset.adminInputMode !== 'pointer') root.dataset.adminInputMode = 'pointer'; }, true);
    document.addEventListener('keydown', event => {
      if (root.dataset.adminInputMode !== 'keyboard' && !event.metaKey && !event.ctrlKey && !event.altKey && ['Tab','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End','PageUp','PageDown','Enter',' ','Escape'].includes(event.key)) root.dataset.adminInputMode = 'keyboard';
    }, true);
  }
  let generation = 0, loading = false, overviewTask = null, overviewController = null, foregroundTask = null;
  let loadedAt = 0, loadedRange = '', renderedOrders = '', renderedPaid = '';
  const overviewFreshness = 15000, overviewTimeout = 20000;
  const number = home ? new Intl.NumberFormat() : null, currencies = new Map();
  let updatedTime;
  function text(node, value) { if (node.textContent !== value) node.textContent = value; }
  function message(value) { text($('pm-notice'), value || ''); $('pm-notice').hidden = !value; }
  function money(cents, currency) {
    try {
      if (!currencies.has(currency)) currencies.set(currency, new Intl.NumberFormat(undefined, { style: 'currency', currency, currencyDisplay: 'code' }));
      return currencies.get(currency).format(cents / 100);
    } catch { return number.format(cents / 100) + ' ' + currency; }
  }
  function clear() {
    generation++; overviewController?.abort(); overviewController = null; overviewTask = null; loading = false; loadedAt = 0; loadedRange = ''; renderedOrders = ''; renderedPaid = '';
    if (home) {
      $('pm-app').hidden = true; $('pm-app').setAttribute('aria-busy', 'false'); $('pm-login').hidden = false; $('pm-recent').replaceChildren();
      for (const id of ['pm-paid','pm-orders','pm-fulfillment','pm-pending']) $(id).textContent = '—';
      $('pm-refresh').disabled = false; $('pm-refresh').textContent = 'Refresh'; $('pm-range').disabled = false; $('pm-updated').textContent = 'Loading live orders…';
    } else $('pm-menu').hidden = true;
  }
  function renderOrders(orders) {
    const rows = orders.filter(value => value.source !== 'research_subscription').slice(0, 5).map(order => ({
      title: order.order_number || 'Order',
      status: String(order.fulfillment_status || 'unfulfilled').replaceAll('_', ' '),
      amount: money(order.total_cents || 0, order.currency || 'USD')
    }));
    const signature = JSON.stringify(rows);
    if (signature === renderedOrders) return;
    const list = $('pm-recent'); list.replaceChildren();
    for (const order of rows) {
      const row = document.createElement('a'); row.className = 'pm-row'; row.href = '/admin-orders.html';
      const main = document.createElement('div'); main.className = 'pm-row-main';
      const title = document.createElement('strong'); title.textContent = order.title;
      const subtitle = document.createElement('small'); subtitle.textContent = order.status;
      const value = document.createElement('span'); value.className = 'pm-row-value'; value.textContent = order.amount;
      main.append(title, subtitle); row.append(main, value); list.append(row);
    }
    if (!list.childElementCount) { const empty = document.createElement('p'); empty.className = 'pm-empty'; empty.textContent = 'No orders in this period.'; list.append(empty); }
    renderedOrders = signature;
  }
  function renderPaid(totals) {
    const amounts = totals.map(total => money(total.total_cents, total.currency)), signature = JSON.stringify(amounts);
    if (signature === renderedPaid) return;
    const paid = $('pm-paid'); paid.replaceChildren();
    if (!amounts.length) paid.textContent = '—';
    for (const [index, amount] of amounts.entries()) { const item = document.createElement(index ? 'small' : 'span'); item.textContent = amount; paid.append(item); }
    renderedPaid = signature;
  }
  function load({ force = false } = {}) {
    if (!home || !auth.authenticated || !auth.canAccess('orders')) return Promise.resolve();
    if (overviewTask) return overviewTask;
    if (!force && loadedRange === $('pm-range').value && Date.now() - loadedAt < overviewFreshness) return Promise.resolve();
    const ticket = generation, controller = new AbortController(), range = $('pm-range').value;
    overviewController = controller; loading = true; $('pm-app').setAttribute('aria-busy', 'true'); $('pm-refresh').disabled = true; $('pm-refresh').textContent = 'Refreshing…'; $('pm-range').disabled = true; message('');
    const query = new URLSearchParams({ status: 'all', page_size: '10', mobile_summary: '1' });
    const days = Number(range); if (days > 0) query.set('from', new Date(Date.now() - days * 86400000).toISOString());
    const timer = setTimeout(() => controller.abort(), overviewTimeout);
    const task = Promise.resolve().then(async () => {
      try {
        const aborted = new Promise((resolve, reject) => controller.signal.addEventListener('abort', () => reject(new Error('Overview request aborted.')), { once: true }));
        const { response, data } = await Promise.race([
          (async () => { const response = await auth.fetch('/api/admin-orders?' + query, { signal: controller.signal }); return { response, data: await response.json() }; })(),
          aborted
        ]);
        if (controller.signal.aborted || ticket !== generation || !auth.authenticated) return;
        if (!response.ok || !data.overview) throw new Error(data.error || 'Your overview could not load.');
        const value = data.overview;
        text($('pm-orders'), number.format(value.orders)); text($('pm-fulfillment'), number.format(value.needs_fulfillment)); text($('pm-pending'), number.format(value.pending_payment));
        renderPaid(value.paid_order_value);
        renderOrders(data.orders || []); loadedAt = Date.now(); loadedRange = range;
        updatedTime ||= new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
        text($('pm-updated'), 'Updated ' + updatedTime.format(new Date()));
      } catch (error) {
        if (ticket === generation && auth.authenticated) {
          message(controller.signal.aborted ? 'The update took too long. Tap Refresh to try again.' : error.message || 'Connection interrupted. Tap Refresh to try again.');
          $('pm-updated').textContent = 'Refresh needed';
        }
      } finally {
        clearTimeout(timer);
        if (overviewTask === task) overviewTask = null;
        if (ticket === generation) { overviewController = null; loading = false; $('pm-app').setAttribute('aria-busy', 'false'); $('pm-refresh').disabled = false; $('pm-refresh').textContent = 'Refresh'; $('pm-range').disabled = false; }
      }
    });
    overviewTask = task;
    return task;
  }
  async function open() {
    if (!auth.authenticated) return;
    if (home) { $('pm-login').hidden = true; $('pm-app').hidden = false; text($('pm-workspace-role'), auth.role === 'ADMIN' ? 'ADMIN' : 'TEAM'); } else { $('pm-menu').hidden = false; $('pm-username').textContent = auth.username; $('pm-role').textContent = auth.role === 'ADMIN' ? 'Administrator' : 'Team'; }
    text($('pm-profile'), auth.username.slice(0, 2).toUpperCase());
    for (const node of document.querySelectorAll('[data-admin-workspace]')) { const hidden = !auth.canAccess(node.dataset.adminWorkspace); if (node.hidden !== hidden) node.hidden = hidden; }
    if (home) await load();
  }
  window.addEventListener('pure-admin-auth-change', event => { if (!auth.authenticated) { clear(); if (!home && !event.detail?.transitioning) location.replace('/admin-mobile-home.html'); } else void open(); });
  window.addEventListener('pure-studio-foreground', event => {
    if (foregroundTask) return;
    // Native activation already rechecked the session; Safari activation has not.
    if (event.detail?.authRefreshFailed) { message('Reconnect to refresh your workspace.'); return; }
    foregroundTask = Promise.resolve().then(() => event.detail?.authChecked ? auth.authenticated : auth.refresh())
      .then(() => { if (auth.authenticated) return open(); })
      .catch(() => message('Reconnect to refresh your workspace.'))
      .finally(() => { foregroundTask = null; });
  });
  if (home) {
    auth.bindForm({ form: $('pm-login-form'), heading: $('pm-login-heading'), description: $('pm-login-description'), status: $('pm-login-status'), error: $('pm-login-error'), workspace: 'orders', onAuthenticated: open });
    $('pm-refresh').onclick = () => void load({ force: true }); $('pm-range').onchange = () => { if (!loading) { generation++; void load({ force: true }); } };
  } else {
    $('pm-logout').onclick = async () => { try { await auth.logout(); location.replace('/admin-mobile-home.html'); } catch (error) { message(error.message); } };
    auth.ready().then(value => value ? open() : location.replace('/admin-mobile-home.html')).catch(error => message(error.message));
  }
})();
