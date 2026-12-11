'use strict';

const {assetRoot, brandedVial} = require('./shell.cjs');

const areas = [
  ['Recovery', '/shop/tissue-research', 'BPC-157, TB-500 and blends'],
  ['Metabolic & Endocrine', '/shop/metabolic-research', 'GLP-1, GIP/GLP-1 and GLP-3 research compounds'],
  ['Longevity', '/collections/cellular-ageing-research', 'Epithalon, GHK-Cu and more'],
  ['Cellular Repair', '/shop/cellular-research', 'MOTS-C, NAD+ and more'],
  ['Neurobiology', '/shop/neuroscience-research', 'Selank, Semax, DSIP and more']
];

// Reuse the catalog templates before the regular variant and pricing pass.
function prepareFeatured(document,context) {
  const grid = document.getElementById('featured-grid');
  if (!grid) return;
  const ids = new Set(['retatrutide','bpc-tb-500','bpc-157','ghk-cu']);
  for (const product of context.catalog) if (product.category !== 'supplies') ids.add(product.id);
  grid.innerHTML = [...ids].map(id=>{
    if (!context.cardTemplates.has(id)) throw Error('Missing homepage card '+id);
    return context.cardTemplates.get(id);
  }).join('');
  grid.dataset.fullRange = '';
}

function refineCollections(document) {
  const select = selector => document.querySelector(selector);
  const filter = select('.pure-home-products--research .home-filter');
  const groups = ['Tissue research','Metabolic research','Skin research','Cellular research','Neuroscience research'];
  filter.setAttribute('role','group');
  filter.innerHTML = ['',...areas.map(area=>area[0])].map(label=>'<button type="button" data-feature-group="'+label+'" aria-pressed="'+(!label)+'" aria-controls="featured-grid">'+(label||'All')+'</button>').join('');
  for (const card of document.querySelectorAll('#featured-grid [data-shop-card]')) {
    const {pureGroup,shopCard} = card.dataset;
    const index = shopCard==='epithalon' ? 2 : shopCard==='kpv' ? 3 :
      ['Growth hormone research','Endocrine research'].includes(pureGroup) ? 1 : groups.indexOf(pureGroup);
    if (index < 0) throw Error('Missing research area for '+shopCard);
    card.dataset.pureGroup = areas[index][0];
  }
  select('.area-grid').innerHTML = areas.map(([label,href,note],i)=>{
    const art = assetRoot+'/area-'+(i+1);
    return `<a href="${href}"><img alt="" src="${art}.webp" loading="lazy" decoding="async" width="720" height="540">
      <video class="area-film" muted playsinline loop preload="none" data-film="${art}.mp4" aria-hidden="true" tabindex="-1"></video>
      <div><strong>${label}</strong><small>${note}</small></div>
      <b aria-hidden="true"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h16m-7-7 7 7-7 7"/></svg></b></a>`;
  }).join('');
  select('.collection-tile:first-child .small-links').innerHTML = [...areas,['Research blends','/shop/blends']].map(([label,href])=>'<a href="'+href+'">'+label+'</a>').join('');
  const art = select('.research-art img');
  Object.assign(art,{src:brandedVial,width:740,height:1000,alt:'PURE BPC-157 5 mg research vial',decoding:'async'});
  const supplies = select('.collection-pair .collection-tile:nth-child(2)');
  if (supplies) {
    const photo = supplies.querySelector('.collection-art img');
    Object.assign(photo,{src:assetRoot+'/ed007e7647ae79bd.webp',alt:'PURE reconstitution solution, 3 mL'});
    supplies.querySelector('.collection-art').className='collection-art supply-art';
    supplies.querySelector('h3').textContent='Laboratory supplies';
    supplies.querySelector('p').textContent='Compare the available reconstitution solution formats.';
    supplies.querySelector('.small-links').innerHTML='<a href="/product/bac-3">3 mL</a><a href="/product/bac-10">10 mL</a>';
    Object.assign(supplies.querySelector('.button'),{href:'/shop/supplies',textContent:'Shop laboratory supplies'});
  }
  const links = [
    ['/testing-process','Third-party testing'], ['/coas','Supplier lab results'],
    ['/research-documentation/batch-numbers-and-lot-labels','Traceable sample IDs'],
    ['/buying-in-the-united-states','US buying guide'],
    ['/buying-in-canada','Canadian buying guide'], ['/volume-pricing','Volume pricing']
  ];
  for (const group of document.querySelectorAll('.spec-strip .pure-ticker-group')) {
    group.innerHTML = links.map(([href,label])=>'<a href="'+href+'"'+(group.hasAttribute('aria-hidden')?' tabindex="-1"':'')+'>'+label+'</a>').join('');
  }
}

