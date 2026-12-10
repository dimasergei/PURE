'use strict';

const {assetRoot} = require('./shell.cjs');

// Render from the same sample as the hero. The build validates its compound,
// strength, lot and PDF hash before making the sample-specific claim.
function refineHome(document, cosmetics, makeCosmeticCard) {
  const sample = document.querySelector('#hero-lab-sample');
  const process = document.querySelector('.process-band');
  const lookup = document.querySelector('.lookup-block');
  if (!sample || !process || !lookup || document.querySelector('.sample-evidence')) return;
  const select = selector => document.querySelector(selector);
  const copy = (selector, text) => { const node = select(selector); if(node)node.textContent = text; };
  const hero = select('.hero');
  const stage = select('.hero-stage');
  const title = select('.hero h1');
  // Preserve real spaces in the heading for selection, search and speech.
  const lines = [['Research','peptides'],['Canada.','Purity'],['you','can','verify,'],['batch','by','batch.']];
  let index = 0;
  title.replaceChildren();
  for (const line of lines) {
    const run = document.createElement('span');
    run.className = 'hero-line';
    for (const token of line) {
      const word = document.createElement(token==='verify,' ? 'em' : 'span');
      word.className = 'hero-word';
      word.style.setProperty('--pure-word-delay', index++ * 55 + 'ms');
      word.textContent = token;
      if (run.childNodes.length) run.append(' ');
      run.append(word);
    }
    if(title.childNodes.length)title.append(' ');
    title.append(run);
  }
  select('.hero-links').innerHTML='Start with <a href="/product/bpc-157">BPC-157</a>, <a href="/product/tb-500">TB-500</a>, or <a href="/product/retatrutide">RTA</a>. Read <a href="/testing-process">how we test</a> or explore our <a href="/research-documentation">research peptides Canada guide</a>.';
  const film = name => '<video class="pure-film" muted playsinline loop preload="none" aria-hidden="true" tabindex="-1" poster="'+assetRoot+'/'+name+'-still.webp" data-film="'+assetRoot+'/'+name+'-loop.mp4"></video>';
  hero.prepend(stage);
  stage.insertAdjacentHTML('afterbegin', film('vial'));
  const preload = document.createElement('link');
  preload.rel = 'preload';
  preload.setAttribute('as','image');
  preload.href = assetRoot+'/vial-still.webp';
  document.head.append(preload);
  stage.querySelector('.hero-vial')?.removeAttribute('fetchpriority');
  const selector = stage.querySelector('.hero-selector');
  if(selector)selector.hidden = true;
  const end = select('.close-cta');
  end.insertAdjacentHTML('afterbegin', film('glass'));
  end.querySelector('h2').innerHTML='Know <em>exactly</em> what you’re getting.';
  copy('.close-cta .button.secondary','See lab results');
  copy('.collection-section .eyebrow','Two ways to shop');
  copy('.collection-tile:first-child h3','Research Peptides');
  copy('.pure-home-products--research .eyebrow','Research Peptides');
  const all = select('.pure-home-products--research .text-link');
  all.href='/shop/research-peptides';
  all.textContent='Shop all research peptides →';
  copy('.pure-home-areas .eyebrow','Research categories');
  copy('.pure-home-areas h2','Shop research peptides by category.');
  const grid = select('.skin-grid');
  const sectionHeader = select('.pure-home-products--skin .section-title');
  sectionHeader.innerHTML='<div><p class="eyebrow">Cosmetic Peptides</p><h2>Peptide skin, body and hair care.</h2></div><a class="text-link" href="/collections/finished-cosmetics">Shop all cosmetic peptides →</a>';
  select('.format-gallery')?.closest('.home-section')?.remove();
  const groups = [['','All'],['Face care','Face'],['Body care','Body'],['Hair care','Hair & scalp']];
  grid.id='cosmetic-grid';
  grid.replaceChildren(...cosmetics.map(item=>makeCosmeticCard(document,item)));
  grid.insertAdjacentHTML('beforebegin','<div class="home-filter" role="group" aria-label="Filter cosmetic peptides" hidden>'+groups.map(([group,label])=>'<button type="button" aria-pressed="'+(!group)+'" aria-controls="cosmetic-grid" data-care-group="'+group+'">'+label+'</button>').join('')+'</div>');
  grid.insertAdjacentHTML('afterend','<div class="pure-featured-actions"><button type="button" class="button secondary" data-care-expand aria-expanded="false" aria-controls="cosmetic-grid" hidden>Show all cosmetic peptides</button></div>');
  copy('.process-band .eyebrow','The PURE standard');
  copy('.process-band h2','Four checks before you order.');
  copy('.lookup-block .text-link','See all lab results →');
  copy('.location-slab .eyebrow','Peptides in Canada');
  select('.location-slab h2').innerHTML='Research peptides in Canada, <em>local pickup available.</em>';
  const guides = select('.guide-links')?.closest('.home-section');
  if(guides)select('.location-slab').before(guides);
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
    <div class="section-title"><div><p class="eyebrow">Supplier lab results</p>
    <h2>We show you the results.</h2></div></div>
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
  const questions = [
    ['What are peptides?', 'Peptides are short chains of amino acids. Researchers study how their structures affect their properties. Some peptides are also ingredients in finished cosmetics.'],
    ['What’s the difference between research and cosmetic peptides?', '<a href="/shop/research-peptides">Research peptides</a> are laboratory materials only. They are not for human or animal use. Our <a href="/collections/finished-cosmetics">cosmetics</a> are finished face, body and hair care products. Follow the label on each product.'],
    ['Who can order?', 'Research orders require confirmation of age and laboratory use. Review the <a href="/research-use-policy">research use policy</a> before placing an order. You can check delivery options for your address at checkout.'],
    ['What is a COA?', 'A certificate of analysis identifies a sample and records the laboratory’s results. Search the <a href="/coas">lab results</a> by compound, lot number or report number.'],
    ['How do you check purity?', 'Open the original supplier report and compare the lot number, compound and size with the label. Read the test method and result for that sample. <a href="/contact">Ask us</a> to confirm the lot for your order.'],
    ['Which payment methods do you accept?', 'Checkout shows the options for your basket and currency. Cosmetic orders support Interac e-Transfer in CAD and USDC on supported networks. See <a href="/payment-options">payment options</a> for details.']
  ];
  if (more) {
    copy('.faq-home .eyebrow','Frequently asked questions');
    document.querySelectorAll('.faq-home details').forEach(x=>x.remove());
    for(const [q,a] of questions)more.insertAdjacentHTML('beforebegin','<details><summary>'+q+'</summary><p>'+a+'</p></details>');
  }

}

module.exports = {refineHome};
