'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const {publishPublicAnalytics}=require('../scripts/publish-storefront-metadata.cjs');

function fixture(t){
  const out=fs.mkdtempSync(path.join(os.tmpdir(),'pure-final-analytics-'));
  t.after(()=>fs.rmSync(out,{recursive:true,force:true}));
  const write=(route,extra='')=>{
    const file=path.join(out,route==='/'?'index.html':route.slice(1)+'.html');
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,'<!doctype html><html><head><title>Preserved title</title>'+extra+'</head><body><main>Original '+route+'</main></body></html>');
    return file;
  };
  return {out,write};
}

test('final public analytics uses complete unique routes and leaves every private route untouched',t=>{
  const {out,write}=fixture(t);
  const publicRoutes=['/','/shop','/collections/peptide-blends','/research-documentation/glow-vs-klow','/product/glow','/privacy-policy'];
  for(const route of publicRoutes)write(route,route==='/shop'?'<script defer src="/marketing-analytics.js"></script><script src="/marketing-analytics.js?v=old" defer></script>':'');
  const privateRoutes=['/track-order','/account','/my-account','/admin/settings','/api/catalog','/pay/invoice','/invoice-123','/checkout','/checkout-success','/cart','/bulk-orders/checkout','/subscribe-and-save/checkout','/monthly-orders','/monthly-checkout','/bulk-checkout'];
  const snapshots=privateRoutes.map(route=>{const file=write(route);return [file,fs.readFileSync(file,'utf8')];});
  fs.writeFileSync(path.join(out,'marketing-analytics.js'),'obsolete loader');
  const routes=publishPublicAnalytics(out,[...publicRoutes,...privateRoutes,'/shop.html','/shop/','/index.html'],{GOOGLE_ANALYTICS_MEASUREMENT_ID:' G-XCG314M930 '});
  assert.deepEqual(routes,[...publicRoutes].sort());
  const loader=fs.readFileSync(path.join(out,'marketing-analytics.js'),'utf8');
  assert.deepEqual(JSON.parse(loader.match(/const publicPaths = new Set\((\[[^\n]*\])\)/)[1]),routes);
  assert.match(loader,/const googleAnalyticsId = "G-XCG314M930"/);
  assert.doesNotMatch(loader,/PUBLIC_PATHS|GA4_MEASUREMENT_ID/);
  const source=fs.readFileSync(path.join(__dirname,'../marketing-analytics.js'),'utf8');
  assert.equal(loader,source.replace('/* PUBLIC_PATHS */ []',JSON.stringify(routes)).replace('/* GA4_MEASUREMENT_ID */ null','"G-XCG314M930"'));
  const first=[];
  for(const route of routes){
    const file=path.join(out,route==='/'?'index.html':route.slice(1)+'.html'),html=fs.readFileSync(file,'utf8');
    const dom=new JSDOM(html);
    assert.equal([...dom.window.document.querySelectorAll('script[src]')].filter(node=>node.getAttribute('src').split('?')[0]==='/marketing-analytics.js').length,1);
    assert.equal(dom.window.document.title,'Preserved title');
    assert.equal(dom.window.document.querySelector('main').textContent,'Original '+route);
    first.push([file,html]);dom.window.close();
  }
  publishPublicAnalytics(out,routes,{GOOGLE_ANALYTICS_MEASUREMENT_ID:'G-XCG314M930'});
  for(const [file,html] of [...first,...snapshots])assert.equal(fs.readFileSync(file,'utf8'),html);
});

test('analytics rejects invalid measurement IDs before writing and supports absent GA configuration',t=>{
  const {out,write}=fixture(t);write('/privacy-policy');
  for(const value of ['UA-123','G-abc','G-ABC<script>']){
    assert.throws(()=>publishPublicAnalytics(out,[],{GOOGLE_ANALYTICS_MEASUREMENT_ID:value}),/GA4 web measurement ID/);
    assert.ok(!fs.existsSync(path.join(out,'marketing-analytics.js')));
  }
  assert.deepEqual(publishPublicAnalytics(out,[],{}),['/privacy-policy']);
  assert.match(fs.readFileSync(path.join(out,'marketing-analytics.js'),'utf8'),/const googleAnalyticsId = null;/);
});
