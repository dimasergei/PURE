'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {safeUrl, validReport, selectReports} = require('../supplier-coas.js');
const records = require('../data/supplier-coas.json').reports.filter(validReport);
const results = require('../data/coa-results.json');
const {publicReports} = require('./coa-library.js');
const {skuKey} = require('./commerce-eligibility.js');
const releaseReports = publicReports(require('../data/verified-coas.json'));
const images = require('../assets/products-pure/manifest.json');
const {thumbnail}=require('../flagship/thumb.cjs');
const imageByVariant = new Map(images.map(row => [row.product_id + ':' + row.size, thumbnail(row.file)]));
const categories = new Map([['injectables', 'Research compounds'], ['supplies', 'Laboratory supplies']]);
const esc = text => String(text ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[ch]));
const money = (v, site) => new Intl.NumberFormat('en-US', {style:'currency',currency:site.currency.base.toUpperCase()}).format(v);
const catalog = () => require('./catalog.json');
const img = (p, v) => imageByVariant.get(p.id + ':' + v.size) || '/assets/research-vials-pure.webp';
const slug = p => '/product/' + encodeURIComponent(p.id);
const bySize = (p, v) => slug(p) + '?size=' + encodeURIComponent(v.size);
const distinct = list => [...new Set(list.filter(Boolean))].sort((a,b) => a.localeCompare(b, 'en', {numeric:true}));
const read = (params, name) => (params.get(name) || '').trim().slice(0,120);
const stock = v => v.stock_status === 'in_stock';
const image = (p, v, priority = false) => '<img src="'+esc(img(p,v))+'" width="1081" height="1455" alt="'+esc(p.name+' '+v.size+' product label')+'" '+(priority?'loading="eager" fetchpriority="high"':'loading="lazy"')+' decoding="async">';
const formatDate = iso => /^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? '<time datetime="'+esc(iso)+'">'+esc(iso)+'</time>' : 'Not reported';
function link(base, values) {
  const q = new URLSearchParams();
  for (const [k,v] of Object.entries(values)) if (v) q.set(k, v);
  return esc(base + (q.size ? '?'+q.toString() : ''));
}
function select(name, label, entries, params, all='All') {
  const current = read(params,name);
  return '<label>'+esc(label)+'<select name="'+name+'"><option value="">'+esc(all)+'</option>'+entries.map(([value,label])=>'<option value="'+esc(value)+'"'+(value===current?' selected':'')+'>'+esc(label)+'</option>').join('')+'</select></label>';
}
const options = a => distinct(a).map(x=>[x,x]);
function paginate(items, size, params, base, keys) {
  const total = Math.max(1,Math.ceil(items.length/size));
  const raw = Number(read(params,'page'));
  const page = Number.isInteger(raw) ? Math.max(1,Math.min(total,raw)) : 1;
  const keep = Object.fromEntries(keys.map(k => [k,read(params,k)]));
  const anchors = Array.from({length:total},(_,i)=>'<a href="'+link(base,{...keep,page:String(i+1)})+'" aria-label="Page '+(i+1)+'"'+(page===i+1?' aria-current="page"':'')+'>'+(i+1)+'</a>').join('');
  return { items:items.slice((page-1)*size,page*size), nav:total>1 ? '<nav class="pc-pager" aria-label="Result pages">'+anchors+'</nav>':'' };
}
function finder({action, label, placeholder, filters, params, keys}) {
  const active=keys.filter(key=>read(params,key)).length;
  return `<form action="${action}" method="get" role="search" class="fq-finder" aria-label="${label}">
    <div class="fq-search"><label for="fq-search">${label}</label>
    <div><input type="search" id="fq-search" name="q" maxlength="120" enterkeyhint="search" placeholder="${placeholder}" value="${esc(read(params,'q'))}"><button type="submit">Search</button></div></div>
    <details class="fq-options"${active?' open':''}><summary>Filter results${active?' ('+active+')':''}</summary>
    <div class="fq-fields">${filters}</div><footer><button type="submit">Apply filters</button><a href="${action}">Reset filters</a></footer></details></form>`;
}
function shopForm(params,site) {
  const sizes=options(catalog().flatMap(p=>p.variants.map(v=>v.size)));
  const filters=select('category','Category',[...categories],params,'All categories')
    +select('group','Research area',options(Object.values(site.catalogGroups||{})),params,'All research areas')
    +select('size','Size',sizes,params,'All sizes')
    +'<label>Maximum price (USD)<input name="max" type="number" min="0" step="0.01" value="'+esc(read(params,'max'))+'"></label>'
    +select('stock','Availability',[['in-stock','Confirmed in stock']],params,'All listings')
    +select('sort','Sort order',[['low','Price, low to high'],['high','Price, high to low'],['name','Name, A–Z']],params,'Catalog order');
  return finder({action:'/shop/browse',label:'Search products',placeholder:'Product name or strength',params,filters,keys:shopKeys.filter(k=>k!=='q')});
}
function card(p, vs, site, priority=false) {
  const first=[...vs].sort((a,b)=>a.price-b.price)[0];
  return `<article class="fq-product" data-fq-id="${esc(p.id)}" data-fq-size="${esc(first.size)}">
    <a class="fq-tile" href="${esc(bySize(p,first))}">${image(p,first,priority)}<div><h3>${esc(p.name)}</h3><p>${esc(first.size)}${vs.length>1?' · '+vs.length+' matching sizes':''}</p><strong>${money(first.price,site)} <small>per unit</small></strong></div></a>
    <div class="fq-tile-tools" hidden data-fq-enhance><label><input type="checkbox" data-fq-compare>Compare<span class="fs-sr"> ${esc(p.name)}</span></label><button type="button" data-fq-add aria-label="Add ${esc(p.name+' '+first.size)} to cart">Add ${esc(first.size)}</button></div>
  </article>`;
}
const shopKeys = ['q','category','group','size','max','stock','sort'];
function shop(params,site) {
  const query=read(params,'q').toLowerCase(),category=read(params,'category'),size=read(params,'size'),max=read(params,'max'),onlyStock=read(params,'stock')==='in-stock',sort=read(params,'sort');
  const group=read(params,'group');
  const rows=catalog().filter(p=>(!category||p.category===category)&&(!group||site.catalogGroups?.[p.group]===group||p.group===group)).map(p=>({p,variants:p.variants.filter(v=>(!size||v.size===size)&&(!max||v.price<=Number(max))&&(!onlyStock||stock(v))&&(p.name+' '+p.id+' '+v.size).toLowerCase().includes(query))})).filter(r=>r.variants.length);
  const min = row=>Math.min(...row.variants.map(v=>v.price));
  if (sort==='low'||sort==='high') rows.sort((a,b)=>(sort==='low'?1:-1)*(min(a)-min(b)));
  if (sort==='name') rows.sort((a,b)=>a.p.name.localeCompare(b.p.name));
  const {items,nav}=paginate(rows,20,params,'/shop/browse',shopKeys);
  return `<div class="fq-page" data-public-catalog><header class="fq-heading"><a href="/shop">All products</a><h1>Product finder</h1></header>
    ${shopForm(params,site)}<div class="fq-result-heading"><h2 id="fq-results">${rows.length} product${rows.length===1?'':'s'}</h2><span>Prices in ${esc(site.currency.base.toUpperCase())}</span></div>
    <div class="fq-compare-bar" hidden data-fq-compare-bar><span data-fq-count></span><button type="button" data-fq-show-compare>Compare</button><button type="button" data-fq-clear>Clear</button></div>
    <div class="fq-grid" role="region" aria-labelledby="fq-results">${items.map((r,i)=>card(r.p,r.variants,site,i===0)).join('')}</div>
    ${items.length?'':'<p class="fq-empty">No products match these filters. '+(onlyStock?'Unconfirmed stock is excluded. ':'')+'<a href="/shop/browse">Reset your search</a></p>'}${nav}
    <div class="fq-footnote"><a href="/coas/search">Find a laboratory report</a></div></div>`;

}

