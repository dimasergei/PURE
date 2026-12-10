'use strict';

const nistCertificate = 'https://tsapps.nist.gov/srmext/certificates/914b.pdf';
const peptideStandards = 'https://doi.org/10.1373/clinchem.2015.250563';
const nistTraceability = 'https://www.nist.gov/metrology/metrological-traceability';
const fdaQ7 = 'https://www.fda.gov/regulatory-information/search-fda-guidance-documents/q7a-good-manufacturing-practice-guidance-active-pharmaceutical-ingredients';
const canadaQ7 = 'https://www.canada.ca/en/health-canada/services/drugs-health-products/compliance-enforcement/information-health-product/drugs/guidelines-active-pharmaceutical-ingredients-0104/document.html';

const editions = {
  'reference-material-certificate-values': {
    title: 'Peptide Reference Materials and Certified Mass Fractions | PURE',
    description: 'Read an original NIST certificate, interpret its assigned mass fraction and uncertainty, and compare that evidence with the fields on a peptide report.',
    heading: 'Reading a certified mass fraction in the original certificate',
    reviewed: '2026-12-10',
    citations: [nistCertificate, nistTraceability, peptideStandards],
    body: `<p>The first page of NIST’s certificate for Standard Reference Material 914b assigns creatinine a mass fraction of <strong>99.9% ± 0.1%</strong>. Creatinine is a small molecule. Its certificate makes a useful comparison for a peptide reviewer because it identifies exactly which quantity the percentage describes. The value belongs to this reference material alone. <a href="${nistCertificate}">NIST, Certificate of Analysis for SRM 914b (PDF), page 1</a>.</p>
<h3>Read the number with its denominator</h3>
<p>Mass fraction divides the mass of the named constituent by the total mass of material. Here the central value corresponds to 999 mg of creatinine per gram of reference material. The stated uncertainty spans one milligram per gram on either side of that value. NIST describes it as a 95% confidence interval and identifies quantitative proton NMR as the basis of the certified value. Copying only “99.9%” loses the denominator, the uncertainty and the method.</p>
<h3>Compare the two percentage fields</h3>
<p>Suppose a peptide report lists a principal chromatographic peak as 99.9% of the integrated area. The denominator now consists of the included detector responses. A constituent that produces little response under those conditions may contribute mass without producing a comparable peak. Multiplying a vial’s labelled quantity by this area percentage would silently change the basis from detector response to mass. To make a mass claim, find a separate content or assay result with its measurement basis, units and sample identifier. <a href="/research-documentation/purity-identity-and-assay">How to read peptide purity and assay results</a>.</p>
<h3>Check what the comparison can support</h3>
<p>Metrological traceability belongs to a measurement result. Ask which reference connects that result to the stated unit, how the calibration chain is documented and how each step contributes to uncertainty. An instrument identifier or a supplier’s mention of NIST leaves those questions open. For a peptide reference, record the identity and molecular form on its own certificate, the assigned property and unit, the uncertainty statement, and the batch to which the assignment applies. Check the certificate’s conditions and validity before using the value. <a href="${nistTraceability}">NIST, Metrological Traceability</a>.</p>
<p>Hoofnagle and colleagues identify carefully characterized peptide standards as a prerequisite for comparing measurements between laboratories. When assessing a standard, record the property that makes it a suitable reference for the specific measurement. <a href="${peptideStandards}">Hoofnagle et al., <i>Clinical Chemistry</i> (2016), doi:10.1373/clinchem.2015.250563</a>.</p>
<p>Use the <a href="/downloads/research/coa-review-worksheet.html">COA review worksheet</a> to record those fields beside a <a href="/coas">supplier report</a>. Mark a field “unreported” if the laboratory supplies no value for it.</p>`
  },
  'how-manufacturing-origin-appears-in-peptide-records': {
    title: 'Peptide Synthesis Records and Manufacturing Origin | PURE',
    description: 'Follow a peptide batch from manufacturer to distributor in a worked document example. Check what the lot identifiers, issuer and synthesis-origin statement support.',
    heading: 'Peptide synthesis records and a change of lot label',
    reviewed: '2026-12-10',
    citations: [fdaQ7, canadaQ7],
    body: `<p>A repeated peptide name can connect a listing, a certificate and a shipment in a search result. To connect them as records, look for the batch identifier and the party responsible for each step. FDA’s ICH Q7 guidance describes the fields expected on an active pharmaceutical ingredient certificate, including the named material, batch, release date, tests, acceptance limits and results. Health Canada’s API guidance also addresses traceability through distributors and repackagers. These sources describe API records. A research supplier’s reference to them does not establish that its own material meets a pharmaceutical standard. <a href="${fdaQ7}">FDA, Q7, sections 11.4 and 17.2</a>. <a href="${canadaQ7}">Health Canada, GUI-0104, sections on certificates and distribution records</a>.</p>
<h3>Follow a hypothetical lot through three documents</h3>
<p>Imagine a manufacturer’s certificate identifies batch M-41. A distributor’s certificate identifies lot D-72 and repeats the compound name and a test result. A packing record lists D-72 as the lot dispatched. At this point the packing record connects the shipment to the distributor’s lot. The repeated name and result provide no documented connection to M-41. The two labels might legitimately refer to the same material, but that relationship still needs a source.</p>
<p>A dated distributor record identifying M-41 as the incoming batch for D-72 changes the conclusion. Retain it with the manufacturer’s certificate and the dispatch record. You can now describe a documented link between the two identifiers. If the supplier combines several incoming batches, keep each recorded input and its relationship to the outgoing lot. A one-to-one transcription would misrepresent that record. <a href="${fdaQ7}">FDA, Q7, sections 17.2 and 17.6</a>.</p>
<h3>Answer the origin question separately</h3>
<p>Identify the activity attributed to each address. Synthesis, analytical testing, repackaging and dispatch may involve different sites. An analytical report can identify the laboratory that received a sample without identifying where the material was made. Record the manufacturing site and country only when the issuer attributes manufacture to that site. A shipping label supports a dispatch location. If the manufacturing record is unavailable, preserve that gap in the review.</p>
<p>Apply the same check to <a href="/coas">published supplier reports</a>. Compare the sample and batch identifiers with the <a href="/research-documentation/reading-a-coa">peptide certificate of analysis checklist</a>, then use the <a href="/research-documentation/report-traceability">lot traceability guide</a> to record which links the documents actually establish.</p>`
  }
};

module.exports = { editions };
