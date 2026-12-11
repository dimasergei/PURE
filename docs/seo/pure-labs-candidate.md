# PURE Labs SEO and storefront QA

**December 10, 2026 · Local candidate before TESOUND template integration.** These results apply to the pre-integration build only. Repeat the visual, crawl and checkout checks after integration.

The separate read-only check of [getpurelabs.com](https://getpurelabs.com/) covered 336 sitemap pages and 204 resources at 7:12 p.m. Toronto time. It reported no HTTP or source issues. No deployment, production migration, live order, customer email, business profile change or search submission took place during this QA.

## Nine areas reviewed

| Area | Evidence and limits |
| --- | --- |
| 1. Brand and product copy | Organization and WebSite data use PURE Labs. Location details stop at Waterloo, Ontario, Canada. Short research-only introductions precede the lab copy. The configured social links do not establish account ownership. The existing Google Business Profile and its reviews were left untouched. |
| 2. Homepage | The hero identifies founder Dimitri Schiau and links to “Shop the catalog” and “See lab reports.” It includes shipping information and a nonblocking US age notice. No verified founder portrait was available. |
| 3. Reviews | The QR destination `/shop#write-review` accepts a private code for a paid, delivered item. Tests covered the day 7 invitation, day 21 reminder, opt-outs, changed recipients, duplicate suppression and photo moderation. Only approved reviews count toward product ratings. Empty products omit rating markup. |
| 4. Lab reports | The inventory check found 87 supplier reports and 87 product-to-report links. Lot lookup, expandable results and a report request link help shoppers check the source. A tested sample does not establish which lot a customer received. |
| 5. Products and checkout | All 168 US and Canadian offer checks matched signed quotes for 84 variants across 45 products. Eligible standard shipping becomes free at US$100 or CA$150 after discounts. The cart tracks progress. Size controls, mobile add-to-cart and email availability requests accompany separate bulk tiers of 50% off at 10 units and 60% at 50. |
| 6. Research library | All 160 readings remain available through 25 standalone guides and 135 chapters in 10 collections. Redirects preserve chapter targets. Checks covered 371 citation relationships, six featured guides, three comparisons, calculator links and documented dates. |
| 7. Technical SEO | All 211 local indexable canonical pages returned HTTP 200 and included structured data. HTML and sitemap language alternatives covered the same 99 pages. The crawl checked 13,666 internal link pairs, 803 fragment targets and 444 declared redirects with no errors. It skipped 50 blocked URLs and inventoried 333 external references without verifying their contents. |
| 8. Social entry | The homepage directs TikTok and Instagram visitors to `/start`. Its three product choices lead into the catalog. Product pages provide copyable captions and regional short links under `/p/` and `/ca/p/`. No posts were published. |
| 9. Regression checks | All 2,852 Node tests passed with zero skips. The 13 other Python tests and five schema export tests passed using isolated fixtures. Account and navigation checks covered order history, balances, quote invalidation and keyboard focus. No live customer profiles were used. |

## Checkout and browser evidence

- **54 synthetic settlement cases** covered 24 USD quotes, 18 CAD quotes and 12 expected Interac rejections outside Canada. Boundary checks covered discounted carts one cent below, exactly at and one cent above the free-shipping thresholds.
- **Chromium** passed all 211 page renders at 375 × 844 and the mobile journey through checkout. Desktop Ctrl+click opened the reports section in a new tab in WebKit and in single-process Chromium. The multi-process Sparticuz Chromium shell crashed on this test.
- **WebKit** passed all 25 checks at 375 px. At 390 px, all six homepage bookmarks worked on initial load, reload, keyboard activation and history navigation. The product, report and cart journey passed. Physical iPhone testing remains outstanding.

## Local Lighthouse samples

| Page | Performance | Accessibility | SEO |
| --- | ---: | ---: | ---: |
| `/` | 89 | 100 | 100 |
| `/product/bpc-157` | 96 | 100 | 100 |
| `/shop/research-peptides` | 95 | 100 | 100 |

Homepage performance was one point below the target of 90. These three local samples do not measure production traffic or search rankings.

## Before release

Apply the following migrations in order before enabling the corresponding features. Verify the review worker, email transport and opt-out handling in staging before sending invitations.

1. `supabase/migrations/20261210193000_review_invitations.sql`
2. `supabase/migrations/20261210235000_flat_shipping_thresholds.sql`
3. `supabase/migrations/20261210235001_monthly_flat_shipping.sql`
