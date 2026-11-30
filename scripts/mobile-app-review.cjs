#!/usr/bin/env node
'use strict';

// Synthetic layout review only. Every page request is fulfilled locally; no
// production session, live API, external resource or mutation is permitted.
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const output = path.resolve(process.env.PURE_UI_OUTPUT || path.join(root, 'build', 'mobile-review'));
const origin = 'https://getpurelabs.com';
const orders = [
  { id: '00000000-0000-4000-8000-000000000001', order_number: 'P00001024', source: 'store', kind: 'goods', customer_name: 'Sample Customer', customer_email: 'sample@example.test', created_at: '2026-11-29T19:15:00Z', payment_status: 'paid', fulfillment_status: 'unfulfilled', total_cents: 12900, currency: 'USD', archive_eligible: true, store_order_items: [{ product_name: 'Example item', variant_size: '10 mg', quantity: 2 }] },
  { id: '00000000-0000-4000-8000-000000000002', order_number: 'P00001023', source: 'store', kind: 'goods', customer_name: 'Another Customer', customer_email: 'another@example.test', created_at: '2026-11-29T14:00:00Z', payment_status: 'pending', fulfillment_status: 'unfulfilled', total_cents: 7995, currency: 'CAD', archive_eligible: false, store_order_items: [] },
  { id: '00000000-0000-4000-8000-000000000003', order_number: 'P00001022', source: 'store', kind: 'goods', customer_name: 'Example Customer', customer_email: 'example@example.test', created_at: '2026-11-28T17:30:00Z', payment_status: 'paid', fulfillment_status: 'shipped', total_cents: 8500, currency: 'USD', archive_eligible: true, store_order_items: [] }
];
// Inventory's real list contract is {items: [...]}; costs are decimal units,
// quantities/minimum are integers, and item versions are optimistic-lock IDs.
const items = [
  { id: '00000000-0000-4000-8000-000000000010', sku: 'EXAMPLE-10', product_name: 'Example stock item', strength: '10 mg', quantity: 36, minimum: 5, unit: 'vial', unit_cost: 12, currency: 'USD', location: 'Shelf A', notes: '', archived: false, version: 1 },
  { id: '00000000-0000-4000-8000-000000000011', sku: 'OTHER-5', product_name: 'Second stock item', strength: '5 mg', quantity: 3, minimum: 5, unit: 'vial', unit_cost: 8, currency: 'USD', location: 'Shelf B', notes: '', archived: false, version: 1 }
];
const mime = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.woff': 'font/woff', '.woff2': 'font/woff2', '.json': 'application/json', '.ico': 'image/x-icon' };
const cases = [
  ['home', 'admin-mobile-home.html', 'ADMIN'],
  ['menu', 'admin-mobile-menu.html', 'ADMIN'],
  ['orders', 'admin-orders.html', 'ADMIN'],
  ['products', 'admin-inventory.html', 'ADMIN'],
  ['products-saved-light', 'admin-inventory.html', 'ADMIN', 'light'],
  ['team-menu', 'admin-mobile-menu.html', 'TEAM']
];

