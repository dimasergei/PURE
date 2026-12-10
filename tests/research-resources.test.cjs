'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const {site} = require('../config/site.ts');
const {collection, guides, documentationPages} = require('../lib/research-guides.cjs');
const {glossary, terms, worksheets} = require('../lib/research-glossary.cjs');
const {researchFaqs} = require('../lib/research-faq.cjs');
const {tools, toolPages, toolSources} = require('../lib/research-tools.cjs');
const {buildResearchGuides, renderDocumentationPage} = require('../scripts/research-guides-build.cjs');
const {buildResearchTools} = require('../scripts/research-tools-build.cjs');
const {buildAddedPages} = require('../scripts/additive-storefront.cjs');
const {publishPublicAnalytics} = require('../scripts/publish-storefront-metadata.cjs');
const {buildHeadSEO} = require('../seo-build.cjs');
const routing = require('../redesign/native-vercel.json');
const root = path.join(__dirname, '..');
const pages = [...documentationPages, glossary, ...toolPages];

function fixture(t) {
  const out = fs.mkdtempSync(path.join(os.tmpdir(),'pure-resources-'));
  t.after(() => fs.rmSync(out,{recursive:true,force:true}));
  fs.mkdirSync(path.join(out,'assets'));
  for (const asset of ['pure-packaging-studio.webp','pure-link-preview.jpeg']) fs.copyFileSync(path.join(root,'assets',asset),path.join(out,'assets',asset));
  buildResearchGuides(out,site);
  buildResearchTools(out,site);
  return out;
}

test('resource library is crawlable first and filters progressively without hiding unavailable-script content', t => {
  const dom = new JSDOM(renderDocumentationPage(collection,site),{url:site.origin + collection.route,runScripts:'outside-only'});
  t.after(() => dom.window.close());
  const doc = dom.window.document;
  const cards = [...doc.querySelectorAll('[data-resource-card]')];
  assert.equal(cards.length,guides.length + tools.length + worksheets.length + 2);
  assert.ok(cards.every(card => !card.hidden));
  assert.equal(doc.querySelector('[data-resource-controls]').hidden,true);
  for (const guide of guides) assert.ok(doc.querySelector('[data-resource-card="'+guide.category+'"] a[href="'+guide.route+'"]'));
  assert.match(doc.querySelector('#editorial-approach').parentElement.textContent,/prepared with AI assistance/i);
  assert.ok(doc.querySelector('a[href="/research-guides.xml"]'));
  dom.window.eval(fs.readFileSync(path.join(root,'resource-browser.js'),'utf8'));
  assert.equal(doc.querySelector('[data-resource-controls]').hidden,false);
  doc.querySelector('[data-resource-category="tools"]').click();
  assert.equal(cards.filter(card => !card.hidden).length,tools.length);
  assert.equal(doc.querySelector('[data-resource-category="tools"]').getAttribute('aria-pressed'),'true');
  const input=doc.querySelector('[data-resource-query]');
  input.value='molar concentration'; input.dispatchEvent(new dom.window.Event('input'));
  assert.equal(cards.filter(card => !card.hidden).length,1);
  assert.ok(cards.find(card => !card.hidden).querySelector('a[href="/research-tools/molar-concentration"]'));
  input.value='no such material phrase'; input.dispatchEvent(new dom.window.Event('input'));
  assert.equal(doc.querySelector('[data-resource-empty]').hidden,false);
  assert.equal(doc.querySelector('[data-resource-status]').textContent,'0 resources shown');
  input.value=''; input.dispatchEvent(new dom.window.Event('input'));
  doc.querySelector('[data-resource-category="all"]').click();
  assert.ok(cards.every(card => !card.hidden));
});

