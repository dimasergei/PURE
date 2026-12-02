'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {JSDOM, VirtualConsole} = require('jsdom');
const memberships = require('../membership-experience.js');
const config = require('../config/conversion.json');

// Produce the default, anonymous selection state from the same code that owns its
// controls in a browser. Private drafts and currency preferences are restored on mount.
function initialProgram(route, html, out) {
  const dom = new JSDOM(html, {url:'https://getpurelabs.com/'+route,runScripts:'outside-only',virtualConsole:new VirtualConsole()});
  const w = dom.window;
  try {
    w.localStorage.setItem('ap-age-verified','true');
    w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    w.HTMLDialogElement.prototype.close = function () { this.open = false; };
    w.matchMedia = () => ({matches:false,addEventListener(){},removeEventListener(){}});
    w.scrollTo = () => {};
    w.fetch = () => new Promise(() => {});
    w.AltaConversionConfig = config;
    const scripts = ['products.js','product-images.js','quantity-pricing.js','storefront-v2.js'];
    scripts.push(route==='bulk-orders'?'workspace-v2.js':'subscribe-and-save.js');
    w.eval(scripts.map(name=>fs.readFileSync(path.join(out,name),'utf8')).join('\n'));
    w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
    const isBulk = route==='bulk-orders';
    const main = w.document.querySelector(isBulk?'#ap-main':'#subscribe-and-save-main');
    const state = main.querySelector(isBulk?'#pure-volume':'[data-pss-planner]');
    if (!state || !state.querySelector(isBulk?'[data-bulk-product]':'[data-pss-product]')) throw Error('Incomplete first paint: '+route);
    state.removeAttribute(isBulk?'data-volume-bound':'data-ready');
    return main.innerHTML;
  } finally { w.close(); }
}

function publish(out) {
  const overwrite = (name, pattern, render) => {
    const file = path.join(out,name+'.html');
    const source = fs.readFileSync(file,'utf8');
    if (!pattern.test(source)) throw Error('Missing '+name+' main region');
    fs.writeFileSync(file, source.replace(pattern, (_,opening)=>opening+render(source)+'</main>'));
  };
  overwrite('memberships',/(<main\b[^>]*\bid="ap-main"[^>]*>)[\s\S]*?<\/main>/,()=>memberships.pageMarkup(config));
  overwrite('bulk-orders',/(<main\b[^>]*\bid="ap-main"[^>]*>)[\s\S]*?<\/main>/,html=>initialProgram('bulk-orders',html,out));
  overwrite('subscribe-and-save',/(<main\b[^>]*\bid="subscribe-and-save-main"[^>]*>)[\s\S]*?<\/main>/,html=>initialProgram('subscribe-and-save',html,out));
}
module.exports = {publish};
