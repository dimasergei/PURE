'use strict'
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const assert = require('node:assert/strict')
const root = path.resolve(__dirname, '../..')
const output = path.join(root, 'public-build')
const dist = path.join(__dirname, 'dist')
const previewRoot = path.join(root, 'build/tesound-preview')
const folder = path.join(previewRoot, 'tesound')

// The preview is isolated from the public homepage, sitemap and checkout.
if (process.env.VERCEL_ENV === 'production' || process.env.PURE_TESOUND_PREVIEW === '0') {
  fs.rmSync(folder, { recursive: true, force: true })
  console.log('Omitted the design preview.')
} else if (process.env.PURE_TESOUND_PREVIEW !== 'integrated') {
  // Keep the original template isolated from catalog data and real checkout.
  const reference = path.join(__dirname, 'reference')
  const js = fs.readFileSync(path.join(reference, 'app.js'), 'utf8')
  const html = fs.readFileSync(path.join(reference, 'index.html'), 'utf8')
  const imageURLs = new Set(js.match(/https:\/\/framerusercontent\.com\/images\/\w+\.(?:jpg|png)/g))
  assert.equal(imageURLs.size, 14)
  assert.ok(html.includes('name="robots" content="noindex,nofollow"'))
  assert.ok(js.includes('TESOUND ONE') && !js.includes('pp-cart'))
  assert.ok(js.includes('brand:"PURE"') && js.includes('PURE RT3') && js.includes('Now shipping'))
  assert.ok(js.includes('line1:"Pure Peptides.",line2:"Nothing else."'))
  assert.ok(js.includes('Maya C.') && js.includes('Camille R.'))
  fs.rmSync(folder, {recursive:true, force:true})
  fs.cpSync(reference, folder, {recursive:true})
  if (process.env.PURE_TESOUND_PREVIEW === 'home' && process.env.VERCEL_ENV === 'preview') {
    for (const filename of ['index.html', '__pure_design/pages/index.html']) {
      const destination = path.join(previewRoot, filename)
      fs.mkdirSync(path.dirname(destination), {recursive: true})
      fs.copyFileSync(path.join(reference, 'index.html'), destination)
    }
  }
  console.log('Original TESOUND homepage with 14 Framer images prepared at /tesound/.')
} else {
  const { JSDOM } = require('jsdom')
  const files = require('./inputs.json')
  const stale = Object.entries(files).filter(([relative, hash]) =>
    crypto.createHash('sha256').update(fs.readFileSync(path.join(root, relative))).digest('hex') !== hash)
  if (stale.length) {
    fs.rmSync(folder, { recursive: true, force: true })
    console.warn('Preview omitted because catalog, pricing or report inputs changed.', stale.map(([file]) => file))
  } else {
    const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8')
    const { document } = new JSDOM(html).window
    assert.equal(document.querySelector('meta[name=robots]').content, 'noindex,nofollow')
    assert.equal(document.querySelector('link[rel=canonical]').href, 'https://getpurelabs.com/')
    const sections = Array.from(document.querySelectorAll('#pure > *'), x => x.classList.item(0))
    assert.deepEqual(sections, 'ts2nav ts2hero ts2stmt ts2sil ts2feat ts2det ts2life ts2cmp ts2rev ts2buy ts2faq ts2fin ts2foot ts2bag'.split(' '))
    for (const a of document.querySelectorAll('a[href^="#"]')) {
      assert.ok(document.getElementById(a.getAttribute('href').slice(1)), a.outerHTML)
    }
    for (const node of document.querySelectorAll('img[src],script[src]')) {
      const src = node.getAttribute('src')
      const file = src.startsWith('/tesound/') ? path.join(dist, path.basename(src)) : path.join(output, src)
      assert.ok(fs.existsSync(file), src)
    }
    assert.equal(document.querySelector('.drawer a').getAttribute('href'), '/cart')
    fs.cpSync(dist, folder, {recursive:true})
    console.log('Verified all 14 sections and local assets at /tesound/.')
  }
}