test('tool pages publish equations, examples, assumptions and safely disabled accessible forms', t => {
  const expected = {
    'peptide-molecular-weight':['sequence'],
    'unit-converter':['dimension','value','fromUnit','toUnit'],
    'mass-concentration':['mass','massUnit','volume','volumeUnit','outputUnit'],
    'molar-concentration':['mass','massUnit','molarMass','volume','volumeUnit','outputUnit'],
    dilution:['dilutionMode','stockConcentration','targetConcentration','concentrationUnit','finalVolume','volumeUnit','stockVolume','transferVolume','stages']
  };
  for (const tool of tools) {
    const dom=new JSDOM(renderDocumentationPage(tool,site),{url:site.origin+tool.route});
    t.after(() => dom.window.close());
    const doc=dom.window.document, form=doc.querySelector('form');
    assert.equal(doc.querySelectorAll('form').length,1);
    assert.equal(form.dataset.labTool,tool.kind);
    assert.deepEqual([...form.querySelectorAll('[name]')].map(field=>field.name),expected[tool.kind]);
    assert.ok(form.querySelector('[type=submit]').disabled,'no default GET with calculator fields');
    assert.ok(form.querySelector('[type=reset]'));
    for (const field of form.querySelectorAll('[name]')) assert.ok(field.labels.length,field.name+' has a visible label');
    const result=form.querySelector('[data-lab-result]');
    assert.ok(result.hidden); assert.equal(result.getAttribute('role'),'status'); assert.equal(result.getAttribute('aria-live'),'polite');
    assert.equal(form.querySelector('[data-lab-error]').getAttribute('role'),'alert');
    assert.ok(doc.querySelector('noscript'));
    for (const id of ['formula','example','limits','questions']) assert.ok(doc.getElementById(id),tool.route+' includes '+id);
    assert.equal(doc.querySelectorAll('.guide-questions details').length,3);
    assert.deepEqual([...doc.querySelectorAll('script[src]')].map(script=>script.getAttribute('src')),['/marketing-analytics.js','/laboratory-calculations.js','/research-tools.js']);
    assert.ok([...doc.querySelectorAll('script[src]')].every(script=>script.defer));
    for (const id of tool.sources) assert.equal(doc.querySelector('#source-'+id+' a').href,toolSources[id].url);
    assert.doesNotMatch(form.textContent,/BPC|TB-500|retatrutide|tirzepatide|syringe|injection|dose/i);
  }
});

test('resource publication registers canonical HTML, glossary terms, assets, RSS and consented page paths', t => {
  const out=fixture(t), indexed=buildHeadSEO(out,site);
  assert.deepEqual(indexed,pages.map(page=>page.route).sort());
  fs.writeFileSync(path.join(out,'privacy-policy.html'),'<!doctype html><html><head><title>Privacy</title></head><body><main>Privacy preferences</main></body></html>');
  assert.deepEqual(publishPublicAnalytics(out,indexed,{}),[...indexed,'/privacy-policy'].sort());
  const expected=new Map(pages.map(page=>[page.route,page]));
  for (const page of pages) {
    const dom=new JSDOM(fs.readFileSync(path.join(out,page.route.slice(1)+'.html'),'utf8'),{url:site.origin+page.route});
    t.after(()=>dom.window.close());
    const doc=dom.window.document;
    assert.equal(doc.querySelector('link[rel=canonical]').href,site.origin+page.route);
    assert.equal(doc.querySelector('link[rel=alternate][type="application/rss+xml"]').href,site.origin+'/research-guides.xml');
    assert.equal(doc.querySelector('link[rel=stylesheet]').getAttribute('href'),'/research-tools.css');
    assert.equal(doc.querySelectorAll('script[src="/marketing-analytics.js"]').length,1);
    for(const asset of doc.querySelectorAll('script[src],link[rel=stylesheet],link[rel=preload]')) {
      const file=asset.getAttribute('src') || asset.getAttribute('href');
      assert.ok(fs.existsSync(path.join(out,file)),file+' is published');
    }
    for(const link of doc.querySelectorAll('a[href]')) {
      const url=new URL(link.href);
      if(url.origin !== site.origin || !url.hash || !expected.has(url.pathname)) continue;
      const target=url.pathname===page.route ? doc : new JSDOM(fs.readFileSync(path.join(out,url.pathname.slice(1)+'.html'),'utf8')).window.document;
      assert.ok(target.getElementById(decodeURIComponent(url.hash.slice(1))),url.href+' fragment exists');
      if(target!==doc) target.defaultView.close();
    }
    if(page.route===glossary.route) {
      const graph=JSON.parse(doc.querySelector('script[type="application/ld+json"]').textContent)['@graph'];
      assert.ok(graph.some(node=>node['@type']==='DefinedTermSet'));
      assert.ok(graph.every(node=>node['@type']!=='Article'));
      assert.equal(doc.querySelector('meta[property="og:type"]').content,'website');
      assert.doesNotMatch(doc.querySelector('.guide-kicker').textContent,/RESEARCH GUIDE/);
      for(const term of terms) assert.ok(doc.getElementById(term.slug));
    }
  }
  const feed=new JSDOM(fs.readFileSync(path.join(out,'research-guides.xml'),'utf8'),{contentType:'application/xml'});
  t.after(()=>feed.window.close());
  const items=[...feed.window.document.querySelectorAll('item')];
  assert.equal(items.length,guides.length);
  for(const guide of guides) {
    const item=items.find(node=>node.querySelector('link').textContent===site.origin+guide.route);
    assert.ok(item); assert.equal(item.querySelector('title').textContent,guide.title);
    assert.equal(item.querySelector('description').textContent,guide.description);
    assert.equal(new Date(item.querySelector('pubDate').textContent).toISOString().slice(0,10),guide.published);
  }
  const sitemap=fs.readFileSync(path.join(out,'sitemap.xml'),'utf8');
  assert.doesNotMatch(sitemap,/research-guides\.xml|downloads\/research|\/blog/);
  for(const sheet of worksheets) for(const ext of ['html','csv']) assert.ok(fs.existsSync(path.join(out,sheet[ext])));
});

