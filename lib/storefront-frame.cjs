'use strict';
const {supported_currencies: currencies} = require('../config/display-currencies.json');
const checkout = require('../config/checkout.json');
const primary = [['Products','/shop','shop'],['Testing','/coas','coas'],['Bulk Orders','/bulk-orders','bulk'],['Subscribe & Save','/subscribe-and-save']];
const services = [['Memberships','/memberships'],['Gift cards','/gift-cards'],['Spin & Save','/spin-and-save'],['Local pickup & delivery','/local'],['Partner program','/partner-program']];
const assistance = [['Contact','/contact'],['Track an order','/track-order'],['Frequently asked questions','/faq'],['About PURE','/about']];
const account = [['Overview','/my-account'],['Orders','/account/purchases'],['Track','/track-order'],['Profile','/account/profile']];
const links = rows => rows.map(([label,href,key]) => `<a href="${href}"${key ? ' data-ap-i18n="'+key+'"' : ''}>${label}</a>`).join('');
const paths = {
  menu:'<path d="M3 8h18M3 16h18"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.8"/><path d="m16 16 5 5"/>',
  bag:'<path d="M4 8h16l1 13H3L4 8Z"/><path d="M8 9V6a4 4 0 0 1 8 0v3"/>',
  account:'<circle cx="12" cy="7.5" r="3.8"/><path d="M4 21v-2a8 7 0 0 1 16 0v2"/>',
  close:'<path d="m5 5 14 14M19 5 5 19"/>'
};
function icon(type) {
  return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="square" aria-hidden="true">'+paths[type]+'</svg>';
}
function signature() {
  return '<a class="atlas-signature" href="/" aria-label="PURE home"><span class="atlas-mark" aria-hidden="true"><i></i><i></i><i></i></span><img src="/assets/pure-wordmark-white.png" width="640" height="148" alt=""></a>';
}
function currency(id,statusId) {
  return `<div class="pure-currency-control"><label class="ap-sr" for="${id}" data-currency-control-label>Display currency</label><span class="pure-currency-picker"><span aria-hidden="true" data-display-currency="code">USD</span><select id="${id}" data-currency-select aria-describedby="${statusId}"><option value="auto">Automatic (USD)</option>${currencies.map(code=>'<option value="'+code+'">'+code+'</option>').join('')}</select></span><p id="${statusId}" class="ap-sr" data-currency-status role="status" aria-live="polite">Catalog prices in USD.</p></div>`;
}
const offerButton = '<button class="atlas-offers-toggle" type="button" data-atlas-offers aria-haspopup="dialog" aria-controls="atlas-offers">Current offers</button>';
function offers() {
  const code=checkout.promotions.coupon, percent=checkout.promotions.coupon_discount_bps/100;
  const dollars=(checkout.free_shipping_threshold_cents/100).toLocaleString('en-US');
  return `<dialog class="ap-announcement atlas-sheet" id="atlas-offers" aria-labelledby="atlas-offers-title" data-free-shipping-cents="${checkout.free_shipping_threshold_cents}">
  <div class="atlas-sheet-head"><h2 id="atlas-offers-title">Current offers</h2><button type="button" data-atlas-offers-close aria-label="Close offers" autofocus>${icon('close')}</button></div>
  <div class="atlas-offer-list"><div class="pure-offer-trigger atlas-offer-row" data-default-offer><div><strong>${percent}% off merchandise</strong><p>Apply the code at checkout.</p><a class="pure-offer-action" href="/shop">Shop products ↗</a></div><button type="button" class="pure-offer-free atlas-code" data-copy-offer="${code}" aria-label="Copy code ${code}"><span>${code}</span></button><span class="ap-sr" role="status" data-offer-status></span></div>
  <a class="atlas-offer-row pure-shipping-slide" href="/shipping-policy"><div><strong class="pure-offer-buy">Free shipping</strong><p>Qualifying merchandise orders after discounts.</p></div><b class="pure-offer-free"><span class="pure-price" data-usd-cents="${checkout.free_shipping_threshold_cents}" data-price-code="false" data-price-base="false" data-price-trim-whole="true"><span class="pure-price-value">$${dollars}</span></span>+</b></a></div></dialog>`;
}
function menu() {
  return `<dialog id="ap-mobile-menu" class="ap-mobile-menu atlas-menu" aria-label="Site menu">
  <div class="atlas-menu-head">${signature()}<button type="button" data-mobile-menu-close aria-label="Close navigation" autofocus>${icon('close')}</button></div>
  <div class="atlas-menu-body"><nav class="atlas-menu-primary" aria-label="Shop and testing">${links(primary)}</nav>
  <div class="atlas-menu-secondary"><nav aria-label="Services">${links(services)}</nav><nav aria-label="Help">${links(assistance)}${offerButton}</nav></div>
  <div class="atlas-menu-utilities"><details class="ap-mobile-menu-account"><summary>My account</summary><div>${links(account)}</div></details><button type="button" data-mobile-menu-cart>Shopping bag</button><div class="ap-mobile-menu-currency"><span>Display currency</span>${currency('mobile-currency-select','mobile-currency-display-status')}</div></div></div></dialog>`;
}
const header = `<a class="ap-skip" href="#ap-main">Skip to content</a>${offers()}
<header id="pure-header" class="ap-header atlas-header"><div class="atlas-toolbar ap-header-main">
  <div class="atlas-home-link">${signature()}</div><nav id="ap-nav" aria-label="Main navigation">${links(primary)}</nav>
  <div class="ap-header-actions atlas-header-tools">${currency('currency-select','currency-display-status')}
  <div class="ap-header-dropdown" data-header-menu><a class="atlas-icon" href="/my-account" aria-label="My account" data-menu-trigger aria-expanded="false" aria-controls="ap-account-menu">${icon('account')}</a><div id="ap-account-menu" class="ap-header-popover" hidden>${links(account)}</div></div>
  <button class="atlas-icon" type="button" data-action="search" aria-label="Search PURE">${icon('search')}</button><button class="atlas-icon atlas-cart-trigger" type="button" data-action="cart" aria-label="Open cart">${icon('bag')}<span class="ap-cart-count" hidden>0</span></button>
  <button class="ap-menu-toggle atlas-icon atlas-menu-trigger" type="button" aria-label="Open navigation" aria-expanded="false" aria-controls="ap-mobile-menu" aria-haspopup="dialog">${icon('menu')}</button></div></div>${menu()}</header>`;
