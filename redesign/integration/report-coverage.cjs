'use strict';

// Count exact catalog matches only. Several laboratory records can refer to
// the same product and size. A catalog match never establishes a shipment lot.
function reportCoverage(catalog, records) {
  const key = (id, size) => JSON.stringify([id, size]);
  const variants = new Set(catalog.flatMap(product =>
    product.variants.map(variant => key(product.id, variant.size))));
  const covered = new Set();
  for (const report of records) {
    const pair = key(report.product_id, report.size);
    if (variants.has(pair)) covered.add(pair);
  }
  return {variantCount: variants.size, coveredVariantCount: covered.size, reportCount: records.length};
}

module.exports = {reportCoverage};
