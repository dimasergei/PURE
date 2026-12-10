'use strict';

const {assetRoot} = require('./shell.cjs');

// Render from the same sample as the hero. The build validates its compound,
// strength, lot and PDF hash before making the sample-specific claim.
function refineHome(document) {
  const sample = document.querySelector('#hero-lab-sample');
  const process = document.querySelector('.process-band');
  const lookup = document.querySelector('.lookup-block');
  if (!sample || !process || !lookup || document.querySelector('.sample-evidence')) return;
  const lede = document.querySelector('.hero-lede');
  lede.textContent = 'Compare vial sizes, check the supplier’s test results and open the original lab report. We ship across Canada and offer pickup in Waterloo, Ontario. For laboratory research only.';
  const stepArt = [
    '<img loading="lazy" decoding="async" src="'+assetRoot+'/6a492dffe24498fc.webp" alt="">',
    '<div class="step-search"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>KIZN072426<span></span></div>',
    '<img loading="lazy" decoding="async" src="'+assetRoot+'/4654e5adb413927c.webp" alt="">',
    '<div class="step-check"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="32" cy="32" r="27"/><path d="m20 33 8 8 17-19" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Match the lot</span></div>'
  ];
  [...process.querySelectorAll('.process-steps > div')].forEach((step,i) => {
    const art = document.createElement('div');
    art.className = 'process-picture';
    art.setAttribute('aria-hidden','true');
    art.innerHTML = stepArt[i];
    step.prepend(art);
  });
  const evidence = document.createElement('section');
  evidence.className = 'home-section sample-evidence';
  evidence.innerHTML = `
    <div class="section-title"><div><p class="eyebrow">Inside a supplier report</p>
    <h2>What does the result cover?</h2></div></div>
    <div class="sample-columns">
      <article><div class="sample-summary">
        <div><p class="eyebrow">BPC-157 · 5 mg</p><strong>99.23%</strong><p>Reported purity of the submitted sample</p></div>
        <a class="button" target="_blank" rel="noopener noreferrer">Open lab report <span aria-hidden="true">↗</span><span class="commerce-sr"> (PDF)</span></a>
      </div>
      <img src="${assetRoot}/4654e5adb413927c.webp" alt="PURE notebook and laboratory glassware" loading="lazy" decoding="async"></article>
      <aside><p class="eyebrow">Lot KIZN072426</p>
      <h3>Check the sample details.</h3><p>This result applies to the BPC-157 sample listed on the report. The lot supplied with an order can differ.</p>
      <ul><li>Compare the compound name and vial size.</li><li>Match the lot number on the label.</li><li>Check the test date and method in the PDF.</li></ul>
      <a href="/contact">Ask about your lot <span aria-hidden="true">→</span></a></aside>
    </div>`;
  evidence.querySelector('a').href = sample.getAttribute('href');
  process.after(evidence);
  lookup.classList.add('full-band');
  const inside = document.createElement('div');
  inside.className = 'wide lookup-grid';
  inside.append(...lookup.childNodes);
  lookup.append(inside);
  const input = lookup.querySelector('input');
  if (input) input.placeholder = 'e.g. KIZN072426';
  const section = document.querySelector('.location-slab .wide');
  const intro = document.createElement('div');
  intro.append(...section.childNodes);
  section.append(intro);
  section.insertAdjacentHTML('beforeend', `<nav class="delivery-routes" aria-label="Delivery information">
    <a href="/local">Waterloo pickup</a>
    <a href="/locations/ontario/kitchener">Kitchener</a>
    <a href="/locations/ontario/cambridge">Cambridge</a>
    <a href="/shipping-policy">Canadian shipping</a>
    <a href="/track-order">Track an order</a>
  </nav>`);
  const more = document.querySelector('.faq-home .text-link');
  if (more) more.insertAdjacentHTML('beforebegin',`
    <details><summary>Can I combine vial sizes for volume pricing?</summary><p>Yes. Different strengths of the same compound count toward its quantity tier. See the <a href="/volume-pricing">volume pricing table</a> for details.</p></details>
    <details><summary>How do I check delivery options?</summary><p>Enter your destination at checkout to see the available services and costs. See our <a href="/shipping-policy">shipping policy</a> for details.</p></details>
    <details><summary>Where can I find my tracking updates?</summary><p>Use the <a href="/track-order">order tracker</a> or check the order in <a href="/my-account">your account</a>.</p></details>`);
}

module.exports = {refineHome};
