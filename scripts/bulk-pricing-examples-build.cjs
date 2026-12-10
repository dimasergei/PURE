'use strict';
const fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom');
const catalog=require('../lib/catalog.json');
const pricing=require('../display-pricing.js');
const {quote}=require('../bulk-price-examples.js');
const escape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const examples=[['bpc-157','10mg'],['tirzepatide','10mg'],['ghk-cu','50mg']];
function bulkExamples(currency='USD'){
  const convert=currency==='CAD'?pricing.cadCents:value=>value;
  const format=value=>currency==='CAD'?pricing.formatCadCents(value):pricing.formatUsdCents(value,{currency:'USD'});
  const rows=examples.map(([id,size])=>{
    const product=catalog.find(p=>p.id===id),variant=product?.variants.find(v=>v.size===size);
    if(!variant)throw Error('Missing bulk example '+id+':'+size);
    const retail=Math.round(variant.price*100),bulk=Math.round((variant.bulk_price??variant.price)*100);
    const cells=[1,10,50].map(qty=>{
      const {totalCents}=quote(qty===1?retail:bulk,qty,convert);
      return '<td data-example-qty="'+qty+'"><strong data-example-total>'+format(totalCents)+'</strong>'+(qty===1?'':'<small data-example-unit>'+format(totalCents/qty)+'/vial</small>')+'</td>';
    }).join('');
    return '<tr data-bulk-example="'+escape(id+':'+size)+'" data-retail-usd-cents="'+retail+'" data-bulk-usd-cents="'+bulk+'"><th scope="row"><a href="/volume-pricing?product='+encodeURIComponent(id)+'&amp;size='+encodeURIComponent(size)+'">'+escape(product.name+' '+size)+'</a></th>'+cells+'</tr>';
  }).join('');
  return '<section id="pure-bulk-price-examples" aria-labelledby="pure-bulk-examples-title"><h2 id="pure-bulk-examples-title">Compare actual order totals</h2><p>Examples for one strength of a compound. The regular column is one vial; the bulk columns are the full merchandise total for 10 or 50 vials.</p><div class="pure-bulk-example-scroll"><table><caption>Current regular and bulk merchandise prices (<span data-bulk-example-currency>'+currency+'</span>)</caption><thead><tr><th scope="col">Compound and strength</th><th scope="col">1 vial, regular</th><th scope="col">10 vials, bulk</th><th scope="col">50 vials, bulk</th></tr></thead><tbody>'+rows+'</tbody></table></div><p>Prices exclude shipping and applicable taxes. Per-vial averages are rounded; the full line total uses checkout rounding. Bulk percentages apply to the bulk list, which can differ from regular retail prices. Select the exact items in the builder for your final quote.</p></section>';
}
function buildBulkExamples(out,site){
  const file=path.join(out,'bulk-orders.html'),dom=new JSDOM(fs.readFileSync(file,'utf8')),doc=dom.window.document;
  const reference=doc.querySelector('[data-workspace-reference]');
  if(!reference)throw Error('Missing preserved bulk terms for price examples');
  doc.querySelector('#pure-bulk-price-examples')?.remove();reference.insertAdjacentHTML('beforeend',bulkExamples(site.currency.defaultDisplay));
  if(!doc.querySelector('style[data-bulk-examples]')){
    const style=doc.createElement('style');style.dataset.bulkExamples='';style.textContent='.pure-bulk-example-scroll{overflow-x:auto}#pure-bulk-price-examples table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}#pure-bulk-price-examples :is(th,td){text-align:start;vertical-align:top;padding:14px 12px;border-bottom:1px solid #ddd}#pure-bulk-price-examples small{display:block;margin-top:4px;white-space:nowrap;font-size:13px;color:#555}#pure-bulk-price-examples strong{white-space:nowrap}#pure-bulk-price-examples p{max-width:85ch;line-height:1.7}';doc.head.append(style);
  }
  if(!doc.querySelector('script[src="/bulk-price-examples.js"]')){const script=doc.createElement('script');script.src='/bulk-price-examples.js';script.defer=true;doc.head.append(script);}
  fs.writeFileSync(file,dom.serialize());dom.window.close();fs.copyFileSync(path.join(__dirname,'../bulk-price-examples.js'),path.join(out,'bulk-price-examples.js'));
}
module.exports={bulkExamples,buildBulkExamples};
