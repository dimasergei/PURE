# Public market and locale map

The US storefront uses the existing canonical paths. The business ships eligible orders from Waterloo, Ontario, Canada. Item and address eligibility, carrier services and the final payable amount are checked at checkout. Geographic references in research records, source quotations and addresses retain their original meaning.

| Canonical route or family | Language | Primary reader intent and equivalent |
| --- | --- | --- |
| `/`, `/shop`, `/shop/research-peptides` | en-US | Home introduces the catalog and original reports. Shop lists all materials. The research peptide collection compares compounds and vial strengths. Each has one canonical. |
| `/buying-in-the-united-states` | en-US | US eligibility, address and ZIP, USD order totals, processing, cross-border transit, receiving and returns. Links to both Canadian guides. |
| `/buying-in-canada`, `/fr/guide-achat-canada` | en-CA, fr-CA | English and French Canadian buying guidance. Both link to the US guide and to each other. |
| `/delivery/quebec`, `/delivery/quebec/montreal`, `/delivery/quebec/quebec-city` | en-CA | Each has its own French counterpart at `/fr/livraison/quebec`, `/fr/livraison/montreal` or `/fr/livraison/ville-de-quebec`. |
| Other `/delivery` and `/locations` pages, `/service-directory`, `/local` | en-CA | Canadian carrier coverage and verified shipping origin. Waterloo remains shipping-only. |
| `/product/<id>`, `/ca/product/<id>` | en-US, en-CA | One product identity. Each verified regional offer has its own crawlable price, distinct canonical and matched regional alternate. Size parameters stay outside the sitemap. |
| `/research-documentation/<slug>` | en-US or en-CA | Most guides serve both markets. The explicit Canadian list in `lib/public-markets.cjs` covers Canadian shipping, customs, WHMIS, regulation, labeling and patent evidence. A Canadian citation alone does not determine language. |
| Remaining shared resources and policies | en-US | Calculators, testing, reports, policies, support and membership terms use shared URLs. Market links provide destination-specific guidance. |

Source HTML, Open Graph, applicable page and article JSON-LD, the release manifest and the internal search index are written from the same published document. A fixed public document language survives account control translations. The research feed uses en-US at channel level and retains individual guide IDs and citations. The website graph lists its three published languages. The resource index at `/llms.txt` derives public links from the canonical release and includes report limitations, calculator methods, policies and guides for both countries.

Every equivalent references itself and every other member with absolute URLs in the HTML head and XML sitemap. A group is emitted only once every counterpart is present. Complete alternate groups use the US page for `x-default`, with the Canadian page as the fallback when there is no US member. Pages without equivalents omit alternate links. Market navigation uses ordinary links. Source content, locale and canonical are determined by path, and reading a guide requires no geolocation.

## Verification

Run `npm run build` including postbuild. Then run `node --test tests/public-market-locales.test.cjs tests/resource-discovery.test.cjs` and the complete release crawl. Check the browser title, visible heading, canonical, source and hydrated locale, Open Graph alternatives and source graph on a buying guide in each language. Compare a verified Canadian offer to the corresponding US product. Verify the linked sample issuer and vial size on a product page. Verify Canadian carrier pages retain their regional address information.

To roll back, revert the market-publication and regional-offer source commits together, then rebuild the complete site and verify published canonicals, sitemap, search, feed, payment quotes and carrier rules against the previous release.
