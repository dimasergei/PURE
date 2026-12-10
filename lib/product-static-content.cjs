'use strict';

const pricing = require('../display-pricing.js');
const {publicPriceMarkup} = require('./public-price-markup.cjs');
const {comparisonSources} = require('./compound-comparisons.cjs');
const {availabilityFor, availabilityConfirmedOn} = require('./product-availability.cjs');
const {validReport, safeUrl} = require('../supplier-coas.js');
const supplierReports = require('../data/supplier-coas.json').reports;
const productSources = {
  ...comparisonSources,
  ghkCopper: {title: 'Maquart and colleagues, GHK-Cu in cultured fibroblasts (1988)', url: 'https://pubmed.ncbi.nlm.nih.gov/3169264/'}
};

// Compound-specific reference notes. Study claims link to their primary sources;
// a paper's experimental sample is separate from a supplied lot.
const compoundNotes = {
  'bpc-157': {
    identity: 'BPC-157 is a synthetic peptide with 15 amino acid residues. The cited study identifies the material as BPC 157 and examines it in rat tendon explants and cultured fibroblasts.',
    research: 'Chang and colleagues measured tissue outgrowth and fibroblast migration in laboratory models. A result for the material studied in that paper does not establish the identity, composition or performance of a separately supplied vial.',
    sourcing: 'As with any research peptide, the questions that matter are lot identity and documentation: which report exists for the lot in the vial, which method produced it, and whether the report names the sample.',
    related: ['tb-500','bpc-tb-500','kpv'], sources: ['chang']
  },
  'tb-500': {
    identity: 'An analytical study of a preparation labelled TB-500 identified an acetylated seven-residue fragment of thymosin beta-4. The full-length parent peptide has 43 residues. Check which form a report identifies when matching it to a vial.',
    research: 'Research on full-length thymosin beta-4 and analytical studies of its fragments answer different questions. When citing a study, record the form that the authors examined and the measurements they reported.',
    sourcing: 'Lot-to-lot documentation is the practical check: a report for a different lot is not a report for the vial in hand. Match the lot identifier before drawing conclusions.',
    related: ['bpc-157','bpc-tb-500'], sources: ['esposito','tb500Briefing']
  },
  'tirzepatide': {
    identity: 'Tirzepatide, identified as LY3298176 in its discovery study, is a peptide with activity at the GIP and GLP-1 receptors. The word dual describes these two receptor targets.',
    research: 'The original discovery and structural studies characterize receptor activity and receptor binding. Record the material, assay and measured endpoint when comparing a result with another paper.',
    sourcing: 'A report for another sample or lot does not establish the contents of this vial. Match the named material, strength, laboratory sample identifier and fulfilled-lot record.',
    related: ['retatrutide','semaglutide','cagrilintide'], sources: ['tirzepatideDiscovery','tirzepatideStructure']
  },
  'retatrutide': {
    identity: 'Retatrutide (LY3437943) has a 39-residue peptide backbone. Researchers have documented agonist activity at the GIP, GLP-1 and glucagon receptors.',
    research: 'The discovery study measures activity at three receptor targets. The structural record identifies the peptide backbone and modified residues; these records answer different questions from the analytical report for a supplied batch.',
    sourcing: 'Use the testing page to inspect available supplier reports. Confirm the exact strength and the connection to the lot assigned to your order before treating a report as evidence about that vial.',
    related: ['tirzepatide','semaglutide','cagrilintide'], sources: ['retatrutideDiscovery','retatrutideBackbone']
  },
  'semaglutide': {
    identity: 'Semaglutide is a 31-amino-acid GLP-1 receptor agonist with a modified sequence and a fatty-acid side chain that extends its duration of action.',
    research: 'When comparing GLP-1 research materials, record the exact sequence, modifications and preparation used in each experiment. A shared receptor target does not make two compounds or analytical samples interchangeable.',
    sourcing: 'The batch report and its match to the vial lot are the evidence; the label alone does not establish analytical identity or content.',
    related: ['tirzepatide','retatrutide','5-amino-1mq']
  },
  'ghk-cu': {
    identity: 'GHK-Cu is the copper complex of the tripeptide glycyl-L-histidyl-L-lysine. Distinguish the peptide sequence, copper content and reported complex composition when reviewing a material specification.',
    research: 'Maquart and colleagues examined collagen synthesis in cultured fibroblasts exposed to the copper-tripeptide complex. That experiment concerns its stated cell model and sample; it is not an analysis of a PURE vial.',
    sourcing: 'Ask which measurements identify the peptide and copper complex for the lot. A chromatographic purity percentage alone does not establish copper content or the mass of peptide in a vial.',
    related: ['ahk-cu','snap8','glow','klow'], sources: ['ghkCopper']
  },
  'nad': {
    identity: 'NAD+ (nicotinamide adenine dinucleotide) is a coenzyme central to redox biochemistry, not a peptide. Research interest centers on its role in cellular-energy pathways and sirtuin biology.',
    research: 'Distinguish NAD+ from reduced NADH and from NAD precursors when reviewing a protocol or material specification. Use the exact material name and analytical identity recorded for the sample.',
    sourcing: 'Because NAD+ is a ubiquitous reagent, grade and documentation vary widely between suppliers. Check the report for identity and assay, not just a percentage.',
    related: ['mots-c','ss-31','epithalon']
  },
  'ipamorelin': {
    identity: 'Ipamorelin is a pentapeptide classified as a growth-hormone secretagogue. PURE lists the single compound separately from premixed products containing a second peptide.',
    research: 'When comparing single compounds and premixed materials, record every named component and its stated mass. The total mass of a blend is different from the mass of ipamorelin alone.',
    sourcing: 'Standard lot documentation applies; blends that pair it with a GHRH analog should state the mass of each component.',
    related: ['cjc-1295-no-dac','cjc-1295-dac','cjc-ipamorelin','tesamorelin','tesa-ipa']
  }
};

