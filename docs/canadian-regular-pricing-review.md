# Canadian regular-price review — December 8, 2026

Regular merchandise prices are calibrated to the Canadian market targets selected for this review using the verified reference rate of **1.4262 CAD per USD** on December 8, 2026. Canonical prices and USD card settlement remain USD. CAD display amounts continue to use live FX, so these are reference targets rather than fixed Canadian settlement prices. USD-cent rounding creates a maximum one-cent CAD difference at the reference rate.

All 84 pre-review bulk list prices are preserved. The volume tiers remain 50% at 10 units and 60% at 50 units per compound. Bulk savings are labelled against the **bulk list price**, which can differ from regular retail pricing. Existing invoice request/pricing snapshots remain unchanged; only new catalogue-normalized orders use the reviewed regular prices. Other regular variants retain their prior prices.

| Product | Size | CAD target | Previous USD regular / preserved bulk list | New USD regular | Evidence basis |
|---|---|---:|---:|---:|---|
| retatrutide | 10mg | CA$79.00 | US$78.95 | US$55.39 | Exact-size market review |
| retatrutide | 15mg | CA$99.00 | US$88.95 | US$69.42 | Catalogue ladder decision |
| retatrutide | 20mg | CA$119.00 | US$129.95 | US$83.44 | Exact-size market review |
| retatrutide | 30mg | CA$149.00 | US$163.95 | US$104.47 | Exact-size market review |
| retatrutide | 40mg | CA$179.00 | US$174.95 | US$125.51 | Exact-size market review |
| retatrutide | 60mg | CA$219.00 | US$184.95 | US$153.55 | Exact-size market review |
| tirzepatide | 10mg | CA$59.00 | US$74.95 | US$41.37 | Exact-size market review |
| tirzepatide | 20mg | CA$89.00 | US$79.95 | US$62.40 | Exact-size market review |
| tirzepatide | 30mg | CA$109.00 | US$84.95 | US$76.43 | Exact-size market review |
| tirzepatide | 40mg | CA$129.00 | US$149.95 | US$90.45 | Exact-size market review |
| tirzepatide | 60mg | CA$179.00 | US$159.95 | US$125.51 | Exact-size market review |
| semaglutide | 10mg | CA$59.00 | US$62.95 | US$41.37 | Exact-size market review |
| semaglutide | 20mg | CA$89.00 | US$68.95 | US$62.40 | Catalogue ladder decision |
| semaglutide | 30mg | CA$109.00 | US$77.95 | US$76.43 | Catalogue ladder decision |
| bpc-157 | 5mg | CA$35.00 | US$29.95 | US$24.54 | Exact-size market review |
| bpc-157 | 10mg | CA$49.00 | US$67.95 | US$34.36 | Exact-size market review |
| tb-500 | 5mg | CA$39.00 | US$41.95 | US$27.35 | Exact-size market review |
| tb-500 | 10mg | CA$59.00 | US$53.95 | US$41.37 | Exact-size market review |
| ghk-cu | 50mg | CA$39.00 | US$44.95 | US$27.35 | Exact-size market review |
| ghk-cu | 100mg | CA$59.00 | US$50.95 | US$41.37 | Exact-size market review |
| bpc-tb-500 | 5mg/5mg | CA$69.00 | US$79.95 | US$48.38 | Exact-size market review |
| bpc-tb-500 | 10mg/10mg | CA$89.00 | US$84.95 | US$62.40 | Exact-size market review |
| tesamorelin | 10mg | CA$99.00 | US$106.95 | US$69.42 | Exact-size market review |
| ipamorelin | 5mg | CA$45.00 | US$50.95 | US$31.55 | Catalogue ladder decision |
| ipamorelin | 10mg | CA$69.00 | US$73.95 | US$48.38 | Exact-size market review |
| semax | 5mg | CA$39.00 | US$45.95 | US$27.35 | Catalogue ladder decision |
| semax | 10mg | CA$59.00 | US$50.95 | US$41.37 | Exact-size market review |
| mots-c | 10mg | CA$59.00 | US$50.95 | US$41.37 | Exact-size market review |
| epithalon | 10mg | CA$49.00 | US$62.95 | US$34.36 | Exact-size market review |
| bac-3 | 3 mL | CA$12.95 | US$14.95 | US$9.08 | Exact-size market review |
| bac-10 | 10 mL | CA$19.95 | US$21.95 | US$13.99 | Exact-size market review |

## Evidence and limits

The machine-readable review in `config/canadian-regular-pricing.json` records source URLs, targets, prior prices and cent rounding. Public single-vial observations distinguished current sales from list prices and excluded multi-vial boxes, capsules, pens and sprays. The Canadian sources include Pacific Peptides, ThePeptide, Canada Peptide Supply, NextGen Peptides, Maple Research Labs and Polar Peptides. Prices and stock were snapshots, not supplier-quality or margin validation.

Retatrutide15mg, semaglutide20mg/30mg, ipamorelin5mg and semax5mg use an explicitly selected catalogue ladder informed by neighbouring sizes; no exact-size Canadian market claim is made for those rows. Blend comparisons use each component size, not just total milligrams. The reviewed reconstitution solution prices are commercial targets informed by like-volume listings, not claims that composition or clinical suitability is equivalent.

The regression fixture `tests/fixtures/catalog-price-baseline-20261208.json` is the exact prior catalogue extracted from commit `c7c8bf8af96747108f6e1f0f20a2896b3ba7e8a6`. Tests compare every variant’s bulk price with that baseline and verify that unreviewed retail variants retain their prices.
