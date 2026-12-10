# North American organic search release · December 10, 2026

Production serves commit `d513deb283ee10b2193733ffb697edecb3d0e1c5` from Vercel deployment `dpl_2VkRemtPH996H3tK4EWXRd69UcjG`. Its Git tree matches the tested source at `7c617f7`. Vercel reported the main-branch commit, a ready deployment and the custom domain assigned to that ID. The comparison starts from the completed mobile rebuild at `f1a2710`. [Production](https://getpurelabs.com) · [Deployment commit](https://github.com/dimasergei/PURE/commit/d513deb283ee10b2193733ffb697edecb3d0e1c5) · [81 changed files in PR #173](https://github.com/dimasergei/PURE/pull/173/files)

The subsequent US and Canadian storefront change set has its own local and CI verification record, including regional prices, mobile screenshots and owner checks. [US and Canadian storefront verification](us-ca-release.md)

## Storefront and research

- The dispatch guide and 149 other articles now attach their breadcrumb to a WebPage and identify its associated Article. The resource index uses the published canonical manifest. The sitemap lists four reciprocal English/French pairs. The CJC-1295 DAC size query points at its base canonical and remains noindex. Account and tracking exclusions are preserved.
- The shop renders all 45 products in the initial HTML, with prices, size controls and direct product links. It loads the interactive catalog separately. A browser test deliberately interrupted that request and verified that every product link remained usable. Responsive approved artwork, full-resolution zoom, reduced motion and keyboard navigation passed visual and interactive checks.
- Supplier image reports have keyboard-operable, individually labelled sheet previews and links to the issuer’s record. Direct PDFs and sample-specific lot caveats are retained across 87 supplier records. The scientific library includes a browser-local peptide molecular weight calculator, two expanded primary-source articles and contextual glossary links. [Calculator](https://getpurelabs.com/research-tools/peptide-molecular-weight) · [Certificate interpretation](https://getpurelabs.com/research-documentation/reference-material-certificate-values) · [Manufacturing records](https://getpurelabs.com/research-documentation/how-manufacturing-origin-appears-in-peptide-records)
- Seven Canadian and US demand estimates have a primary destination each. Five competitors informed the comparison of research resources and navigation. The regional content describes the Waterloo dispatch origin, displayed currency and address-specific carrier options. [Search architecture](search-architecture.md) · [Competitor evidence](competitors.md) · [Organic authority plan](organic-authority.md)

## Technical results

The two full HTTP crawls used the public custom domain. The earlier 100-page Semrush Site Health score has a different scope and scoring method.

| Measurement | Before | Production |
| --- | ---: | ---: |
| Sitemap canonicals returning HTTP 200 with self-canonicals | 289/289 | 290/290 |
| Distinct first-party HTTP URLs inspected | 879 | 1,129 |
| Broken internal pages or assets / orphan canonicals | 0 / 0 | 0 / 0 |
| Article graphs carrying the invalid breadcrumb property | 150 | 0 |
| Duplicate H1 groups / canonical pages with a title or H1 change after hydration | 1 / 3 | 0 / 0 |
| Direct internal link destinations requiring a redirect | 3 | 0 |
| Published language-alternate entries in the sitemap | 0 | 8 |
| Raw supplier image links / embedded sheet occurrences | 48 / 0 | 0 / 48 |
| Decoded shop HTML | 119,966 bytes | 114,184 bytes |
| Normalized main text as a share of shop HTML | 6.69% | 7.47% |
| Median first-party CSS/JS requests per canonical | 13 | 7 |
| Median observed first-party CSS/JS transfer per canonical | 79,705 bytes | 68,986 bytes |
| Shop first-party CSS/JS requests / transfer | 20 / 135,455 bytes | 15 / 119,809 bytes |

The public HTML references 60 distinct first-party CSS/JS files across 2,630 canonical page-to-asset references. All 2,630 references have content fingerprints, compared with 2,687 of 4,429 before release. The transfer figures sum distinct first-party CSS/JS response bodies per page from the public HTTP crawl. It requested gzip. One file in each release was served without compression. The production measurement includes the configured analytics and attribution scripts and the separately cacheable catalog data. On the live CDN, identity, gzip and Brotli all returned matching decoded digests for the tested CSS and JavaScript. All six responses had immutable caching and `Vary: Accept-Encoding`. [Crawl method and detailed evidence](crawl.md) · [Machine-readable results](release-metrics.json)

## Verification

The npm build, redesign verifier and all 2,775 tests passed with zero skips. The release also passed its account, navigation and program DOM suites and all nine GitHub checks, including PostgreSQL and Linux/macOS browser jobs. The verifier checked 313 routes, 933 local assets, 42,784 internal link occurrences, 84 product variants, 87 supplier reports and all 160 RSS items. The final application changes preserve the pre-release checkout, payment, database and order-management code.

On the live domain, 27 storefront and public API checks passed. Fourteen Canadian and US retail/volume carrier estimates matched the pre-release values. The retired product received the expected rejection. Guest checkout was exercised through estimation. Payment and order placement were covered by isolated tests.

All 96 live storefront browser scenarios passed across 320, 375, 390, 430, 768 and 1440 pixels in Chromium and WebKit. They covered strength selection, cart quantities, 10- and 50-unit quantity discounts, the guest checkout estimate, unsigned accounts, keyboard navigation and motion.

The public mobile Chromium crawl passed on all 290 canonical pages. Across 5,140 observed responses, it found no missing first-party resources, JavaScript errors, horizontal overflow or changes in page identity after hydration. DNT and Global Privacy Control were enabled. The iPhone WebKit sample passed on all nine routes. Both browser engines were also tested with an interrupted catalog data request before release, and the live failure probe retained all 45 product links. Of 358 external references and assets, the live verifier reached 329. Another 29 restricted, throttled or unanswered destinations remain unverified. None returned a confirmed 404 or 410.

## Mobile and desktop measurements

The table compares the same public origin before and after deployment. Each cell summarizes three cold browser contexts. LCP, layout shift and the duration of a menu or search interaction use the nearest-rank 75th percentile. With three observations, this is the slowest sample. Transfer uses the median. The Android profile used 4/1.5 Mbps, 100 ms latency and 3× CPU throttling. The desktop profile used 20/10 Mbps and 25 ms latency. The iPhone WebKit profile ran unthrottled. These are browser emulations. WebKit did not expose layout-shift entries. One closed WebKit context was replaced with a fresh same-profile run.

| Browser profile | Page | LCP p75, seconds | Interaction p75, ms | CLS p75 | Median first-party transfer, KB |
| --- | --- | ---: | ---: | ---: | ---: |
| Android Chromium | `/` | 1.54 → 1.55 | 184 → 200 | 0.000 → 0.000 | 738.1 → 537.3 |
| Android Chromium | `/product/cagrilintide` | 1.28 → 1.18 | 120 → 136 | 0.000 → 0.000 | 549.2 → 447.2 |
| Android Chromium | `/shop` | 1.35 → 1.62 | 160 → 440 | 0.000 → 0.000 | 767.4 → 462.5 |
| Desktop Chromium | `/` | 0.55 → 0.57 | 80 → 72 | 0.001 → 0.001 | 758.8 → 511.2 |
| Desktop Chromium | `/product/cagrilintide` | 0.50 → 0.37 | 40 → 40 | 0.000 → 0.000 | 569.8 → 420.9 |
| Desktop Chromium | `/shop` | 0.50 → 0.51 | 32 → 40 | 0.000 → 0.000 | 1094.7 → 477.0 |
| iPhone WebKit | `/` | 2.32 → 1.31 | 168 → 64 | Unavailable | 520.8 → 444.9 |
| iPhone WebKit | `/product/cagrilintide` | 1.87 → 1.14 | 120 → 48 | Unavailable | 438.4 → 395.9 |
| iPhone WebKit | `/shop` | 1.85 → 1.44 | 128 → 96 | Unavailable | 441.5 → 385.2 |

The release met the LCP target of 2.5 s in every sampled profile and the CLS target of 0.1 wherever the browser exposed the metric. The initial Android shop interaction recorded 136, 136 and 440 ms against the 200 ms target. Seven additional quiet samples produced a combined ten-run median of 144 ms and p75 of 152 ms. Two of the ten exceeded 200 ms. The expanded shop LCP p75 was 1.56 s and CLS was zero. A single lab interaction provides a diagnostic proxy for INP. Field p75 requires sufficient real-user measurements. The public PageSpeed/CrUX request returned HTTP 429 during this release.

## Search accounts and next measurements

The supplied December 10 Semrush project scored 97/100 on a 100-page sample. Its US report contained 11 entries with none in the top 20 and zero estimated visits. The historical Search Console query table contained one click and 87 impressions across 48 visible queries from November 11 through December 8. Its calculated CTR was 1.15%. Current rankings, sitewide CTR, traffic and conversions require new account observations.

Supermetrics authenticated all three sources and identified PURE’s Search Console and GA4 properties. Its reporting trial expired December 7. The report requests returned no rows, and the official dashboard browser could not start. The account owner can use native exports to confirm sitemap submission, indexing, average position, organic sessions and consented engagement. The four prepared English mobile/desktop Semrush targets for Canada and the United States still need activation in project 32327256. Capture those market baselines by January 9, compare complete 28-day windows by February 8, and review top-20 progress, independently earned citations and available field performance by March 10. [Account steps and measurement targets](measurement.md) · [Seven-keyword import](position-tracking-keywords.txt)