async function runCase(browser, nativeBootstrap, name, filename, role, savedTheme = 'dark') {
  const context = await browser.newContext({ viewport: { width: 390, height: 690 }, screen: { width: 390, height: 690 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, colorScheme: 'dark', serviceWorkers: 'block' });
  const errors = [], requests = [], blocked = [], missingAssets = [], unmockedApi = [];
  const result = { name, filename, role, savedTheme, synthetic: true, metrics: null, errors, blocked, missingAssets, unmockedApi, requests };
  try {
    await context.addInitScript({ content: `
      if (location.origin === ${JSON.stringify(origin)}) {
        localStorage.setItem('pure-admin-theme', ${JSON.stringify(savedTheme)});
        window.webkit = {messageHandlers:{pureApp:{postMessage(){}}}};
      }
      ${nativeBootstrap}
    ` });
    await context.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url());
      const respond = (status, data) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
      if (url.origin !== origin) {
        blocked.push({ method: request.method(), url: url.origin + url.pathname });
        return respond(404, { error: 'Synthetic preview blocks external network requests.' });
      }
      if (request.method() !== 'GET') {
        blocked.push({ method: request.method(), url: url.pathname });
        return respond(405, { error: 'Synthetic preview blocks mutations.' });
      }
      if (url.pathname.startsWith('/api/')) {
        requests.push({ method: request.method(), path: url.pathname + url.search });
        if (url.searchParams.get('admin_auth') === 'session') {
          return respond(200, { authenticated: true, csrf_token: 'synthetic-preview-token', expires_at: '2099-01-01T00:00:00Z', role, username: role === 'ADMIN' ? 'previewadmin' : 'previewteam', workspaces: role === 'ADMIN' ? ['orders', 'marketing', 'inventory', 'studio'] : ['orders', 'inventory'], password_configured: true, can_manage_team: false });
        }
        if (url.pathname === '/api/admin-orders') {
          return respond(200, { orders, pagination: { page: 1, page_size: 25, total: orders.length, has_previous: false, has_next: false }, overview: { orders: 3, needs_fulfillment: 1, pending_payment: 1, paid_order_value: [{ currency: 'USD', total_cents: 21400 }] } });
        }
        if (url.searchParams.get('inventory') === '1') return respond(200, { items });
        if (url.pathname.includes('notification') || url.searchParams.get('view') === 'notifications') return respond(200, { notifications: [], pagination: { total: 0 } });
        unmockedApi.push(url.pathname + url.search);
        return respond(404, { error: 'Synthetic preview has no fixture for this endpoint.' });
      }
      let local;
      try { local = path.resolve(root, '.' + decodeURIComponent(url.pathname)); }
      catch { return respond(400, { error: 'Invalid preview path.' }); }
      if (!local.startsWith(root + path.sep) || !mime[path.extname(local)]) return respond(404, { error: 'Unavailable preview resource.' });
      try { return await route.fulfill({ status: 200, contentType: mime[path.extname(local)], body: await fs.readFile(local) }); }
      catch { missingAssets.push(url.pathname); return respond(404, { error: 'Missing local preview asset.' }); }
    });
    if (typeof context.routeWebSocket === 'function') await context.routeWebSocket('**/*', socket => socket.close());
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(origin + '/' + filename, { waitUntil: 'networkidle', timeout: 20000 });
    await page.waitForTimeout(350);
    result.metrics = await page.evaluate(() => {
      const visible = element => { const rect = element.getBoundingClientRect(), style = getComputedStyle(element); return rect.width > 0 && rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden'; };
      return {
        viewport: innerWidth, documentWidth: document.documentElement.scrollWidth, documentHeight: document.documentElement.scrollHeight,
        nativeFlag: document.documentElement.dataset.pureNative, role: window.PureAdminAuth?.role, authenticated: window.PureAdminAuth?.authenticated,
        canvas: { root: getComputedStyle(document.documentElement).backgroundColor, body: getComputedStyle(document.body).backgroundColor, colorScheme: getComputedStyle(document.documentElement).colorScheme, panel: getComputedStyle(document.documentElement).getPropertyValue('--ap-panel').trim() },
        sidebars: [...document.querySelectorAll('.ap-workspace-sidebar,.ap-sidebar-toggle,.ap-nav-backdrop')].map(element => ({ class: element.className, display: getComputedStyle(element).display, visibility: getComputedStyle(element).visibility, width: element.getBoundingClientRect().width })),
        visibleActions: [...document.querySelectorAll('button,a')].filter(visible).slice(0, 60).map(element => ({ id: element.id, text: (element.innerText || element.getAttribute('aria-label') || '').trim().slice(0, 60), disabled: element.disabled === true })),
        outside: [...document.querySelectorAll('button,input,select,a')].filter(element => { const rect = element.getBoundingClientRect(); return visible(element) && (rect.left < -0.5 || rect.right > innerWidth + 0.5); }).slice(0, 20).map(element => ({ tag: element.tagName, id: element.id, text: element.innerText?.trim().slice(0, 55), left: element.getBoundingClientRect().left, right: element.getBoundingClientRect().right }))
      };
    });
    if (errors.length) result.failure = 'Page errors: ' + errors.join('; ');
    if (result.metrics.documentWidth > result.metrics.viewport + 1) result.failure = 'The mobile page overflows its viewport.';
    if (result.metrics.canvas.colorScheme !== 'dark' || result.metrics.canvas.root !== 'rgb(8, 8, 8)' || result.metrics.canvas.body !== 'rgb(8, 8, 8)') result.failure = 'The installed-app canvas did not stay dark.';
    const png = path.join(output, name + '.png');
    await page.screenshot({ path: png, fullPage: false });
    result.screenshot = path.relative(root, png);
    if (result.metrics.documentHeight > 690) await page.screenshot({ path: path.join(output, name + '-full.png'), fullPage: true });
    const jpeg = await page.screenshot({ type: 'jpeg', quality: 45, fullPage: false });
    process.stdout.write('PURE_UI_IMAGE:' + name + ':' + jpeg.toString('base64') + '\n');
  } catch (error) { result.failure = String(error.message || error); }
  finally { await context.close(); }
  process.stdout.write('PURE_UI_RESULT:' + JSON.stringify(result) + '\n');
  return result;
}

async function main() {
  await fs.mkdir(output, { recursive: true });
  const swift = await fs.readFile(path.join(root, 'ios/PureStudio/StudioWebSession.swift'), 'utf8');
  const match = swift.match(/let script = """\n([\s\S]*?)\n        """/);
  if (!match) throw new Error('The native document-start script could not be located.');
  const nativeBootstrap = match[1].split('\n').map(line => line.replace(/^        /, '')).join('\n');
  const browser = await chromium.launch({ headless: true, ...(process.env.PURE_CHROME_PATH ? { executablePath: process.env.PURE_CHROME_PATH } : {}), args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const results = [];
  try { for (const values of cases) results.push(await runCase(browser, nativeBootstrap, ...values)); }
  finally { await browser.close(); }
  await fs.writeFile(path.join(output, 'results.json'), JSON.stringify(results, null, 2) + '\n');
  // This covers synthetic phone layout, not signed or authenticated iPhone use.
  if (results.some(result => result.failure)) process.exitCode = 1;
}
main().catch(error => { process.stdout.write('PURE_UI_RESULT:' + JSON.stringify({ fatal: String(error.message || error), synthetic: true }) + '\n'); process.exitCode = 1; });
