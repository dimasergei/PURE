'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const header = require('./header.cjs');
const { hero, stage } = require('./stage.cjs');
const catalog = require('./catalog.cjs');
const programs = require('./programs.cjs');
const closing = require('./closing.cjs');
const commerce = require('./commerce.cjs');

const modules = ['page', 'stage', 'catalog', 'programs', 'selection', 'field', 'closing', 'commerce', 'depth'];
const vendors = ['gsap.min.js', 'ScrollTrigger.min.js'];
const sceneNames = ['hero', 'showcase', 'molecule', 'card'];

function addSceneMedia(document, scenes) {
  for (const name of sceneNames) {
    const slot = document.querySelector('[data-scene="' + name + '"]');
    if (!slot) throw new Error('Missing storefront scene ' + name);
    const scene = scenes[name] || {};
    if (scene.image) {
      const image = document.createElement('img');
      image.className = 'ob-scene-poster';
      image.alt = '';
      image.src = scene.image;
      image.decoding = 'async';
      if (name === 'hero') image.setAttribute('fetchpriority', 'high');
      else image.setAttribute('loading', 'lazy');
      slot.append(image);
    }
    if (scene.video) {
      const video = document.createElement('video');
      video.className = 'ob-scene-video';
      video.setAttribute('muted', '');
      video.setAttribute('playsinline', '');
      video.setAttribute('disablepictureinpicture', '');
      video.setAttribute('preload', 'none');
      video.setAttribute('aria-hidden', 'true');
      video.dataset.src = scene.video;
      if (scene.image) video.setAttribute('poster', scene.image);
      if (name !== 'showcase') {
        video.setAttribute('loop', '');
        video.setAttribute('autoplay', '');
      }
      slot.append(video);
    }
  }
}

function build(outputDir = path.resolve('public-build')) {
  const index = path.join(outputDir, 'index.html');
  const dom = new JSDOM(fs.readFileSync(index, 'utf8'));
  const doc = dom.window.document;
  const retained = [...doc.body.querySelectorAll(
    '#ap-age-dialog, #ap-cart-dialog, #ap-search-dialog, #ap-compare-dialog, #ap-toast, #ap-compare-bar'
  )];
  const currency = doc.querySelector('#currency-select')?.closest('.pure-currency-control');
  if (retained.length !== 6 || !currency) throw new Error('The production storefront shell changed. Review dialogs and currency before publishing.');
  const scripts = [...doc.body.querySelectorAll('script')].filter(script => !script.hasAttribute('data-obsidian'));
  doc.head.querySelectorAll('[data-obsidian]').forEach(node => node.remove());
  require('./preview-offer.cjs')(doc);
  doc.body.className = 'ob-site';
  doc.body.innerHTML = header() + '<main id="ob-main" data-spatial-experience="true">' + hero() + stage() + catalog() + programs() + closing() + '</main>';
  doc.querySelector('.obc-to-top').before(currency);
  doc.body.append(...retained);
  doc.body.insertAdjacentHTML('beforeend', commerce());
  doc.body.append(...scripts);
  const target = path.join(outputDir, 'obsidian');
  fs.mkdirSync(target, { recursive: true });
  const accountSdk = scripts.find(script => script.getAttribute('src')?.startsWith('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@') ||
    script.getAttribute('src') === '/obsidian/supabase.js');
  if (accountSdk) {
    const sdk = path.join(path.dirname(require.resolve('@supabase/supabase-js')), 'umd', 'supabase.js');
    fs.copyFileSync(sdk, path.join(target, 'supabase.js'));
    accountSdk.src = '/obsidian/supabase.js';
    accountSdk.defer = true;
    // Reuse the storefront's cached, lockfile-pinned SDK throughout payment.
    for (const filename of ['account.html', 'pay.html']) {
      const page = path.join(outputDir, filename);
      const html = fs.readFileSync(page, 'utf8');
      const externalSdk = /src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2(?:\.\d+){0,2}"/g;
      fs.writeFileSync(page, html.replace(externalSdk, 'src="/obsidian/supabase.js"'));
    }
  }
  fs.cpSync(path.join(__dirname, 'media'), path.join(target, 'media'), {recursive: true});
  const scenes = JSON.parse(fs.readFileSync(path.join(__dirname, 'scenes.json'), 'utf8'));
  addSceneMedia(doc, scenes);

  function copyAndLoad(file, source) {
    fs.copyFileSync(source, path.join(target, file));
    const css = file.endsWith('.css');
    const node = doc.createElement(css ? 'link' : 'script');
    node.setAttribute('data-obsidian', '');
    if (css) {
      node.rel = 'stylesheet';
      node.href = '/obsidian/' + file;
      doc.head.append(node);
    } else {
      node.defer = true;
      node.src = '/obsidian/' + file;
      doc.body.append(node);
    }
  }
  for(const style of ['materials.css','orbit.css']) copyAndLoad(style, path.join(__dirname, style));
  for (const file of vendors) copyAndLoad(file, require.resolve('gsap/dist/' + file));
  for (const name of modules) {
    for (const extension of (name === 'stage' ? ['js'] : ['css', 'js'])) {
      const file = name + '.' + extension;
      copyAndLoad(file, path.join(__dirname, file));
    }
  }
  for (const file of ['product-scene.css', 'story-scene.css']) copyAndLoad(file, path.join(__dirname, file));
  commerce.prepareCheckout(outputDir);
  require('esbuild').buildSync({
    entryPoints: {
      'depth-hero':path.join(__dirname,'depth-hero.js'),
      'depth-stage':path.join(__dirname,'depth-stage.js'),
      'spatial-experience':path.join(__dirname,'spatial-experience.js')
    },
    outdir:target,
    chunkNames:'chunks/depth-[hash]',
    bundle:true,
    splitting:true,
    minify:true,
    format:'esm',
    platform:'browser',
    target:'es2022',
    legalComments:'eof'
  });
  const experience = doc.createElement('script');
  experience.type = 'module';
  experience.src = '/obsidian/spatial-experience.js';
  experience.setAttribute('data-obsidian', '');
  doc.body.append(experience);
  fs.copyFileSync(path.resolve(path.dirname(require.resolve('three')),'..','LICENSE'),path.join(target,'three-LICENSE.txt'));
  require('./payment-surfaces.cjs')(outputDir);
  require('./checkout-finish.cjs')(outputDir);
  require('./account-finish.cjs')(outputDir);
  require('./shell.cjs')(outputDir);
  fs.writeFileSync(index, dom.serialize());
  require('./flow-depth.cjs')(outputDir);
  // The responsive review surface is available only on private preview builds.
  if (process.env.VERCEL_ENV === 'preview') {
    fs.copyFileSync(path.join(__dirname, '..', 'tests', 'fixtures', 'motion-review.html'), path.join(outputDir, '__motion-review.html'));
  }
  dom.window.close();
}

if (require.main === module) build();
module.exports = {build};
