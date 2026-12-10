# Canadian price follow-up — December 9, 2026

Two exact variants receive new regular and bulk-list prices. This is an override of those rows in the [December 8 review](canadian-regular-pricing-review.md), which remains unchanged as a historical record. The machine-readable decisions are in `config/canadian-regular-pricing-20261209.json`.

## Prices selected

Canonical prices remain USD. The published Canadian schedule below uses **1.4238 CAD per USD**, dated December 9, 2026, from the [ECB reference feed via Frankfurter](https://api.frankfurter.dev/v2/providers/ecb/rates?base=usd&quotes=cad). Canadian unit prices are rounded before quantity discounts and stay fixed until this published schedule changes. Canadian orders settle in CAD; detected U.S. orders use USD.

| Variant | Previous regular USD | New regular USD | Reference retail CAD | Previous bulk-list USD | New bulk-list USD |
|---|---:|---:|---:|---:|---:|
| Tirzepatide 10mg | $41.37 | $31.60 | $44.99 | $74.95 | $50.51 |
| GHK-Cu 50mg | $27.35 | $21.07 | $30.00 | $44.95 | $35.12 |

The bulk-list adjustments keep the bulk route below ordinary retail for these variants. Existing tiers remain 50% at ten units and 60% at fifty units per compound. Quantities continue to combine across strengths of the same compound.

| Variant | USD per vial at 10 units | Reference CAD per vial | USD average per vial at 50 units | Reference CAD per vial |
|---|---:|---:|---:|---:|
| Tirzepatide 10mg | $25.255 | $35.96 | $20.204 | $28.77 |
| GHK-Cu 50mg | $17.56 | $25.00 | $14.048 | $20.00 |

Discounts round on line totals. For example, fifty GHK-Cu 50mg vials have a USD merchandise total of $702.40 after the 60% tier, giving an average of $14.048 per vial. That average is not a separately charged unit price. Tirzepatide 10mg totals are $359.60 CAD for ten and $1,438.40 CAD for fifty; the latter average is $28.768 before display rounding.

The initial December 9 release used a $56.20 USD bulk list for Tirzepatide 10mg, producing a $400.10 CAD ten-vial total. The second competitor review lowered that list to $50.51 so the ten-vial total matches the observed [Peptix ten-pack at $359.60](https://peptixcanada.ca/shop/tirzepatide10) and is below [VPeptide's $360 pack](https://vpeptide.com/shop/). Retail and the 10/50 quantity rules remain unchanged. The audit configuration retains the previous release value and dated comparison.

## Public evidence and scope

- [VPeptide Tirzepatide 10mg](https://vpeptide.com/product/tirzepatide-10mg-canada/) showed a regular single-vial price of $44.99 CAD on December 9.
- [Growth Guys GHK-Cu](https://growthguys.com/shop/ghk-cu-70mg/) showed a 50mg product heading and vial description at $30 CAD on December 9. Its older URL contains `70mg`; the observation uses the displayed 50mg product. Conflicting stock text is not treated as confirmed availability.

These are commercial pricing decisions informed by nominal product and strength matches. The comparison excludes promotional quantities, coupon codes, freight and tax. It makes no claim of equivalent laboratory quality or guaranteed profit.

All other 82 catalogue variants retain their existing regular and bulk-list prices. Accepted invoices and replayed orders retain their recorded prices. `products.js` remains authoritative; the normal build regenerates the server catalogue before deployment. No separate database retail-price update is needed for new quotes and orders.
