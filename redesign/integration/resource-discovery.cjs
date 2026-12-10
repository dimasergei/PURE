'use strict';

// Publish only alternatives already offered by both canonical documents.
function verifiedAlternates(records, alternatives, origin) {
  const pages = new Map(records.map(row => [origin + row.url, row]));
  for (const [route, links] of alternatives) {
    if (!pages.has(origin + route)) continue;
    const languages = new Set(links.map(link => link.language));
    if (languages.size !== links.length) throw Error('Duplicate hreflang on ' + route);
    for (const {language, href} of links) {
      const target = pages.get(href);
      if (!target || (language !== 'x-default' && language.toLowerCase() !== target.language.toLowerCase())) {
        throw Error('Invalid language alternative on ' + route + ': ' + href);
      }
      const peers = alternatives.get(target.url) || [];
      if (!links.every(link => peers.some(peer => peer.language === link.language && peer.href === link.href))) {
        throw Error('Language alternatives are not reciprocal on ' + route);
      }
    }
    if (!links.some(link => link.href === origin + route && link.language.toLowerCase() === pages.get(origin + route).language.toLowerCase())) {
      throw Error('Language alternatives must include the source page: ' + route);
    }
  }
}

function sitemap(records, alternatives, origin, xml) {
  verifiedAlternates(records, alternatives, origin);
  const entries = records.map(row => {
    const links = (alternatives.get(row.url) || []).map(({language, href}) =>
      '<xhtml:link rel="alternate" hreflang="' + xml(language) + '" href="' + xml(href) + '"/>');
    return '  <url><loc>' + xml(origin + row.url) + '</loc>' + links.join('') + '</url>';
  });
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' + entries.join('\n') + '\n</urlset>\n';
}

function publicResourceIndex(records, origin) {
  const groups = [
    ['Research documentation', ['/research-documentation', '/research-glossary', '/research-tools', ...records.map(row => row.url).filter(route => route.startsWith('/research-tools/')).sort()]],
    ['Reports and traceability', ['/coas', '/testing-process', '/research-documentation/report-traceability', '/research-documentation/batch-numbers-and-lot-labels']],
    ['Catalog and policies', ['/shop', '/collection-directory', '/research-use-policy', '/shipping-policy', '/buying-in-canada', '/fr/guide-achat-canada']],
    ['About PURE', ['/about', '/corrections-policy', '/contact']]
  ];
  const pages = new Map(records.map(row => [row.url, row]));
  const lines = ['# PURE', '', '> Public research-use catalog, laboratory documentation, reference reports, calculators and shipping policies from PURE. Supplier reports describe the submitted sample. Confirm the applicable lot with PURE.', ''];
  for (const [section, routes] of groups) {
    lines.push('## ' + section, '');
    for (const route of routes) {
      const row = pages.get(route);
      if (!row) throw Error('Public-resource index requires a published canonical: ' + route);
      const name = (row.heading || row.title).replace(/[\r\n]+/g, ' ').replace(/[\[\]\\]/g, '\\$&');
      lines.push('- [' + name + '](' + origin + route + '): ' + row.description.replace(/\s+/g, ' ').trim());
    }
    lines.push('');
  }
  lines.push('## Discovery', '', '- [XML sitemap](' + origin + '/sitemap.xml): All published indexable pages.', '- [Research guide RSS feed](' + origin + '/research-guides.xml): Research library updates.', '');
  return lines.join('\n');
}
module.exports = {sitemap, publicResourceIndex};