// Restate a catalog blurb as a sentence: drop the trailing period and lower-case
// the leading word only when it is a plain adjective, never a proper noun or code.
function blurbSentence(product) {
  const blurb = String(product.blurb || '').trim().replace(/\.$/, '');
  const first = blurb.split(/\s+/)[0] || '';
  const plain = /^[A-Z][a-z]+$/.test(first) && !/^(?:BPC|TB|GHK|AHK|NAD|CJC|KPV|LL|DSIP|VIP|MOTS|PT|SS|ARA|AOD|Snap8|Glow|KLOW|Thymosin|Semax|Selank|Adamax|Pinealon|Kisspeptin|Oxytocin|Melanotan|Glutathione|Epithalon|Ipamorelin|Sermorelin|Tesamorelin|Retatrutide|Tirzepatide|Semaglutide|Cagrilintide)$/.test(first);
  const body = plain ? first.toLowerCase() + blurb.slice(first.length) : blurb;
  return body;
}

// Default handling/notes for any compound without a specific entry.
const defaultNotes = product => {
  const body = String(product.blurb || '').trim().replace(/\.$/, '');
  const blendMass = product.variants.some(variant => variant.size.includes('/'))
    ? 'Each component mass is shown separately in the selected variant.'
    : 'The listed size is the total blend mass; component amounts require a separate specification.';
  const identity = product.premixed_blend
    ? product.name + ' is a premixed research blend with multiple components supplied together. ' + blendMass
    : product.name + ': ' + body + '.';
  return {
    identity: identity.replace(/\s+/g, ' ').replace(/ \./g, '.'),
    research: product.premixed_blend
      ? 'Compare the stated components and their quantities before comparing blends. A study or report on one isolated component does not describe the complete premixed material.'
      : 'Compare the named material, stated size and analytical specification when sourcing this product. The documentation guide explains how to distinguish identity, chromatographic purity and measured content.',
    sourcing: 'The testing page lists the supplier documents currently on file and identifies gaps in coverage. A matching product name or strength does not establish the lot assigned to an order. Request the exact fulfilled-lot document when ordering.',
    related: []
  };
};

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

