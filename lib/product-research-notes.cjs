'use strict';

const {comparisonSources} = require('./compound-comparisons.cjs');

// Reference descriptions concern the material in the cited record. They do not
// assert a manufacturing source, formulation, assay result or fulfilled-lot
// association for PURE stock. Catalogue-only entries deliberately retain gaps.
const reviewedOn = '2026-12-09';
const productSources = {
  ...comparisonSources,
  ghkCopper: {title: 'GHK-Cu in cultured fibroblasts: original experiment', url: 'https://pubmed.ncbi.nlm.nih.gov/3169264/'},
  nnmtInhibitors: {title: 'Methylquinolinium NNMT inhibitors: biochemical and cell studies', url: 'https://pubmed.ncbi.nlm.nih.gov/29155147/'},
  aodIdentity: {title: 'AOD9604 identity and in-vitro metabolism', url: 'https://pubmed.ncbi.nlm.nih.gov/25208511/'},
  cagrilintideDevelopment: {title: 'Development and structure-activity work on cagrilintide', url: 'https://pubmed.ncbi.nlm.nih.gov/34288673/'},
  kpvTransport: {title: 'KPV and PepT1 transport in epithelial and immune-cell models', url: 'https://pubmed.ncbi.nlm.nih.gov/18061177/'},
  ara290Study: {title: 'ARA-290 and alternate erythropoietin signalling in an experimental model', url: 'https://pubmed.ncbi.nlm.nih.gov/23401545/'},
  ll37Receptor: {title: 'LL-37 identity and receptor-dependent cell migration', url: 'https://pubmed.ncbi.nlm.nih.gov/11015447/'},
  thymosinSequence: {title: 'Original isolation and sequence analysis of thymosin alpha-1', url: 'https://pubmed.ncbi.nlm.nih.gov/265536/'},
  ahkCopper: {title: 'AHK-Cu in cultured dermal papilla cells and isolated follicles', url: 'https://pubmed.ncbi.nlm.nih.gov/17703734/'},
  snapIngredient: {title: 'Lubrizol: acetyl octapeptide-3 in its SNAP-8 ingredient formulation', url: 'https://www.lubrizol.com/solutions/products/beauty/detail-pages/snap-8-peptide-solution-c'},
  cjcAlbumin: {title: 'CJC-1295: GHRH analogue and albumin bioconjugation study', url: 'https://pubmed.ncbi.nlm.nih.gov/15817669/'},
  sermorelinIdentity: {title: 'PubChem: sermorelin chemical identity and GHRH(1-29) sequence', url: 'https://pubchem.ncbi.nlm.nih.gov/compound/Sermorelin'},
  tesamorelinIdentity: {title: 'FDA pharmacology review: tesamorelin molecular description', url: 'https://www.accessdata.fda.gov/drugsatfda_docs/nda/2010/022505Orig1s000PharmR.pdf'},
  semaxStudy: {title: 'Semax sequence and neurotransmitter measurements in rodents', url: 'https://pubmed.ncbi.nlm.nih.gov/16362768/'},
  selankStudy: {title: 'Selank sequence and biogenic-amine measurements in rats', url: 'https://pubmed.ncbi.nlm.nih.gov/18197389/'},
  pinealonStudy: {title: 'Pinealon sequence and oxidative-stress measurements in cells', url: 'https://pubmed.ncbi.nlm.nih.gov/21978084/'},
  dsipCharacterization: {title: 'Original characterization of delta-sleep-inducing peptide', url: 'https://pubmed.ncbi.nlm.nih.gov/265572/'},
  epithalonCells: {title: 'Epithalon in human somatic-cell culture', url: 'https://pubmed.ncbi.nlm.nih.gov/12937682/'},
  epithalonSequence: {title: 'Epithalon sequence and cell-division study', url: 'https://pubmed.ncbi.nlm.nih.gov/15455129/'},
  glutathioneIdentity: {title: 'PubChem: reduced glutathione chemical identity', url: 'https://pubchem.ncbi.nlm.nih.gov/compound/Glutathione'},
  glutathioneDisulfide: {title: 'PubChem: oxidized glutathione disulfide', url: 'https://pubchem.ncbi.nlm.nih.gov/compound/65359'},
  ss31Cardiolipin: {title: 'SS-31, cardiolipin and cytochrome-c interactions', url: 'https://pubmed.ncbi.nlm.nih.gov/24134698/'},
  motsDiscovery: {title: 'Original identification of the 16-residue MOTS-c peptide', url: 'https://pubmed.ncbi.nlm.nih.gov/25738459/'},
  cobalaminForms: {title: 'NIH Office of Dietary Supplements: vitamin B12 forms', url: 'https://ods.od.nih.gov/factsheets/Vitaminb12-HealthProfessional/'},
  melanotanOneAnalysis: {title: 'Analytical identification of Melanotan-I as an alpha-MSH analogue', url: 'https://pubmed.ncbi.nlm.nih.gov/8548013/'},
  melanotanTwoAnalysis: {title: 'Melanotan-II chemical characterization and preformulation study', url: 'https://pubmed.ncbi.nlm.nih.gov/7983590/'},
  pt141Receptors: {title: 'PT-141 identity and melanocortin-receptor research', url: 'https://pubmed.ncbi.nlm.nih.gov/12851303/'},
  kisspeptinReceptor: {title: 'Kisspeptin-10 and GPR54 signalling in an osteoclast model', url: 'https://pubmed.ncbi.nlm.nih.gov/38346942/'},
  kisspeptinOriginal: {title: 'KiSS-1, the 54-residue metastin peptide and its receptor', url: 'https://pubmed.ncbi.nlm.nih.gov/11385580/'},
  oxytocinIdentity: {title: 'PubChem: oxytocin sequence and disulfide structure', url: 'https://pubchem.ncbi.nlm.nih.gov/compound/oxytocine'},
  vipSequence: {title: 'Isolation and sequence of vasoactive intestinal polypeptide', url: 'https://pubmed.ncbi.nlm.nih.gov/7084607/'},
  semaglutideDiscovery: {title: 'Discovery and molecular-design study of semaglutide', url: 'https://pubmed.ncbi.nlm.nih.gov/26308095/'},
  nadIdentity: {title: 'EMBL-EBI ChEBI: NAD+ identity and redox role', url: 'https://www.ebi.ac.uk/chebi/CHEBI:15846'},
  ipamorelinDiscovery: {title: 'Original development and pharmacology study of ipamorelin', url: 'https://pubmed.ncbi.nlm.nih.gov/9849822/'}
};

