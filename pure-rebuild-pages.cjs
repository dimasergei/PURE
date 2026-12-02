'use strict';
const {JSDOM} = require('jsdom');
const path = require('node:path');
const interior = require('./pure-art-pages.js');

function decorateInterior(html, fileName) {
  const pathname = '/' + path.basename(fileName, '.html');
  const key = interior.route(pathname);
  if (!key || !/<main(?:\s|>)/.test(html)) return html;
  // The account shell also serves the guest checkout. Its actual route is known at runtime.
  if (key === 'account') return html;
  const dom = new JSDOM(html);
  const doc = dom.window.document;
  interior.compose(doc, pathname);
  const main = doc.querySelector('main');
  const result = html
    .replace(/<body\b[^>]*>/i, tag => tag.replace(/\sdata-pure-art-page="[^"]*"/g,'').replace(/>$/, ' data-pure-art-page="' + key + '">'))
    .replace(/<main\b[^>]*>[\s\S]*?<\/main>/i, () => main.outerHTML);
  dom.window.close();
  return result;
}
module.exports = {decorateInterior};
