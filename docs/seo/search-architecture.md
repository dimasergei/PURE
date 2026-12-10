# Canada and United States search architecture

The December 10, 2026 Semrush brief supplied the estimated monthly searches below. Each row assigns one primary English-language destination for both markets. Volume measures estimated demand. It supplies neither a ranking nor an estimate of site visits.

| Query | Canada | United States | Primary canonical path | Reader question and supporting path |
| --- | ---: | ---: | --- | --- |
| Research peptides | 260 | 8,100 | `/shop/research-peptides` | Compare named research materials, labelled sizes and available supplier documentation. Product pages own individual compound-and-size searches. The shop root covers the complete catalog. |
| Peptide research | 110 | 2,900 | `/research-documentation` | Choose a learning resource or interpret evidence in a paper. The directory connects the study-reading guide, records, analytical articles and local calculators. |
| Peptide purity | 480 | 140 | `/research-documentation/purity-identity-and-assay` | Interpret the basis of a reported percentage and distinguish purity, identification and assay. The worked reference-material certificate illustrates mass fraction and uncertainty. |
| Peptide synthesis | 110 | 2,400 | `/research-documentation/how-manufacturing-origin-appears-in-peptide-records` | Address the documentation subset of this broad query. Trace batch identifiers and evidence of manufacture through a distributor. PURE has no established custom synthesis service on this route. |
| Peptide molecular weight calculator | 20 | 390 | `/research-tools/peptide-molecular-weight` | Calculate average neutral mass from a plain, unmodified chain. The methodology and Gly–Ala example are readable without JavaScript. The separate molar concentration tool accepts a documented molar mass and volume. |
| Laboratory supplies | 320 | 3,600 | `/shop/supplies` | Compare the actual laboratory reconstitution solutions in the catalog. Separate product URLs distinguish the 3 mL and 10 mL listings. Keep apparatus, general consumables and certified reference standards outside this catalog claim. |
| Peptide certificate of analysis | 40 | 50 | `/research-documentation/reading-a-coa` | Learn to read one document using a named original laboratory report. Readers who already have an identifier can search the separate report library at `/coas`. |

## Regional publication rules at the December 10 production baseline

These rules describe the earlier release. The US-first candidate has a separate [query and locale map](position-tracking/owners.csv) and [review schedule](search-review.md).

- Publish the same material and educational canonical in both markets. Country detection changes the displayed price currency. Canadian visitors normally see CAD and identified US visitors see USD. The fallback is CAD. Display currency does not identify the delivery address. The confirmed method, payable amount and currency shown before payment govern the order.
- The public shipping origin is Waterloo, Ontario, Canada. The store serves Canadian and US shipping destinations through eligible carrier services quoted for the address and available items. Establish no US manufacturing site, fulfillment center, customer pickup, universal customs clearance, or guaranteed arrival from this fact.
- The existing Canadian buying and delivery guides explain country-specific eligibility and address information. Link to checkout and the shipping policy for current prices and services. The currency comparison guide supports both markets. Avoid a new country or city URL that would repeat an existing guide.
- Retain reciprocal language alternatives only for published translations with matching intent. An English page available in two countries needs one canonical unless it has a materially different regional counterpart. No new US hreflang targets are part of this map.
- Review quarterly and after an item, site or shipping-policy change. In Search Console compare country, page and query together over consecutive matching periods. If two pages alternate for the same term, inspect their intent and links first. Preserve a specific product, report lookup or scientific article that answers a separate question.

Shipping and display facts can be checked in `config/business-profile.json`, `config/checkout.json`, `config/shipping-zones.json`, `display-pricing.js`, `lib/display-locale.js` and `lib/direct-checkout.js`. Benchmark findings and planned editorial distribution are documented in [competitor research](competitors.md) and the [organic authority plan](organic-authority.md).
