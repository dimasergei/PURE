'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {collection, guides, sources, documentationPages} = require('../lib/research-guides.cjs');
const escape = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));
const dateLabel = value => new Intl.DateTimeFormat('en', {dateStyle: 'long', timeZone: 'UTC'}).format(new Date(value + 'T12:00:00Z'));

const styles = `
:root{color-scheme:light;font-family:Arial,Helvetica,sans-serif;color:#171717;background:#fff;font-synthesis:none}
*{box-sizing:border-box}body{margin:0}a{color:inherit;text-decoration-thickness:1px;text-underline-offset:4px}a:hover{text-decoration-thickness:2px}a:focus-visible{outline:3px solid #2867b2;outline-offset:5px}
.guide-shell{max-width:960px;margin:auto;padding:0 28px}.guide-header{border-bottom:1px solid #d9d9d9}.guide-header>div{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:20px;min-height:92px;padding-top:20px;padding-bottom:20px}.guide-brand{font-size:30px;font-weight:900;letter-spacing:-1.5px;text-decoration:none}.guide-header nav{display:flex;flex-wrap:wrap;gap:12px 20px;font-size:14px}.guide-skip{position:absolute;top:8px;left:8px;background:#fff;padding:12px;transform:translateY(-200%)}.guide-skip:focus{transform:none}
main{padding-top:48px!important;padding-bottom:64px!important}h1{max-width:850px;font-size:clamp(32px,5vw,54px);line-height:1.08;letter-spacing:-1.5px;margin:16px 0 22px}h2{font-size:25px;line-height:1.25;margin:44px 0 16px}h3{font-size:20px;line-height:1.3;margin:0 0 12px}p,li,dd{font-size:17px;line-height:1.75;max-width:78ch}p{margin:16px 0}li{margin:12px 0}.guide-lead{font-size:21px;line-height:1.6;color:#383838}.guide-kicker,.guide-meta{font-size:13px;line-height:1.5;color:#555}.guide-kicker{font-weight:700;letter-spacing:1.2px}.guide-breadcrumb{font-size:14px;margin-bottom:28px}.guide-breadcrumb ol{list-style:none;display:flex;gap:10px;flex-wrap:wrap;padding:0}.guide-breadcrumb li{font-size:14px;line-height:1.5;margin:0}.guide-breadcrumb li+li:before{content:'/';margin-right:10px;color:#777}
.guide-cards{display:grid;gap:0;border-top:1px solid #d9d9d9;margin:28px 0}.guide-cards section{padding:24px 0;border-bottom:1px solid #d9d9d9}.guide-cards h3{margin-top:10px}.guide-cards p{margin-bottom:0}.guide-note{background:#f4f4f2;border-left:3px solid #222;padding:24px;margin:28px 0}.guide-note p:last-child{margin-bottom:0}.guide-definitions dt{font-size:19px;font-weight:700;margin-top:24px}.guide-definitions dd{margin:10px 0 24px}
.guide-table{overflow-x:auto;margin:24px 0}table{border-collapse:collapse;width:100%;font-size:16px;line-height:1.6}caption{text-align:left;font-size:14px;color:#555;margin-bottom:12px}th,td{border:1px solid #d7d7d7;padding:14px;text-align:left;vertical-align:top}thead{background:#f4f4f2}tbody th{min-width:140px}.guide-sources{border-top:1px solid #d9d9d9;margin-top:44px}.guide-sources li{font-size:15px;overflow-wrap:anywhere}.guide-related{margin-top:44px}.guide-related li{font-size:16px}.guide-footer{border-top:1px solid #d9d9d9;padding:26px 0 38px}.guide-footer p{font-size:14px;color:#555}.guide-footer nav{display:flex;gap:24px;flex-wrap:wrap;font-size:14px}
@media(max-width:560px){.guide-shell{padding-left:20px;padding-right:20px}.guide-header>div{min-height:76px;align-items:center;gap:16px}.guide-header nav{width:100%}main{padding-top:32px!important}h1{letter-spacing:-1px}.guide-note{padding:18px}th,td{padding:10px}}
@media print{.guide-header,.guide-footer,.guide-skip,.guide-related{display:none}.guide-shell{max-width:none;padding:0}main{padding:0!important}a{overflow-wrap:anywhere}h2,h3{break-after:avoid}.guide-note,table{break-inside:avoid}}
`;

function renderDocumentationPage(page, site) {
  const article = Boolean(page.published);
  const footerNote = page.productIds
    ? 'Study references and formulation specifications describe the materials named in each source.'
    : page.reportExample
      ? 'General scientific literacy. The published report example describes its named sample only; other examples are hypothetical.'
      : 'General scientific literacy. Examples are hypothetical and do not describe tested materials.';
  const sourceList = page.sources.map(id => `<li id="source-${id}"><a href="${escape(sources[id].url)}">${escape(sources[id].title)}</a></li>`).join('');
  const breadcrumbs = article ? `<nav class="guide-breadcrumb" aria-label="Breadcrumb"><ol><li><a href="${collection.route}">Documentation</a></li><li aria-current="page">${escape(page.title)}</li></ol></nav>` : '';
  const related = article ? `<nav class="guide-related" aria-labelledby="related-guides"><h2 id="related-guides">Related reading</h2><ul>${guides.filter(guide => guide.route !== page.route).map(guide => `<li><a href="${guide.route}">${escape(guide.title)}</a></li>`).join('')}</ul></nav>` : '';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(page.title)} | ${escape(site.name)}</title><link rel="icon" href="/favicon-pure.svg"><style>${styles}</style><script defer src="/marketing-analytics.js"></script></head>
