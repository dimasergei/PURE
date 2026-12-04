'use strict';
const fs = require('node:fs');
const path = require('node:path');

// This document is shared with retail and bulk checkout. Select only customer
// account routes before first paint and leave checkout authentication to checkout.
function enterAccount() {
  const html = document.documentElement;
  if (html.dataset.pureFinish) return;
  const route = location.pathname.replace(/\/$/, '').replace(/^\/my-account(?=\/|$)/, '/account');
  const matches = /^\/account(?:\/([^/]+)(?:\/.*)?)?$/.exec(route);
  const monthly = route === '/monthly-orders' || route === '/subscribe-and-save/checkout';
  if (!matches && !monthly) return;
  const aliases = { purchases: 'orders', tracking: 'orders' };
  const tab = monthly ? 'subscription' : matches[1] || 'overview';
  html.dataset.pureAccount = aliases[tab] || tab;
  const client = document.createElement('script');
  client.src = '/obsidian/account-finish.js';
  document.head.append(client);
  if (window !== window.parent) html.dataset.accountSheet = '';
  if (['login','signup','reset-password'].includes(tab)) html.dataset.accountAuth = '';

}

module.exports = function finishAccount(outputDir) {
  const target = path.join(outputDir, 'obsidian');
  for (const file of ['account-finish.css','account-finish.js','account-views.css']) {
    fs.copyFileSync(path.join(__dirname, file), path.join(target, file));
  }
  for (const file of ['account.html','monthly-orders.html']) {
    const filename = path.join(outputDir, file);
    const source = fs.readFileSync(filename,'utf8');
    if (source.includes('id="pure-account-finish"')) continue;
    if (!source.includes('</head>')) throw Error('Missing account document head in '+file);
    // Both sheets are scoped to the account route markers set by enterAccount.
    const styles = '<link rel="stylesheet" href="/obsidian/account-finish.css"><link rel="stylesheet" href="/obsidian/account-views.css">';
    const assets = styles + '<script id="pure-account-finish">(' + enterAccount.toString() + ')()</script>';
    fs.writeFileSync(filename,source.replace('</head>',assets+'</head>'));
  }
};
