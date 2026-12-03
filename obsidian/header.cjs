'use strict';
const sections = [
  ['Products','products'], ['Bulk Orders','bulk-orders'], ['Subscribe &amp; Save','subscribe'],
  ['Partner','partner'], ['Contact Us','contact']
];
module.exports = function header(){
  const links = sections.map(([label,id]) => `<a href="#${id}" data-ob-nav="${id}">${label}</a>`).join('');
  return `<a class="ob-skip" href="#products">Skip to products</a>
  <header class="ob-header" id="ob-header"><div class="ob-header-inner">
    <a class="ob-wordmark" href="#hero" aria-label="PURE home"><img src="/assets/pure-wordmark.svg" alt="PURE" width="104" height="24"></a>
    <nav class="ob-nav" aria-label="Main navigation">${links}</nav>
    <div class="ob-header-actions"><a href="/cart" class="ob-bag" data-commerce-open aria-label="View shopping bag">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8.5h14l1.1 12H3.9l1.1-12ZM8.5 9V6a3.5 3.5 0 0 1 7 0v3"/></svg><span data-commerce-count></span></a>
    <button class="ob-menu" aria-expanded="false" aria-label="Open menu" aria-controls="ob-menu-panel" type="button"><i></i><i></i></button></div></div>
    <div id="ob-menu-panel" hidden><nav aria-label="Mobile navigation">${links}</nav></div>
    <div class="ob-readline" aria-hidden="true"></div></header>`;
};
