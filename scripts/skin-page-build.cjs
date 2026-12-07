'use strict';
/** Builds the human-use skincare page. Separate from the research-use storefront. */
const fs = require('node:fs');
const path = require('node:path');

const out = 'public-build';
const shellFile = path.join(out, 'shop.html');
if (!fs.existsSync(shellFile)) throw Error('Shop shell is missing; run after site-build.');
let html = fs.readFileSync(shellFile, 'utf8');

const SKIN = [
  ['skin-ghk-cu-serum', 'Copper Peptide Serum', '0.1% GHK-Cu', 54, 'Lightweight aqueous serum. Copper tripeptide in a hyaluronic base for daily use on face and neck.'],
  ['skin-ahk-cu-serum', 'Clarity Copper Serum', '0.05% AHK-Cu', 49, 'Thinner copper serum built for breakout-prone and reactive skin. Fragrance free.'],
  ['skin-snap8-serum', 'Expression Serum', 'Snap-8 peptide', 58, 'Targeted serum for expression lines on the forehead and around the eyes. Silicone-light finish.'],
  ['skin-nad-serum', 'Renewal Serum', '2% NAD+', 64, 'Overnight renewal serum. Pairs with the copper serums on alternate evenings.'],
  ['skin-barrier-cream', 'Barrier Repair Cream', '50 mL', 42, 'Ceramide and panthenol cream for post-serum sealing. No essential oils, no fragrance.'],
  ['skin-starter-kit', 'The Starter Routine', 'Serum + cream', 79, 'One copper serum, one barrier cream, and a printed routine card. The cheapest way to begin.'],
];

const card = ([id, name, size, price, blurb]) => `<article class="skin-card" data-skin="${id}">
  <div class="skin-card-top"><span class="skin-size">${size}</span><span class="skin-price">$${price}</span></div>
  <h3>${name}</h3>
  <p>${blurb}</p>
  <button type="button" class="skin-add" data-add="${id}" data-name="${name}" data-size="${size}" data-price="${price}">Add to bag</button>
</article>`;

const main = `<main id="ap-main">
<section class="skin-hero">
  <div class="skin-wrap">
    <span class="skin-eyebrow">PURE SKIN · FOR HUMAN USE</span>
    <h1>Skincare you can actually use.</h1>
    <p class="skin-lead">Six products, one routine, no prescription and no lab maths. Everything on this page is a cosmetic made for skin. The vials on the other shelf stay research-use only — the two never mix.</p>
    <div class="skin-hero-actions"><a class="skin-btn skin-btn-solid" href="#routine">See the routine</a><a class="skin-btn" href="/shop">Research peptides →</a></div>
  </div>
</section>

<section class="skin-band">
  <div class="skin-wrap skin-split">
    <div><span class="skin-tag">This page</span><h2>For human use</h2><p>Cosmetics. Patch-test, apply, done. Sold with an INCI ingredient list, a bilingual label, and a cosmetic notification filed with Health Canada.</p></div>
    <div><span class="skin-tag skin-tag-alt">The other shelf</span><h2>Research use only</h2><p>Lyophilised vials that need reconstitution and a syringe. Same brand, different rules, kept on a separate page and a separate shelf.</p></div>
  </div>
</section>

<section class="skin-wrap skin-section" id="routine">
  <h2 class="skin-h2">The routine</h2>
  <ol class="skin-steps">
    <li><strong>Morning</strong><span>Copper serum on clean skin, then the barrier cream. Sunscreen over top.</span></li>
    <li><strong>Evening</strong><span>Renewal serum three nights a week. Copper serum the other four. Cream last.</span></li>
    <li><strong>Rule</strong><span>Two pumps, face and neck. If it stings, skip a night. Four weeks before you judge it.</span></li>
  </ol>
</section>

<section class="skin-wrap skin-section" id="shelf">
  <div class="skin-head"><h2 class="skin-h2">The shelf</h2><a href="/cart" class="skin-link">View bag</a></div>
  <div class="skin-grid">${SKIN.map(card).join('')}</div>
  <p class="skin-note">Prices in USD. Free Canadian shipping over $250. Local pickup in Waterloo at checkout.</p>
</section>

<section class="skin-wrap skin-section skin-faq">
  <h2 class="skin-h2">Straight answers</h2>
  <details><summary>Is this the same peptide as the vials?</summary><p>Same actives, different format. Vials are powder you reconstitute for research. These are finished cosmetic serums, already at skin-safe percentages, made to be used.</p></details>
  <details><summary>Do I need a prescription?</summary><p>No. These are cosmetics, not drugs. Nothing here needs a pharmacy or a prescriber.</p></details>
  <details><summary>What if I react?</summary><p>Patch-test the inner arm for 24 hours first. Stop use and email us if a reaction persists — refunds within 30 days on opened product.</p></details>
  <details><summary>Can I buy in store?</summary><p>Yes, Waterloo pickup is offered at checkout. Same products, same price, no shipping.</p></details>
</section>

<section class="skin-wrap skin-section skin-cta">
  <h2 class="skin-h2">Already know what you want?</h2>
  <p>Start with the Starter Routine. It is the cheapest combination and covers both steps.</p>
  <button type="button" class="skin-btn skin-btn-solid" data-add="skin-starter-kit" data-name="The Starter Routine" data-size="Serum + cream" data-price="79">Add the Starter Routine — $79</button>
</section>

<section class="skin-wrap skin-section skin-cross">
  <h2 class="skin-h2">Looking for the lab shelf?</h2>
  <p>Peptide vials, pen kits and BAC water are research-use only and live on their own page.</p>
  <a class="skin-btn" href="/shop">Open the research catalog →</a>
</section>
</main>`;

