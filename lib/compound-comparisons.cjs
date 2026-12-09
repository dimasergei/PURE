'use strict';

const updated = '2026-12-09';

const comparisonSources = {
  chang: {
    title: 'Chang and colleagues, BPC-157 in rat tendon explants and cultured fibroblasts (2011)',
    url: 'https://pubmed.ncbi.nlm.nih.gov/21030672/'
  },
  esposito: {
    title: 'Esposito and colleagues, identification of a thymosin beta-4 fragment in TB-500 (2012)',
    url: 'https://pubmed.ncbi.nlm.nih.gov/22962027/'
  },
  tb500Briefing: {
    title: 'FDA, TB-500 and full-length thymosin beta-4, figure 5 (2026)',
    url: 'https://www.fda.gov/media/193349/download#page=25'
  },
  tirzepatideDiscovery: {
    title: 'Coskun and colleagues, receptor activity of LY3298176 (2018)',
    url: 'https://pubmed.ncbi.nlm.nih.gov/30473097/'
  },
  retatrutideDiscovery: {
    title: 'Coskun and colleagues, receptor activity of LY3437943 (2022)',
    url: 'https://pubmed.ncbi.nlm.nih.gov/35985340/'
  },
  tirzepatideStructure: {
    title: 'Sun and colleagues, structures of tirzepatide bound to its two receptors (2022)',
    url: 'https://pubmed.ncbi.nlm.nih.gov/35333651/'
  },
  retatrutideBackbone: {
    title: 'United States Adopted Names Council, retatrutide structure and modified residues',
    url: 'https://searchlf.ama-assn.org/usan/documentDownload?uri=%2Funstructured%2Fbinary%2Fusan%2Fretatrutide-.pdf'
  },
  retatrutideName: {
    title: 'Jastreboff and colleagues, retatrutide and its development identifier (2023)',
    url: 'https://pubmed.ncbi.nlm.nih.gov/37366315/'
  }
};