function productTitle(product, brand = 'PURE') {
  const size = product.variants.length === 1 ? ' ' + product.variants[0].size : '';
  const kind = product.category === 'supplies' ? 'Laboratory Supply' : /blend|premixed/i.test(product.blurb) ? 'Research Blend' : /peptide/i.test(product.blurb) ? 'Research Peptide' : 'Laboratory Research';
  return product.name + size + ' ' + kind + ' | ' + brand + ' Canada';
}

function productReportSummary(product, records = supplierReports) {
  const sizes = new Set(product.variants.map(variant => variant.size));
  const matches = records.filter(report => validReport(report) && report.product_id === product.id && sizes.has(report.size))
    .sort((a, b) => String(b.report_date || '').localeCompare(String(a.report_date || '')) || a.id.localeCompare(b.id));
  if (!matches.length) return '';
  const selected = [];
  for (const variant of product.variants) {
    const report = matches.find(item => item.size === variant.size);
    if (report) selected.push(report);
    if (selected.length === 2) break;
  }
  for (const report of matches) {
    if (selected.length === 2) break;
    if (!selected.some(item => item.id === report.id)) selected.push(report);
  }
  const library = '/coas?product=' + encodeURIComponent(product.id);
  const entries = selected.map(report => {
    const original = safeUrl(report.document_type === 'images' && safeUrl(report.source_library_url) ? report.source_library_url : report.document_url);
    const verification = safeUrl(report.verification_url);
    return '<li data-product-report-id="' + escape(report.id) + '" data-product-report-size="' + escape(report.size) + '">'
      + '<strong>' + escape(product.name + ' · ' + report.size) + '</strong>'
      + '<p>Laboratory: ' + escape(report.lab_name) + '. Report: ' + escape(report.report_id) + '. Reported lot: ' + escape(report.lot) + (report.report_date ? '. Report date: ' + escape(report.report_date) : '') + '.</p>'
      + '<p>Supplier source: ' + escape(report.supplier) + '. Report client: ' + escape(report.report_client) + '.</p>'
      + '<a href="' + escape(original) + '" target="_blank" rel="noopener noreferrer">Open original report</a>'
      + (verification ? ' · <a href="' + escape(verification) + '" target="_blank" rel="noopener noreferrer">Verify certificate</a>' : '')
      + ' · <a href="' + library + '&amp;size=' + encodeURIComponent(report.size) + '#report-' + encodeURIComponent(report.id) + '">All reports for ' + escape(report.size) + '</a></li>';
  }).join('');
  return '<section data-product-report-summary aria-labelledby="product-report-title"><h2 id="product-report-title">Supplier reports for listed strengths</h2>'
    + '<p>These selected references match this product name and listed strength. Each report describes its submitted sample; a match to the lot supplied with your order is not confirmed.</p>'
    + '<ul>' + entries + '</ul><p><a href="' + library + '">Browse all reports for ' + escape(product.name) + '</a> or <a href="/contact">request the report for your fulfilled lot</a>.</p></section>';
}