const css = `:root{--ink:#12211d;--paper:#f6f3ec;--green:#163832;--line:#d9d3c6;}.skin-wrap{max-width:1120px;margin:0 auto;padding:0 20px}
.skin-hero{background:var(--green);color:#f6f3ec;padding:72px 0 64px}.skin-eyebrow{font-size:11px;letter-spacing:.18em;opacity:.72}
.skin-hero h1{font-size:clamp(34px,6vw,62px);line-height:1.02;margin:14px 0 0;letter-spacing:-.02em}
.skin-lead{max-width:52ch;margin:18px 0 0;font-size:16px;line-height:1.6;opacity:.88}
.skin-hero-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:26px}
.skin-btn{display:inline-block;border:1px solid currentColor;background:transparent;color:inherit;padding:12px 18px;border-radius:999px;font-size:14px;cursor:pointer;text-decoration:none}
.skin-btn-solid{background:#f6f3ec;color:var(--green);border-color:#f6f3ec;font-weight:600}
.skin-band{background:#ece7db;border-bottom:1px solid var(--line);padding:36px 0}.skin-split{display:grid;gap:24px;grid-template-columns:1fr}
@media(min-width:760px){.skin-split{grid-template-columns:1fr 1fr;gap:48px}}
.skin-tag{font-size:10px;letter-spacing:.16em;text-transform:uppercase;color:#4a6b5f}.skin-tag-alt{color:#8a5a3b}
.skin-band h2{font-size:18px;margin:6px 0 6px}.skin-band p{margin:0;font-size:14px;line-height:1.6;color:#3d4a45}
.skin-section{padding:52px 0;border-bottom:1px solid var(--line)}.skin-h2{font-size:clamp(22px,3.4vw,32px);margin:0 0 18px;letter-spacing:-.01em}
.skin-steps{list-style:none;padding:0;margin:0;display:grid;gap:14px;max-width:640px}.skin-steps li{display:grid;gap:4px;padding-left:14px;border-left:2px solid var(--green)}
.skin-steps strong{font-size:12px;letter-spacing:.12em;text-transform:uppercase}.skin-steps span{font-size:15px;line-height:1.55;color:#3d4a45}
.skin-head{display:flex;justify-content:space-between;align-items:baseline;gap:12px}.skin-link{font-size:13px}
.skin-grid{display:grid;gap:14px;grid-template-columns:1fr}
@media(min-width:620px){.skin-grid{grid-template-columns:1fr 1fr}}
@media(min-width:980px){.skin-grid{grid-template-columns:repeat(3,1fr)}}
.skin-card{border:1px solid var(--line);border-radius:14px;padding:16px;background:#fff;display:flex;flex-direction:column}
.skin-card-top{display:flex;justify-content:space-between;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#6b7a73}
.skin-price{color:var(--ink);font-weight:600}
.skin-card h3{font-size:17px;margin:10px 0 6px}.skin-card p{margin:0 0 14px;font-size:13px;line-height:1.55;color:#4c5a54;flex:1}
.skin-add{margin-top:auto;border:0;background:var(--green);color:#fff;padding:11px;border-radius:10px;font-size:13px;font-weight:600;cursor:pointer}
.skin-add:active{transform:translateY(1px)}.skin-note{font-size:12px;color:#6b7a73;margin-top:16px}
.skin-faq details{border-top:1px solid var(--line);padding:14px 0}.skin-faq summary{font-size:15px;font-weight:600;cursor:pointer}.skin-faq p{font-size:14px;line-height:1.6;color:#3d4a45;margin:10px 0 0}
.skin-cta{padding-bottom:52px}.skin-cta p{font-size:15px;color:#3d4a45;margin:0 0 18px}
.skin-cross{padding-bottom:72px}.skin-cross p{font-size:15px;color:#3d4a45;margin:0 0 18px}`;

