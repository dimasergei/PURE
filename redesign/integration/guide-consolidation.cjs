'use strict';

// Keep the lists explicit. A newly published article requires an editorial decision.
const origin = 'https://getpurelabs.com';
const prefix = '/research-documentation/';
const hubs = [
  {route: '/research-library/purchasing', title: 'Research orders and receiving records',
    description: 'Follow a purchase from the first quotation to a receiving log. Check currency, documentation, import conditions and delivery records.',
    slugs: [
      'what-drives-a-peptide-quotation',
      'compare-price-per-milligram',
      'currency-and-order-totals',
      'waterloo-orders',
      'research-peptide-purchasing-risk-review',
      'comparing-domestic-and-imported-supply',
      'customs-documents-research-materials',
      'peptide-tariff-classification-canada',
      'import-eligibility-for-peptide-products',
      'checking-peptide-product-status-in-canada',
      'canadian-peptide-patent-records',
      'biosimilar-status-and-research-peptides',
      'what-gmp-evidence-covers',
      'qualifying-an-api-source',
      'receiving-a-bulk-peptide-order',
      'laboratory-reorder-point-register',
    ]},
  {route: '/research-library/measurement', title: 'Analytical methods and reference standards',
    description: 'Read measurement units, chromatography data, calibration records and identity evidence together. Check what each method can establish.',
    slugs: [
      'mass-units-on-labels',
      'choosing-evidence-for-peptide-characterisation',
      'compare-chromatograms',
      'reading-peptide-chromatography-reports',
      'interpreting-lc-uv-and-lc-ms',
      'reading-purity-and-potency-results',
      'reference-material-certificate-values',
      'internal-standards-and-peptide-quantitation',
      'what-confirms-a-peptide-sequence',
      'interpreting-secondary-structure',
      'interpreting-a-peptide-elisa',
      'read-an-endotoxin-result',
      'evaluating-independent-laboratory-reports',
    ]},
  {route: '/research-library/laboratory-records', title: 'Sample records, handling and stability',
    description: 'Compare laboratory records for sample identity, storage, stability and handling. Trace differences between lots and identify gaps in the evidence.',
    slugs: [
      'traceable-research-material-library',
      'comparing-peptide-lots',
      'dry-vial-or-solution-labelling',
      'interpreting-a-peptide-stock-record',
      'reading-buffer-specifications',
      'dmso-in-peptide-assay-records',
      'bacteriostatic-water-and-research-diluents',
      'reading-a-reconstitution-specification',
      'visible-solids-in-peptide-samples',
      'interpreting-ph-stability-data',
      'peptide-adsorption-and-sample-recovery',
      'interpreting-peptide-light-exposure-data',
      'half-life-in-peptide-stability-studies',
      'evidence-of-peptide-degradation',
      'comparing-peptide-stability-studies',
      'whmis-reading-peptide-hazards',
      'peptide-handling-documents-and-hazard-communication',
      'laboratory-needle-gauge-and-instrument-fit',
      'reading-sterile-filtration-claims',
      'contamination-events-and-material-traceability',
    ]},
  {route: '/research-library/study-design', title: 'Peptide study design and evidence',
    description: 'Review the study model, controls, endpoints and limits of a published result. Distinguish observations in different experimental settings.',
    slugs: [
      'classifying-research-peptide-materials',
      'peptide-and-growth-factor-terminology',
      'peptide-drug-classes-and-evidence',
      'what-a-peptide-study-protocol-should-record',
      'reproducibility-records-for-peptide-studies',
      'interpreting-in-vitro-peptide-studies',
      'reading-cell-model-peptide-studies',
      'reading-animal-study-evidence',
      'reading-a-rare-disease-peptide-trial',
      'incubation-times-in-research-papers',
      'reading-concentration-response-curves',
      'evaluating-peptide-synergy-claims',
      'reading-metabolic-signalling-studies',
      'peptides-as-diagnostic-assay-reagents',
      'what-a-lead-optimization-result-shows',
    ]},
  {route: '/research-library/cosmetic-labels', title: 'Cosmetic labels and ingredient names',
    description: 'Read ingredient declarations, claims, product categories and Canadian notification records. Check when a label leaves the actual formulation unclear.',
    slugs: [
      'read-cosmetic-ingredient-lists',
      'understanding-a-cosmetic-peptide-on-a-label',
      'decoding-peptide-ingredient-names',
      'obtaining-an-inci-name',
      'palmitoyl-peptide-ingredient-names',
      'acetyl-hexapeptide-eight-label-name',
      'ingredient-declarations-for-peptide-cosmetics',
      'interpreting-peptide-percentages-in-cosmetics',
      'anti-aging-cosmetic-ingredient-lists',
      'fragrance-free-peptide-cosmetic-labels',
      'selecting-finished-peptide-cosmetics',
      'classifying-canadian-cosmetic-claims',
      'canadian-finished-cosmetic-label-review',
      'checking-canada-cosmetic-ingredient-hotlist',
      'canadian-cosmetic-notification-record',
      'reading-iso-22716-scope',
    ]},
  {route: '/research-library/formulation', title: 'Formulation and stability records',
    description: 'Examine ingredient specifications, formulation briefs, storage studies and preservation evidence for finished cosmetics.',
    slugs: [
      'peptide-serum-development-brief',
      'reviewing-peptide-formulation-development-files',
      'qualifying-cosmetic-peptide-ingredients',
      'assessing-a-private-label-cosmetic',
      'small-batch-cosmetic-test-records',
      'peptide-emulsion-product-brief',
      'peptide-body-lotion-release-file',
      'carrier-oil-cosmetic-specifications',
      'assessing-encapsulated-cosmetic-peptides',
      'evidence-for-peptide-formulation-compatibility',
      'preservation-evidence-for-peptide-cosmetics',
      'cosmetic-preservation-challenge-report',
      'reading-finished-cosmetic-stability-studies',
      'scope-of-cosmetic-shelf-life',
    ]},
  {route: '/research-library/cosmetic-studies', title: 'Evidence in cosmetic studies',
    description: 'Compare ingredient studies with finished product studies. Identify the test conditions, the observed endpoints and the limits of each claim.',
    slugs: [
      'evaluating-finished-cosmetic-performance-tests',
      'evaluating-penetration-enhancer-evidence',
      'reading-in-vitro-skin-absorption',
      'interpreting-a-cosmetic-irritation-assessment',
      'cosmetic-peptides-and-reaction-records',
      'peptide-and-retinoid-label-review',
      'comparing-peptide-and-retinol-cosmetic-claims',
      'assessing-peptides-and-exfoliating-acids',
      'niacinamide-peptide-formula-evidence',
      'vitamin-c-forms-in-peptide-cosmetics',
      'reading-peptide-hair-care-claims',
      'signal-peptide-cream-evidence',
      'reading-a-copper-peptide-serum-label',
      'collagen-peptide-claims-and-studies',
      'copper-peptide-skincare-evidence',
    ]},
  {route: '/research-library/material-identity', title: 'Peptide identity and naming',
    description: 'Check names, fragments and chemical forms against the original studies. Distinguish a material identifier from a result reported in a study.',
    slugs: [
      'bpc-157-reading-the-original-research',
      'tb-500-and-thymosin-naming',
      'bpc-157-and-tb-500-records-compared',
      'kpv-form-and-sample-identity',
      'ghk-cu-copper-complex-identity',
      'ss31-cardiolipin-evidence',
      'ss31-and-motsc-compared',
      'semax-material-identification',
      'selank-and-tuftsin-material-identity',
    ]},
  {route: '/research-library/signalling', title: 'Peptide signalling and sequence references',
    description: 'Use sequence and study references to distinguish related fragments, analogues and signalling materials in laboratory documentation.',
    slugs: [
      'epithalon-research-literature-and-labels',
      'dsip-name-and-evidence',
      'dihexa-identity-and-retraction',
      'comparing-four-growth-signalling-materials',
      'ipamorelin-material-and-study-endpoints',
      'cjc-1295-identifiers-and-dac-designations',
      'sermorelin-1-29-reference',
      'kisspeptin-fragment-identifiers',
      'pt141-bremelanotide-identifiers',
    ]},
  {route: '/research-library/metabolic-research', title: 'Material identifiers in metabolic research',
    description: 'Compare research codes, material classes and study endpoints across the literature on metabolic signalling.',
    slugs: [
      'tirzepatide-material-and-study-identifiers',
      'semaglutide-identity-and-documentation',
      'retatrutide-research-code-and-receptor-profile',
      'aod9604-and-retatrutide-compared',
      'aod9604-fragment-and-chemical-form',
      '5-amino-1mq-material-class',
      'nnmt-inhibitor-and-nad-coenzyme',
      'slu-pp-332-evidence-record',
    ]},
];

