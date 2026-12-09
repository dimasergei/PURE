'use strict';

const pricing = require('../display-pricing.js');
const {publicPriceMarkup} = require('./public-price-markup.cjs');

// Compound-specific long-form reference notes. Factual, neutral, RUO-safe.
// Facts below are widely published compound characterizations (sequence class,
// amino-acid length, receptor class, discovery context) plus sourcing and
// handling notes that apply to any supplier's lyophilized vial. Where a claim
// depends on a specific study, it is phrased as "published research examines".
const compoundNotes = {
  'bpc-157': {
    identity: 'BPC-157 is a synthetic pentadecapeptide: a stable 15-amino-acid fragment sequence derived from a peptide found in gastric juice. Its small size and resistance to enzymatic breakdown are the reasons it is one of the most-studied peptide fragments in tissue-repair literature.',
    research: 'Published research examines BPC-157 in models of tendon, ligament, muscle and gastrointestinal tissue, angiogenesis and nitric-oxide signaling. The peptide is frequently studied alongside TB-500, another fragment peptide with a complementary research record.',
    sourcing: 'As with any research peptide, the questions that matter are lot identity and documentation: which report exists for the lot in the vial, which method produced it, and whether the report names the sample.',
    related: ['tb-500','bpc-tb-500','kpv']
  },
  'tb-500': {
    identity: 'An analytical study of a preparation labelled TB-500 identified an acetylated seven-residue fragment of thymosin beta-4. The full-length parent peptide has 43 residues. Check which form a report identifies when matching it to a vial.',
    research: 'Research on full-length thymosin beta-4 and analytical studies of its fragments answer different questions. When citing a study, record the form that the authors examined and the measurements they reported.',
    sourcing: 'Lot-to-lot documentation is the practical check: a report for a different lot is not a report for the vial in hand. Match the lot identifier before drawing conclusions.',
    related: ['bpc-157','bpc-tb-500']
  },
  'tirzepatide': {
    identity: 'Tirzepatide is a 39-amino-acid peptide that acts at both the GIP and GLP-1 receptors \u2014 a dual-incretin agonist. Its sequence is engineered rather than naturally occurring, and it is one of the most heavily researched metabolic peptides of the current decade.',
    research: 'Published research examines glucose control, insulin sensitivity, and food-intake and body-composition endpoints across incretin-receptor classes. Readers comparing metabolic peptides usually place it beside retatrutide, a triple-agonist, and semaglutide, a single GLP-1 agonist.',
    sourcing: 'Because tirzepatide is widely counterfeited, lot documentation matters more here than for most compounds. A purity number without a report, or a report for another lot, is not evidence about this vial.',
    related: ['retatrutide','semaglutide','cagrilintide']
  },
  'retatrutide': {
    identity: 'Retatrutide (LY3437943) has a 39-residue peptide backbone. Researchers have documented agonist activity at the GIP, GLP-1 and glucagon receptors.',
    research: 'Published research compares triple-agonist signaling with dual- and single-agonist peptides on metabolic endpoints. It is usually studied alongside tirzepatide and semaglutide for contrast.',
    sourcing: 'Given the price per milligram, batch documentation and supplier verification are the practical safeguards. PURE publishes supplier reports for this compound on the testing page.',
    related: ['tirzepatide','semaglutide','cagrilintide']
  },
  'semaglutide': {
    identity: 'Semaglutide is a 31-amino-acid GLP-1 receptor agonist with a modified sequence and a fatty-acid side chain that extends its duration of action.',
    research: 'Published research examines glucose-dependent insulin secretion, appetite signaling and cardiovascular endpoints in the GLP-1 class. It is the reference compound against which newer dual- and triple-agonists are compared.',
    sourcing: 'A heavily counterfeited compound. The batch report and its match to the vial lot are the evidence; the label alone is not.',
    related: ['tirzepatide','retatrutide','5-amino-1mq']
  },
  'ghk-cu': {
    identity: 'GHK-Cu is a copper-binding tripeptide (glycyl-L-histidyl-L-lysine) that complexes copper(II). It is one of the most-studied skin-research peptides, with decades of literature on extracellular-matrix remodeling.',
    research: 'Published research examines GHK-Cu in fibroblast and dermal models, collagen synthesis and copper-transport questions. Its close analog AHK-Cu differs at one residue position.',
    sourcing: 'GHK-Cu is typically supplied as a lyophilized powder with a copper complex ratio stated. The report should identify the copper content and peptide identity for the lot.',
    related: ['ahk-cu','snap8','glow','klow']
  },
  'nad': {
    identity: 'NAD+ (nicotinamide adenine dinucleotide) is a coenzyme central to redox biochemistry, not a peptide. Research interest centers on its role in cellular-energy pathways and sirtuin biology.',
    research: 'Published research examines NAD+ decline with age and NAD-precursor supplementation. PURE lists NAD+ in research quantities with supplier reports available.',
    sourcing: 'Because NAD+ is a ubiquitous reagent, grade and documentation vary widely between suppliers. Check the report for identity and assay, not just a percentage.',
    related: ['mots-c','ss-31','epithalon']
  },
  'ipamorelin': {
    identity: 'Ipamorelin is a selective ghrelin-receptor agonist pentapeptide studied for growth-hormone secretagogue signaling without the broad receptor activity of earlier-generation compounds.',
    research: 'Published research compares ipamorelin with other secretagogues on GH-release selectivity. It is frequently paired with CJC-1295 analogs in growth-hormone research programs.',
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
  const body = blurbSentence(product);
  const identity = product.premixed_blend
    ? product.name + ' is a premixed research blend: multiple peptide components supplied together in a single vial. Mass is listed per component, so each compound keeps its own documentation trail.'
    : product.name + ' is supplied as a ' + (/^[AEIOU]/i.test(body) ? 'n ' : ' ') + body + ' in a lyophilized research vial.';
  return {
    identity: identity.replace(/\s+/g, ' ').replace(/ \./g, '.'),
    research: 'Published research on this compound examines its receptor class, structure and reported laboratory findings. It is usually studied alongside compounds in the same research area, which is why the related links below are grouped by area rather than by claim.',
    sourcing: 'Every PURE compound has a supplier report reference for its lot. See the testing page for the documents on file, and use the COA reading guide to interpret what a report does and does not establish.',
    related: []
  };
};

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

function productTitle(product, brand = 'PURE') {
  const size = product.variants.length === 1 ? ' ' + product.variants[0].size : '';
  const kind = product.category === 'supplies' ? 'Laboratory Supply' : /blend|premixed/i.test(product.blurb) ? 'Research Blend' : /peptide/i.test(product.blurb) ? 'Research Peptide' : 'Laboratory Research';
  return product.name + size + ' ' + kind + ' | ' + brand + ' Canada';
}

function productIntro(product, {currency = pricing.defaultCurrency, image = null} = {}) {
  const code = String(currency).toUpperCase();
  const url = '/product/' + encodeURIComponent(product.id);
  const first = product.variants[0];
  const notes = compoundNotes[product.id] || defaultNotes(product);
  const isSupply = product.category === 'supplies';
  const sizes = product.variants.map(variant => variant.size).join(', ');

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

  const faqBlock = isSupply ? '' : [
    '<h2>Common questions</h2>',
    '<details><summary>What is ' + escape(product.name) + '?</summary><p>' + escape(notes.identity) + '</p></details>',
    '<details><summary>How should the ' + escape(product.name) + ' vial be stored before reconstitution?</summary><p>Lyophilized research vials are typically stored cold and protected from light; follow the supplier\u2019s stated conditions for the lot. After reconstitution, follow laboratory practice and use promptly.</p></details>',
    '<details><summary>What sizes are available?</summary><p>' + escape(sizes) + '. Prices are shown in the table above and at checkout.</p></details>',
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
    + identityBlock
    + '\n<h2>Sizes and prices</h2><table><caption>Catalog prices per unit in <span data-display-currency="code">' + escape(code) + '</span></caption><thead><tr><th scope="col">Size</th><th scope="col">Price (<span data-display-currency="code">' + escape(code) + '</span>)</th></tr></thead><tbody>' + rows + '</tbody></table>'
    + researchBlock
    + sourcingBlock
    + faqBlock
    + (relatedList ? '\n<h2>Related compounds</h2><p>' + relatedList + '</p>' : '')
    + '\n<p>For laboratory research only. Not for human or animal use.</p>'
    + '\n<p>Review <a href="/coas?product=' + encodeURIComponent(product.id) + '">product documentation</a> and request the report for your fulfilled lot. Listed prices exclude shipping and applicable taxes; final totals are shown at checkout.</p>'
    + '\n<p><a href="/shop">Browse the research catalog</a> \u00b7 <a href="/local">Waterloo pickup and delivery</a></p>'
    + '<noscript><p>Enable JavaScript to select a quantity and order, or <a href="/contact">contact PURE</a> for assistance.</p></noscript>'
    + '</div>' + picture + '</section>';
}

module.exports = {productTitle, productIntro, compoundNotes};
