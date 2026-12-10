# Resource content and editorial review

Review date: December 9, 2026, America/Toronto. Publisher: PURE.

## Completed content changes

The existing ten guide URLs remain unchanged. Two new articles address separate reading tasks:

- `/research-documentation/measurement-uncertainty-and-detection-limits`: uncertainty statements, detection versus quantification, working intervals and preservation of result qualifiers.
- `/research-documentation/reading-research-studies`: study material, model, comparator, endpoint, limitations and the distinction between a published experiment and a retail sample record.

Four existing guides gained practical depth: the COA guide links to a reusable review sheet; the purity guide distinguishes HPLC and LC-MS outputs; the traceability guide records evidence status for each link; and the supplier checklist compares dated observations, costs and documentation on a stated basis. A separate correction removes an overbroad claim that only reference-material certificates can contain certified values. Research-use copy now explicitly avoids treating a relabelled human-use instruction as a laboratory protocol.

The hub title is **Peptide Research Resources & Laboratory Tools**. Guides carry category metadata for fundamentals, analytical evidence, records and comparisons. The renderer owns the visible hub organization, navigation, canonical metadata and build integration.

`lib/research-glossary.cjs` adds 27 original plain-language term explanations, source references, stable term anchors and related guide/tool links. It also exports two worksheet records. `lib/research-faq.cjs` adds eight educational questions covering HPLC area, sequence identity, mass units, concentration, detection, final volume, lot matching and the scope of published evidence. These supplement customer-support questions; no FAQ rich-result benefit is claimed.

Four downloadable files are complete:

- `downloads/research/coa-review-worksheet.html`
- `downloads/research/coa-review-worksheet.csv`
- `downloads/research/supplier-comparison-worksheet.html`
- `downloads/research/supplier-comparison-worksheet.csv`

The HTML sheets use labelled tables, print styling and intentional blank writing cells. The CSVs provide editable fields for observations, sources, evidence status and unresolved questions. They contain no prefilled supplier claims or automatic quality score. Missing costs remain unknown; an available report does not establish a shipment-to-report match. Printable copies use `noindex,follow`; the substantive guide pages are the primary search destinations.

## Source checking and boundaries

New technical definitions and distinctions were checked against primary sources. Source URLs are included in the modules and rendered with the relevant explanation. The following records support the additions:

| Topic | Primary reference and checked scope |
| --- | --- |
| Mass concentration | [IUPAC M03713](https://goldbook.iupac.org/terms/view/M03713): constituent mass divided by mixture volume. |
| Amount concentration | [IUPAC A00295](https://goldbook.iupac.org/terms/view/A00295): amount of a constituent per mixture volume, commonly mol/L. |
| Molar mass | [IUPAC 12214](https://goldbook.iupac.org/terms/view/12214): relationship between mass and amount of substance. |
| Unit scaling | [NIST SI prefixes](https://www.nist.gov/pml/owm/metric-si-prefixes) and [NIST volume units](https://www.nist.gov/pml/owm/si-units-volume): decimal prefixes and litre/millilitre relationships. |
| Dilution | [Merck / Sigma-Aldrich calculator documentation](https://www.sigmaaldrich.com/US/en/support/calculators-and-apps/solution-dilution-calculator): stock and final concentration/volume relationship. The glossary derives the dilution-factor ratio from this relationship. |
| Chromatograms | [IUPAC C01071](https://goldbook.iupac.org/terms/view/C01071): recorded response versus time or effluent volume. |
| LC-MS | [Agilent LC/MS fundamentals](https://www.agilent.com/en/product/liquid-chromatography-mass-spectrometry-lc-ms/lcms-fundamentals): chromatographic separation with mass-spectrometric detection. |
| Detection | [IUPAC L03540](https://goldbook.iupac.org/terms/view/L03540): detection capability tied to a procedure and stated certainty. |
| Quantification | [IUPAC 08022](https://goldbook.iupac.org/terms/view/08022): lower/upper quantitative limits meeting specified fitness requirements. |
| Working interval | [IUPAC 08051](https://goldbook.iupac.org/terms/view/08051): acceptable uncertainty under stated conditions between quantification boundaries. |
| Uncertainty | [NIST TN 1297, section 5](https://www.nist.gov/pml/nist-technical-note-1297/nist-tn-1297-5-combined-standard-uncertainty) and [section 6](https://www.nist.gov/pml/nist-technical-note-1297/nist-tn-1297-6-expanded-uncertainty): combined standard uncertainty, expanded uncertainty and coverage factors. No unconditional claim that a ± expression or k = 2 means 95% confidence. |
| Research methods | [NIH NCCIH methods](https://www.nccih.nih.gov/health/know-science/how-to-make-sense-of-a-scientific-journal-article/methods/types-of-research), [bias](https://www.nccih.nih.gov/health/know-science/how-to-make-sense-of-a-scientific-journal-article/methods/minimizing-bias) and [results](https://www.nccih.nih.gov/health/know-science/how-to-make-sense-of-a-scientific-journal-article/results): model/design, reported safeguards, effect interpretation, competing interests and limits of a single study. |

The existing IUPAC peptide/residue/nomenclature, chemical purity and mass-to-charge references; NIST traceability references; FDA/ICH Q7 and Q2 references; and Agilent Area% source remain attached to their established claims. Agency and manufacturer references have their own scopes and do not endorse PURE or certify its materials.

The named Optiq BPC-157 report example and its identifiers remain intact. Its original statement that no documented link to PURE inventory or a fulfilled order exists remains intact. This extension has not converted supplier-reference reports into verified stock records, inferred missing test results or validated a shipment.

Tool copy was checked for the relationships used in the glossary and FAQs: unit conversion preserves the physical quantity; mass concentration uses component mass/final volume; molar concentration uses the specified molar mass in g/mol; and simple dilution conserves the specified component with compatible concentration units. The separate calculator implementation owns numerical validation and browser interaction tests.

## Authorship and editorial disclosure

Content was prepared with AI assistance and checked against the linked primary sources. PURE is the organizational publisher. No named scientific reviewer, professional credential, independent scientific review or clinical review is claimed. This disclosure appears in the glossary and printable worksheets, and was supplied to the renderer for the visible hub maintenance section.

Examples are hypothetical unless a specific original report is identified. Educational copy does not recommend a compound, establish personal dosing or administration instructions, provide a reconstitution protocol, or infer clinical benefit from laboratory evidence. The resources add useful content and practical tools; their presence alone does not establish search position, traffic, sales or parity with a competitor.

## Verification completed

`node --test tests/research-content-evidence.test.cjs` passes all five focused tests. They verify retained guide destinations and bounded additions, source declaration/citation integrity, glossary anchors and useful destinations, FAQ source links, and accessible blank worksheets with explicit unknown/evidence fields.

The complete site build, generated routing, rendered page metadata, calculator engine/client behaviour and deployment are handled by the integration workstream. This file records the content review, not an independent laboratory assessment or a search-ranking result.
