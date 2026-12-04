'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { JSDOM } = require('jsdom');

const origin = 'https://getpurelabs.com';
const urls = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^'"()\s]+))\s*\)/gi;
const imports = /^\s*@import\s+url\(\s*['"]([^'"]+)['"]\s*\)\s*;/gm;

function absoluteResources(css, base) {
  return css.replace(urls, (original, double, single, unquoted) => {
    const value = double ?? single ?? unquoted;
    if (/^(?:[#/]|[\w+.-]+:)/.test(value)) return original;
    const url = new URL(value, base);
    return 'url("' + url.pathname + url.search + url.hash + '")';
  });
}

// Copy the actual above-the-fold declarations, including their breakpoint rules.
function initialRules(css, selectors) {
  const dom = new JSDOM('<style>' + css + '</style>');
  function selected(rules) {
    const result = [];
    for (const rule of rules) {
      if (rule.selectorText && selectors.test(rule.selectorText)) result.push(rule.cssText);
      if (rule.media && rule.cssRules) {
        const inner = selected(rule.cssRules);
        if (inner) result.push('@media ' + rule.media.mediaText + '{' + inner + '}');
      }
    }
    return result.join('\n');
  }
  const result = selected(dom.window.document.styleSheets[0].cssRules);
  dom.window.close();
  return result;
}

module.exports = function buildSurfaceStyles(output) {
  const assets = path.join(output, 'obsidian');
  const destination = path.join(assets, 'surfaces');
  fs.mkdirSync(destination, {recursive: true});
  fs.copyFileSync(path.join(__dirname, 'tokens.css'), path.join(assets, 'tokens.css'));

  const sheets = new Map();
  function sheet(url) {
    if (url.origin !== origin) throw Error('External stylesheet in storefront cascade: ' + url.href);
    if (sheets.has(url.pathname)) return sheets.get(url.pathname);
    const source = fs.readFileSync(path.join(output, decodeURIComponent(url.pathname)), 'utf8');
    const css = absoluteResources(source, url).replace(imports, (_, href) => sheet(new URL(href, url)));
    if (/^\s*@import\s/m.test(css)) throw Error('Review the stylesheet import in ' + url.pathname);
    sheets.set(url.pathname, css);
    return css;
  }

  const tokens = sheet(new URL('/obsidian/tokens.css', origin));
  const critical = new Map();
  function firstPaint(surface) {
    if (critical.has(surface)) return critical.get(surface);
    let css = '.ap-site,.ob-site{margin:0}.ap-site [hidden],.ob-site [hidden]{display:none!important}';
    if (surface !== 'customer') {
      const page = sheet(new URL('/obsidian/page.css', origin));
      const chrome = /^(body\.ob-(site|shell)\b|:is\(\.ob-site,\.ob-shell\) \.ob-header$|\.ob-(header-inner|wordmark|nav|menu)( |,|$))/;
      css += '\n' + tokens + '\n' + initialRules(page, chrome);
      if (surface === 'home') {
        const hero = /^\.ob-hero(?:$| h1\b| a\.ob-primary$|-(?:art|inner|copy|description|foot)(?:,|$)|-art \.ob-scene-poster$)/;
        css += '\n' + initialRules(page, hero);
      }
      if (surface === 'product') {
        const product = sheet(new URL('/obsidian/store-pages.css', origin));
        css += '\n' + initialRules(product, /\.ap-product-layout\b|\.ap-detail-image\b/);
      }
    }
    critical.set(surface, css);
    return css;
  }

  const written = new Set();
  function bundle(filename, relative, outputFile = filename) {
    const source = fs.readFileSync(filename, 'utf8');
    const end = source.indexOf('</head>');
    if (end < 0 || source.slice(0, end).includes('data-surface-bundle')) return;
    // Keep metadata, scripts and body bytes intact. Work only on the head styles.
    const base = new URL(relative, origin + '/');
    const dom = new JSDOM(source.slice(0, end) + '</head>', {url: base.href, includeNodeLocations: true});
    const head = dom.window.document.head;
    const nodes = Array.from(head.querySelectorAll('link[rel~="stylesheet"],style')).filter(node => !node.closest('noscript'));
    if (!nodes.length) { dom.window.close(); return; }
    const parts = nodes.map(node => {
      const css = node.localName === 'link' ? sheet(new URL(node.href)) : absoluteResources(node.textContent, base);
      return node.media ? '@media ' + node.media + ' {\n' + css + '\n}' : css;
    });
    let surface = 'customer';
    if (relative === 'index.html') surface = 'home';
    else if (relative.startsWith('product/')) surface = 'product';
    else if (relative === 'shop/browse') surface = 'browse';
    const chrome = nodes.some(node => node.href && new URL(node.href).pathname === '/obsidian/page.css');
    if (chrome) parts.push(tokens);
    if (surface === 'browse') parts.push(fs.readFileSync(path.join(__dirname, 'browse.css'), 'utf8'));
    const css = parts.join('\n\n');
    const digest = createHash('sha256').update(css).digest('hex').slice(0, 16);
    const asset = surface + '-' + digest + '.css';
    if (!written.has(asset)) {
      fs.writeFileSync(path.join(destination, asset), css);
      written.add(asset);
    }

    const markup = '<style data-surface-critical>' + firstPaint(surface) + '</style>' +
      '<link rel="stylesheet" data-surface-bundle href="/obsidian/surfaces/' + asset + '">';
    const edits = nodes.map((node, index) => ({...dom.nodeLocation(node), replacement: index === 0 ? markup : ''}));
    if (surface !== 'customer') {
      const font = head.querySelector('link[rel="preload"][href="/assets/fonts/archivo-latin-variable.woff"]');
      if (font) edits.push({...dom.nodeLocation(font), replacement: '<link rel="preload" href="/assets/fonts/inter-variable.woff2" as="font" type="font/woff2" crossorigin>'});
    }
    dom.window.close();
    let html = source;
    for (const edit of edits.sort((a,b) => b.startOffset - a.startOffset)) {
      html = html.slice(0, edit.startOffset) + edit.replacement + html.slice(edit.endOffset);
    }
    fs.writeFileSync(outputFile, html);
  }

  // The COA archive and its shared server-side search shell retain their own delivery.
  for (const dir of ['', 'product']) {
    const directory = path.join(output, dir);
    for (const entry of fs.readdirSync(directory, {withFileTypes: true})) {
      if (!entry.isFile() || !entry.name.endsWith('.html') || /^(?:admin(?:-|\.)|studio-|__|coas\.)/.test(entry.name)) continue;
      bundle(path.join(directory, entry.name), path.posix.join(dir, entry.name));
    }
  }
  const library = path.join(__dirname, '..', 'lib');
  bundle(path.join(library, 'public-catalog-shell.html'), 'shop/browse', path.join(library, 'public-shop-shell.html'));
  // Unbundled archive/search documents also use the shared header and footer.
  const fallback = path.join(assets, 'page.css');
  const page = fs.readFileSync(fallback, 'utf8');
  if (!page.startsWith(tokens)) fs.writeFileSync(fallback, tokens + '\n' + page);
};