function makeCompoundComparisons(hub, ref) {
  return [
    {
      route: hub + '/bpc-157-vs-tb-500',
      productIds: ['bpc-157', 'tb-500'],
      title: 'BPC-157 vs TB-500 in Laboratory Records',
      description: 'Compare the BPC-157 and TB-500 identities used in published studies and distinguish the tested thymosin beta-4 fragment from the full-length peptide.',
      summary: 'Identify the peptide form in a paper and match it to the material named on a laboratory report.',
      published: updated,
      modified: updated,
      sources: ['chang', 'esposito', 'tb500Briefing'],
      body: `
<p class="guide-lead">BPC-157 is a peptide with 15 amino acid residues. In a preparation labelled TB-500, researchers identified a seven-residue fragment of thymosin beta-4 with an acetyl group at the N-terminus. The distinction matters when looking up a paper because a search for thymosin beta-4 also returns studies of the full-length peptide. ${ref('chang', 'Chang and colleagues.')} ${ref('esposito', 'Esposito and colleagues.')}</p>
<h2 id="identities">Three names to distinguish</h2>
<div class="guide-table"><table><caption>Material descriptions in the cited sources</caption><thead><tr><th scope="col">Name in the record</th><th scope="col">What the source identifies</th></tr></thead><tbody>
<tr><th scope="row">BPC-157</th><td>The 15-residue peptide used in the rat tendon study. The authors write its name as BPC 157.</td></tr>
<tr><th scope="row">TB-500 in the analytical study</th><td>The N-terminally acetylated fragment corresponding to residues 17 through 23 of thymosin beta-4.</td></tr>
<tr><th scope="row">Full-length thymosin beta-4</th><td>The 43-residue peptide. Figure 5 in the ${ref('tb500Briefing', 'FDA briefing document')} maps the seven-residue segment onto the full chain.</td></tr>
</tbody></table></div>
<h2 id="study-question">What did each study measure?</h2>
<p>Chang and colleagues examined tissue outgrowth in rat tendon explants and cell migration in cultured fibroblasts. Even within that paper, migration and proliferation are separate observations. When citing a figure, record which of those the authors measured and whether the experiment used tissue or isolated cells. ${ref('chang', 'BPC-157 study.')}</p>
<p>Esposito and colleagues asked what a preparation bearing the TB-500 name contained. They used chromatography and high-resolution mass spectrometry to identify the acetylated fragment. Their result belongs to the sample received by that laboratory. A different preparation bearing the same label needs its own identification record. ${ref('esposito', 'TB-500 identification study.')}</p>
<h2 id="review-a-report">When the label and report use different names</h2>
<p>Suppose a container reads “TB-500” and a report reads “thymosin beta-4”. Copy both descriptions into the record. Ask the issuer which chain length the test addressed, whether the fragment carried the acetyl group, and which sample identifier connects the result to the container. Keep the identification open until those details agree. The <a href="${hub}/batch-numbers-and-lot-labels">guide to lot identifiers</a> explains where to look for that final link.</p>`
    },
    {
      route: hub + '/glow-vs-klow',
      productIds: ['glow', 'klow'],
      title: 'GLOW vs KLOW Blend Components and Vial Labels',
      description: 'Compare the listed components of the 70 mg GLOW and 80 mg KLOW research blends, see where KPV differs, and learn to check each amount against a lot report.',
      summary: 'See which three components GLOW and KLOW share and what the extra 10 mg on the KLOW label represents.',
      published: updated,
      modified: updated,
      sources: ['purity', 'validation'],
      body: `
<p class="guide-lead">KLOW adds 10 mg of KPV to the three components listed for GLOW. Both formulations list the same quantities of GHK-Cu, BPC-157 and TB-500. That fourth component accounts for the full difference between the 70 mg GLOW label and the 80 mg KLOW label.</p>
<h2 id="components">What is listed in each blend?</h2>
<div class="guide-table"><table><caption>Label quantities per vial from PURE’s formulation specifications</caption>
<thead><tr><th scope="col">Label entry</th><th scope="col">GLOW</th><th scope="col">KLOW</th></tr></thead>
<tbody>
<tr><th scope="row">GHK-Cu</th><td>50 mg</td><td>50 mg</td></tr>
<tr><th scope="row">BPC-157</th><td>10 mg</td><td>10 mg</td></tr>
<tr><th scope="row">TB-500</th><td>10 mg</td><td>10 mg</td></tr>
<tr><th scope="row">KPV</th><td>Unlisted</td><td>10 mg</td></tr>
<tr><th scope="row">Total listed mass</th><td>70 mg</td><td>80 mg</td></tr>
</tbody></table></div>
<h2 id="shares">How can the same amount have a different percentage?</h2>
<p>GHK-Cu accounts for about 71.4% of the listed mass in GLOW and 62.5% in KLOW. Both figures describe the same 50 mg. The fraction changes because the total increases. A spreadsheet comparing constituent amounts should keep one column for milligrams per vial and a separate column for the fraction of the blend.</p>
<p>A laboratory purity result answers a different question. To interpret a percentage on a certificate of analysis, identify the component being assessed and the basis for the calculation. Simply dividing the listed GHK-Cu amount by the blend total tells you its share of the formulation. It tells you nothing about the purity of that component. ${ref('purity', 'IUPAC definition of chemical purity')}</p>
<h2 id="report">What should match on a lot report?</h2>
<p>Start with the sample and lot identifiers. Then compare each name across the label and the report. A KLOW report that gives a single result for the mixture still leaves a practical question open. Which measurements, if any, identify KPV and quantify its contribution? An identity result and an amount in milligrams answer separate questions. ${ref('validation', 'ICH guidance on analytical procedures')}</p>
<p>Preserve the exact name the laboratory uses. If a report says “thymosin beta-4” and the label says “TB-500,” check which molecular form the laboratory identified before treating those entries as equivalent. The <a href="${hub}/bpc-157-vs-tb-500">BPC-157 and TB-500 comparison</a> explains the naming issue. For an ambiguous lot identifier, see the <a href="${hub}/batch-numbers-and-lot-labels">guide to matching a label to a report</a>.</p>`
    },
    {
      route: hub + '/tirzepatide-vs-retatrutide',
      productIds: ['tirzepatide', 'retatrutide'],
      title: 'Tirzepatide vs Retatrutide in Receptor Studies',
      description: 'Compare tirzepatide and retatrutide by peptide name, development code and receptor target, and distinguish receptor binding data from cell signalling measurements.',
      summary: 'Match each development code to its peptide and interpret the receptor measurement reported in a paper.',
      published: updated,
      modified: updated,
      sources: ['tirzepatideDiscovery', 'retatrutideDiscovery', 'tirzepatideStructure', 'retatrutideName', 'retatrutideBackbone'],
      body: `
<p class="guide-lead">Tirzepatide and retatrutide both activate the receptors for glucose-dependent insulinotropic polypeptide (GIP) and glucagon-like peptide 1 (GLP-1). Retatrutide also activates the glucagon receptor. Papers commonly abbreviate the glucagon receptor as GCGR. The terms “dual” and “triple” describe the number of receptor targets studied for each peptide. In both cases the study material is a single molecule. ${ref('tirzepatideDiscovery', 'Tirzepatide discovery study.')} ${ref('retatrutideDiscovery', 'Retatrutide discovery study.')}</p>
<h2 id="development-codes">How to find each molecule in the literature</h2>
<div class="guide-table"><table><caption>Identifiers used in the original receptor studies</caption><thead><tr><th scope="col">Peptide</th><th scope="col">Development code</th><th scope="col">Receptor targets</th></tr></thead><tbody>
<tr><th scope="row">Tirzepatide</th><td>LY3298176</td><td>GIP receptor and GLP-1 receptor</td></tr>
<tr><th scope="row">Retatrutide</th><td>LY3437943</td><td>GIP receptor, GLP-1 receptor and glucagon receptor</td></tr>
</tbody></table></div>
<p>Search by the development code to find the early characterization work. Both discovery papers use a code in their titles. Sun and colleagues explicitly pair tirzepatide with LY3298176 in their structural study, and Jastreboff and colleagues identify LY3437943 as retatrutide. The USAN structural record shows the 39-residue backbone of retatrutide and identifies its modified residues. ${ref('retatrutideBackbone', 'USAN structural record.')} ${ref('tirzepatideStructure', 'Tirzepatide structural study.')} ${ref('retatrutideName', 'Retatrutide study.')}</p>
<h2 id="reading-a-figure">Which question does the figure answer?</h2>
<p>A structure of a receptor bound to tirzepatide can show where the two molecules contact each other. A signalling experiment follows a response inside a cell after the receptor is activated. For example, the retatrutide discovery paper reports measurements of cyclic AMP, a signal produced inside the cell. Record the receptor, the measured signal and the reference compound before comparing two figures. A receptor name alone tells you little about how a plotted value was obtained. ${ref('tirzepatideStructure', 'Structural evidence.')} ${ref('retatrutideDiscovery', 'Functional evidence.')}</p>
<h2 id="sample-identifiers">Which sample produced the result?</h2>
<p>A development code identifies the compound across papers. A lot number identifies a particular batch. If a report lists only LY3437943, you can resolve the compound name immediately. To connect its measurements to a container, look for the laboratory sample identifier and the corresponding batch record. The <a href="${hub}/report-traceability">guide to report traceability</a> walks through a mismatch between those records.</p>`
    }
  ];
}

module.exports = {comparisonSources, makeCompoundComparisons};
