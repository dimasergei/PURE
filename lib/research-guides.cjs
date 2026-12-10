'use strict';

const {comparisonSources, makeCompoundComparisons} = require('./compound-comparisons.cjs');

// Editorial dates describe content changes, never the build or crawl time.
const updated = '2026-12-08';
const hub = '/research-documentation';
const sequenceFigure = {
  image: '/assets/peptide-sequence-comparison.png', type: 'image/png', width: 1600, height: 900,
  alt: 'Gly–Ala has glycine at the amino end and alanine at the carboxyl end. Ala–Gly reverses that order. Both have the formula C5H10N2O3.'
};
const sources = {
  ...comparisonSources,
  peptides: {title: 'IUPAC Gold Book, peptides', url: 'https://goldbook.iupac.org/terms/view/P04479'},
  residues: {title: 'IUPAC Gold Book, amino-acid residue', url: 'https://goldbook.iupac.org/terms/view/A00279'},
  sequence: {title: 'IUPAC and IUBMB, peptide structure and nomenclature', url: 'https://iupac.qmul.ac.uk/AminoAcid/A1113.html'},
  q7: {title: 'FDA / ICH Q7A, section 11.4: Certificates of Analysis', url: 'https://www.fda.gov/regulatory-information/search-fda-guidance-documents/q7a-good-manufacturing-practice-guidance-active-pharmaceutical-ingredients'},
  bpcExample: {title: 'Optiq Health Labs: original BPC-157 report 0292.OPT.260727-R1 (PDF)', url: 'https://optiq.smpltrax.com/api/public/coa/v/MzN4s4aYEtcm2u-dGOTWX-cyka-_mPloYxWSrDKKwFA?format=pdf'},
  bpcExampleRecord: {title: 'Optiq Health Labs: public verification record for 0292.OPT.260727-R1', url: 'https://optiq.smpltrax.com/api/public/coa/v/MzN4s4aYEtcm2u-dGOTWX-cyka-_mPloYxWSrDKKwFA'},
  srm: {title: 'NIST: Standard Reference Material definitions and certificates', url: 'https://www.nist.gov/srm/srm-definitions'},
  purity: {title: 'IUPAC Gold Book: chemical purity', url: 'https://goldbook.iupac.org/terms/view/08014'},
  area: {title: 'Agilent OpenLab CDS 2.8: Data Analysis Reference Guide, Area% calculation', url: 'https://www.agilent.com/cs/library/usermanuals/public/CDS_v2.8_DataAnalysisReferenceGuide_en.pdf'},
  validation: {title: 'FDA / ICH Q2(R2): Validation of Analytical Procedures, sections 3.1.2.1–3.1.2.2', url: 'https://www.fda.gov/media/161201/download'},
  mass: {title: 'IUPAC Gold Book: mass-to-charge ratio', url: 'https://goldbook.iupac.org/terms/view/M03752'},
  traceability: {title: 'NIST: Metrological Traceability, policy and frequently asked questions', url: 'https://www.nist.gov/metrology/metrological-traceability'},
  postal: {title: 'Canada Border Services Agency: Importing goods by mail', url: 'https://www.cbsa-asfc.gc.ca/import/personal-personnel/postal-postale-eng.html'}
};
const ref = (id, label) => `<a href="#source-${id}">${label}</a>`;

