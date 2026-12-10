'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');

// Retain the original native URLs for external callers and private checkout/account
// pages. Public HTML references cache-immutable copies built from the final bytes.
const prefix = '/assets/pure-static/';
const selector = 'script[src],link[rel="stylesheet"][href]';
const shellScripts = new Set(['navigation', 'motion', 'ambient-motion']);
const shellStyles = new Set(['site', 'reference-theme', 'native-theme', 'ambient-motion']);
const attribute = node => node.tagName === 'SCRIPT' ? 'src' : 'href';
const hash = content => crypto.createHash('sha256').update(content).digest('hex').slice(0, 16);
const options = {target:'esnext', charset:'utf8', legalComments:'inline', minifyWhitespace:true,
  minifySyntax:false, minifyIdentifiers:false, treeShaking:false, logLevel:'silent'};

function canOptimize(node) {
  const url = node.getAttribute(attribute(node));
  return /^\/(?!\/)[a-zA-Z0-9._/-]+\.(?:css|js)(?:\?v=[\w.-]+)?$/.test(url)
    && !node.hasAttribute('integrity')
    && (node.tagName !== 'SCRIPT' || !node.type || node.type === 'text/javascript');
}

function deliveryInputs(node, manifest) {
  const url = node.getAttribute(attribute(node));
  return manifest?.[url] || [url];
}

// Operating pages can be inputs to a repeated build: expand bundled tags at
// their original positions before selecting native scripts or replacing shell CSS.
function restoreDelivery(document, manifest) {
  for (const node of document.querySelectorAll(selector)) {
    const attr = attribute(node);
    const url = node.getAttribute(attr);
    if (!url.startsWith(prefix)) continue;
    if (!manifest?.[url]) throw new Error('Missing original asset list for ' + url);
    for (const original of manifest[url]) {
      const clone = node.cloneNode(false);
      clone.setAttribute(attr, original);
      node.before(clone);
    }
    node.remove();
  }
}

function createPublicAssetPublisher(out) {
  const cache = new Map();
  const files = new Map();
  const inputs = {};
  const directory = path.join(out, prefix);
  fs.mkdirSync(directory, {recursive:true});

  async function prepare(url) {
    const pathname = url.split('?')[0];
    if (files.has(pathname)) return files.get(pathname);
    const input = path.resolve(out, '.' + pathname);
    if (!input.startsWith(out + path.sep)) throw new Error('Asset outside public build: ' + url);
    const source = fs.readFileSync(input, 'utf8');
    const js = pathname.endsWith('.js');
    const name = path.basename(pathname).replace(/(?:\.[a-f0-9]{16})?\.(css|js)$/, '');
    let content;
    if (js) {
      // Classic scripts share global bindings (e.g. CATALOG). Do not rename,
      // wrap, tree-shake or hoist them across separate script execution points.
      content = (await esbuild.transform(source, {...options, loader:'js'})).code;
    } else {
      // A sibling URL in a stylesheet is relative to that sheet, not the HTML
      // document or the new bundle directory. Let the CSS parser identify URLs.
      const result = await esbuild.build({...options, write:false, bundle:true,
        stdin:{contents:source, loader:'css', sourcefile:pathname},
        plugins:[{name:'public-css-urls',setup(build) {
          build.onResolve({filter:/.*/}, args => {
            const ref = args.path;
            if (/^(?:#|\/|[a-z][\w+.-]*:)/i.test(ref)) return {path:ref, external:true};
            const absolute = new URL(ref, 'https://getpurelabs.com' + pathname);
            return {path:absolute.pathname + absolute.search + absolute.hash, external:true};
          });
        }}]
      });
      content = result.outputFiles[0].text;
    }
    const design = pathname.startsWith('/assets/pure-design/');
    let group = '';
    if (!js && !/@(?:import|namespace|charset)\b/i.test(content)) group = shellStyles.has(name) ? 'theme' : 'styles';
    if (js && design && shellScripts.has(name)) group = 'shell';
    const info = {name, content, group, js};
    files.set(pathname, info);
    return info;
  }

  async function publish(document) {
    let batch = [];
    let previous;
    function emit() {
      if (!batch.length) return;
      const {node, item} = batch[0];
      const sources = batch.map(entry => entry.url);
      const key = JSON.stringify(sources);
      let published = cache.get(key);
      if (!published) {
        const content = batch.map(entry => entry.item.content).join(item.js ? '\n;\n' : '\n');
        const label = batch.length === 1 ? item.name : item.group;
        const suffix = '.' + hash(content) + (item.js ? '.js' : '.css');
        published = prefix + label + suffix;
        // Equal bytes can have distinct native source contracts (e.g. version
        // queries or same-named files in two directories). Preserve both maps.
        if (inputs[published] && JSON.stringify(inputs[published]) !== key) {
          published = prefix + label + '-' + hash(key) + suffix;
        }
        fs.writeFileSync(path.join(out, published), content);
        cache.set(key, published);
        inputs[published] = sources;
      }
      node.setAttribute(attribute(node), published);
      for (const entry of batch.slice(1)) entry.node.remove();
      batch = [];
    }
    for (const node of document.querySelectorAll(selector)) {
      const attr = attribute(node);
      const url = node.getAttribute(attr);
      // Cross-origin SDKs, SRI, modules and custom loaders own their own bytes.
      if (!canOptimize(node)) {
        emit(); previous = null; continue;
      }
      const item = await prepare(url);
      const attributes = [...node.attributes].filter(a => a.name !== attr)
        .map(a => [a.name,a.value]).sort((a,b) => a[0].localeCompare(b[0]));
      const signature = JSON.stringify(attributes);
      // IDs, event handlers, async dependencies and other per-tag behavior must survive.
      const simple = attributes.every(([name]) => ['rel','defer'].includes(name));
      if (!previous || previous.node.nextElementSibling !== node || !item.group || !simple ||
          !previous.simple || previous.item.group !== item.group || previous.signature !== signature) emit();
      previous = {node, url, item, signature, simple};
      batch.push(previous);
    }
    emit();
  }
  return {publish, inputs};
}

module.exports = {createPublicAssetPublisher, canOptimize, deliveryInputs, restoreDelivery, prefix};