function originals(r) {
  const urls=(r.document_type==='images'?r.document_pages:[r.document_url]).map(safeUrl).filter(Boolean);
  const original=urls.map((u,i)=>`<a data-fq-document href="${esc(u)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">${r.document_type==='images'?'Sheet '+(i+1):'Original PDF'}<span class="fs-sr"> for ${esc(r.report_id)}, opens in a new tab</span></a>`).join('');
  return `<div class="fq-originals">${urls.length?`<button type="button" hidden data-fq-enhance data-fq-preview="${r.document_type==='images'?'images':'pdf'}" aria-haspopup="dialog">Preview report</button>`:''}${original}</div>`;
}
function reportRows(list) {
  if(!list.length)return '<p class="fq-empty">No supplier reports match this selection. <a href="/coas/search">Reset report filters</a></p>';
  return '<div class="fq-reports">'+list.map(r=>{
    const a=results[r.id]||{},matched=catalog().find(p=>p.id===r.product_id)?.variants.find(v=>v.size===r.size);
    const productUrl=matched?bySize({id:r.product_id},matched):slug({id:r.product_id});
    return `<article class="fq-report"><header><h3><a href="${esc(productUrl)}">${esc(r.product)} <small>${esc(r.size)}</small></a></h3><p>${esc(r.lab_name)} · ${formatDate(r.report_date)}</p></header>
     <dl><div><dt>Reported lot</dt><dd>${esc(r.lot)}</dd></div><div><dt>Sample purity</dt><dd>${esc(a.purity||'See original')}</dd></div></dl>
     <details><summary>Report details</summary><dl><div><dt>Report ID</dt><dd>${esc(r.report_id)}</dd></div><div><dt>Supplier</dt><dd>${esc(r.supplier)}${r.id.startsWith('ypb-')?' · Publisher-issued certificate':''}</dd></div><div><dt>${esc(a.test_label||'Tested')}</dt><dd>${a.test_date?formatDate(a.test_date):'See original'}</dd></div><div><dt>Methods</dt><dd>${esc((a.methods||[]).join(' · ')||'See original')}</dd></div></dl></details>${originals(r)}</article>`;
  }).join('')+'</div>';
}
function inventoryReports(params) {
  if (!releaseReports.length) return '';
  const product=read(params,'product'),size=read(params,'size'),lot=read(params,'lot').toLowerCase(),lab=read(params,'lab'),date=read(params,'date');
  const terms=read(params,'q').toLowerCase().split(/\s+/).filter(Boolean);
  const entries=[];
  for (const report of releaseReports) {
    const p=catalog().find(p=>p.id===report.product_id);
    const variant=p?.variants.find(v=>skuKey(p.id,v.size)===report.sku_key);
    if (!p||!variant||(product&&p.id!==product)||(size&&variant.size!==size)||(lab&&lab!==report.lab_name)||(date&&date!==report.report_date)||(lot&&!report.lot.toLowerCase().includes(lot))) continue;
    const searchable=[p.name,variant.size,report.report_id,report.lab_name,report.lot].join(' ').toLowerCase();
    if (!terms.every(t=>searchable.includes(t))) continue;
    entries.push('<li><a href="'+esc(report.document_url)+'">'+esc(p.name+' '+variant.size+' · '+report.lot)+'</a> · '+esc(report.lab_name)+' · '+formatDate(report.report_date)+'</li>');
  }
  return entries.length?'<section><h2>Published PURE inventory lot reports</h2><ul>'+entries.join('')+'</ul></section>':'';
}
const coaKeys = ['q','lot','product','size','date','lab','supplier'];
function archive(params,site) {
  params = new URLSearchParams(params);
  if (!params.has('q') && params.has('query')) params.set('q',read(params,'query'));
  if (!params.has('lab') && params.has('laboratory')) params.set('lab',read(params,'laboratory'));
  const traceExample=records.find(r=>r.id==='pd-nad-500mg-research-peptide');
  const p=read(params,'product'),size=read(params,'size'),lab=read(params,'lab'),supplier=read(params,'supplier'),lot=read(params,'lot').toLowerCase(),date=read(params,'date');
  const filtered=selectReports(records,{product:p,size,laboratory:lab,supplier,query:read(params,'q')})
    .filter(r=>(!lot||r.lot.toLowerCase().includes(lot))&&(!date||r.report_date===date||results[r.id]?.test_date===date))
    .sort((a,b)=>(b.report_date||'').localeCompare(a.report_date||'')||a.product.localeCompare(b.product));
  const {items,nav}=paginate(filtered,20,params,'/coas/search',coaKeys);
  const filters=select('product','Compound',catalog().map(p=>[p.id,p.name+(p.category==='supplies'?' '+p.variants[0].size:'')]),params,'All compounds')+select('size','Size',options(records.map(r=>r.size)),params,'All sizes')
    +'<label>Reported lot<input name="lot" maxlength="120" value="'+esc(read(params,'lot'))+'"></label><label>Report or test date<input name="date" type="date" value="'+esc(date)+'"></label>'
    +select('lab','Laboratory',options(records.map(r=>r.lab_name)),params,'All laboratories')+select('supplier','Supplier',[...new Map(records.map(r=>[r.supplier_id,r.supplier]))],params,'All suppliers');
  const form=finder({action:'/coas/search',label:'Search reports',placeholder:'Compound, report ID or lot',params,filters,keys:coaKeys.filter(k=>k!=='q')});
  return `<div class="fq-page" data-coa-archive><header class="fq-heading"><a href="/coas">Testing library</a><h1>Report finder</h1><p>${esc(site.testing.scope)}</p></header>${form}
   ${inventoryReports(params)}<section><header class="fq-result-heading"><h2>Supplier reports</h2><span>${filtered.length} matching</span></header>${reportRows(items)}${nav}</section>
   <section class="fq-guide"><h2>Reading a report</h2><details><summary>How do I match a report?</summary><p>Match the compound, size and printed lot to the label. A report ID identifies the laboratory record. The test date and the issue date can differ.</p></details>
   <details><summary>What does the sample result mean?</summary><p>Read the method, units and result together. Chromatographic area purity describes the tested sample under the stated conditions. Mass spectrometry can support an identity assignment. Check the original for chromatograms, spectra and any exclusions.</p>${traceExample?'<a href="'+esc(safeUrl(traceExample.document_url))+'">View a sample chromatogram and mass spectrum</a>':''}</details>
   <details><summary>How do I request the report for an order?</summary><p>Send the order number and the lot printed on the vial so the team can check for a matching release document.</p><a href="/contact">Contact PURE</a></details><p>${esc(site.ruo)}</p></section></div>`;

}