<body class="pure-documentation"><a class="guide-skip" href="#documentation-main">Skip to content</a><header class="guide-header"><div class="guide-shell"><a class="guide-brand" href="/" aria-label="PURE home">${escape(site.name)}</a><nav aria-label="PURE navigation"><a href="/">Home</a><a href="/shop">Catalogue</a><a href="/coas">Testing</a><a href="/local">Local pickup &amp; delivery</a><a href="${collection.route}">Guides</a></nav></div></header>
<main class="guide-shell" id="documentation-main">${breadcrumbs}<article aria-labelledby="guide-title"><span class="guide-kicker">${article ? 'LABORATORY READING GUIDE' : 'PURE / DOCUMENTATION'}</span><h1 id="guide-title">${escape(page.title)}</h1><p class="guide-meta">Published by ${escape(site.name)}${article ? ' · Published <time datetime="' + page.published + '">' + dateLabel(page.published) + '</time>' : ''} · Updated <time datetime="${page.modified}">${dateLabel(page.modified)}</time></p>${page.body}${sourceList ? '<section class="guide-sources" aria-labelledby="source-heading"><h2 id="source-heading">Sources and scope</h2><p>Primary references for the statements above. Their original scope and terminology apply.</p><ul>' + sourceList + '</ul></section>' : ''}</article>${related}</main>
<footer class="guide-footer"><div class="guide-shell"><nav aria-label="Documentation footer"><a href="${collection.route}">All documentation guides</a><a href="/shop">Catalogue</a><a href="/coas">Testing</a><a href="/local">Local pickup &amp; delivery</a><a href="/privacy-policy">Privacy &amp; analytics preferences</a><a href="mailto:${escape(site.support.email)}?subject=Documentation%20correction">Suggest a correction</a></nav><p>${footerNote}</p></div></footer></body></html>\n`;
}

function documentationSchema(page, site) {
  const canonical = new URL(page.route, site.origin).href;
  const common = {'@id': canonical + '#document', url: canonical, name: page.title, description: page.description, inLanguage: 'en', dateModified: page.modified};
  if (!page.published) return [{'@type': 'CollectionPage', ...common, hasPart: guides.map(guide => ({'@type': 'Article', '@id': new URL(guide.route, site.origin).href + '#document', url: new URL(guide.route, site.origin).href, headline: guide.title}))}];
  return [{
    '@type': 'Article', ...common, headline: page.title, mainEntityOfPage: canonical,
    ...(page.figure ? {image: {'@type': 'ImageObject', url: new URL(page.figure.image, site.origin).href, width: page.figure.width, height: page.figure.height}} : {}),
    datePublished: page.published, author: {'@type': 'Organization', name: site.name},
    publisher: {'@type': 'Organization', name: site.name}, citation: page.sources.map(id => sources[id].url)
  }, {
    '@type': 'BreadcrumbList', '@id': canonical + '#breadcrumbs', itemListElement: [
      {'@type': 'ListItem', position: 1, name: 'Documentation', item: new URL(collection.route, site.origin).href},
      {'@type': 'ListItem', position: 2, name: page.title, item: canonical}
    ]
  }];
}

function publishProductComparisonLinks(out) {
  const directory = path.join(out, 'product');
  if (!fs.existsSync(directory)) return;
  for (const file of fs.readdirSync(directory, {withFileTypes: true})) {
    if (!file.isFile() || !file.name.endsWith('.html')) continue;
    const productId = path.basename(file.name, '.html');
    const comparisons = guides.filter(guide => guide.productIds?.includes(productId));
    const filename = path.join(directory, file.name);
    const html = fs.readFileSync(filename, 'utf8');
    const original = html.replace(/<nav id="pure-product-comparisons"[\s\S]*?<\/nav>/, '');
    const links = comparisons.map(guide => `<p><a class="nl-document-link" href="${escape(guide.route)}">${escape(guide.title)}</a></p>`).join('');
    // The storefront replaces #ap-main on load and on size changes. Keep these links beside it.
    if (links && !original.includes('</main>')) throw new Error('Missing product main in ' + filename);
    const updated = links ? original.replace('</main>', () => `</main><nav id="pure-product-comparisons" class="ap-container" aria-label="Research comparisons">${links}</nav>`) : original;
    if (updated !== html) fs.writeFileSync(filename, updated);
  }
}

function buildResearchGuides(out, site) {
  for (const page of documentationPages) {
    if (page.figure) {
      const artwork = path.join(out, page.figure.image);
      fs.mkdirSync(path.dirname(artwork), {recursive: true});
      fs.copyFileSync(path.join(__dirname, '..', page.figure.image), artwork);
    }
    const file = path.join(out, page.route.slice(1) + '.html');
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, renderDocumentationPage(page, site));
  }
  publishProductComparisonLinks(out);
}

module.exports = {buildResearchGuides, documentationSchema, renderDocumentationPage};
