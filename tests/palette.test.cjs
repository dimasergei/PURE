'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const {recolorCss,recolorValue,applyPalette}=require('../redesign/integration/palette.cjs');
const {JSDOM}=require('jsdom');
test('palette conversion changes only declared colors and preserves URL and selector semantics',()=>{
 const input='#abcdef:hover, a[data-x="#ff0000"]{color:#14232b;background:linear-gradient(0deg,#fff,rgba(83,127,244,.18));border:1px solid #f00;content:"#ff0000";background-image:url("/x.svg#abc");--accent:#537ff4} @media(max-width:600px){a{fill:url(#abc);color:blue;outline-color:#a78bfa}}';
 const output=recolorCss(input);
 assert.ok(output.startsWith('#abcdef:hover, a[data-x="#ff0000"]'));
 assert.ok(output.includes('content:"#ff0000"'));
 assert.ok(output.includes('url("/x.svg#abc")'));
 assert.ok(output.includes('fill:url(#abc)'));
 assert.ok(output.includes('outline-color:#a78bfa'));
 assert.doesNotMatch(output,/color:#14232b|rgba\(83,127,244,.18\)|solid #f00|--accent:#537ff4|color:blue/);
 assert.equal(recolorCss(output),output);
});
test('neutral tokens and alpha values are retained',()=>{
 assert.equal(recolorValue('#fff #000000 #11111144'),'#fff #000000 #11111144');
 assert.match(recolorValue('#ff000080'),/^#[\da-f]{6}80$/i);
 assert.match(recolorValue('rgba(255,0,0,.5)'),/^rgb\(\d+ \d+ \d+ \/ \.5\)$/);
 assert.equal(recolorValue('var(--blue) currentColor transparent'),'var(--blue) currentColor transparent');
});
test('inline UI paint is normalized while external assets and provider artwork stay untouched',()=>{
 const dom=new JSDOM('<html><head><style>.x{color:#153553}</style></head><body><div style="width:40px;color:#00f" id="x"></div><img src="/original.png"><svg><path fill="#00ff00"/></svg><svg class="payment-brand"><path fill="#ff0000"/></svg></body></html>');
 const d=dom.window.document;applyPalette(d);
 assert.equal(d.documentElement.dataset.purePalette,'monochrome-violet');
 assert.match(d.getElementById('x').getAttribute('style'),/width:40px/);
 assert.doesNotMatch(d.getElementById('x').getAttribute('style'),/color:#00f/);
 assert.equal(d.querySelector('img').getAttribute('src'),'/original.png');
 assert.notEqual(d.querySelector('path').getAttribute('fill'),'#00ff00');
 assert.equal(d.querySelector('.payment-brand path').getAttribute('fill'),'#ff0000');
 dom.window.close();
});