function handle(req,res,params) {
  if (req.method!=='GET'&&req.method!=='HEAD') {
    res.setHeader('Allow','GET, HEAD');
    return res.status(405).end();
  }
  const {site}=require('./public-site.cjs');
  const isArchive=params.get('catalog_view')==='coas';
  const route=isArchive?'/coas':'/shop';
  const title=isArchive?'Lab Report Search | PURE':'Browse Research Products | PURE';
  const description=isArchive?'Search supplier laboratory reports by compound, size, lot, date and laboratory.':'Filter research compounds and laboratory supplies by size, category, price and confirmed availability.';
  let html=fs.readFileSync(path.join(__dirname,'public-catalog-shell.html'),'utf8')
    .replace(/<title\b[^>]*>[^<]*<\/title>/i,'<title data-pure-page-title>'+title+'</title>')
    .replace(/<link\b(?=[^>]*\brel=["']canonical["'])[^>]*>/gi,'')
    .replace(/<meta\b(?=[^>]*\b(?:name|property)=["'](?:description|robots|og:(?:url|title|description)|twitter:(?:title|description))["'])[^>]*>/gi,'')
    .replace('</head>','<meta name="robots" content="noindex,follow"><meta name="description" content="'+description+'"><link rel="canonical" href="'+esc(site.origin+route)+'"><meta property="og:title" content="'+title+'"><meta property="og:description" content="'+description+'"><meta property="og:url" content="'+esc(site.origin+route)+'"><meta name="twitter:title" content="'+title+'"><meta name="twitter:description" content="'+description+'"></head>');
  const publicPath=isArchive?'/coas/search':'/shop/browse';
  const saved=new URLSearchParams();
  for(const key of (isArchive?[...coaKeys,'query','laboratory','page']:[...shopKeys,'page'])){
    const value=read(params,key);
    if(value)saved.set(key,value);
  }
  const returnTo=publicPath+(saved.size?'?'+saved:'');
  html=html.replace(/(name="returnTo" value=")[^"]*/g,(_,start)=>start+esc(returnTo))
    .replace(/(age_gate=prompt(?:&amp;|&)returnTo=)[^"&]*/g,(_,start)=>start+encodeURIComponent(returnTo));
  const content=isArchive?archive(params,site):shop(params,site);
  html=html.replace('<!-- public-catalog-results -->',()=>content);
  res.setHeader('Content-Type','text/html; charset=utf-8');
  return res.status(200).end(req.method==='HEAD'?undefined:html);
}
module.exports.handle=handle;
