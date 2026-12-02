'use strict';
const fs=require('node:fs'),path=require('node:path');
const views=require('./reference-ui-functions.cjs'),out='public-build';
const businessContact = require('./lib/business-contact.cjs');
const flowVideoScenes=['hero','collection','bulk','closing'].filter(scene=>{
 const lighting=path.join('assets',`pure-${scene}-lighting.webm`);
 if(!fs.existsSync(lighting))return false;
 fs.copyFileSync(lighting,path.join(out,lighting));
 return true;
});
const flowBackdrop=path.join('assets','pure-flow-stage.webp');
if(fs.existsSync(flowBackdrop))fs.copyFileSync(flowBackdrop,path.join(out,flowBackdrop));
for(const [file,anchor,functions] of [['storefront-v2.js',' window.AltaStore=',views.store],['workspace-v2.js',' window.AltaWorkspace=',views.workspace]]){
 const p=path.join(out,file);let s=fs.readFileSync(p,'utf8');if(!s.includes(anchor))throw Error('Missing view integration point: '+file);
 const viewAssignments = Object.entries(functions).map(([name, fn]) => {
  const view = name === 'contactPage' ? `(${fn}).bind(null, ${JSON.stringify(businessContact)})` : fn.toString();
  return `\n ${name} = ${view};\n`;
 });
 s=s.replace(anchor,() => viewAssignments.join('')+anchor);
 if(file==='storefront-v2.js')s=s.replace('const flowVideoScenes = [];',`const flowVideoScenes = ${JSON.stringify(flowVideoScenes)};`);
 s=s.replace('Documentation,<br>without the search party.','Certificates of Analysis').replace('COA library','COAS').replace('One place for the value<br>you’ve earned.','Rewards & Store Credit').replace('From your account<br>to your shipment.','Track Your Order').replace('Request a bulk quote ↗','View bulk orders ↗');
 s=s.replace('limit:12,','limit:20,').replace(":1;if(!Number.isInteger(qty)",":Number(button.dataset.quantity||1);if(!Number.isInteger(qty)");
 fs.writeFileSync(p,s);
}
for(const file of ['reference-ui.css','reference-ui.js','quantity-pricing.js'])fs.copyFileSync(file,path.join(out,file));
function decorate(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,e.name);if(e.isDirectory())decorate(p);else if(e.name.endsWith('.html')&&!e.name.startsWith('admin-')){let s=fs.readFileSync(p,'utf8');if(!s.includes('ap-site'))continue;if(s.includes('/storefront-v2.js')&&!s.includes('/quantity-pricing.js'))s=s.replace('<script src="/storefront-v2.js','<script src="/quantity-pricing.js?v=20261118"></script><script src="/storefront-v2.js');s=s.replace('</head>','<link rel="stylesheet" href="/reference-ui.css?v=20261117-reset"></head>').replace('</body>','<script src="/reference-ui.js?v=20261117-reset"></script></body>');fs.writeFileSync(p,s);}}}
decorate(out);
if(fs.existsSync(flowBackdrop))fs.appendFileSync(path.join(out,'reference-ui.css'),'\n.pure-flow { --pure-flow-stage: url(/assets/pure-flow-stage.webp); }\n');
console.log('Built reference storefront layouts, product cards and shared customer-page styling.');
