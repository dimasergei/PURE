'use strict';

const {JSDOM} = require('jsdom');
const {renderCoaShell} = require('../workspace-v2.js');
const {validReport, safeUrl} = require('../supplier-coas.js');

// The initial page and interactive viewer use the same public report records.
// A supplier reference never becomes a fulfilled-lot assertion here.
function coaStaticContent(catalog, data) {
  const dom = new JSDOM(renderCoaShell(catalog));
  const doc = dom.window.document;
  const el = (tag, text, className) => {
    const node = doc.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const reports = data.reports.filter(validReport);
  const container = doc.getElementById('ap-supplier-references');
  doc.querySelector('.pure-coa-page').setAttribute('data-coa-static', '');
  container.dataset.staticCoaCount = String(reports.length);
  container.setAttribute('aria-busy', 'false');
  doc.getElementById('ap-coa-count').textContent = reports.length + ' COA reports found';
  const grid = el('div', undefined, 'ap-supplier-coa-grid');
  for (const report of reports) {
    const row = el('article', undefined, 'ap-coa-card');
    row.id = 'report-' + report.id;
    row.append(el('h2', report.product + ' · ' + report.size, 'pure-coa-row-title'));
    const body = el('div', undefined, 'pure-coa-card-body');
    const metadata = el('dl', undefined, 'pure-coa-row-meta');
    for (const [label, value] of [
      ['Laboratory', report.lab_name], ['Certificate publisher', report.publisher],
      ['Reported lot', report.lot], ['Report date', report.report_date],
      ['Report ID', report.report_id], ['Fulfilled-lot match', 'Not confirmed'],
      ...(report.verification_status === 'supplier_original_inspected_lab_confirmation_unavailable'
        ? [['Laboratory verification', 'Not independently confirmed']] : [])
    ]) {
      const field = el('div');
      field.append(el('dt', label), el('dd', value || '—'));
      metadata.append(field);
    }
    body.append(metadata);
    const actions = el('div', undefined, 'ap-actions');
    const button = el('button', 'View COA', 'ap-button ap-button-small');
    button.type = 'button';
    button.dataset.coaReportId = report.id;
    actions.append(button);
    const original = el('a', report.document_type === 'images' ? 'Open original report' : 'Open original PDF', 'ap-coa-original-link');
    original.href = safeUrl(report.document_type === 'images' && safeUrl(report.source_library_url) ? report.source_library_url : report.document_url);
    original.target = '_blank'; original.rel = 'noopener noreferrer';
    actions.append(original);
    if (safeUrl(report.verification_url)) {
      const verification = el('a', 'Certificate verification', 'ap-text-link');
      verification.href = safeUrl(report.verification_url);
      verification.target = '_blank'; verification.rel = 'noopener noreferrer';
      actions.append(verification);
    }
    body.append(actions); row.append(body); grid.append(row);
  }
  container.append(grid);
  const missing = data.coverage.filter(item => !reports.some(report => report.product_id === item.product_id && report.size === item.size));
  if (missing.length) {
    const details = el('details', undefined, 'ap-coa-missing');
    details.append(el('summary', missing.length + ' selected variants still need an exact COA report'));
    const list = el('ul');
    for (const item of missing) list.append(el('li', item.product + ' · ' + item.size));
    details.append(list); container.append(details);
  }
  container.append(el('p', 'These reports describe the submitted samples. A matching product name does not confirm the lot supplied with your order; request the exact fulfilled-lot COA when ordering. The original report sheets are unchanged.', 'ap-fine'));
  const output = doc.body.innerHTML;
  dom.window.close();
  return output;
}

module.exports = {coaStaticContent};
