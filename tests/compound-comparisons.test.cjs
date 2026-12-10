'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const {guides}=require('../lib/research-guides.cjs');
const {renderDocumentationPage}=require('../scripts/research-guides-build.cjs');
const {site}=require('../config/site.ts');
const catalog=require('../lib/catalog.json');

test('GLOW and KLOW comparison separates catalog facts from an explicitly illustrative calculation',t=>{
  const guide=guides.find(page=>page.route.endsWith('/glow-vs-klow'));
  const dom=new JSDOM(renderDocumentationPage(guide,site));t.after(()=>dom.window.close());
  const doc=dom.window.document,article=doc.querySelector('article');
  const rows=[...article.querySelectorAll('tbody tr')];
  const row=label=>rows.find(item=>item.querySelector('th').textContent===label);
  assert.deepEqual([...row('Listed component count').querySelectorAll('td')].map(item=>item.textContent),['Three','Four']);
  assert.deepEqual([...row('Total listed mass').querySelectorAll('td')].map(item=>item.textContent.replace(/\s/g,'')),['glow','klow'].map(id=>catalog.find(item=>item.id===id).variants[0].size));
  assert.ok([...row('Mass of each component').querySelectorAll('td')].every(item=>item.textContent==='Not specified in the catalogue'));
  assert.match(article.textContent,/Request the component names and mass per vial for the exact formulation being supplied/);
  const example=doc.querySelector('#shares + p').textContent;
  assert.match(example,/Illustrative arithmetic only/);
  assert.match(example,/20 ÷ 100 × 100 = 20%/);
  assert.match(example,/not a GLOW or KLOW formulation specification/);
  for(const text of [guide.description,guide.summary,article.textContent]){
    assert.doesNotMatch(text,/KLOW adds 10 mg|71\.4%|62\.5%|PURE’s formulation specifications|same quantities of GHK-Cu/);
  }
  for(const id of ['glow','klow'])assert.ok(article.querySelector('a[href="/product/'+id+'"]'));
  for(const source of ['purity','validation'])assert.ok(article.querySelector('a[href="#source-'+source+'"]'));
});