// Render from the same sample as the hero. The build validates its compound,
// strength, lot and PDF hash before making the sample-specific claim.
function refineHome(document) {
  const sample = document.querySelector('#hero-lab-sample');
  const process = document.querySelector('.process-band');
  const lookup = document.querySelector('.lookup-block');
  if (!sample || !process || !lookup || document.querySelector('.sample-evidence')) return;
  const select = selector => document.querySelector(selector);
  const copy = (selector, text) => { const node = select(selector); if(node)node.textContent = text; };
  refineCollections(document);
  const hero = select('.hero');
  const stage = select('.hero-stage');
  const title = select('.hero h1');
  // Preserve real spaces in the heading for selection, search and speech.
  const lines = [['PURE','Labs'], ['Research'], ['peptides.']];
  let index = 0;
  title.replaceChildren();
  for (const line of lines) {
    const run = document.createElement('span');
    run.className = 'hero-line';
    for (const token of line) {
      const word = document.createElement(line === lines[2] ? 'em' : 'span');
      word.className = 'hero-word';
      word.style.setProperty('--pure-word-delay', index++ * 55 + 'ms');
      word.textContent = token;
      if (run.childNodes.length) run.append(' ');
      run.append(word);
    }
    if(title.childNodes.length)title.append(' ');
    title.append(run);
  }
  copy('.hero .eyebrow','getpurelabs.com · Waterloo, Ontario');
  copy('.hero-lede','Compare vial sizes and read the original lab reports to see which samples were tested.');
  copy('.hero .actions a:first-child','Shop the catalog');
  select('.hero .actions a:first-child').href='/shop';
  copy('.hero .actions a.secondary','See lab reports');
  select('.hero-links').innerHTML='<a href="/start">Saw us on TikTok or Instagram?</a> <span aria-hidden="true">↗</span>';
  stage.querySelector('#hero-plate').insertAdjacentHTML('afterbegin','<div class="hero-atmosphere" aria-hidden="true"></div>');
  const film = name => '<video class="pure-film" muted playsinline loop preload="none" aria-hidden="true" tabindex="-1" poster="'+assetRoot+'/'+name+'-still.webp" data-film="'+assetRoot+'/'+name+'-loop.mp4"></video>';
  hero.prepend(stage);
  const {trustStrip}=require('./labs.cjs');
  hero.insertAdjacentHTML('afterend',trustStrip());
  const portrait = require('node:fs').existsSync(require('node:path').join(__dirname,'../media/founder.webp'));
  select('.hero .actions').insertAdjacentHTML('afterend',
    '<div class="labs-founder">'+(portrait ? '<img src="/assets/pure-design/founder.webp" width="52" height="52" alt="Dimitri Schiau, founder of PURE Labs">' : '')+
    '<span><strong>Dimitri Schiau</strong>Founder, PURE Labs</span></div>');
  // Use the same catalog photograph for all motion and static states.
  const bottle = stage.querySelector('.hero-vial');
  Object.assign(bottle,{src:brandedVial,width:740,height:1000,alt:'PURE BPC-157 5 mg research vial'});
  bottle.setAttribute('fetchpriority','high');
  stage.querySelector('[data-pure-hero-reflection]').src = brandedVial;
  const preload = document.createElement('link');
  preload.rel = 'preload';
  preload.setAttribute('as','image');
  preload.href = brandedVial;
  preload.setAttribute('fetchpriority','high');
  document.head.append(preload);
  const selector = stage.querySelector('.hero-selector');
  if(selector)selector.hidden = true;
  const end = select('.close-cta');
  end.insertAdjacentHTML('afterbegin', film('glass'));
  end.querySelector('h2').innerHTML='Know <em>exactly</em> what you’re getting.';
  copy('.close-cta .button.secondary','See lab results');
  copy('.collection-section .eyebrow','Catalog');
  copy('.collection-tile:first-child h3','Research Peptides');
  copy('.pure-home-products--research .eyebrow','Research peptides');
  copy('.pure-home-products--research h2','Browse compounds.');
  const all = select('.pure-home-products--research .text-link');
  all.href='/shop/research-peptides';
  all.textContent='Shop all research peptides →';
  copy('.pure-home-areas .eyebrow','Research categories');
  copy('.pure-home-areas h2','Shop research peptides by category.');
  select('.skin-grid')?.closest('.home-section')?.remove();
  select('.format-gallery')?.closest('.home-section')?.remove();
  // Each grid already has a section H2. Keep the original product links.
  for (const heading of document.querySelectorAll('.pure-home-products .shop-card .product-body > h2')) {
    const name = document.createElement('h3');
    name.append(...heading.childNodes);
    heading.replaceWith(name);
  }
  copy('.process-band .eyebrow','The PURE Labs standard');
  copy('.process-band h2','Four checks before you order.');
  copy('.lookup-block .text-link','See all lab results →');
  copy('.location-slab .eyebrow','Delivery from Waterloo, Ontario');
  select('.location-slab h2').innerHTML='Shipping to the <em>US and Canada.</em>';
  const shippingLink = select('.location-slab .actions .button');
  shippingLink.href = '/shipping-policy';
  shippingLink.textContent = 'Shipping policy';
  const actions = select('.location-slab .actions');
  actions.querySelector('.light-link')?.remove();
  actions.insertAdjacentHTML('beforeend','<a class="light-link" href="/buying-in-the-united-states">US buying guide</a> <a class="light-link" href="/buying-in-canada">Canadian buying guide</a>');
  copy('.location-slab h2 + p','Eligible orders ship from Waterloo, Ontario. Check carrier options, charges and delivery estimates for your items and receiving address.');
  const guides = select('.guide-links')?.closest('.home-section');
  if(guides)select('.location-slab').before(guides);
  // Each still life uses the approved catalog vial and information from the same
  // supplier sample. The drawings illustrate the four existing documentation checks.
  const steps = [
    ['label', 'Black-label PURE BPC-157 vial and its 5 mg label', 'BPC-157', '5 mg'],
    ['record', 'A lot record indexed by the supplier sample number', 'Sample record', 'KIZN072426'],
    ['report', 'Report cover with the laboratory’s original report identifier', 'Lab report', '0327.OPT.260729-R1'],
    ['match', 'Vial and lot record alongside one another for comparison', 'Compare lot', 'KIZN072426']
  ];
  [...process.querySelectorAll('.process-steps > div')].forEach((step,i) => {
    const [kind, label, title, value] = steps[i];
    const picture = document.createElement('div');
    picture.className = 'process-picture process-picture--' + kind;
    picture.setAttribute('role','img');
    picture.setAttribute('aria-label',label);
    picture.innerHTML = `<div class="process-still" aria-hidden="true">
      <img class="process-vial" src="${brandedVial}" alt="" loading="lazy" width="740" height="1000">
      <div class="process-document"><span class="process-brand">PURE</span><b>${title}</b>
        <span class="process-id">${value}</span><i></i></div></div>`;
    step.prepend(picture);
  });
  const evidence = document.createElement('section');
  evidence.className = 'home-section sample-evidence';
  evidence.innerHTML = `
    <div class="section-title"><div><p class="eyebrow">Supplier lab results</p>
    <h2>Inside a supplier report.</h2></div></div>
    <div class="sample-columns">
      <article><div class="sample-summary">
        <div><p class="eyebrow">BPC-157 · 5 mg</p><strong class="sample-reading"><span class="commerce-sr">99.23%</span><span data-sample-result aria-hidden="true">99.23%</span></strong><p>Reported purity of the submitted sample</p></div>
        <a class="button" target="_blank" rel="noopener noreferrer">Open lab report <span aria-hidden="true">↗</span><span class="commerce-sr"> (PDF)</span></a>
      </div>
      <img src="${assetRoot}/4654e5adb413927c.webp" alt="PURE notebook and laboratory glassware" loading="lazy" decoding="async"></article>
      <aside><p class="eyebrow">Lot KIZN072426</p>
      <h3>Check the sample details.</h3><p>This result applies to the BPC-157 sample listed on the report. The lot supplied with an order can differ.</p>
      <ul><li>Compare the compound name and vial size.</li><li>Match the lot number on the label.</li><li>Check the test date and method in the PDF.</li></ul>
      <a href="/contact">Ask about your lot <span aria-hidden="true">→</span></a></aside>
    </div>`;
  evidence.querySelector('a').href = sample.getAttribute('href');
  process.after(evidence);
  lookup.classList.add('full-band');
  const inside = document.createElement('div');
  inside.className = 'wide lookup-grid';
  inside.append(...lookup.childNodes);
  lookup.append(inside);
  const input = lookup.querySelector('input');
  if (input) input.placeholder = 'e.g. KIZN072426';
  const section = document.querySelector('.location-slab .wide');
  const intro = document.createElement('div');
  intro.append(...section.childNodes);
  section.append(intro);
  section.insertAdjacentHTML('beforeend', `<nav class="delivery-routes" aria-label="Delivery information">
    <a href="/service-directory">Shipping by province</a>
    <a href="/research-documentation/dispatch-vs-delivery">Processing and transit times</a>
    <a href="/track-order">Track an order</a>
  </nav>`);
  const more = document.querySelector('.faq-home .text-link');
  const questions = [
    ['What are peptides?', 'Peptides are short chains of amino acids. Researchers study how their structures affect their properties.'],
    ['What is in the catalog?', 'Browse <a href="/shop/research-peptides">research peptides</a>, <a href="/shop/blends">research blends</a> and <a href="/shop/supplies">laboratory supplies</a>. Research materials are for laboratory use only.'],
    ['Who can order?', 'Research orders require confirmation of age and laboratory use. Review the <a href="/research-use-policy">research use policy</a> before placing an order. You can check delivery options for your address at checkout.'],
    ['What is a COA?', 'A certificate of analysis identifies a sample and records the laboratory’s results. Search the <a href="/coas">lab results</a> by compound, lot number or report number.'],
    ['How do you check purity?', 'Open the original supplier report and compare the lot number, compound and size with the label. Read the test method and result for that sample. <a href="/contact">Ask us</a> to confirm the lot for your order.'],
    ['Which payment methods do you accept?', 'Checkout shows the options for your basket and currency. See <a href="/payment-options">payment options</a> for details.']
  ];
  if (more) {
    copy('.faq-home .eyebrow','Frequently asked questions');
    document.querySelectorAll('.faq-home details').forEach(x=>x.remove());
    for(const [q,a] of questions)more.insertAdjacentHTML('beforebegin','<details><summary>'+q+'</summary><p>'+a+'</p></details>');
  }

  // Keep old homepage bookmarks native, including keyboard, browser history and no-JS loads.
  const jumps = {catalog:'.collection-section h2', coas:'.lookup-block h2', pickup:'.location-slab h2'};
  for (const [id, selector] of Object.entries(jumps)) {
    const target = document.querySelector(selector);
    target.id = id;
    target.tabIndex = -1;
    target.classList.add('home-jump-target');
  }
  const jumpNav = document.createElement('nav');
  jumpNav.className = 'home-section-links';
  jumpNav.setAttribute('aria-label', 'Homepage sections');
  jumpNav.innerHTML = '<details><summary>Jump to section</summary><ul>' +
    [['catalog','Catalog'],['coas','Report lookup'],['subscribe','Recurring orders'],
      ['memberships','Membership terms'],['bulk','Volume order options'],['pickup','Carrier shipping']]
      .map(([id, label]) => '<li><a href="#' + id + '">' + label + '</a></li>').join('') + '</ul></details>';
  document.querySelector('.collection-section').prepend(jumpNav);
  const programs = document.createElement('section');
  programs.className = 'home-section home-order-programs';
  programs.innerHTML = '<header class="section-title"><h2>Research ordering options</h2></header>' +
    '<nav class="guide-links" aria-label="Order programs">' +
    '<a id="bulk" class="home-jump-target" href="/volume-pricing">Volume Pricing <span aria-hidden="true">→</span></a>' +
    '<a id="subscribe" class="home-jump-target" href="/subscribe-and-save">Subscribe &amp; Save <span aria-hidden="true">→</span></a>' +
    '<a id="memberships" class="home-jump-target" href="/memberships">Membership terms <span aria-hidden="true">→</span></a></nav>';
  document.querySelector('.location-slab').before(programs);

}

module.exports = {refineHome,prepareFeatured};
