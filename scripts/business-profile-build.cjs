'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const {aboutContent}=require('../lib/business-profile.cjs');
const local=require('../config/local-presence.json');
const styles=`.pure-business-main{padding-block:44px 64px;color:#111}.pure-business-intro{max-width:82ch}.pure-business-intro h1{font-size:clamp(34px,5vw,56px);line-height:1.08;letter-spacing:-.04em;margin:14px 0 24px}.pure-business-main p,.pure-business-main dd{line-height:1.7}.pure-business-main a{color:inherit;text-underline-offset:.2em}.pure-business-main h2{font-size:26px;line-height:1.2;margin:0 0 16px}.pure-business-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:36px 48px;margin:40px 0}.pure-business-grid section{border-top:1px solid #ddd;padding-top:28px}.pure-business-contact{border-top:1px solid #ddd;padding-top:28px;max-width:85ch}.pure-business-contact dl{display:grid;gap:16px}.pure-business-contact dt{font-size:13px;color:#555}.pure-business-contact dd{margin:3px 0 0}.pure-business-contact nav{display:flex;gap:22px;flex-wrap:wrap;margin:24px 0}@media(max-width:680px){.pure-business-grid{grid-template-columns:1fr;gap:28px}.pure-business-main{padding-block:30px 48px}}`;

function buildBusinessProfile(out,site){
  const dom=new JSDOM(fs.readFileSync(path.join(out,'shipping-policy.html'),'utf8'));
  const doc=dom.window.document,previous=doc.querySelector('main');
  if(!previous)throw Error('Missing public shell for business profile');
  const main=doc.createElement('main');main.id='pure-about-main';main.className='ap-container pure-business-main';main.setAttribute('aria-labelledby','pure-about-title');main.innerHTML=aboutContent(site,local);previous.replaceWith(main);
  doc.body.classList.remove('pure-policy-page');doc.body.classList.add('pure-business-page');
  for(const link of doc.querySelectorAll('a[href="#pure-policy-main"],a[href="#ap-main"]'))link.href='#pure-about-main';
  for(const node of doc.head.querySelectorAll('style[data-pure-business],link[href^="/pure-policy.css"],script[type="application/ld+json"]'))node.remove();
  const style=doc.createElement('style');style.dataset.pureBusiness='';style.textContent=styles;doc.head.append(style);
  fs.writeFileSync(path.join(out,'about.html'),dom.serialize());dom.window.close();
}
module.exports={buildBusinessProfile};
