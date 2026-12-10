'use strict';
const {safeUrl} = require('../supplier-coas.js');
const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));

// Image originals are document sheets. A disclosure works with JavaScript off,
// while the supplier's HTML record remains the navigation and fallback link.
function imageSheets(report) {
  const pages = report.document_pages.map(safeUrl);
  if (!pages.length || pages.includes(null)) throw Error('Invalid supplier document pages for ' + report.id);
  const name = report.product + ' ' + report.size + ', report ' + report.report_id + ', lot ' + report.lot;
  return '<details class="coa-image-sheets"><summary>View original ' +
    (pages.length === 1 ? 'report sheet' : pages.length + ' report sheets') +
    '<span class="commerce-sr ap-sr"> for ' + esc(name) + '</span></summary>' +
    pages.map((url,index) => {
      const page = 'Sheet ' + (index + 1) + ' of ' + pages.length;
      return '<figure><img src="' + esc(url) + '" alt="' + esc(page + ' of the supplier certificate for ' + name) +
        '" loading="lazy" decoding="async" referrerpolicy="no-referrer"><figcaption>' +
        esc(page + ' · ' + report.report_id) + '</figcaption></figure>';
    }).join('') + '</details>';
}
module.exports = {imageSheets};
