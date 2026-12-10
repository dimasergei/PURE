# PURE national search intent and existing-page map

Reviewed December 9, 2026 (America/Toronto). This is an implementation record for the national Canadian scope of the enterprise growth directive. It is not a forecast of rankings, traffic, competitor revenue or search volume.

## Evidence and limits

The saved same-day Google observation for **research peptides Canada** came from a signed-in desktop session showing personalized results and a Waterloo, Ontario location. The captured organic results included ResearchedPeptides, Anglo Peptides, PeptiLab's all-peptides category, Popular Peptides, Luxara Labs and Panda Peptide. PURE was absent from that captured first page. Health Canada and editorial results also appeared. This is one observed result set, not a controlled Canada-wide ranking measurement or a ranking of the largest businesses.

Current public pages checked for information architecture and content:

| Page | Observed feature relevant to this work | Interpretation for PURE |
| --- | --- | --- |
| [ResearchedPeptides](https://researchedpeptides.ca/) | Canada supplier heading, featured material links, testing and domestic fulfillment information | A national catalogue needs clear identity, navigable products and verifiable fulfillment information. These features do not prove that a competitor's claims are independently substantiated. |
| [Anglo Peptides](https://anglopeptides.ca/) | Canada heading, product/variant information and research hub navigation | Connect existing product records and explanatory resources in readable HTML. |
| [PeptiLab all-peptides category](https://peptilab.ca/product-category/all-peptides/) | National category page with a visible product collection and testing navigation | An existing category can serve broad catalogue intent; an additional near-duplicate Canada page is unnecessary. |
| [Popular Peptides](https://popularpeptides.ca/) | First-order navigation, Canadian fulfillment information and a shipment photograph | Operational evidence can help answer supplier questions. PURE should publish only its own verified evidence. |

Additional exact-material and blend page examples surfaced in current research: [PeptidePlace BPC-157](https://peptideplace.ca/product/bpc-157/), [Canada Research Labs GHK-Cu](https://canadaresearchlabs.io/products/ghk-cu), [Eppix blends](https://www.eppixlabs.ca/collections/blends) and [Durham blends](https://www.durhampeptides.ca/category/peptide-blends). Their discovery shows page types present in results; it does not establish their rank, sales or effectiveness.

## National intent belongs on the existing national pages

These are query families and semantic variants for page scope and measurement. They are not estimated high-volume keywords. Restricted or human-treatment intent is outside this implementation.

| Query family / question | Primary existing URL | Page scope and decision |
| --- | --- | --- |
| research peptides Canada; Canadian research peptide supplier; peptide catalogue Canada | [/shop](https://getpurelabs.com/shop) | National catalogue. Retain its existing Canada title/H1, static 45-product collection, documentation links and truthful shipping context. Do not create a competing national doorway page. |
| PURE research materials; PURE Canada supplier | [/](https://getpurelabs.com/) and [/about](https://getpurelabs.com/about) | Home serves brand discovery; About explains the business and its documented role. Do not imply that PURE manufactures the materials without evidence. |
| research peptide blends Canada; premixed research blends | [/collections/peptide-blends](https://getpurelabs.com/collections/peptide-blends) | Existing six-product collection. Component mass and total blend mass are different fields. Preserve those distinctions. |
| named material + Canada; named material + actual listed size | `/product/<existing-id>` — exact map below | One canonical product record for its listed variants. Exact sizes belong in concise titles where useful and in visible tables for every product. No separate location or strength doorway pages. |
| GLOW vs KLOW; Wolverine blend composition; CJC/Ipamorelin component amounts | Existing individual blend pages; [/research-documentation/glow-vs-klow](https://getpurelabs.com/research-documentation/glow-vs-klow) for the comparison | Define the catalogue's actual specification and preserve unknown formulation details. Do not copy a competitor's formulation into PURE's record. |
| bulk research materials Canada; research vial volume pricing | [/bulk-orders](https://getpurelabs.com/bulk-orders) | Actual listed volume options and order totals. Do not add manufacturing, wholesale certification or inventory claims. |
| PURE COA; research material test reports; product name + COA | [/coas](https://getpurelabs.com/coas) with existing product filters | Supplier-reference report discovery. Keep fulfilled-lot status separate from supplier samples. |
| how to read a COA; what does a certificate of analysis show | [/research-documentation/reading-a-coa](https://getpurelabs.com/research-documentation/reading-a-coa) | Existing worked example and primary sources. Link to the original report and explain absent fields. |
| purity vs identity vs assay; HPLC purity and measured content | [/research-documentation/purity-identity-and-assay](https://getpurelabs.com/research-documentation/purity-identity-and-assay) | Existing analytical explanation. Avoid equating an area percentage with vial content or sterility. |
| lot traceability; matching a report to a vial; batch label meaning | [/research-documentation/report-traceability](https://getpurelabs.com/research-documentation/report-traceability) and [/research-documentation/batch-numbers-and-lot-labels](https://getpurelabs.com/research-documentation/batch-numbers-and-lot-labels) | Distinct existing guides for record chains and physical identifiers. |
| how to evaluate a research supplier | [/research-documentation/supplier-checklist](https://getpurelabs.com/research-documentation/supplier-checklist) | Existing documentation checklist, applied to PURE's own records. |
| research use only meaning | [/research-documentation/research-use-only-and-who-can-order](https://getpurelabs.com/research-documentation/research-use-only-and-who-can-order) | Existing informational scope. A label does not establish legal approval, safety or suitability for human use. |
| what are peptides; peptide bonds and sequence | [/research-documentation/what-are-peptides](https://getpurelabs.com/research-documentation/what-are-peptides) | Existing molecular definition and sequence example. |
| BPC-157 vs TB-500 | [/research-documentation/bpc-157-vs-tb-500](https://getpurelabs.com/research-documentation/bpc-157-vs-tb-500) | Existing identity and evidence comparison. Keep TB-500 fragment versus full-length thymosin beta-4 explicit. |
| tirzepatide vs retatrutide receptor identity | [/research-documentation/tirzepatide-vs-retatrutide](https://getpurelabs.com/research-documentation/tirzepatide-vs-retatrutide) | Existing source-based molecular/receptor comparison; no clinical selection advice. |
| Waterloo research material pickup; Kitchener/Cambridge local delivery | [/local](https://getpurelabs.com/local) | Existing genuine local service page supports a separate local intent. It does not substitute for national relevance. |

## Implemented remaining content gaps

The pre-change renderer contained specific notes for 8 of 45 products; only 5 of those notes linked scientific sources. Other materials inherited generic paragraphs. Related-product anchors displayed raw internal IDs.

This change adds `lib/product-research-notes.cjs`, integrates it into `lib/product-static-content.cjs`, and provides:

- Distinct identity, form and analytical-documentation notes for all 45 catalogue products.
- 41 used primary-paper or official chemical/manufacturer source records across 36 product notes. Nine entries use only catalogue facts and explicit specification gaps rather than attaching an unrelated paper to an unverified formulation.
- 117 related-material links with actual catalogue names. Reconstitution solution labels include their distinct 3 mL or 10 mL size. Unknown targets, self-links and duplicate targets are excluded.
- Unique titles for all 45 product records. Actual listed sizes appear when the complete title stays within an editorial 65-character budget; larger ranges remain in the page's visible size table. This budget is not a Google title-length rule.
- Targeted coverage, source-record, formulation-gap, renderer, related-link and title tests, alongside existing product metadata, currency and hydration tests.

The ten existing documentation guides and existing national/blend category pages already serve their mapped intents. This change adds depth to the existing product records rather than producing an arbitrary article quota.

## Business evidence that copy cannot supply

The observed public testing library distinguished supplier reports from fulfilled-lot records. Its verified fulfilled-lot data endpoint returned an empty list during the December 9 check. Scientific publications do not fill that inventory-to-report evidence gap.

The catalogue also leaves the GLOW/KLOW component identities and quantities, CJC/Ipamorelin DAC status, B-12 cobalamin form, Adamax modification sites and reconstitution solution composition unresolved. Those gaps are now stated in the corresponding notes. A qualified supplier specification or original analytical record is needed before more precise claims can be added.

Original operational photographs, verified fulfillment evidence, customer feedback obtained with permission, and complete material specifications would be additional first-party evidence. They cannot be generated or inferred from competitor pages. Off-site directory acceptance, recrawling and search-ranking changes are separate outcomes from this source change.

## Official implementation basis

- [Google title-link guidance](https://developers.google.com/search/docs/appearance/title-link): use descriptive, concise page titles. Google can choose other title sources and truncate by display width; no title here promises a particular rendered search snippet.
- [Google link guidance](https://developers.google.com/search/docs/crawling-indexing/links-crawlable): use ordinary anchors with real destinations and meaningful link text. This supports the catalogue-name link correction.
- [Google ecommerce structure guidance](https://developers.google.com/search/docs/specialty/ecommerce/help-google-understand-your-ecommerce-site-structure): product/category relationships and reachable product pages help describe site structure. Preserve the existing catalogue and blend hierarchy.
- [Google people-first content guidance](https://developers.google.com/search/docs/fundamentals/creating-helpful-content): create useful, reliable material for readers. The added distinctions answer real identity and documentation questions; page count is not the objective.

No search volumes, traffic estimates, competitor revenues, universal ranks or ranking gains are asserted. Post-publication measurement should use actual Search Console query/page data and comparable dated query observations, with location, personalization and device recorded.

## Exact catalogue query-to-page map

Each row maps the named material, its scientific identity variants where supported by its notes, and its **listed** sizes to one existing canonical URL. A size parameter is a selector, not a separate canonical landing page. The table is generated from the reviewed catalogue snapshot so spelling, quantities and destinations remain auditable.

| Material query | Listed sizes | Existing canonical URL | Implemented title |
| --- | --- | --- | --- |
| Retatrutide + Canada / listed size | 10mg, 15mg, 20mg, 30mg, 40mg, 60mg | [retatrutide](https://getpurelabs.com/product/retatrutide) | Retatrutide Research Peptide \| PURE Canada |
| Tirzepatide + Canada / listed size | 10mg, 20mg, 30mg, 40mg, 60mg | [tirzepatide](https://getpurelabs.com/product/tirzepatide) | Tirzepatide Research Peptide \| PURE Canada |
| Semaglutide + Canada / listed size | 10mg, 20mg, 30mg | [semaglutide](https://getpurelabs.com/product/semaglutide) | Semaglutide 10mg & 20mg & 30mg Laboratory Research \| PURE Canada |
| 5-Amino-1MQ + Canada / listed size | 10mg, 50mg | [5-amino-1mq](https://getpurelabs.com/product/5-amino-1mq) | 5-Amino-1MQ 10mg & 50mg Laboratory Research \| PURE Canada |
| AOD-9604 + Canada / listed size | 5mg, 10mg | [aod-9604](https://getpurelabs.com/product/aod-9604) | AOD-9604 5mg & 10mg Laboratory Research \| PURE Canada |
| Cagrilintide + Canada / listed size | 5mg, 10mg | [cagrilintide](https://getpurelabs.com/product/cagrilintide) | Cagrilintide 5mg & 10mg Laboratory Research \| PURE Canada |
| BPC-157 + Canada / listed size | 5mg, 10mg | [bpc-157](https://getpurelabs.com/product/bpc-157) | BPC-157 5mg & 10mg Research Peptide \| PURE Canada |
| TB-500 + Canada / listed size | 5mg, 10mg | [tb-500](https://getpurelabs.com/product/tb-500) | TB-500 5mg & 10mg Laboratory Research \| PURE Canada |
| Wolverine + Canada / listed size | 5mg/5mg, 10mg/10mg, 15mg/15mg | [bpc-tb-500](https://getpurelabs.com/product/bpc-tb-500) | Wolverine Research Blend \| PURE Canada |
| KPV + Canada / listed size | 5mg, 10mg | [kpv](https://getpurelabs.com/product/kpv) | KPV 5mg & 10mg Research Peptide \| PURE Canada |
| ARA-290 + Canada / listed size | 10mg | [ara-290](https://getpurelabs.com/product/ara-290) | ARA-290 10mg Research Peptide \| PURE Canada |
| LL-37 + Canada / listed size | 5mg, 10mg | [ll-37](https://getpurelabs.com/product/ll-37) | LL-37 5mg & 10mg Research Peptide \| PURE Canada |
| Thymosin Alpha-1 + Canada / listed size | 10mg | [thymosin-alpha-1](https://getpurelabs.com/product/thymosin-alpha-1) | Thymosin Alpha-1 10mg Research Peptide \| PURE Canada |
| GHK-Cu + Canada / listed size | 50mg, 100mg | [ghk-cu](https://getpurelabs.com/product/ghk-cu) | GHK-Cu 50mg & 100mg Research Peptide \| PURE Canada |
| AHK-Cu + Canada / listed size | 50mg, 100mg | [ahk-cu](https://getpurelabs.com/product/ahk-cu) | AHK-Cu 50mg & 100mg Research Peptide \| PURE Canada |
| Glow + Canada / listed size | 70mg | [glow](https://getpurelabs.com/product/glow) | Glow 70mg Research Blend \| PURE Canada |
| KLOW + Canada / listed size | 80mg | [klow](https://getpurelabs.com/product/klow) | KLOW 80mg Research Blend \| PURE Canada |
| Snap8 + Canada / listed size | 10mg | [snap8](https://getpurelabs.com/product/snap8) | Snap8 10mg Research Peptide \| PURE Canada |
| CJC-1295 No DAC + Canada / listed size | 5mg, 10mg | [cjc-1295-no-dac](https://getpurelabs.com/product/cjc-1295-no-dac) | CJC-1295 No DAC 5mg & 10mg Laboratory Research \| PURE Canada |
| CJC-1295 W/DAC + Canada / listed size | 5mg, 10mg | [cjc-1295-dac](https://getpurelabs.com/product/cjc-1295-dac) | CJC-1295 W/DAC 5mg & 10mg Laboratory Research \| PURE Canada |
| CJC/Ipamorelin + Canada / listed size | 10mg/10mg | [cjc-ipamorelin](https://getpurelabs.com/product/cjc-ipamorelin) | CJC/Ipamorelin 10mg/10mg Research Blend \| PURE Canada |
| Ipamorelin + Canada / listed size | 5mg, 10mg | [ipamorelin](https://getpurelabs.com/product/ipamorelin) | Ipamorelin 5mg & 10mg Laboratory Research \| PURE Canada |
| Sermorelin + Canada / listed size | 5mg, 10mg | [sermorelin](https://getpurelabs.com/product/sermorelin) | Sermorelin 5mg & 10mg Laboratory Research \| PURE Canada |
| Tesamorelin + Canada / listed size | 10mg, 20mg | [tesamorelin](https://getpurelabs.com/product/tesamorelin) | Tesamorelin 10mg & 20mg Laboratory Research \| PURE Canada |
| Tesa/IPA + Canada / listed size | 5mg/5mg | [tesa-ipa](https://getpurelabs.com/product/tesa-ipa) | Tesa/IPA 5mg/5mg Research Blend \| PURE Canada |
| Semax + Canada / listed size | 5mg, 10mg | [semax](https://getpurelabs.com/product/semax) | Semax 5mg & 10mg Research Peptide \| PURE Canada |
| Selank + Canada / listed size | 5mg, 10mg | [selank](https://getpurelabs.com/product/selank) | Selank 5mg & 10mg Research Peptide \| PURE Canada |
| Semax/Selank + Canada / listed size | 10mg/10mg | [semax-selank](https://getpurelabs.com/product/semax-selank) | Semax/Selank 10mg/10mg Research Blend \| PURE Canada |
| Adamax + Canada / listed size | 10mg | [adamax](https://getpurelabs.com/product/adamax) | Adamax 10mg Laboratory Research \| PURE Canada |
| Pinealon + Canada / listed size | 10mg | [pinealon](https://getpurelabs.com/product/pinealon) | Pinealon 10mg Research Peptide \| PURE Canada |
| DSIP + Canada / listed size | 5mg, 10mg | [dsip](https://getpurelabs.com/product/dsip) | DSIP 5mg & 10mg Research Peptide \| PURE Canada |
| NAD+ + Canada / listed size | 500mg, 1000mg | [nad](https://getpurelabs.com/product/nad) | NAD+ 500mg & 1000mg Laboratory Research \| PURE Canada |
| Epithalon + Canada / listed size | 10mg, 50mg | [epithalon](https://getpurelabs.com/product/epithalon) | Epithalon 10mg & 50mg Research Peptide \| PURE Canada |
| Glutathione + Canada / listed size | 600mg, 1500mg | [glutathione](https://getpurelabs.com/product/glutathione) | Glutathione 600mg & 1500mg Research Peptide \| PURE Canada |
| SS-31 + Canada / listed size | 10mg, 50mg | [ss-31](https://getpurelabs.com/product/ss-31) | SS-31 10mg & 50mg Research Peptide \| PURE Canada |
| MOTS-C + Canada / listed size | 10mg, 20mg, 40mg | [mots-c](https://getpurelabs.com/product/mots-c) | MOTS-C 10mg & 20mg & 40mg Research Peptide \| PURE Canada |
| B-12 + Canada / listed size | 10mg | [b-12](https://getpurelabs.com/product/b-12) | B-12 10mg Laboratory Research \| PURE Canada |
| Melanotan II + Canada / listed size | 10mg | [melanotan-ii](https://getpurelabs.com/product/melanotan-ii) | Melanotan II 10mg Laboratory Research \| PURE Canada |
| Melanotan 1 + Canada / listed size | 10mg | [melanotan-1](https://getpurelabs.com/product/melanotan-1) | Melanotan 1 10mg Laboratory Research \| PURE Canada |
| PT-141 + Canada / listed size | 10mg | [pt-141](https://getpurelabs.com/product/pt-141) | PT-141 10mg Laboratory Research \| PURE Canada |
| Kisspeptin + Canada / listed size | 5mg, 10mg | [kisspeptin](https://getpurelabs.com/product/kisspeptin) | Kisspeptin 5mg & 10mg Laboratory Research \| PURE Canada |
| Oxytocin + Canada / listed size | 5mg, 10mg | [oxytocin](https://getpurelabs.com/product/oxytocin) | Oxytocin 5mg & 10mg Research Peptide \| PURE Canada |
| VIP + Canada / listed size | 5mg, 10mg | [vip](https://getpurelabs.com/product/vip) | VIP 5mg & 10mg Research Peptide \| PURE Canada |
| Reconstitution Solution + Canada / listed size | 3 mL | [bac-3](https://getpurelabs.com/product/bac-3) | Reconstitution Solution 3 mL Laboratory Supply \| PURE Canada |
| Reconstitution Solution + Canada / listed size | 10 mL | [bac-10](https://getpurelabs.com/product/bac-10) | Reconstitution Solution 10 mL Laboratory Supply \| PURE Canada |