const redirects = Object.create(null);
for (const hub of hubs) for (const slug of hub.slugs) {
  if (redirects[prefix + slug]) throw Error('Duplicate guide assignment: ' + slug);
  redirects[prefix + slug] = hub.route + '#' + slug;
}

function destination(href) {
  if (!href || !href.includes(prefix)) return href;
  const url = new URL(href, origin);
  if (![origin, 'https://www.getpurelabs.com'].includes(url.origin)) return href;
  const next = redirects[url.pathname.replace(/(?:\.html|\/)$/, '')];
  if (!next) return href;
  const [route, slug] = next.split('#');
  const section = url.hash ? '--' + url.hash.slice(1) : '';
  return (href.startsWith('/') && !href.startsWith('//') ? '' : origin) + route + url.search + '#' + slug + section;
}

function rewriteLinks(document) {
  for (const link of document.querySelectorAll('a[href*="/research-documentation/"]')) {
    const original = link.getAttribute('href');
    const href = destination(original);
    if (href !== original) link.setAttribute('href', href);
  }
}

// A design-only rebuild can start with a complete pre-consolidation feed.
// Keep original GUIDs stable for subscribers and regenerate chapter links even
// for entries already present. Native items carry their own publication dates.
function researchFeed(source, records) {
  const {JSDOM} = require('jsdom');
  const dom = new JSDOM(source, {contentType:'application/xml'});
  try {
    const doc = dom.window.document;
    const channel = doc.querySelector('rss > channel');
    if (!channel) throw Error('Missing research RSS channel');
    const entries = new Map();
    for (const item of channel.querySelectorAll('item')) {
      const id = item.querySelector('guid')?.textContent.trim();
      if (!id || entries.has(id)) throw Error('Invalid or duplicate research GUID: ' + id);
      entries.set(id, item);
    }
    for (const row of records) {
      if (!row.url.startsWith(prefix)) continue;
      const id = origin + row.url;
      const href = destination(id);
      let item = entries.get(id);
      if (!item) {
        item = doc.createElement('item');
        item.append(element(doc, 'title', row.heading || row.title), element(doc, 'link', href),
          element(doc, 'guid', id), element(doc, 'description', row.description));
        channel.append(item);
        entries.set(id, item);
      }
      item.querySelector('link').textContent = href;
      item.querySelector('guid').setAttribute('isPermaLink', String(id === href));
    }
    return {xml:'<?xml version="1.0" encoding="UTF-8"?>' + dom.serialize(), count:entries.size};
  } finally { dom.window.close(); }
}

