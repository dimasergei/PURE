'use strict';
const fs=require('node:fs');
const {site}=require('./config/site.ts');
const zones=site.shipping.rates;
const pricing=require('./display-pricing.js');
const money=cents=>'<span data-usd-cents="'+cents+'">'+pricing.formatUsdCents(cents,{currency:'USD'})+'</span> <span data-display-currency="code">USD</span>';
for(const [file,note] of [
 ['shipping-policy.html',`<strong>Free shipping from ${site.shipping.freeThresholdLabel}:</strong> ${site.shipping.freeServicesLabel}, are free for eligible merchandise after discounts, before points or store credit.`],
 ['refund-policy.html','<strong>Product orders:</strong> Refund requests and payment reconciliation follow the published checkout and product-return terms. Applicable statutory rights are not limited.']
]){
 let html=fs.readFileSync(file,'utf8');
 if(file==='shipping-policy.html'){
  html=html.replace(/(<td data-shipping-rate="(US|CA)\.(economy|standard|express|next_day)">)[\s\S]*?(<\/td>)/g,
   (_,open,country,service,close)=>open+money(zones[country][service])+close);
  const giftSummary=site.shipping.giftSummary.replace(pricing.formatUsdCents(site.shipping.giftThresholdCents,{trimWhole:true}),money(site.shipping.giftThresholdCents));
  html=html.replace(/(<p data-site-fact="shipping\.giftSummary">)[\s\S]*?(<\/p>)/,(_,open,close)=>open+giftSummary+close);
 }
 html=html.replace(/<section id="manual-invoice-policy-note"[\s\S]*?<\/section>/,'');
 html=html.replace('</h1>','</h1><section id="manual-invoice-policy-note" style="margin:24px 0;padding:18px;border:1px solid #d6d6d6;border-radius:10px"><p>'+note+'</p><p><a href="/commercial-terms.html">Read the checkout terms →</a></p></section>');
 fs.writeFileSync(file,html);
}
