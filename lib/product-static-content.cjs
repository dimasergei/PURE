'use strict';
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

function productTitle(product,brand='PURE'){
  const size=product.variants.length===1?' '+product.variants[0].size:'';
  const kind=product.category==='supplies'?'Laboratory Supply':/blend|premixed/i.test(product.blurb)?'Research Blend':/peptide/i.test(product.blurb)?'Research Peptide':'Laboratory Research';
  return product.name+size+' '+kind+' | '+brand+' Canada';
}

function productIntro(product,{currency='USD',image=null}={}){
  const code=String(currency).toUpperCase(),url='/product/'+encodeURIComponent(product.id),first=product.variants[0];
  const money=new Intl.NumberFormat('en-US',{style:'currency',currency:code,currencyDisplay:'code'});
  const rows=product.variants.map(variant=>{
    if(!variant.size||!Number.isFinite(variant.price)||variant.price<0)throw Error('Invalid catalog variant for '+product.id);
    return '<tr><th scope="row"><a href="'+url+'?size='+encodeURIComponent(variant.size)+'">'+escape(variant.size)+'</a></th><td>'+escape(money.format(variant.price))+'</td></tr>';
  }).join('');
  const picture=image?'<div class="ap-detail-image"><img src="'+escape(image)+'" width="1081" height="1455" alt="'+escape(product.name+' '+first.size+' PURE product label')+'" decoding="async" fetchpriority="high"></div>':'';
  return '<section class="ap-container ap-product-layout" data-product-static><div class="ap-detail-copy"><p>'+(product.category==='supplies'?'Laboratory supplies':'Laboratory research')+'</p><h1>'+escape(product.name)+'</h1><p>'+escape(product.blurb)+'</p><h2>Sizes and prices</h2><table><caption>Catalog prices per unit in '+escape(code)+'</caption><thead><tr><th scope="col">Size</th><th scope="col">Price ('+escape(code)+')</th></tr></thead><tbody>'+rows+'</tbody></table><p>For laboratory research only. Not for human or animal use.</p><p>Review <a href="/coas?product='+encodeURIComponent(product.id)+'">product documentation</a> and request the report for your fulfilled lot. Listed prices exclude shipping and applicable taxes; final totals are shown at checkout.</p><p><a href="/shop">Browse the research catalog</a> · <a href="/local">Waterloo pickup and delivery</a></p><noscript><p>Enable JavaScript to select a quantity and order, or <a href="/contact">contact PURE</a> for assistance.</p></noscript></div>'+picture+'</section>';
}

module.exports={productTitle,productIntro};