const readingGuides = [
  {
    route: hub + '/reading-a-coa',
    title: 'How to Read a Certificate of Analysis',
    description: 'A practical COA reading checklist: identify the sample and lot, separate specifications from results, check methods and units, and record what remains unknown.',
    summary: 'Read the document identifiers, test table and limitations in a consistent order.',
    published: updated, modified: '2026-12-09', reportExample: true, sources: ['q7', 'srm', 'bpcExample', 'bpcExampleRecord'],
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
<section class="guide-report-example" aria-labelledby="report-example">
<h2 id="report-example">Worked example: a published BPC-157 report</h2>
<p>Our supplier-reference library lists report <strong>0292.OPT.260727-R1</strong>. The laboratory’s <a href="${sources.bpcExample.url}">original PDF</a> and <a href="${sources.bpcExampleRecord.url}">public verification record</a> were checked on December 9, 2026. ${ref('bpcExample', 'Report source.')} ${ref('bpcExampleRecord', 'Laboratory record.')}</p>
<div class="guide-table"><table><caption>Fields in this specific report and how to read them</caption><thead><tr><th scope="col">Recorded field</th><th scope="col">Meaning</th></tr></thead><tbody>
<tr><th scope="row">Laboratory and client</th><td>Optiq Health Labs, LLC names Wholesale Peptide Supply as its client. This identifies the parties on this record.</td></tr>
<tr><th scope="row">Sample and lot</th><td>BPC-157 10mg; sample 0292.OPT.260727; lot 1070-TSBN/TSBN-112A. Keep these separate identifiers.</td></tr>
<tr><th scope="row">Dates</th><td>Received July 27, 2026; reported July 29, 2026. These describe different steps.</td></tr>
<tr><th scope="row">Purity test</th><td>RP-HPLC: 99.64%, compared with a ≥98.0% specification. The result and acceptance limit are different numbers.</td></tr>
<tr><th scope="row">Quantity and limits</th><td>10mg appears in the sample name. This report gives no measured milligram content, sterility or endotoxin result.</td></tr>
</tbody></table></div>
<p>The results cover the tested sample. This supplier reference has no documented link to PURE inventory or a fulfilled order. Use the <a href="/coas">Testing library</a> and <a href="/product/bpc-157">BPC-157 product record</a> to distinguish an available reference from a report matched to a received lot.</p>
</section>
<h2 id="certificate-type">3. Recognize the certificate type</h2>
<p>A certified reference material has a particular measurement role. NIST explains that its SRM certificates identify intended use, assigned properties, associated uncertainties, methods and applicable validity information. They can also contain non-certified information, identified separately. Do not assume that every number on any document is a certified value, or that every COA is a reference-material certificate. ${ref('srm', 'Source: NIST SRM definitions.')}</p>
<h2 id="record-limits">4. Keep unresolved questions visible</h2>
<p>Use a short review note: “document identified,” “sample link established,” “test interpreted,” or “clarification needed.” If a lot does not match, a page is missing or a unit is ambiguous, preserve that uncertainty and ask the document issuer for clarification. A neat layout or a large purity number cannot supply missing evidence.</p>
<p>This checklist is an aid to reading laboratory records. It does not determine whether a material is authorized, safe or suitable for a particular use. For the next analytical distinction, read <a href="${hub}/purity-identity-and-assay">purity, identity and assay</a>. For record matching, read <a href="${hub}/report-traceability">lot and report traceability</a>, and for the container side of the link, <a href="${hub}/batch-numbers-and-lot-labels">batch numbers and vial labels</a>.</p>`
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
  },
  {
    route: hub + '/batch-numbers-and-lot-labels',
    title: 'Batch Numbers, Vial Labels and Matching a Report to a Vial',
    description: 'Which label fields carry identifying information, how to record them against a report, and what a missing batch number leaves unresolved on receipt.',
    summary: 'Identify what a label must carry before a report can be tied to one vial.',
    published: updated, modified: updated, sources: ['q7', 'srm', 'traceability'],
    body: `
<p class="guide-lead">A report describes a sample. To use that report as evidence about a specific vial, the vial has to carry something that points back to the sample record. That pointer is usually a batch or lot identifier, and its absence is a record gap rather than a cosmetic detail.</p>
<h2 id="why-identifiers">Why the identifier does the work</h2>
<p>In ICH Q7’s guidance for API batch certificates, identification of the batch and authorization of the certificate are explicit elements alongside the test results. ${ref('q7', 'Source: FDA / ICH Q7, section 11.4.')} The pattern is transferable even outside that guidance’s regulatory scope: a result becomes usable about a specific container only when a documented identifier chains the container to the sample that produced the result. Compare the separation of certified values from other information on a reference-material certificate. ${ref('srm', 'Source: NIST SRM definitions.')}</p>
<h2 id="label-fields">Fields to look for on a label</h2>
<div class="guide-table"><table><caption>A record-reading worksheet for a container in hand</caption><thead><tr><th scope="col">Field</th><th scope="col">What it lets you do</th></tr></thead><tbody>
<tr><th scope="row">Material name and stated quantity</th><td>Compare the container description with the product listing and the report heading.</td></tr>
<tr><th scope="row">Batch or lot identifier</th><td>Locate the corresponding sample record and report.</td></tr>
<tr><th scope="row">Date or date code</th><td>Place the container in sequence and detect a stale document.</td></tr>
<tr><th scope="row">Issuing organization</th><td>Establish who can clarify an ambiguous identifier.</td></tr>
</tbody></table></div>
<h2 id="on-receipt">Do this on receipt</h2>
<ol>
<li>Photograph the label before opening anything, so the identifiers survive handling.</li>
<li>Copy each identifier exactly into your record, including prefixes and leading zeros.</li>
<li>Open the report for the stated material and compare the sample description with the label.</li>
<li>Record the comparison result, including “no identifier on container” when that is what you find.</li>
</ol>
<p>Copying by hand rather than retyping from memory matters more than it sounds. Adjacent digits transposed once will silently break a link that was correct on the container, which is the mismatch case described in the <a href="${hub}/report-traceability">traceability guide</a>.</p>
<div class="guide-note"><h3>What a missing batch number leaves unresolved</h3><p>If a container carries no lot identifier, the attached report still describes some sample. It just cannot be shown by identifier to describe this container. That is why “reports exist” and “this vial is covered” are different statements. Ask the issuer whether the identifier exists in another form, such as a packing list or a dispatch record, before treating the link as established.</p></div>
<h2 id="scope">Where this stops</h2>
<p>A matching identifier establishes a record link. It does not add tests the report omitted, and it does not establish metrological traceability for a result. ${ref('traceability', 'Source: NIST traceability guidance.')} Read the report itself with the <a href="${hub}/reading-a-coa">COA reading checklist</a>, and use the <a href="${hub}/supplier-checklist">supplier checklist</a> when comparing sources before an order.</p>`
  },
  {
    route: hub + '/supplier-checklist',
    title: 'A Supplier Checklist Before a Research Order',
    description: 'Nine questions to settle before ordering research material: document identity, sample linkage, methods, dispatch origin, record handling and what to keep afterwards.',
    summary: 'Settle the record questions before money changes hands.',
    published: updated, modified: updated, sources: ['q7', 'srm', 'validation', 'postal'],
    body: `
<p class="guide-lead">Most supplier comparisons collapse into a price column. The questions below are the ones that determine whether anything arriving later can be checked. They are cheap to ask in advance and awkward to ask after a dispute.</p>
<h2 id="documents">Document questions</h2>
<ol>
<li><strong>Which document exists, if any?</strong> Ask to see the report for the material and stated quantity before ordering, not after. A page describing how to request one is not the document.</li>
<li><strong>Does it name a sample or batch?</strong> A report with no identifier of its own can still be a report; it just cannot be tied to a container. ${ref('q7', 'Source: FDA / ICH Q7, section 11.4.')}</li>
<li><strong>Which laboratory issued it, and when?</strong> Record the issuing organization and date so a stale document can be recognised.</li>
<li><strong>Which methods produced each entry?</strong> A property without a method is an assertion. ICH Q2(R2) treats identification and the selectivity of assay and purity procedures as things to demonstrate. ${ref('validation', 'Source: ICH Q2(R2).')}</li>
</ol>
<h2 id="claims">Claim questions</h2>
<ol start="5">
<li><strong>Is a headline percentage defined?</strong> Ask which basis the figure uses. IUPAC defines chemical purity against a stated component, system and quantity, so an unqualified percentage is incomplete.</li>
<li><strong>Is a certificate described as certified?</strong> Only reference-material certificates carry certified values, separately identified from other information. ${ref('srm', 'Source: NIST SRM definitions.')}</li>
<li><strong>Which revisions exist?</strong> Ask how a corrected report is issued and whether an earlier version is withdrawn.</li>
</ol>
<h2 id="dispatch">Dispatch questions</h2>
<ol start="8">
<li><strong>Where does the parcel physically leave from?</strong> A domestic dispatch changes the handling between payment and receipt. Goods imported by mail are subject to the same legislative requirements as goods imported by other means, and the postal stream applies its own handling. ${ref('postal', 'Source: CBSA importing by mail.')} Origin is not by itself evidence about a material, but it does change timing, returns and who has to be contacted.</li>
<li><strong>What arrives in the parcel?</strong> Ask whether the applicable report accompanies the shipment and how the container is identified inside it.</li>
</ol>
<h2 id="keep">Keep the answer file</h2>
<p>Retain the label photograph, the original report, the dispatch record and any clarification correspondence together. That file, not the layout of a product page, is what a later comparison or review can actually use. Keep the original file rather than a screenshot so nothing is cropped away.</p>
<p>One caution on the whole exercise: none of these checks establish that a material is authorized, safe or fit for a particular use, and none of them are an accreditation claim. They are record questions. For a hypothetical comparison, a supplier answering all nine with documents has given you something to review; a supplier answering with adjectives has not.</p>
<p>Continue with the <a href="${hub}/reading-a-coa">COA reading checklist</a>, the <a href="${hub}/batch-numbers-and-lot-labels">label and batch identifier guide</a>, or the explanation of <a href="${hub}/purity-identity-and-assay">purity, identity and assay</a>.</p>`
  },
  {
    route: hub + '/research-use-only-and-who-can-order',
    title: 'Research Use Only: What the Label Does and Does Not Say',
    description: 'What a research-use-only designation changes about the purchaser, the packaging and the questions a supplier can answer, and where human-use assumptions creep in.',
    summary: 'Read a research-use restriction as a scope statement, not a quality statement.',
    published: updated, modified: updated, sources: ['validation', 'purity', 'srm'],
    body: `
<p class="guide-lead">Research use only is a statement about the intended context of a material, not a purity grade and not a marketing position. Reading it correctly prevents two opposite mistakes: treating a reagent as though it were a licensed product, and treating the restriction as though it said nothing about quality.</p>
<h2 id="which-question">Which question does the restriction answer?</h2>
<p>It answers “what is this material offered for?” A research-use designation says the material is supplied for laboratory work. It says nothing on its own about which tests were run, which methods were used or whether a report exists. Those are separate questions with separate documents, which is exactly why a purity figure and a scope statement should not be read as substitutes for one another. ${ref('purity', 'Source: IUPAC chemical purity.')}</p>
<h2 id="purchaser">What it changes about the purchaser</h2>
<p>Because the intended context is research, the relevant paperwork language is analytical rather than clinical. A supplier asking you to confirm research-use acceptance at checkout is documenting scope, not screening for a condition. In practice that means two useful habits:</p>
<ul>
<li>Describe an order by material, stated quantity and record requirements, not by an intended personal routine.</li>
<li>Expect the answer to be framed as what a document does and does not establish, rather than what a material will do.</li>
</ul>
<h2 id="human-assumptions">Where human-use assumptions creep in</h2>
<p>The common drift is vocabulary borrowed from prescribed products: a dose becomes a quantity, a course becomes a schedule, an outcome becomes an effect. None of that is wrong, but each borrows an assumption. Two safeguards are practical rather than regulatory. First, hold the unit and the basis of any figure you quote, because a quantity without its basis is as ambiguous here as anywhere else. ${ref('purity', 'Source: IUPAC chemical purity.')} Second, attribute a claim to the document or reference it came from so its original scope travels with it.</p>
<div class="guide-note"><h3>A hypothetical sentence, read twice</h3><p>“This material is supplied for research use and is reported at 98 percent” carries two independent facts. The first is a scope statement. The second is a result with an unstated basis. A careful note keeps them apart rather than compressing them into a single claim of suitability.</p></div>
<h2 id="what-to-ask">What to ask instead of “is it good?”</h2>
<ol>
<li>Which document exists for this material and stated quantity?</li>
<li>Which sample or batch does it describe?</li>
<li>Which method produced each reported property?</li>
<li>Does the document distinguish certified values from other information, if it claims any? ${ref('srm', 'Source: NIST SRM definitions.')}</li>
<li>Which properties were not tested?</li>
</ol>
<p>Those five produce a reviewable answer. The fifth is the one most often skipped and the most informative, because an absent test stays absent no matter how the rest of the comparison reads. ${ref('validation', 'Source: ICH Q2(R2), scope of validation.')}</p>
<p>The <a href="${hub}/supplier-checklist">supplier checklist</a> turns these into a pre-order sequence. The <a href="${hub}/reading-a-coa">COA reading checklist</a> covers what to do once a document exists.</p>`
  },
  {
    route: hub + '/what-are-peptides',
    figure: sequenceFigure,
    title: 'What Are Peptides? Amino Acids, Bonds and Sequences',
    description: 'Learn what makes a molecule a peptide, how to read a short peptide sequence, and which details distinguish two samples with similar names.',
    summary: 'Read a peptide sequence and see how a single change can identify a different molecule.',
    published: '2026-12-09', modified: '2026-12-09', sources: ['peptides', 'residues', 'sequence'],
    body: `
<p class="guide-lead">A peptide is a molecule built from two or more amino acids joined by peptide bonds. The smallest example has two amino acids and one bond. A sequence tells you which amino acids are present and how they are arranged. That order matters even in a chain just two units long.</p>
<h2 id="bond">What is a peptide bond?</h2>
<p>Look at the point where one unit joins the next. In an ordinary peptide backbone, the carbon of a carbonyl group on one amino acid is linked to the nitrogen of the next. Chemists call this an amide linkage. Each amino acid unit within the finished chain is called a residue. Two linked glycine residues form the dipeptide glycylglycine, usually written Gly–Gly. Three glycine residues in a simple linear chain give you two peptide bonds. ${ref('peptides', 'IUPAC definition of peptides.')} ${ref('residues', 'IUPAC definition of a residue.')}</p>
<h2 id="sequence">Why does the order of the letters matter?</h2>
<p>Consider glycine and alanine. Gly–Ala and Ala–Gly contain the same two amino acids and have the same molecular formula. They are different molecules. In the first, glycine occupies the amino end of the chain. In the second, alanine occupies that end. By convention, an ordinary linear sequence is written from its amino end to its carboxyl end, also called the N-terminus and the C-terminus. Reversing those labels changes which molecule you have described. ${ref('sequence', 'IUPAC and IUBMB peptide nomenclature.')}</p>
<figure style="margin:24px 0"><img src="${sequenceFigure.image}" alt="${sequenceFigure.alt}" width="${sequenceFigure.width}" height="${sequenceFigure.height}" style="display:block;max-width:100%;height:auto"><figcaption>Read each row from the amino end to the carboxyl end. The residue at the left gives the first part of the sequence name.</figcaption></figure>
<h2 id="read-a-label">What can you learn from a sample label?</h2>
<p>Suppose two records both say “dipeptide, 5 mg.” That tells you the stated quantity and the number of residues. It leaves the sequence open. A record naming Gly–Ala resolves that question. A lot identifier then lets a reader check which prepared sample the report describes. If both records list the same molecular mass, the Gly–Ala example shows why that single number cannot distinguish every sequence.</p>
<p>When comparing two records, transcribe the sequence as written, including any stated terminal modification. Record quantity and batch identifier in separate fields. To interpret a percentage or match a report to a labelled vial, continue with the guides to <a href="${hub}/purity-identity-and-assay">purity, identity and assay</a> and <a href="${hub}/batch-numbers-and-lot-labels">batch numbers and lot labels</a>.</p>`
  }
];

// Give each guide a useful path to the records or service it explains. These
// links describe where to check information, not a claim about a product lot.
const practicalLinks = {
  'reading-a-coa': '<p>To apply this checklist, open <a href="/coas">PURE testing records</a> and follow the original report link. Compare the sample identifier, stated strength and reported methods before treating a record as evidence for a particular lot.</p>',
  'purity-identity-and-assay': '<p>Use the property names and units shown in <a href="/coas">PURE testing records and their original reports</a> when comparing results. A field that is absent from a report remains unreported.</p>',
  'report-traceability': '<p>For a PURE order, start with the <a href="/coas">testing records</a> and ask which report matches the lot assigned to the order. A <a href="/local">local pickup or delivery request</a> can include the compound, stated strength and documentation needed before collection is arranged.</p>',
  'batch-numbers-and-lot-labels': '<p>Compare the identifiers on a received vial with the relevant <a href="/coas">PURE testing record</a>. If you are arranging <a href="/local">Waterloo pickup or local delivery</a>, ask for the assigned lot and available report when confirming the order.</p>',
  'supplier-checklist': '<p>Apply the same questions to PURE: check the <a href="/shop">catalogue</a>, review the <a href="/coas">available testing records</a>, and read the <a href="/shipping-policy">shipping terms</a>. For Waterloo pickup or delivery in the region, use the <a href="/local">local service page</a> to request availability and timing.</p>',
  'research-use-only-and-who-can-order': '<p>The <a href="/shop">PURE research catalogue</a> lists materials and stated quantities. Use the <a href="/coas">testing records</a> to examine the available analytical documents separately from the research-use statement.</p>',
  'what-are-peptides': '<p>In the <a href="/shop">PURE research catalogue</a>, compare the material name and stated vial quantity as separate fields. The <a href="/coas">testing records</a> provide a route to available analytical reports, where sample identifiers and measurement methods can be checked.</p>'
};
const comparisons = makeCompoundComparisons(hub, ref);
const catalog = require('./catalog.json');
const guides = [...readingGuides, ...comparisons].map(guide => {
  const slug = guide.route.slice(hub.length + 1);
  const products = guide.productIds?.map(id => {
    const product = catalog.find(item => item.id === id);
    if (!product) throw new Error('Guide references an unknown product: ' + id);
    return `<a href="/product/${id}">${product.name}</a>`;
  });
  const next = products?.length
    ? `<p>For PURE’s current listings, see ${products.join(' and ')}. Check each listing’s stated composition and quantity against the <a href="/coas">available testing records</a>; the studies discussed above do not verify a retail lot.</p>`
    : practicalLinks[slug];
  if (!next) throw new Error('Missing practical destination for guide: ' + guide.route);
  return {...guide, modified: '2026-12-09', body: guide.body + '\n<section class="guide-practical" aria-labelledby="guide-practical-title"><h2 id="guide-practical-title">Use this guide with PURE records</h2>' + next + '</section>'};
});

const collection = {
  route: hub,
  title: 'Laboratory Documentation & COA Reading Guides',
  description: 'Read certificates of analysis, trace a batch to its report and compare research compounds by their documented identity, formulation and receptor targets.',
  modified: '2026-12-09',
  sources: [],
  body: `<p class="guide-lead">Understand what a laboratory document says, which question a measurement answers, and where the evidence stops. These guides focus on reading analytical records and following their sources.</p>
<h2 id="reading-order">Start with the question in front of you</h2>
<p>If you have a certificate open, begin with its identifiers and test table. If two percentages appear to disagree, check what each measures. If a report cannot be matched to a sample, settle that record question before drawing a conclusion from its results.</p>
<div class="guide-cards">${readingGuides.map((guide, index) => `<section><span class="guide-kicker">GUIDE ${index + 1}</span><h3><a href="${guide.route}">${guide.title}</a></h3><p>${guide.summary}</p></section>`).join('')}</div>
<h2 id="compound-comparisons">Compound comparisons</h2>
<div class="guide-cards">${comparisons.map(guide => `<section><h3><a href="${guide.route}">${guide.title}</a></h3><p>${guide.summary}</p></section>`).join('')}</div>
<h2 id="using-guides">Use the sources alongside the guide</h2>
<p>Each article names its primary references and separates explanatory examples from actual laboratory records. The references have their own scopes: terminology, instrument software, reference materials or a particular regulatory context. Follow the original source when you need that context.</p>
<p>A useful reading note preserves the sample identifier, the reported result and its unit, the method, and any unresolved question. Avoid replacing a qualified result with a broader claim. An absent test remains absent; a document with a similar material name is not automatically the missing record.</p>
<p>Continue to the <a href="/shop">research catalogue</a> for material names and stated quantities, or <a href="/coas">Testing</a> for available report records. The <a href="/local">Waterloo pickup and local delivery page</a> explains how to request availability and collection or delivery arrangements.</p>
<h2 id="scope">Scope and editorial approach</h2>
<p>Published by PURE as general scientific literacy resources. These articles do not assess individual materials or recommend products, treatment, dosing or human use. References to standards or agencies do not assert that PURE, a laboratory or a material holds an accreditation or regulatory approval.</p>
<p>The publication date appears on each new article. The updated date changes when its content changes. To report an error in a guide, email <a href="mailto:support@getpurelabs.com?subject=Documentation%20correction">support@getpurelabs.com</a> with the page title and the source supporting the correction.</p>`
};

module.exports = {collection, guides, sources, documentationPages: [collection, ...guides]};