test('support FAQ preserves its ten answers and adds a separate linked learning section', t => {
  const out=fs.mkdtempSync(path.join(os.tmpdir(),'pure-learning-faq-'));
  t.after(()=>fs.rmSync(out,{recursive:true,force:true}));
  fs.writeFileSync(path.join(out,'shipping-policy.html'),'<!doctype html><html><head><title>Policy</title></head><body><main id="pure-policy-main"><div class="pure-policy-content"><span data-pure-policy-label></span><h1 id="pure-policy-title"></h1></div></main></body></html>');
  fs.writeFileSync(path.join(out,'shop.html'),'<!doctype html><html><head><title>Shop</title></head><body><main id="ap-main"></main><script src="/storefront-v2.js"></script></body></html>');
  fs.copyFileSync(path.join(root,'storefront-v2.js'),path.join(out,'storefront-v2.js'));
  buildAddedPages(out,site);
  const dom=new JSDOM(fs.readFileSync(path.join(out,'faq.html'),'utf8'),{url:site.origin+'/faq'});
  t.after(()=>dom.window.close());
  const doc=dom.window.document, content=doc.querySelector('.pure-policy-content');
  const support=[...content.querySelectorAll(':scope > details')];
  assert.equal(support.length,10);
  assert.equal(support[0].querySelector('summary').textContent,'Who can order from PURE?');
  assert.equal(support[2].querySelector('p').textContent,site.testing.scope+' Contact support with your order number to request documentation for your assigned lot.');
  assert.equal(support[9].querySelector('p').textContent,site.returns.summary);
  const learning=doc.getElementById('learning-questions');
  assert.equal(learning.querySelectorAll('details').length,researchFaqs.length);
  for(const item of researchFaqs) {
    assert.equal(doc.getElementById(item.id).querySelector('summary').textContent,item.question);
    for(const related of item.related) assert.ok(doc.getElementById(item.id).querySelector('a[href="'+related.href+'"]'));
  }
});

test('explicit calculator and glossary routes retain canonical redirects without exposing unknown tool slugs',()=>{
  for(const route of ['/research-tools','/research-glossary']) {
    assert.ok(routing.rewrites.some(rule=>rule.source===route&&rule.destination===route+'.html'));
    for(const suffix of ['/','.html']) assert.ok(routing.redirects.some(rule=>rule.source===route+suffix&&rule.destination===route&&rule.statusCode===301));
  }
  const route=routing.rewrites.find(rule=>rule.source.startsWith('/research-tools/:tool('));
  const pattern=route.source.match(/:tool\(([^)]+)\)$/)[1];
  assert.deepEqual(pattern.split('|'),tools.map(tool=>tool.route.split('/').pop()));
  assert.equal(new RegExp('^(?:'+pattern+')$').test('human-dose'),false);
  for(const suffix of ['/','.html']) assert.ok(routing.redirects.some(rule=>rule.source===route.source+suffix&&rule.destination==='/research-tools/:tool'&&rule.statusCode===301));
});