function productIntro(product, {currency = pricing.defaultCurrency, image = null} = {}) {
  const code = String(currency).toUpperCase();
  const url = '/product/' + encodeURIComponent(product.id);
  const first = product.variants[0];
  const notes = compoundNotes[product.id] || defaultNotes(product);
  const isSupply = product.category === 'supplies';
  const sizes = product.variants.map(variant => variant.size).join(', ');
  const availableSizes = product.variants.filter(variant => availabilityFor(product.id, variant.size));
  const availability = availableSizes.length
    ? '<p data-product-availability data-availability-confirmed="' + escape(availabilityConfirmedOn) + '">Available to order: ' + availableSizes.map(variant => '<span data-available-size="' + escape(variant.size) + '">' + escape(variant.size) + '</span>').join(', ') + '.</p>'
    : '';

  const relatedList = (notes.related || [])
    .filter(id => id !== product.id)
    .map(id => '<a href="/product/' + encodeURIComponent(id) + '">' + escape(id) + '</a>')
    .join(', ');

  const identityBlock = [
    '<h2>Identity and characterization</h2>',
    '<p>' + escape(notes.identity) + '</p>'
  ].join('\n');

  const researchBlock = isSupply ? '' : [
    '<h2>What the research examines</h2>',
    '<p>' + escape(notes.research) + '</p>'
  ].join('\n');

  const sourcingBlock = [
    '<h2>Documentation and lots</h2>',
    '<p>' + escape(notes.sourcing) + '</p>',
    '<p>Read <a href="/research-documentation/reading-a-coa">how to read a certificate of analysis</a>, and use the <a href="/research-documentation/supplier-checklist">supplier checklist</a> when comparing sources.</p>'
  ].join('\n');
  const sourceLinks = (notes.sources || []).map(key => productSources[key]).filter(Boolean)
    .map(source => '<li><a href="' + escape(source.url) + '" rel="noopener noreferrer">' + escape(source.title) + '</a></li>').join('');
  const sourcesBlock = sourceLinks ? '<h2>Sources for the research notes</h2><ul>' + sourceLinks + '</ul>' : '';

  const faqBlock = isSupply ? '' : [
    '<h2>Common questions</h2>',
    '<details><summary>What is ' + escape(product.name) + '?</summary><p>' + escape(notes.identity) + '</p></details>',
    '<details><summary>Where can I confirm storage conditions?</summary><p>Request the supplier\u2019s conditions for the exact material and lot, including the stated form and unopened storage requirements. Conditions for a different preparation or a paper\u2019s experimental sample do not establish conditions for this vial.</p></details>',
    '<details><summary>What sizes are listed?</summary><p>' + escape(sizes) + '. Prices are shown in the table above and at checkout.</p></details>',
    '<details><summary>Which report applies to my vial?</summary><p>A report describes the sample it names. Match the batch or lot identifier on the vial to the report before treating it as evidence about that container.</p></details>'
  ].join('\n');

  const rows = product.variants.map(variant => {
    if (!variant.size || !Number.isFinite(variant.price) || variant.price < 0) throw Error('Invalid catalog variant for ' + product.id);
    return '<tr><th scope="row"><a href="' + url + '?size=' + encodeURIComponent(variant.size) + '">' + escape(variant.size) + '</a></th><td>' + publicPriceMarkup(Math.round(variant.price * 100), {currency: code}) + '</td></tr>';
  }).join('');

  const picture = image
    ? '<div class="ap-detail-image"><img src="' + escape(image) + '" width="1081" height="1455" alt="' + escape(product.name + ' ' + first.size + ' PURE product label') + '" decoding="async" fetchpriority="high"></div>'
    : '';

  return '<section class="ap-container ap-product-layout" data-product-static><div class="ap-detail-copy">'
    + '<p>' + (isSupply ? 'Laboratory supplies' : 'Laboratory research') + '</p>'
    + '<h1>' + escape(product.name) + '</h1>'
    + '<p>' + escape(product.blurb) + '</p>'
    + '<div data-product-reference>' + availability + identityBlock
    + '\n<h2>Sizes and prices</h2><table><caption>Catalog prices per unit</caption><thead><tr><th scope="col">Size</th><th scope="col">Price</th></tr></thead><tbody>' + rows + '</tbody></table>'
    + researchBlock
    + sourcingBlock
    + productReportSummary(product)
    + sourcesBlock
    + faqBlock
    + (relatedList ? '\n<h2>Related compounds</h2><p>' + relatedList + '</p>' : '')
    + '\n<p>For laboratory research only. Not for human or animal use.</p>'
    + '\n<p>Review <a href="/coas?product=' + encodeURIComponent(product.id) + '">product documentation</a> and request the report for your fulfilled lot. Listed prices exclude shipping and applicable taxes; final totals are shown at checkout.</p>'
    + '\n<p><a href="/shop">Browse the research catalog</a> \u00b7 <a href="/local">Waterloo pickup and delivery</a></p>'
    + '<noscript><p>Enable JavaScript to select a quantity and order, or <a href="/contact">contact PURE</a> for assistance.</p></noscript>'
    + '</div></div>' + picture + '</section>';
}

module.exports = {productTitle, productIntro, compoundNotes, productReportSummary};