const compoundNotes = {
  'bpc-157': {
    identity: 'BPC-157 is a synthetic peptide with 15 amino acid residues. The cited study identifies the material as BPC 157 and examines it in rat tendon explants and cultured fibroblasts.',
    research: 'Chang and colleagues measured tissue outgrowth and fibroblast migration in laboratory models. A result for the material studied in that paper does not establish the identity, composition or performance of a separately supplied vial.',
    sourcing: 'Match the product name, listed strength and vial lot to the original report. BPC-157 supplied alone is a different material from a premixed BPC-157/TB-500 blend.',
    related: ['tb-500', 'bpc-tb-500', 'kpv'], sources: ['chang']
  },
  'tb-500': {
    identity: 'An analytical study of a preparation labelled TB-500 identified an acetylated seven-residue fragment of thymosin beta-4. The full-length parent peptide has 43 residues. Check which form a report identifies when matching it to a vial.',
    research: 'Research on full-length thymosin beta-4 and analytical studies of its fragments answer different questions. Record the molecular form examined before applying a paper to a material comparison.',
    sourcing: 'A label reading TB-500 and a report reading thymosin beta-4 need a sequence or mass-based identity check. Matching names or vial amounts alone does not resolve the fragment versus full-length distinction.',
    related: ['bpc-157', 'bpc-tb-500', 'thymosin-alpha-1'], sources: ['esposito', 'tb500Briefing']
  },
  'tirzepatide': {
    identity: 'Tirzepatide, identified as LY3298176 in its discovery study, is a peptide with activity at the GIP and GLP-1 receptors. The word dual describes these two receptor targets.',
    research: 'The original discovery and structural studies characterize receptor activity and receptor binding. Record the material, assay and measured endpoint when comparing a result with another paper.',
    sourcing: 'Keep the compound name and listed vial amount separate from a receptor-assay result. Request the report for the lot assigned to the order; a publication about tirzepatide does not characterize that lot.',
    related: ['retatrutide', 'semaglutide', 'cagrilintide'], sources: ['tirzepatideDiscovery', 'tirzepatideStructure']
  },
  'retatrutide': {
    identity: 'Retatrutide (LY3437943) has a 39-residue peptide backbone. Researchers have documented agonist activity at the GIP, GLP-1 and glucagon receptors.',
    research: 'The discovery study measures activity at three receptor targets. The structural record identifies the peptide backbone and modified residues; these records answer different questions from the analytical report for a supplied batch.',
    sourcing: 'Match the development code, material name and exact listed strength. A report for a different strength or an unidentified supplier sample does not establish the lot assigned to an order.',
    related: ['tirzepatide', 'semaglutide', 'cagrilintide'], sources: ['retatrutideDiscovery', 'retatrutideBackbone']
  },
  'semaglutide': {
    identity: 'Semaglutide is a modified GLP-1 analogue. Its discovery study describes amino-acid substitutions and a fatty-acid-based modification as part of the molecular design.',
    research: 'The original work compares molecular modifications and receptor activity. A shared GLP-1 target does not make semaglutide, tirzepatide and retatrutide the same research material.',
    sourcing: 'Use the exact compound identity, modification pattern and lot documentation. A listed vial mass is a catalogue specification, while measured content requires an assay for the relevant sample.',
    related: ['tirzepatide', 'retatrutide', 'cagrilintide'], sources: ['semaglutideDiscovery']
  },
  '5-amino-1mq': {
    identity: '5-Amino-1MQ refers to 5-amino-1-methylquinolinium, a small molecule investigated as an inhibitor of nicotinamide N-methyltransferase (NNMT). It is not a peptide chain.',
    research: 'The cited work tests methylquinolinium compounds for enzyme inhibition, membrane permeability and effects in experimental models. Those measurements describe the tested compounds and assay conditions.',
    sourcing: 'Confirm the full chemical name, counterion and analytical identity. A mass stated for a salt and a mass stated for its active chemical component need not use the same basis.',
    related: ['nad', 'mots-c'], sources: ['nnmtInhibitors']
  },
  'aod-9604': {
    identity: 'AOD-9604 is a modified peptide derived from the C-terminal region of human growth hormone. The analytical paper describes residues 177–191 with an added N-terminal tyrosine.',
    research: 'The cited study examines identification and in-vitro metabolism of AOD9604. Its specific sequence distinguishes the studied material from full-length growth hormone and other growth-hormone fragments.',
    sourcing: 'Check the sequence and modification in the material specification rather than relying only on the shorthand fragment number. Ask which identity method and sample identifier appear on the lot report.',
    related: ['tesamorelin', 'sermorelin'], sources: ['aodIdentity']
  },
  'cagrilintide': {
    identity: 'Cagrilintide is a lipidated amylin analogue. Its development paper reports the structural modifications used to select the analogue.',
    research: 'The paper presents structure-activity work on amylin analogues. This is a different peptide family from GLP-1-based materials; a combined experiment is also distinct from a premixed formulation.',
    sourcing: 'Confirm that a report names cagrilintide itself, its listed strength and its sample identifier. A document for a combination material does not establish the composition of a single-compound vial.',
    related: ['semaglutide', 'tirzepatide', 'retatrutide'], sources: ['cagrilintideDevelopment']
  },
  'bpc-tb-500': {
    identity: 'Wolverine is PURE’s catalogue name for a premixed BPC-157 and TB-500 blend. Its 5mg/5mg, 10mg/10mg and 15mg/15mg variants list the mass of each component separately.',
    research: 'The listed pairs sum to 10mg, 20mg and 30mg of total material respectively. A 10mg/10mg blend therefore contains a listed 10mg of each component, not 10mg total. This arithmetic does not establish a combined biological effect.',
    sourcing: 'Request identification and measured content for both components in the mixture. Keep the particular TB-500 molecular form explicit; reports on the separate compounds do not characterize the finished blend.',
    related: ['bpc-157', 'tb-500', 'glow', 'klow'], sources: []
  },
  'kpv': {
    identity: 'KPV is the tripeptide lysine–proline–valine. The cited study investigates uptake through the peptide transporter PepT1.',
    research: 'Researchers examined transporter involvement in intestinal epithelial and immune cells, alongside experimental mouse models. The cell type, peptide form and endpoint are part of the evidence.',
    sourcing: 'Confirm the sequence and terminal modifications on the material specification. A report for a derivative containing KPV, or for a mixture containing it, is not automatically a report for KPV alone.',
    related: ['bpc-157', 'll-37'], sources: ['kpvTransport']
  },
  'ara-290': {
    identity: 'ARA-290 is a peptide derived from the helix-B surface of erythropoietin. The cited experimental study also calls it helix-B surface peptide.',
    research: 'The study distinguishes alternate erythropoietin-associated signalling from the receptor complex responsible for erythropoiesis. It examines a defined experimental injury model, not a general property of every vial bearing the name.',
    sourcing: 'Match ARA-290, the sequence and any terminal modification across the specification and report. A report describing full-length erythropoietin does not identify this peptide fragment.',
    related: ['bpc-157', 'tb-500'], sources: ['ara290Study']
  },
  'll-37': {
    identity: 'LL-37 is a 37-residue peptide released from the human cathelicidin precursor hCAP18. The mature peptide and its larger precursor are distinct molecular records.',
    research: 'The cited cell study examines LL-37-associated migration and the receptor then called FPRL1. Its findings concern the defined peptide, cells and assay conditions.',
    sourcing: 'Specify mature LL-37 rather than hCAP18 when checking identity. Ask which sequence and analytical method were used, and retain the report’s actual sample and lot identifiers.',
    related: ['thymosin-alpha-1', 'kpv'], sources: ['ll37Receptor']
  },
  'thymosin-alpha-1': {
    identity: 'Thymosin alpha-1 is a peptide with 28 amino acid residues, defined in the original isolation and sequence-analysis paper. It is distinct from thymosin beta-4 and TB-500.',
    research: 'The original work establishes the peptide’s sequence and characterization. The word thymosin names a family of different materials, so findings for one member cannot identify another.',
    sourcing: 'Use the complete alpha-1 name and sequence in the specification. The historical source of a discovery sample does not establish the manufacturing origin of a current research vial.',
    related: ['ll-37', 'tb-500'], sources: ['thymosinSequence']
  },
  'ghk-cu': {
    identity: 'GHK-Cu is the copper complex of the tripeptide glycyl-L-histidyl-L-lysine. Distinguish the peptide sequence, copper content and reported complex composition when reviewing a material specification.',
    research: 'Maquart and colleagues examined collagen synthesis in cultured fibroblasts exposed to the copper-tripeptide complex. That experiment concerns its stated cell model and sample; it is not an analysis of a PURE vial.',
    sourcing: 'Ask which measurements identify the peptide and copper complex. A chromatographic purity percentage alone does not establish copper content or the mass of peptide in a vial.',
    related: ['ahk-cu', 'snap8'], sources: ['ghkCopper']
  },
  'ahk-cu': {
    identity: 'AHK-Cu is the copper complex of L-alanyl-L-histidyl-L-lysine. Its first amino acid is alanine; GHK-Cu uses glycine at that position.',
    research: 'The cited experiment studied AHK-Cu in cultured dermal papilla cells and isolated human hair follicles. AHK-Cu and GHK-Cu have different sequences despite both being copper tripeptides.',
    sourcing: 'Check both the peptide identity and the copper-complex specification. A GHK-Cu report cannot establish AHK-Cu identity, even when the vial amounts match.',
    related: ['ghk-cu', 'snap8'], sources: ['ahkCopper', 'ghkCopper']
  },
  'glow': {
    identity: 'PURE lists GLOW as a three-component premixed research blend with a 70mg total vial mass. The catalogue does not identify every component or provide the mass of each one.',
    research: 'The useful comparison is the formulation specification: component identities, individual masses and the total. A blend sold under the same name elsewhere may use a different specification.',
    sourcing: 'Request the formulation and evidence identifying each component for the supplied lot. Do not infer a component ratio from the GLOW name or the 70mg total.',
    related: ['klow', 'bpc-tb-500'], sources: []
  },
  'klow': {
    identity: 'PURE lists KLOW as a four-component premixed research blend with an 80mg total vial mass. The catalogue does not identify every component or provide individual component masses.',
    research: 'KLOW’s 10mg difference from the listed GLOW total does not establish which ingredient differs. Compare a complete formulation sheet rather than treating the product names as fixed chemical formulas.',
    sourcing: 'Ask for each component name and mass, the identity measurements and the report connected to the supplied lot. A single mixture purity percentage does not state each component’s quantity.',
    related: ['glow', 'bpc-tb-500'], sources: []
  },
  'snap8': {
    identity: 'PURE lists Snap8 as acetyl octapeptide-3 in a 10mg research vial. Lubrizol’s SNAP-8 ingredient documentation also identifies acetyl octapeptide-3, within a separate aqueous formulation.',
    research: 'An ingredient solution and an isolated research material have different composition records. The manufacturer’s page identifies its own formulation; it is not evidence that PURE’s vial is made by that manufacturer or has the same concentration.',
    sourcing: 'Confirm the peptide identity, terminal modifications, supplied form and amount. Do not copy a finished cosmetic ingredient’s composition or use level onto this research listing.',
    related: ['ghk-cu', 'ahk-cu'], sources: ['snapIngredient']
  },
  'cjc-1295-no-dac': {
    identity: 'This catalogue entry identifies a GHRH analogue without the drug-affinity complex, or DAC. The original CJC-1295 paper describes an albumin-binding analogue, so its molecular description should not be transferred to a No DAC listing.',
    research: 'The important comparison is the specified sequence and modification. A shared CJC label does not establish that two preparations have the same albumin-binding group.',
    sourcing: 'Request an exact sequence and terminal-modification specification for the No DAC material. Keep it separate from CJC-1295 W/DAC and from the CJC/Ipamorelin blend.',
    related: ['cjc-1295-dac', 'sermorelin', 'ipamorelin', 'cjc-ipamorelin'], sources: ['cjcAlbumin']
  },
  'cjc-1295-dac': {
    identity: 'CJC-1295 is a GHRH analogue developed with a reactive group that can bind albumin. PURE labels this catalogue entry W/DAC to distinguish it from its No DAC entry.',
    research: 'The original study examines albumin bioconjugation and GHRH-receptor activity. Those features depend on the chemical modification; the peptide name by itself is not a complete specification.',
    sourcing: 'Check that the report and material specification address the DAC-containing form. Do not use a No DAC report or a blend’s total vial mass as evidence for this single-compound listing.',
    related: ['cjc-1295-no-dac', 'sermorelin', 'ipamorelin'], sources: ['cjcAlbumin']
  },
  'cjc-ipamorelin': {
    identity: 'The CJC/Ipamorelin listing is a premixed GHRH-analogue and ipamorelin product. Its 10mg/10mg label states 10mg of each component, for 20mg total listed mass.',
    research: 'The catalogue does not specify the CJC component’s DAC status. Resolve that molecular identity before comparing this mixture with either single-compound CJC entry.',
    sourcing: 'Request the CJC form, both component amounts and analytical results for the mixture. Separate reports for the ingredients do not establish the composition of a premixed vial.',
    related: ['cjc-1295-no-dac', 'cjc-1295-dac', 'ipamorelin', 'tesa-ipa'], sources: []
  },
  'ipamorelin': {
    identity: 'Ipamorelin is a synthetic pentapeptide described in its original development study as a growth-hormone secretagogue. PURE lists it separately from premixed products containing a second peptide.',
    research: 'The development work describes the compound’s pharmacology in defined experimental systems. A mixture containing ipamorelin is a separate material from ipamorelin alone.',
    sourcing: 'Compare the mass of ipamorelin itself, not the total mass of a blend. Match the single-compound identity and listed strength to the report for the supplied lot.',
    related: ['cjc-1295-no-dac', 'cjc-ipamorelin', 'tesamorelin', 'tesa-ipa'], sources: ['ipamorelinDiscovery']
  },
  'sermorelin': {
    identity: 'Sermorelin is the amidated 1–29 fragment of growth-hormone-releasing hormone, also written GHRH(1-29)-NH2. The chemical record distinguishes this sequence from the full-length hormone.',
    research: 'Compare sequence length and terminal groups when reading GHRH-family material records. Sermorelin, CJC-labelled analogues and tesamorelin should not be treated as interchangeable names.',
    sourcing: 'Confirm the 1–29 sequence, amidation and any stated salt form. A shared GHRH-family description is not an identity result for an individual vial.',
    related: ['tesamorelin', 'cjc-1295-no-dac', 'cjc-1295-dac'], sources: ['sermorelinIdentity']
  },
  'tesamorelin': {
    identity: 'Tesamorelin is a 44-residue GHRH analogue with an N-terminal hexenoyl modification. The cited FDA chemistry and pharmacology record describes this molecular design.',
    research: 'The full-length modified sequence differs from the 29-residue sermorelin fragment. Documentation for an approved finished formulation describes that formulation, not an unrelated research vial.',
    sourcing: 'Confirm sequence, modification, salt form and lot-specific identity. PURE’s 10mg and 20mg listings state vial amounts; they do not identify a finished medicine or its formulation.',
    related: ['sermorelin', 'ipamorelin', 'tesa-ipa'], sources: ['tesamorelinIdentity']
  },
  'tesa-ipa': {
    identity: 'Tesa/IPA is the catalogue’s premixed tesamorelin and ipamorelin blend. The 5mg/5mg label gives 5mg of each component, for 10mg total listed mass.',
    research: 'Compare the component amounts separately with the single-compound tesamorelin and ipamorelin listings. Equal component masses do not mean equal numbers of molecules.',
    sourcing: 'Request the complete formulation and results that identify and quantify both components in the supplied mixture. A total blend mass alone cannot verify either component amount.',
    related: ['tesamorelin', 'ipamorelin', 'cjc-ipamorelin'], sources: []
  },
  'semax': {
    identity: 'Semax is the seven-residue peptide Met-Glu-His-Phe-Pro-Gly-Pro described in the cited ACTH-analogue study. The sequence is more precise than the broad label ACTH analogue.',
    research: 'The cited experiment measures dopaminergic and serotoninergic systems in rodents. Results for that sequence do not characterize an N-acetylated, amidated or otherwise modified analogue.',
    sourcing: 'Keep the unmodified catalogue name separate from Adamax and the Semax/Selank blend. Confirm sequence and terminal groups when matching a specification to an original report.',
    related: ['selank', 'semax-selank', 'adamax', 'pinealon'], sources: ['semaxStudy']
  },
  'selank': {
    identity: 'Selank is the seven-residue peptide Thr-Lys-Pro-Arg-Pro-Gly-Pro. The cited paper describes it as a tuftsin-derived peptide and identifies its sequence.',
    research: 'The original experiment examines behaviour and biogenic-amine measurements in a specified rat model. Those conditions are part of the study and do not establish the identity of a supplied vial.',
    sourcing: 'Confirm the complete sequence and terminal groups. Selank alone and the Semax/Selank mixture are separate catalogue materials with different component quantities.',
    related: ['semax', 'semax-selank', 'dsip'], sources: ['selankStudy']
  },
  'semax-selank': {
    identity: 'Semax/Selank is a premixed two-component research material. Its 10mg/10mg variant states 10mg of Semax plus 10mg of Selank, for 20mg total listed mass.',
    research: 'The two component names refer to distinct peptides. Studies of either peptide alone do not establish the behaviour of this mixture or verify its composition.',
    sourcing: 'Request the sequence and terminal form of both components, their measured content and the report for the supplied mixture. Keep total blend mass separate from each component’s mass.',
    related: ['semax', 'selank', 'adamax'], sources: []
  },
  'adamax': {
    identity: 'Adamax is the catalogue name for a 10mg material described as a modified Semax analogue. The listing does not provide an unambiguous structural record or modification-site specification.',
    research: 'A Semax paper cannot establish the properties of a differently modified material. Before comparing research, identify the exact structure and find a source that studies that same structure.',
    sourcing: 'Request the sequence, attachment site, terminal groups and an analytical identity result. The name and total vial mass do not supply those missing details.',
    related: ['semax', 'semax-selank'], sources: []
  },
  'pinealon': {
    identity: 'Pinealon is the synthetic tripeptide glutamate–aspartate–arginine, written Glu-Asp-Arg. The cited paper identifies this sequence.',
    research: 'Researchers measured reactive-oxygen-species accumulation and cell responses in cerebellar granule cells, neutrophils and PC12 cells. The cell model and assay endpoint define what was examined.',
    sourcing: 'Match the three-residue sequence and terminal form to the material specification. Do not infer a general neuropeptide effect from a product family or from a different short peptide.',
    related: ['semax', 'dsip', 'epithalon'], sources: ['pinealonStudy']
  },
  'dsip': {
    identity: 'DSIP abbreviates delta-sleep-inducing peptide. The original characterization paper describes a nine-residue peptide and compares it with synthesized fragments and analogues.',
    research: 'The historical experiment concerns electroencephalographic measurements in a defined animal model. The name records that research history; it is not an assay result for a catalogue vial.',
    sourcing: 'Confirm the complete nonapeptide sequence and distinguish it from shorter fragments or modified analogues. Match the stated identity, size and lot on the original report.',
    related: ['selank', 'semax', 'pinealon'], sources: ['dsipCharacterization']
  },
  'nad': {
    identity: 'NAD+ is the oxidized form of nicotinamide adenine dinucleotide, a coenzyme rather than a peptide. Its redox state is part of its chemical identity.',
    research: 'NAD+ participates in electron-transfer reactions. A record for NAD+, reduced NADH or a precursor refers to a different material; those names should stay distinct in a research specification.',
    sourcing: 'Confirm oxidation state, any salt form and the assay basis. A 500mg or 1000mg label does not by itself state measured NAD+ content or distinguish active material from other constituents.',
    related: ['glutathione', 'mots-c', 'ss-31', '5-amino-1mq'], sources: ['nadIdentity']
  },
  'epithalon': {
    identity: 'Epithalon is the tetrapeptide Ala-Glu-Asp-Gly identified in the cited cell-culture work. The sequence provides a precise identifier when comparing differently spelled product names.',
    research: 'The cited studies examined telomerase-related measurements and cell division in human cell cultures. A cell-culture finding is not a demonstrated organism-level lifespan result.',
    sourcing: 'Check the four-residue sequence and distinguish this defined peptide from differently characterized pineal preparations. Match the selected 10mg or 50mg amount and supplied lot to its own report.',
    related: ['pinealon', 'mots-c', 'ss-31'], sources: ['epithalonSequence', 'epithalonCells']
  },
  'glutathione': {
    identity: 'Glutathione is a glutamate–cysteine–glycine tripeptide with a gamma-glutamyl linkage. Reduced glutathione and oxidized glutathione disulfide are distinct chemical forms.',
    research: 'The chemical records distinguish reduced GSH from the disulfide-linked oxidized form. That distinction matters when selecting material for a redox assay.',
    sourcing: 'Confirm the oxidation state, any salt form and the basis of the measured content. The catalogue name and 600mg or 1500mg amount alone do not establish the measured balance of reduced and oxidized material.',
    related: ['nad', 'ss-31'], sources: ['glutathioneIdentity', 'glutathioneDisulfide']
  },
  'ss-31': {
    identity: 'SS-31 is the tetrapeptide D-Arg-dimethylTyr-Lys-Phe-NH2 described in the cited cardiolipin study. Its residue modifications and amidated terminus are part of its identity.',
    research: 'Researchers examined interactions with cardiolipin-containing model membranes and measurements involving cytochrome c and mitochondria. This is a specific experimental system, separate from analysis of a supplied lot.',
    sourcing: 'Confirm the modified sequence rather than matching only the short name SS-31. A report should identify the tested sample, method and amount relevant to the chosen vial size.',
    related: ['mots-c', 'nad', 'glutathione'], sources: ['ss31Cardiolipin']
  },
  'mots-c': {
    identity: 'MOTS-c is a 16-residue peptide identified from a short open reading frame within mitochondrial 12S rRNA. The discovery paper records that sequence-based origin.',
    research: 'The original work examines cellular metabolism and experimental animal models. Mitochondrial origin does not make MOTS-c equivalent to SS-31, which has a different structure.',
    sourcing: 'Match the peptide sequence and exact listed amount. A different mitochondrial research compound or a different MOTS-c vial size needs its own identity and content evidence.',
    related: ['ss-31', 'nad', 'epithalon'], sources: ['motsDiscovery']
  },
  'b-12': {
    identity: 'Vitamin B12 comprises cobalamin forms such as methylcobalamin, cyanocobalamin and hydroxocobalamin. PURE’s current B-12 listing gives a 10mg amount but does not specify the cobalamin form.',
    research: 'The chemical form must be resolved before choosing a material record or comparing an analytical method. A general vitamin name does not identify the particular cobalamin in a research sample.',
    sourcing: 'Request the exact form, composition and original report before relying on a molecular specification. Do not infer methylcobalamin or another form from the label B-12.',
    related: ['nad', 'glutathione'], sources: ['cobalaminForms']
  },
  'melanotan-ii': {
    identity: 'Melanotan II is a cyclic seven-residue alpha-MSH analogue. The cited preformulation paper identifies this molecular form.',
    research: 'The analytical work studies the defined cyclic peptide and its formulation properties. It is different from the linear Melanotan I analogue and from other melanocortin research compounds.',
    sourcing: 'Confirm the cyclic structure, modifications and exact material name. Similar melanocortin-family names do not establish matching identity or composition.',
    related: ['melanotan-1', 'pt-141'], sources: ['melanotanTwoAnalysis']
  },
  'melanotan-1': {
    identity: 'Melanotan I is the name used in the cited analytical paper for the alpha-MSH analogue with Nle at position 4 and D-Phe at position 7. PURE lists it as Melanotan 1.',
    research: 'The paper develops a chromatographic assay for that defined analogue in biological matrices. A method for Melanotan I should not be assumed to identify the cyclic Melanotan II material.',
    sourcing: 'Match the full analogue name and modifications to the specification and report. Preserve the distinction between the numerals I and II when recording lot documents.',
    related: ['melanotan-ii', 'pt-141'], sources: ['melanotanOneAnalysis']
  },
  'pt-141': {
    identity: 'PT-141 is the development identifier for bremelanotide, a synthetic alpha-MSH analogue investigated at melanocortin receptors. The cited research includes MC3R and MC4R.',
    research: 'A receptor-family label is broader than a chemical identity. PT-141, Melanotan I and Melanotan II should remain separate entries when comparing molecular and analytical records.',
    sourcing: 'Confirm the PT-141/bremelanotide identity, terminal form and actual sample identifier. A report or approval for a finished formulation does not characterize an unrelated research vial.',
    related: ['melanotan-ii', 'melanotan-1'], sources: ['pt141Receptors']
  },
  'kisspeptin': {
    identity: 'PURE’s catalogue identifies this material as Kisspeptin-10. Kisspeptin-related literature includes different peptide lengths; the original metastin report describes a 54-residue material.',
    research: 'The cited Kisspeptin-10 study examines GPR54 signalling in an osteoclast model. Record the peptide length and experimental model rather than treating all kisspeptin studies as the same material.',
    sourcing: 'Confirm the Kisspeptin-10 sequence and terminal form. A report naming only kisspeptin should be clarified before it is matched to the 5mg or 10mg catalogue entry.',
    related: ['oxytocin', 'vip'], sources: ['kisspeptinReceptor', 'kisspeptinOriginal']
  },
  'oxytocin': {
    identity: 'Oxytocin is a nine-residue peptide with a disulfide bridge between its cysteine residues. The chemical record identifies its sequence and cyclic structure.',
    research: 'Sequence and disulfide connectivity are separate parts of peptide identity. A name or nominal mass alone does not establish that the intended molecular form is present in a sample.',
    sourcing: 'Request the material’s sequence, terminal and salt specifications alongside the identity method. Keep those facts separate from the catalogue’s 5mg and 10mg vial amounts.',
    related: ['kisspeptin', 'vip'], sources: ['oxytocinIdentity']
  },
  'vip': {
    identity: 'VIP abbreviates vasoactive intestinal peptide. The cited isolation and structural study identifies a 28-residue peptide with an amidated C-terminus.',
    research: 'The original work establishes a specific peptide sequence. A VIP fragment or analogue should not be treated as the same material without comparing its full structure.',
    sourcing: 'Confirm the sequence, amidation and selected vial amount. Match the exact material and sample identifier on the original report before using it as evidence about a supplied lot.',
    related: ['oxytocin', 'kisspeptin'], sources: ['vipSequence']
  },
  'bac-3': {
    identity: 'This Reconstitution Solution listing specifies a 3 mL container for laboratory reconstitution. The catalogue name and volume do not by themselves state a full composition or preservative concentration.',
    research: 'Select a laboratory solvent using the material specification required by the experimental method. Compatibility must be assessed for the actual solution and research material, not inferred from the container size.',
    sourcing: 'Request composition, handling conditions and the applicable lot documentation. Do not infer sterility, endotoxin status or a bacteriostatic specification from the internal product code.',
    related: ['bac-10'], sources: []
  },
  'bac-10': {
    identity: 'This Reconstitution Solution listing specifies a 10 mL container for laboratory reconstitution. It is a separate catalogue size from the 3 mL listing; neither size establishes the complete formulation.',
    research: 'Compare volume, composition and the experimental method’s solvent requirements separately. A larger bottle does not establish a different concentration or different analytical properties.',
    sourcing: 'Request the formulation and original documentation for the supplied lot. A report for one container size should not be silently assigned to another size without evidence connecting them.',
    related: ['bac-3'], sources: []
  }
};

// These entries use only the catalogue and explicit gaps in its specification;
// no external study is presented as a study of an unverified formulation.
const catalogOnlyIds = [
  'bpc-tb-500', 'glow', 'klow', 'cjc-ipamorelin', 'tesa-ipa',
  'semax-selank', 'adamax', 'bac-3', 'bac-10'
];

module.exports = {reviewedOn, productSources, compoundNotes, catalogOnlyIds};