function group(label,rows,extras='') {
  const entries=links(rows)+extras;
  return `<details class="pure-footer-links atlas-footer-mobile"><summary>${label}</summary><div>${entries}</div></details><section class="pure-footer-links atlas-footer-desktop"><h2>${label}</h2><div>${entries}</div></section>`;
}
const footer = `<footer id="pure-footer" class="ap-footer atlas-footer"><div class="atlas-footer-grid">
  ${group('Catalog',[...primary,['Memberships','/memberships']],offerButton)}
  ${group('Service',[...assistance,['Gift cards','/gift-cards'],['My account','/my-account']])}
  ${group('Information',[['Shipping','/shipping-policy'],['Returns','/refund-policy'],['Research use','/research-use-policy'],['Privacy','/privacy-policy'],['Terms','/terms-and-conditions'],['Partner program','/partner-program'],['Local pickup & delivery','/local'],['Spin & Save','/spin-and-save']])}
  <section class="atlas-footer-contact" aria-label="Business contact and policies"><h2>Contact</h2><!-- business-contact --></section></div>
  <a href="/" class="atlas-footer-word" aria-label="PURE home"><img src="/assets/pure-wordmark-white.png" width="640" height="148" loading="lazy" alt=""></a><div class="atlas-colophon"><span>© <span id="year">2026</span> PURE</span><span>Laboratory research only. Not for human or animal use.</span><span id="currency-status" class="pure-currency-note" data-display-currency="note">Catalog prices in USD.</span></div></footer>`;
module.exports = { header, footer, icon };
