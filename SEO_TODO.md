# North American organic search release

Started December 10, 2026 from main `f1a271045ffa50f0b3e6d08b0fcd32dbc0344def`. Search intent is limited to legitimate research and laboratory use in Canada and the United States. The current storefront, account, order, checkout, carrier and payment behavior form the regression baseline.

## P0 · Indexing and functionality

- [x] Reproduce the pre-release Semrush sample against the rebuilt live site. The XML sitemap contains 289 URLs, compared with 100 pages in the supplied audit.
- [ ] Crawl public HTML and assets, check redirects, links, orphans, headings, metadata, JSON-LD and page identity before and after hydration.
- [ ] Fix the dispatch article graph and apply the same correction to affected templates.
- [ ] Verify private-route indexing controls, product variant canonicals, retired routes, XML sitemaps and existing language pairs.

## P1 · Architecture and performance

- [ ] Map the seven supplied Canadian and US demand estimates to a single primary destination per intent. Validate regional currency, availability and shipping statements.
- [ ] Optimize route-specific production JavaScript and CSS, cacheable fingerprints, transfer compression, images and font loading without changing the design.
- [ ] Measure mobile and desktop rendering, document lab results separately from field percentiles, and verify motion and accessibility.
- [ ] Improve the shop's source markup and catalog context. Publish a maintained public resource index at `/llms.txt`.

## P2 · Research and authority

- [ ] Review all five competitors using independently recorded public evidence.
- [ ] Improve source-backed articles, research tools, citations, editorial responsibility and contextual links.
- [ ] Make supplier report documents, previews, formats and scope clear at the point of use.
- [ ] Publish a no-spend plan for earning scientific citations and relevant resource links.

## P3 · Measurement and release

- [ ] Record Semrush project 32327256 and the historical Google reporting baseline. Document access, privacy, conversion scope, four tracking profiles and 30-, 60- and 90-day targets.
- [ ] Complete npm build, tests, redesign and mobile/desktop browser regression checks, including shopping, checkout, account, navigation, animation and Volume Pricing.
- [ ] Verify the production build and custom domain, recrawl the released site, and record the commit, results and account-side actions.