function element(document, tag, text, attributes = {}) {
  const node = document.createElement(tag);
  node.textContent = text;
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}

function addReading(document, view, list, row, slug) {
  if (!row) throw Error('Missing source for ' + slug);
  const source = document.createElement('template');
  source.innerHTML = row.html;
  const body = source.content.querySelector('.ed-article');
  const intro = source.content.querySelector('.ed-hero h1');
  if (!body || !intro) throw Error('Unexpected guide template: ' + slug);
  const name = intro.textContent.trim();
  const li = document.createElement('li');
  li.append(element(document, 'a', name, {href: '#' + slug}));
  list.append(li);
  const article = element(document, 'article', '', {id:slug, class:'pr-chapter', tabindex:'-1', 'aria-labelledby':slug + '--title'});
  article.append(element(document, 'h2', name, {id: 'title'}));
  // The dated edition and the original introductory paragraph are siblings.
  // Move both, otherwise adding a date silently displaces the author's lede.
  while (intro.nextElementSibling?.matches('p')) article.append(intro.nextElementSibling);
  // Preserve the complete body, practical examples, linked sources, related materials and review notes.
  article.append(...body.childNodes, ...source.content.querySelectorAll('.ed-page > .ed-box'));
  for (const heading of article.querySelectorAll('h2:not(#title),h3,h4,h5')) {
    const sub = document.createElement('h' + (Number(heading.localName.slice(1)) + 1));
    for (const attr of heading.attributes) sub.setAttribute(attr.name, attr.value);
    sub.append(...heading.childNodes);
    heading.replaceWith(sub);
  }
  const ids = new Set([...article.querySelectorAll('[id]')].map(n => n.id));
  for (const node of article.querySelectorAll('[id]')) node.id = slug + '--' + node.id;
  for (const node of article.querySelectorAll('[aria-labelledby],[aria-describedby],[aria-controls],[for],[headers]')) {
    for (const key of ['aria-labelledby','aria-describedby','aria-controls','for','headers']) {
      if (node.hasAttribute(key)) node.setAttribute(key, node.getAttribute(key).split(/\s+/).map(id => ids.has(id) ? slug + '--' + id : id).join(' '));
    }
  }
  for (const a of article.querySelectorAll('a[href^="#"]')) {
    const id = a.getAttribute('href').slice(1);
    if (ids.has(id)) a.href = '#' + slug + '--' + id;
  }
  article.append(element(document, 'a', 'Back to contents', {href:'#contents', class:'pr-back'}));
  view.append(article);
  const reviewed = article.querySelector('[data-editorial-review] time[datetime]')?.getAttribute('datetime');
  const citations = [...new Set([...(row.citations || []), ...Array.from(
    article.querySelectorAll('[data-guide-sources] a[href^="https://"]'), a => a.getAttribute('href')
  ).filter(href => new URL(href).origin !== origin)])];
  return {'@type':'WebPageElement', '@id':origin + redirects[prefix + slug], name,
    ...(reviewed ? {dateModified:reviewed} : {}), ...(citations.length ? {citation:citations} : {})};
}

