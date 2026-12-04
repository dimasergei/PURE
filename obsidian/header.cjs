'use strict';
const sections = [
  ['Peptides','catalog'], ['Testing','/coas'], ['Bulk Orders','bulk-orders'], ['Subscribe &amp; Save','subscribe'],
  ['Partner','partner'], ['Contact Us','contact']
];
module.exports = function header({ home = true, mainId = 'ob-main' } = {}){
  const prefix = home ? '' : '/';
  const links = sections.map(([label, target]) => target.startsWith('/')
    ? `<a href="${target}">${label}</a>`
    : `<a href="${prefix}#${target}" data-ob-nav="${target}">${label}</a>`).join('');
  const accountLinks = [['Overview','/my-account'],['Orders','/account/purchases'],['Track','/account/purchases?view=tracking'],['Profile','/account/profile']]
    .map(([label,href]) => `<a href="${href}">${label}</a>`).join('');
  return `<a class="ob-skip" href="#${mainId}">Skip to content</a>
  <header class="ob-header" id="ob-header"><div class="ob-header-inner">
    <a class="ob-wordmark" href="${prefix}#hero" aria-label="PURE home"><img src="/assets/pure-wordmark.svg" alt="PURE" width="104" height="24"></a>
    <nav class="ob-nav" aria-label="Main navigation">${links}</nav>
    <div class="ob-header-actions">
    <button type="button" class="ob-header-search" data-action="search" aria-label="Search" aria-haspopup="dialog" aria-controls="ap-search-dialog" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg></button>
    <div class="ob-account" data-header-menu>
    <button type="button" class="ob-account-trigger" data-menu-trigger aria-label="My account" aria-expanded="false" aria-controls="ap-account-menu"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/></svg></button>
    <nav id="ap-account-menu" class="ap-header-popover" aria-label="Account" hidden>${accountLinks}</nav></div>
    <a href="/cart" class="ob-bag" data-commerce-open aria-label="View shopping bag">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8.5h14l1.1 12H3.9l1.1-12ZM8.5 9V6a3.5 3.5 0 0 1 7 0v3"/></svg><span data-commerce-count></span></a>
    <button class="ob-menu" aria-expanded="false" aria-label="Open menu" aria-controls="ob-menu-panel" type="button"><i></i><i></i></button></div></div>
    <div id="ob-menu-panel" hidden><nav aria-label="Mobile navigation">${links}</nav></div>
    </header>`;
};