const js = `(() => {
  const KEY = 'pp-cart';
  const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
  const write = (lines) => { try { localStorage.setItem(KEY, JSON.stringify(lines)); } catch {} };
  function count() {
    const n = read().reduce((sum, line) => sum + (Number(line.qty) || 0), 0);
    document.querySelectorAll('.ap-cart-count').forEach((node) => { node.textContent = String(n); node.hidden = n === 0; });
  }
  function toast(message) {
    const node = document.getElementById('ap-toast');
    if (!node) return;
    node.textContent = message;
    node.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { node.hidden = true; }, 2600);
  }
  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-add]');
    if (!button) return;
    const id = button.dataset.add;
    const size = button.dataset.size;
    const lines = read();
    const existing = lines.find((line) => line.id === id && line.size === size);
    if (existing) existing.qty = Math.min(100, (Number(existing.qty) || 0) + 1);
    else lines.push({ key: id + ':' + size, id, size, name: button.dataset.name, price: Number(button.dataset.price), qty: 1 });
    write(lines);
    count();
    toast(button.dataset.name + ' added to bag');
    window.dispatchEvent(new CustomEvent('alta:cart', { detail: { count: lines.length } }));
  });
  count();
})();`;

html = html
  .replace(/<title>[\s\S]*?<\/title>/, '<title>PURE Skin | Skincare for human use</title>')
  .replace('</head>', '<link rel="stylesheet" href="/skin.css"></head>')
  .replace(/<main id="ap-main">[\s\S]*?<\/main>/, () => main)
  .replace(/\s*<details id="pure-catalog-directory"[\s\S]*?<\/details>/, '')
  .replace('</body>', '<script src="/skin.js"></script></body>');

if (!html.includes('rel="canonical"')) html = html.replace('</head>', '<link rel="canonical" href="https://getpurelabs.com/skin"></head>');
if (!html.includes('name="description"')) html = html.replace('</head>', '<meta name="description" content="PURE Skin: cosmetic copper peptide serums and barrier cream for human use. No prescription. Kept separate from the research-use vial catalog."></head>');

fs.writeFileSync(path.join(out, 'skin.html'), html);
fs.writeFileSync(path.join(out, 'skin.css'), css);
fs.writeFileSync(path.join(out, 'skin.js'), js);

// Retarget the generated product pages for the six cosmetic SKUs, so they stop saying
// "research only" and read as human-use products.
for (const [id] of SKIN) {
  const file = path.join(out, 'product', id + '.html');
  if (!fs.existsSync(file)) continue;
  let page = fs.readFileSync(file, 'utf8');
  page = page
    .replace(/For controlled laboratory research only\./g, 'Cosmetic, for human use. Patch-test 24 hours before first use.')
    .replace(/Laboratory research only\. Not for human or animal use\./g, 'Cosmetic products plus laboratory research materials.')
    .replace(/Not for human or animal use\./g, 'For human use.');
  fs.writeFileSync(file, page);
}

console.log('Built /skin human-use page.');
