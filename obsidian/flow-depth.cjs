'use strict';

const fs = require('node:fs');
const path = require('node:path');

// Apply one shared material/interaction layer after the page-specific finishes.
// Account routes share account.html, including all dynamically rendered tabs.
function apply(source) {
  if (source.includes('data-pure-flow')) return source;
  if (/<body\b[^>]*\bclass="[^"]*\b(?:ob-site|ob-product-page)\b/.test(source)) return source;
  const customerPage = /class="[^"]*\b(?:ob-site|ob-shell|op-payment)\b/.test(source)
    || /id="pure-(?:checkout|account)-finish"/.test(source);
  if (!customerPage) return source;
  if (!source.includes('</head>')) throw new Error('The customer page is missing its shared appearance integration point.');
  return source.replace('</head>', '<link data-pure-flow rel="stylesheet" href="/obsidian/flow-depth.css"><script defer src="/obsidian/flow-depth.js"></script></head>');
}

module.exports = function finishFlow(outputDir) {
  const target = path.join(outputDir, 'obsidian');
  fs.mkdirSync(target, {recursive: true});
  for (const name of ['flow-depth.css', 'flow-depth.js']) fs.copyFileSync(path.join(__dirname, name), path.join(target, name));
  function update(filename) {
    const before = fs.readFileSync(filename, 'utf8');
    const after = apply(before);
    if (after !== before) fs.writeFileSync(filename, after);
  }
  function walk(directory) {
    for (const entry of fs.readdirSync(directory, {withFileTypes:true})) {
      const filename = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(filename);
      else if (entry.name.endsWith('.html') && !entry.name.startsWith('admin-')) update(filename);
    }
  }
  walk(outputDir);
  const queryTemplate = path.join(__dirname, '..', 'lib', 'public-catalog-shell.html');
  if (fs.existsSync(queryTemplate)) update(queryTemplate);
};
module.exports.apply = apply;
