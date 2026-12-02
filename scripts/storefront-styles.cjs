'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

// Bundle neighboring local styles only. Inline styles, scripts, preload and media
// attributes keep their original position and behavior in the published head.
function createBundler(out) {
  const cache = new Map();
  const sheet = '<link rel="stylesheet" href="/([a-zA-Z0-9_-]+\\.css)(?:\\?[^"]*)?"\\s*/?>';
  const group = new RegExp('(?:' + sheet + '\\s*){2,}', 'g');
  return html => html.replace(/<head>[\s\S]*?<\/head>/i, head => head.replace(group, links => {
    const files = [...links.matchAll(new RegExp(sheet, 'g'))].map(match => match[1]);
    const key = files.join(',');
    if (!cache.has(key)) {
      const sources = files.map(file => {
        const source = fs.readFileSync(path.join(out, file), 'utf8');
        return source.replace(/@import\s+url\(['"]?\/([a-zA-Z0-9_-]+\.css)(?:\?[^)'"]*)?['"]?\);/g,
          (_, imported) => fs.readFileSync(path.join(out, imported), 'utf8'));
      });
      const css = sources.join('\n');
      const digest = crypto.createHash('sha256').update(css).digest('hex').slice(0,16);
      const filename = 'storefront.' + digest + '.css';
      fs.writeFileSync(path.join(out, filename), css);
      cache.set(key, filename);
    }
    return '<link rel="stylesheet" href="/' + cache.get(key) + '">\n';
  }));
}
module.exports = {createBundler};
