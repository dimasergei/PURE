'use strict';
const {esc} = require('./shell.cjs');
const pairs = {
  'tirzepatide-vs-retatrutide': [
    ['tirzepatide','GIP and GLP-1','When the experiment compares signalling through two receptors.'],
    ['retatrutide','GIP, GLP-1 and glucagon','When the design also measures the glucagon receptor.']
  ],
  'bpc-157-vs-tb-500': [
    ['bpc-157','A sequence of 15 amino acids','When a tissue model specifies the BPC-157 sequence. Check the sequence against the study.'],
    ['tb-500','Thymosin beta-4 fragment','When the study specifies a fragment. Check which fragment the laboratory identified.']
  ],
  'glow-vs-klow': [
    ['glow','Three-component blend','When the study calls for a three-component mixture. Confirm all three identities and amounts in the formulation record.'],
    ['klow','Four-component blend','When the study calls for four components. Obtain the formulation record and verify the amount of each component.']
  ]
};
// 9ae1fc4 records the addition of these readings to the PURE library.
// It does not establish when their authors wrote or last reviewed them.
const packageGuides = new Set(require('../package/page-manifest.json').filter(row =>
  row.clean.startsWith('/research-documentation/') && row.clean !== '/research-documentation/unit-converter'
).map(row => row.clean));
const edition = '<time datetime="2026-12-10">December 10, 2026</time>';
const added = '<p class="guide-meta">Added to the PURE library '+edition+'</p>';
const readingAids = {
  'reading-a-coa': {
    title:'Read a certificate alongside the original',
    summary:'Find the report number, then compare the sample name, strength and lot. In the example below, 10 mg is part of the sample name. The laboratory reports a purity result and leaves measured content unstated.',
    links:[['#report-example','Follow the BPC-157 example'],['/coas?q=0292.OPT.260727-R1','Find report 0292.OPT.260727-R1'],['/downloads/research/coa-review-worksheet.html','Open the review worksheet']]
  },
  'purity-identity-and-assay': {
    title:'Which result answers your question?',
    summary:'For identity, find the evidence that names the material. For chromatographic purity, check which peaks count toward the total. For assay, look for a measured amount, units and a calibration basis.',
    links:[['#area-example','Check the peak calculation'],['#questions','Compare the three results'],['/research-tools/unit-conversion','Convert reported units']]
  },
  'report-traceability': {
    title:'Try matching a lot with more than one result',
    summary:'Search for KIZN072426. Compare the sample names and report numbers for BPC-157 and ARA 290. Both records show that lot text, so the lot alone cannot identify the sample.',
    links:[['/coas?q=KIZN072426','Look up KIZN072426'],['#shared-lot-example','Compare the two records'],['#review-status','Record unresolved links']]
  }
};
function enhanceReading(document,route,context){
  if (route.startsWith('/research-library/')) return;
  const detail=document.querySelector('[data-detail-product]');
  if(detail)document.querySelector('.shop-product-info')?.insertAdjacentHTML('afterend',
    '<nav class="labs-tools" aria-label="Research calculators"><a href="/research-tools">Research tools</a><a href="/research-tools/dilution">Dilution</a><a href="/research-tools/molar-concentration">Molar concentration</a><a href="/research-tools/peptide-molecular-weight">Molecular weight</a></nav>');
  if(!route.startsWith('/research-documentation/')) return;
  const article=document.querySelector('main h1');
  if(!article)throw Error('Missing heading '+route);
  if(!document.querySelector('main .guide-meta time') && packageGuides.has(route))article.insertAdjacentHTML('afterend',added);
  const slug=route.split('/').at(-1);
  const aid=readingAids[slug];
  if(aid && !document.querySelector('[data-reading-aid]')) {
    const target=document.querySelector('main .guide-meta') || article;
    target.insertAdjacentHTML('afterend','<section class="guide-note" data-reading-aid aria-labelledby="reading-aid-title">'+
      '<h2 id="reading-aid-title">'+esc(aid.title)+'</h2><p>'+esc(aid.summary)+'</p>'+
      '<nav class="labs-tools" aria-label="Work through the example">'+aid.links.map(([href,label])=>
        '<a href="'+esc(href)+'">'+esc(label)+'</a>').join('')+'</nav></section>');
  }
  const data=pairs[slug];
  if(!data)return;
  if(document.querySelector('main .labs-compare'))return;
  const products=data.map(([id])=>context.byId.get(id));
  const cells=render=>products.map((p,i)=>'<td>'+render(p,i)+'</td>').join('');
  function reports(product){
    const records=context.reports.filter(r=>r.product_id===product.id);
    const link='/coas?product='+product.id;
    return '<details><summary>'+esc(product.name)+' COA records ('+records.length+')</summary>'+
      (records.length?records.map(r=>'<a href="'+link+'#report-'+encodeURIComponent(r.id)+'">'+esc(r.size+' · '+r.lab_name+' · '+r.report_id)+'</a>').join(''):'<a href="/contact">Request a report</a>')+'</details>';
  }
  const markup='<section class="labs-compare" aria-label="Material comparison"><table><caption>Compare the materials</caption><thead><tr>'+
    products.map(p=>'<th scope="col">'+esc(p.name)+'</th>').join('')+'</tr></thead><tbody>'+
    '<tr>'+cells((p,i)=>'<strong>Material</strong>'+esc(data[i][1]))+'</tr>'+
    '<tr>'+cells(p=>'<strong>Listed sizes</strong>'+p.variants.map(v=>esc(v.size)).join(' · '))+'</tr>'+
    '<tr>'+cells((p,i)=>'<strong>When to choose it</strong>'+esc(data[i][2]))+'</tr>'+
    '<tr>'+cells(reports)+'</tr><tr>'+cells(p=>'<a href="/product/'+p.id+'">View '+esc(p.name)+'</a>')+
    '</tr></tbody></table><p>Reports cover submitted samples. Check the sample identifier before comparing results.</p></section>';
  const meta=document.querySelector('main .guide-meta');
  meta.insertAdjacentHTML('afterend',markup);
  const updated=meta.querySelectorAll('time')[1];
  if(updated)updated.outerHTML=edition;
  for(const script of document.querySelectorAll('script[type="application/ld+json"]')){
    const graph=JSON.parse(script.textContent);
    for(const node of graph['@graph']||[graph]) if([node['@type']].flat().includes('Article') && node.datePublished)node.dateModified='2026-12-10';
    script.textContent=JSON.stringify(graph).replaceAll('<','\\u003c');
  }
}
module.exports={enhanceReading};
