'use strict';

// Editorial dates describe content changes, never the build or crawl time.
const updated = '2026-12-08';
const hub = '/research-documentation';
const sources = {
  q7: {title: 'FDA / ICH Q7A, section 11.4: Certificates of Analysis', url: 'https://www.fda.gov/regulatory-information/search-fda-guidance-documents/q7a-good-manufacturing-practice-guidance-active-pharmaceutical-ingredients'},
  srm: {title: 'NIST: Standard Reference Material definitions and certificates', url: 'https://www.nist.gov/srm/srm-definitions'},
  purity: {title: 'IUPAC Gold Book: chemical purity', url: 'https://goldbook.iupac.org/terms/view/08014'},
  area: {title: 'Agilent OpenLab CDS 2.8: Data Analysis Reference Guide, Area% calculation', url: 'https://www.agilent.com/cs/library/usermanuals/public/CDS_v2.8_DataAnalysisReferenceGuide_en.pdf'},
  validation: {title: 'FDA / ICH Q2(R2): Validation of Analytical Procedures, sections 3.1.2.1–3.1.2.2', url: 'https://www.fda.gov/media/161201/download'},
  mass: {title: 'IUPAC Gold Book: mass-to-charge ratio', url: 'https://goldbook.iupac.org/terms/view/M03752'},
  traceability: {title: 'NIST: Metrological Traceability, policy and frequently asked questions', url: 'https://www.nist.gov/metrology/metrological-traceability'}
};
const ref = (id, label) => `<a href="#source-${id}">${label}</a>`;

