'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
const css=fs.readFileSync('cart-reference.css','utf8');
const dom=new JSDOM('<style>'+css+'</style>');
const rules=[...dom.window.document.styleSheets[0].cssRules];
function style(selector) {
 const rule=rules.find(rule=>rule.selectorText===selector);
 assert.ok(rule,'Expected a style rule for '+selector);
 return rule.style;
}
test('cart reward milestones have a touch target and a tooltip above the rail',()=>{
 const trigger=style('#ap-cart-dialog .nlc-reward-trigger');
 const tip=style('#ap-cart-dialog .nlc-reward-tip');
 assert.equal(trigger.width,'44px');
 assert.equal(trigger.height,'44px');
 assert.equal(tip.bottom,'22px');
 assert.equal(tip.right,'-13px');
 assert.equal(style('#ap-cart-dialog .nlc-scrollable-items').getPropertyValue('overflow-x'),'hidden');
});
test('the monochrome meter distinguishes earned milestones without motion',()=>{
 assert.notEqual(style('#ap-cart-dialog .nlc-reward-trigger > span').background,
  style('#ap-cart-dialog .nlc-reward-trigger[data-reached="true"] > span').background);
 assert.equal(style('#ap-cart-dialog .nlc-reward-meter > span::before').content,'none');
});
test('drawer and disclosure animations honor the system motion preference',()=>{
 const motion=rules.find(rule=>rule.media?.mediaText.includes('prefers-reduced-motion:no-preference'));
 assert.ok(motion);
 assert.ok([...motion.cssRules].some(rule=>rule.selectorText==='#ap-cart-dialog[open]'));
});
test('both quantity buttons have full-sized targets and share a single control',()=>{
 const segment=style('#ap-cart-dialog .ap-quantity');
 assert.equal(segment.getPropertyValue('grid-template-columns'),'44px 24px 44px');
 assert.equal(style('#ap-cart-dialog .ap-quantity :is(button,input)').height,'44px');
});