function renderHub(document, route, archive) {
  const hub = hubs.find(h => h.route === route);
  if (!hub) return false;
  const url = origin + route;
  const main = document.querySelector('main');
  main.classList.add('pure-resource-view', 'pr-chapters');
  main.replaceChildren();
  const nav = element(document, 'nav', '', {'aria-label':'Breadcrumb'});
  nav.append(element(document, 'a', 'Home', {href:'/'}), ' / ', element(document, 'a', 'Research guides', {href:'/research-documentation'}));
  const list = document.createElement('ol');
  const contents = element(document, 'nav', '', {'aria-labelledby':'contents', class:'pr-contents'});
  contents.append(element(document, 'h2', 'Contents', {id:'contents', tabindex:'-1'}), list);
  const compiled = element(document, 'p', 'Collection assembled ', {class:'guide-meta'});
  compiled.append(element(document, 'time', 'December 10, 2026', {datetime:'2026-12-10'}));
  main.append(nav, element(document,'h1',hub.title), compiled, element(document,'p',hub.description,{class:'guide-lead'}), contents);
  const chapters = hub.slugs.map(slug => addReading(document, main, list, archive.get(prefix + slug), slug));
  const related = element(document, 'nav', '', {'aria-label':'More research resources', class:'pr-quick-links'});
  related.append(element(document, 'a', 'All research guides', {href:'/research-documentation'}), element(document, 'a', 'Report lookup', {href:'/coas'}), element(document, 'a', 'Research tools', {href:'/research-tools'}), element(document, 'a', 'Browse the catalog', {href:'/shop'}));
  main.append(related);
  document.title = hub.title + ' | PURE';
  document.querySelector('meta[name="description"]').content = hub.description;
  document.querySelectorAll('script[type="application/ld+json"]').forEach(script => script.remove());
  const graph = document.createElement('script');
  graph.type = 'application/ld+json';
  graph.textContent = JSON.stringify({'@context':'https://schema.org','@graph':[
    {'@type':'CollectionPage','@id':url+'#page',url,name:hub.title,description:hub.description,
      dateModified:'2026-12-10',isPartOf:{'@id':origin+'/#website'},breadcrumb:{'@id':url+'#breadcrumb'},hasPart:chapters},
    {'@type':'BreadcrumbList','@id':url+'#breadcrumb',itemListElement:[
      {'@type':'ListItem',position:1,name:'Home',item:origin+'/'},
      {'@type':'ListItem',position:2,name:'Research guides',item:origin+'/research-documentation'},
      {'@type':'ListItem',position:3,name:hub.title,item:url}
    ]},
    {'@type':'WebSite','@id':origin+'/#website',name:'PURE',url:origin+'/',publisher:{'@id':origin+'/#organization'}},
    {'@type':'Organization','@id':origin+'/#organization',name:'PURE',url:origin+'/'}
  ]}).replaceAll('<','\\u003c');
  document.head.append(graph);
  return true;
}

module.exports = {hubs, redirects, destination, rewriteLinks, renderHub, researchFeed};