const guides = [
  {
    route: hub + '/reading-a-coa',
    title: 'How to Read a Certificate of Analysis',
    description: 'A practical COA reading checklist: identify the sample and lot, separate specifications from results, check methods and units, and record what remains unknown.',
    summary: 'Read the document identifiers, test table and limitations in a consistent order.',
    published: updated, modified: updated, sources: ['q7', 'srm'],
    body: `
<p class="guide-lead">A certificate of analysis (COA) connects a reported material or sample with analytical results. Start with the document and sample identifiers, then interpret each result in the context of its method. A percentage alone is not a complete description of a material.</p>
<h2 id="identify">1. Establish which record you are reading</h2>
<p>Write down the material name, batch or lot identifier, report number, issuing organization and relevant dates before comparing results. In the API manufacturing context, ICH Q7 section 11.4 describes batch-specific certificates with identification, release information, tests, acceptance limits, numerical results where applicable and authorization. That guidance has a defined regulatory scope; citing it here does not establish compliance by PURE or any material. ${ref('q7', 'Source: FDA / ICH Q7.')}</p>
<h2 id="test-table">2. Read across the test table</h2>
<div class="guide-table"><table><caption>A reading worksheet, not a universal certificate template</caption><thead><tr><th scope="col">Field</th><th scope="col">Question to record</th></tr></thead><tbody>
<tr><th scope="row">Test and method</th><td>Which property was examined, and which procedure produced this entry?</td></tr>
<tr><th scope="row">Specification</th><td>What criterion was the reported result compared with?</td></tr>
<tr><th scope="row">Result and unit</th><td>What was actually reported, including any qualifier or calculation basis?</td></tr>
<tr><th scope="row">Scope</th><td>Which sample, date and conditions does the conclusion cover?</td></tr>
</tbody></table></div>
<p>For a hypothetical entry, a limit of “at least 95 units” and a result of “97 units” answer different questions. The first is the comparison rule; the second is the observation. Neither tells you what an omitted test would have found. Keep the original unit and qualifiers in your notes instead of reducing the whole row to “passed.”</p>
<h2 id="certificate-type">3. Recognize the certificate type</h2>
<p>A certified reference material has a particular measurement role. NIST explains that its SRM certificates identify intended use, assigned properties, associated uncertainties, methods and applicable validity information. They can also contain non-certified information, identified separately. Do not assume that every number on any document is a certified value, or that every COA is a reference-material certificate. ${ref('srm', 'Source: NIST SRM definitions.')}</p>
<h2 id="record-limits">4. Keep unresolved questions visible</h2>
<p>Use a short review note: “document identified,” “sample link established,” “test interpreted,” or “clarification needed.” If a lot does not match, a page is missing or a unit is ambiguous, preserve that uncertainty and ask the document issuer for clarification. A neat layout or a large purity number cannot supply missing evidence.</p>
<p>This checklist is an aid to reading laboratory records. It does not determine whether a material is authorized, safe or suitable for a particular use. For the next analytical distinction, read <a href="${hub}/purity-identity-and-assay">purity, identity and assay</a>. For record matching, read <a href="${hub}/report-traceability">lot and report traceability</a>.</p>`
  },
  {
    route: hub + '/purity-identity-and-assay',
    title: 'Purity, Identity and Assay: What the Results Mean',
    description: 'Understand the difference between identity, chromatographic area percentage and assay, including a simple area calculation and questions about measurement basis.',
    summary: 'Separate three analytical questions before comparing percentages or test claims.',
    published: updated, modified: updated, sources: ['purity', 'area', 'validation', 'mass'],
    body: `
<p class="guide-lead">Identity, purity and assay describe different analytical questions. Read the named property, method, unit and reporting basis together. A result that answers one question does not automatically answer the others.</p>
<h2 id="questions">Three questions to keep separate</h2>
<dl class="guide-definitions">
<dt>Identity: what is being identified?</dt><dd>An identification procedure needs to distinguish the analyte of interest from plausible alternatives. ICH Q2(R2) discusses characteristic properties, comparisons with reference material and challenges from related substances. A technique name alone does not describe that evidence. ${ref('validation', 'Source: ICH Q2(R2), identification.')}</dd>
<dt>Purity: a fraction on which basis?</dt><dd>IUPAC defines chemical purity using a specified component, system and quantity, such as mass fraction or amount fraction. “Percent pure” leaves a question unanswered until that basis is stated. ${ref('purity', 'Source: IUPAC chemical purity.')}</dd>
<dt>Assay: how much of the defined analyte?</dt><dd>Read the reported content or potency with its method and basis. ICH Q2(R2) treats the selectivity of assay, purity and impurity procedures as something to demonstrate, including interference assessment. Those labels should not be substituted for one another. ${ref('validation', 'Source: ICH Q2(R2), assay and purity tests.')}</dd>
</dl>
<h2 id="area-percent">What an HPLC area percentage calculates</h2>
<p>In Agilent OpenLab’s Area% calculation, a peak’s area is divided by the total area of the included peaks and multiplied by 100. This mode uses neither a calibration table nor individual response factors. Interpreting the resulting proportions as relative amounts depends on the components having equal detector responses. ${ref('area', 'Source: Agilent Area% reference, page 138.')}</p>
<div class="guide-note"><h3>A hypothetical calculation</h3><p>Suppose peak A has 980 area units and all included peaks total 1,000 area units. Its area percentage is 980 ÷ 1,000 × 100 = 98%. The arithmetic describes those integrated signals. It does not turn 98 area percent into a measured 98 milligrams, or establish a mass fraction without additional analytical justification.</p></div>
<h2 id="mass-spectrum">What a mass spectrum adds</h2>
<p>Mass spectra report <i>m/z</i> using a defined mass and charge-number convention; an observed value must be read with the ion assignment and charge state. ${ref('mass', 'Source: IUPAC mass-to-charge ratio.')} Whether the full measurement distinguishes the proposed identity is a separate method question; a matching number alone is not a certificate for every property.</p>
<h2 id="compare">A useful comparison note</h2>
<p>For each result, record the property, sample, method, unit, basis and stated limitations. Compare like with like. If two reports use different bases, retain both descriptions and ask how they relate instead of averaging their percentages. If a report contains only an area percentage, label it as such in your notes.</p>
<p>Use the <a href="${hub}/reading-a-coa">COA reading checklist</a> to place these terms in a complete document. The <a href="${hub}/report-traceability">traceability guide</a> explains the separate link between a result and a sample record.</p>`
  },
  {
    route: hub + '/report-traceability',
    title: 'Lot and Report Traceability in Laboratory Records',
    description: 'Match sample, lot and report identifiers, preserve document revisions, and distinguish record traceability from metrological traceability of a measurement result.',
    summary: 'Follow a sample’s records without confusing that link with measurement traceability.',
    published: updated, modified: updated, sources: ['q7', 'traceability'],
    body: `
<p class="guide-lead">A report and a material can share a name without sharing a documented history. Treat the link between a sample, its lot and its analytical record as a question to resolve explicitly.</p>
<h2 id="record-chain">Build a record chain</h2>
<p>For a simple review worksheet, put the container or sample record beside the original report. Copy the identifiers exactly, including prefixes and leading zeros. Record the issuing organization, report identifier and revision alongside the lot. Batch identification and certificate authorization are also explicit elements in ICH Q7’s API certificate guidance. ${ref('q7', 'Source: FDA / ICH Q7, section 11.4.')}</p>
<ol>
<li><strong>Identify the material record.</strong> Which sample or lot is under review?</li>
<li><strong>Identify the report.</strong> Which original document is being used, and who issued it?</li>
<li><strong>Record the link.</strong> Which identifier or supporting record connects the two?</li>
<li><strong>Preserve uncertainty.</strong> Which link is missing, conflicting or awaiting clarification?</li>
</ol>
<div class="guide-note"><h3>A mismatch is still a mismatch</h3><p>In a hypothetical example, your sample record says lot “L-014,” while a report says “L-041.” Similar names and similar results do not resolve the difference. Keep both identifiers in the review note and ask the issuer or record owner to clarify the relationship. Do not silently correct the report or relabel the sample to make them agree.</p></div>
<h2 id="measurement-traceability">A different meaning: metrological traceability</h2>
<p>NIST describes metrological traceability as a property of a measurement result: a documented, unbroken calibration chain relates that result to a specified reference, with uncertainty contributions along the chain. It is not a property automatically conferred on a laboratory or instrument. An instrument calibration alone does not establish traceability for every subsequent measurement. ${ref('traceability', 'Source: NIST policy and FAQ 5.1.1.')}</p>
<p>These are different questions: “Does this report belong to this sample?” and “How is this measurement result related to a reference?” A lot match addresses the first. For the second, ask about the specific result, reference, calibration chain and uncertainty. NIST also distinguishes traceability from fitness for a particular purpose. ${ref('traceability', 'Source: NIST traceability guidance.')}</p>
<h2 id="versions">Keep the document history readable</h2>
<p>As a practical recordkeeping approach, retain the original file and record when it was received. If the issuer supplies a corrected version, keep the revision relationship and note what changed. A cropped screenshot can remove context; preserve the complete report when it is available. These suggestions describe a review workflow, not a claim about any organization’s certification.</p>
<p>When the record link is clear, continue with the <a href="${hub}/reading-a-coa">COA reading checklist</a> and the explanation of <a href="${hub}/purity-identity-and-assay">purity, identity and assay</a>.</p>`
  }
];

