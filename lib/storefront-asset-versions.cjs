'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const navigationFiles = ['storefront-navigation.css', 'storefront-navigation.js'];
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 16);

function assetVersions(output, files) {
  return new Map(files.map(name => ['/' + name, digest(fs.readFileSync(path.join(output, name)))]));
}

// Native templates use the root asset URLs. The older brand publisher may have
// stamped them already, so replace the entire earlier version when publishing.
function publishNativeNavigation(output) {
  const versions = assetVersions(output, navigationFiles);
  for (const name of fs.readdirSync(output, {recursive: true}).filter(name => name.endsWith('.html'))) {
    const file = path.join(output, name);
    const html = fs.readFileSync(file, 'utf8');
    const updated = html.replace(/\b(src|href)=(["'])(\/storefront-navigation\.(?:js|css))(?:\?[^"'#]*)?\2/g,
      (_, attribute, quote, url) => attribute + '=' + quote + url + '?v=' + versions.get(url) + quote);
    if (updated !== html) fs.writeFileSync(file, updated);
  }
}

module.exports = {navigationFiles, digest, assetVersions, publishNativeNavigation};
