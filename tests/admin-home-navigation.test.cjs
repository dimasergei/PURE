'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const root = path.join(__dirname, '..');
const authSource = fs.readFileSync(path.join(root, 'admin-auth.js'), 'utf8');
const shellSource = fs.readFileSync(path.join(root, 'admin-experience.js'), 'utf8');

for (const existing of [false, true]) test(`Home navigation follows authenticated workspace access (${existing ? 'pre-existing' : 'injected'} link)`, async t => {
  const dom = new JSDOM(`<main id="orders-view"><header class="admin-brandbar"><nav class="admin-nav">${existing ? '<a class="admin-nav-link" data-admin-workspace="home" href="/admin-home.html">Home</a>' : ''}<a class="admin-nav-link" data-admin-workspace="orders" href="/admin-orders.html">Orders</a></nav></header><section id="admin-orders-section"><div id="fulfillment-hub"></div></section></main>`, {
    url: 'https://getpurelabs.com/admin-orders.html', runScripts: 'outside-only'
  });
  t.after(() => dom.window.close());
  const { window } = dom;
  let session = { authenticated: false };
  const identity = (role, workspaces) => ({ authenticated: true, role, workspaces,
    username: role === 'ADMIN' ? 'ownerfixture' : 'teamfixture', csrf_token: 'fixture-csrf', can_manage_team: false });
  window.Headers = Headers;
  window.matchMedia = () => ({ matches: false, addEventListener() {} });
  window.fetch = async (_url, options = {}) => {
    if (options.body && JSON.parse(options.body).action === 'logout') session = { authenticated: false };
    return { ok: true, status: 200, async json() { return session; } };
  };
  window.eval(authSource);
  window.eval(shellSource);
  window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
  await window.PureAdminAuth.ready();
  const home = window.document.querySelector('[data-admin-workspace="home"]');
  assert.equal(window.document.querySelectorAll('[data-admin-workspace="home"]').length, 1);
  assert.equal(home.hidden, true, 'hidden before sign-in');
  session = identity('ADMIN', ['home', 'orders', 'inventory']);
  await window.PureAdminAuth.refresh();
  assert.equal(home.hidden, false, 'visible after ADMIN signs in');
  session = identity('TEAM', ['orders', 'inventory']);
  await window.PureAdminAuth.refresh();
  assert.equal(home.hidden, true, 'hidden when effective identity changes to TEAM');
  session = identity('ADMIN', ['orders', 'inventory']);
  await window.PureAdminAuth.refresh();
  assert.equal(home.hidden, true, 'ADMIN role alone cannot override missing Home workspace grant');
  session = identity('ADMIN', ['home', 'orders', 'inventory']);
  await window.PureAdminAuth.refresh();
  assert.equal(home.hidden, false, 'visible again after return to authorized ADMIN');
  await window.PureAdminAuth.logout();
  assert.equal(home.hidden, true, 'hidden after confirmed logout despite generic access UI reset');
});