const collection = {
  route: hub,
  title: 'Laboratory Documentation & COA Reading Guides',
  description: 'Sourced reading guides for certificates of analysis, purity, identity, assay and laboratory report traceability, with links to primary scientific references.',
  modified: updated,
  sources: [],
  body: `<p class="guide-lead">Understand what a laboratory document says, which question a measurement answers, and where the evidence stops. These guides focus on reading analytical records and following their sources.</p>
<h2 id="reading-order">Start with the question in front of you</h2>
<p>If you have a certificate open, begin with its identifiers and test table. If two percentages appear to disagree, check what each measures. If a report cannot be matched to a sample, settle that record question before drawing a conclusion from its results.</p>
<div class="guide-cards">${guides.map((guide, index) => `<section><span class="guide-kicker">GUIDE ${index + 1}</span><h3><a href="${guide.route}">${guide.title}</a></h3><p>${guide.summary}</p></section>`).join('')}</div>
<h2 id="using-guides">Use the sources alongside the guide</h2>
<p>Each article names its primary references and separates explanatory examples from actual laboratory records. The references have their own scopes: terminology, instrument software, reference materials or a particular regulatory context. Follow the original source when you need that context.</p>
<p>A useful reading note preserves the sample identifier, the reported result and its unit, the method, and any unresolved question. Avoid replacing a qualified result with a broader claim. An absent test remains absent; a document with a similar material name is not automatically the missing record.</p>
<h2 id="scope">Scope and editorial approach</h2>
<p>Published by PURE as general scientific literacy resources. These articles do not assess individual materials or recommend products, treatment, dosing or human use. References to standards or agencies do not assert that PURE, a laboratory or a material holds an accreditation or regulatory approval.</p>
<p>The publication date appears on each new article. The updated date changes when its content changes. To report an error in a guide, email <a href="mailto:support@getpurelabs.com?subject=Documentation%20correction">support@getpurelabs.com</a> with the page title and the source supporting the correction.</p>`
};

module.exports = {collection, guides, sources, documentationPages: [collection, ...guides]};
