'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {toolPages} = require('../lib/research-tools.cjs');
const {renderDocumentationPage, publishResourceAssets} = require('./research-guides-build.cjs');

function buildResearchTools(out, site) {
  publishResourceAssets(out);
  for (const asset of ['laboratory-calculations.js', 'research-tools.js']) {
    fs.copyFileSync(path.join(__dirname, '..', asset), path.join(out, asset));
  }
  for (const page of toolPages) {
    const file = path.join(out, page.route.slice(1) + '.html');
    fs.mkdirSync(path.dirname(file), {recursive:true});
    fs.writeFileSync(file, renderDocumentationPage(page, site));
  }
}

module.exports = {buildResearchTools};
