'use strict';

const researchFaqSources = {
  faqArea: {title: 'Agilent OpenLab CDS 2.8: Area% calculation', url: 'https://www.agilent.com/cs/library/usermanuals/public/CDS_v2.8_DataAnalysisReferenceGuide_en.pdf'},
  faqSequence: {title: 'IUPAC and IUBMB: peptide structure and nomenclature', url: 'https://iupac.qmul.ac.uk/AminoAcid/A1113.html'},
  faqValidation: {title: 'FDA / ICH Q2(R2): Validation of Analytical Procedures', url: 'https://www.fda.gov/media/161201/download'},
  faqPrefixes: {title: 'NIST: Metric SI Prefixes', url: 'https://www.nist.gov/pml/owm/metric-si-prefixes'},
  faqMassConcentration: {title: 'IUPAC Gold Book: mass concentration', url: 'https://goldbook.iupac.org/terms/view/M03713'},
  faqAmountConcentration: {title: 'IUPAC Gold Book: amount concentration', url: 'https://goldbook.iupac.org/terms/view/A00295'},
  faqDetection: {title: 'IUPAC Gold Book: limit of detection', url: 'https://goldbook.iupac.org/terms/view/L03540'},
  faqQuantification: {title: 'IUPAC Gold Book: limit of quantification', url: 'https://goldbook.iupac.org/terms/view/08022'},
  faqDilution: {title: 'Merck / Sigma-Aldrich: Solution Dilution Calculator', url: 'https://www.sigmaaldrich.com/US/en/support/calculators-and-apps/solution-dilution-calculator'},
  faqCertificate: {title: 'FDA / ICH Q7A: section 11.4, Certificates of Analysis', url: 'https://www.fda.gov/regulatory-information/search-fda-guidance-documents/q7a-good-manufacturing-practice-guidance-active-pharmaceutical-ingredients'},
  faqResearch: {title: 'NIH NCCIH: Scientific Articles — Methods and Types of Research', url: 'https://www.nccih.nih.gov/health/know-science/how-to-make-sense-of-a-scientific-journal-article/methods/types-of-research'}
};
const cite = id => `<a href="${researchFaqSources[id].url}">${researchFaqSources[id].title}</a>`;
const g = slug => '/research-documentation/' + slug;
const researchFaqs = [
  {id: 'hplc-area-and-mass', question: 'Does 99% HPLC area mean that 99% of a vial’s mass is the named peptide?',
    answer: `<p>No. An area percentage compares included detector signals. Turning it into a mass fraction requires additional analytical justification, and it does not provide a measured vial mass. Read the calculation basis and any separate assay. ${cite('faqArea')}.</p>`,
    sources: ['faqArea'], related: [{href: g('purity-identity-and-assay'), label: 'Purity, identity and assay'}]},
  {id: 'molecular-mass-and-sequence', question: 'Does a matching molecular mass prove the full peptide sequence?',
    answer: `<p>A matching mass alone cannot distinguish every sequence. Gly–Ala and Ala–Gly illustrate how a different order can retain the same formula. An identity conclusion depends on the procedure’s discriminatory evidence. ${cite('faqSequence')}; ${cite('faqValidation')}.</p>`,
    sources: ['faqSequence', 'faqValidation'], related: [{href: g('what-are-peptides'), label: 'Peptide sequence example'}, {href: g('purity-identity-and-assay'), label: 'Reading identity results'}]},
  {id: 'mg-and-micrograms', question: 'What is the difference between mg and µg?',
    answer: `<p>Both are mass units. One milligram (mg) equals 1,000 micrograms (µg); for example, 2.5 mg equals 2,500 µg. Preserve the prefix when copying a result. This conversion changes the unit, not the measured quantity. ${cite('faqPrefixes')}.</p>`,
    sources: ['faqPrefixes'], related: [{href: '/research-tools/unit-conversion', label: 'Mass and volume unit converter'}]},
  {id: 'mass-versus-molar-concentration', question: 'How does mg/mL differ from mol/L?',
    answer: `<p>mg/mL expresses mass per solution volume. mol/L expresses amount in moles per solution volume. Converting between them requires the molar mass of the specified chemical form; the two numbers are not interchangeable. ${cite('faqMassConcentration')}; ${cite('faqAmountConcentration')}.</p>`,
    sources: ['faqMassConcentration', 'faqAmountConcentration'], related: [{href: '/research-tools/mass-concentration', label: 'Mass concentration'}, {href: '/research-tools/molar-concentration', label: 'Molar concentration'}]},
  {id: 'not-detected', question: 'Does “not detected” mean that a substance is completely absent?',
    answer: `<p>No. It is a result relative to a procedure and its detection capability, not a measured numerical zero. Keep the reported limit and unit. Detection and acceptable quantification are also different thresholds. ${cite('faqDetection')}; ${cite('faqQuantification')}.</p>`,
    sources: ['faqDetection', 'faqQuantification'], related: [{href: g('measurement-uncertainty-and-detection-limits'), label: 'Detection, quantification and uncertainty'}]},
  {id: 'final-volume', question: 'Why do concentration calculators ask for final solution volume?',
    answer: `<p>The denominator is the volume of the complete solution. The amount of solvent added is not automatically that final volume. In C₁V₁ = C₂V₂, V₂ is the final volume after dilution. ${cite('faqMassConcentration')}; ${cite('faqDilution')}.</p>`,
    sources: ['faqMassConcentration', 'faqDilution'], related: [{href: '/research-tools/dilution', label: 'Laboratory dilution calculator'}]},
  {id: 'available-report-and-lot', question: 'Does an available COA verify every vial sold under the same product name?',
    answer: `<p>No. Check the container or dispatch record against the report’s sample and lot identifiers. ICH Q7 describes batch-specific certificates in its API manufacturing scope; citing it does not establish compliance by a supplier. A matching product name alone leaves the lot link unresolved. ${cite('faqCertificate')}.</p>`,
    sources: ['faqCertificate'], related: [{href: g('batch-numbers-and-lot-labels'), label: 'Matching batch labels'}, {href: '/downloads/research/coa-review-worksheet.html', label: 'COA review worksheet'}]},
  {id: 'paper-and-retail-material', question: 'Does a published research paper verify a retail material or every claim made about it?',
    answer: `<p>A study supports conclusions within its material, model, methods and measured endpoints. Read those details before extending a claim. Its publication does not supply a missing retail lot record or analytical test. ${cite('faqResearch')}.</p>`,
    sources: ['faqResearch'], related: [{href: g('reading-research-studies'), label: 'Reading research evidence'}, {href: g('report-traceability'), label: 'Sample and report traceability'}]}
];

module.exports = {researchFaqs, researchFaqSources};
