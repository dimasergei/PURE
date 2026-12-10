'use strict';

const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const catalog=require('../lib/catalog.json');
const manifest=require('../assets/products-pure/manifest.json');
const {publicPriceMarkup}=require('../lib/public-price-markup.cjs');
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const productImages=new Map(manifest.map(row=>[row.product_id+':'+row.size,'/'+row.file]));
const documentedPairBlends=new Set(['bpc-tb-500','cjc-ipamorelin','tesa-ipa','semax-selank']);
const isListedBlend=product=>product.premixed_blend===true||documentedPairBlends.has(product.id)&&/\bPremixed\b/.test(product.blurb)&&/Mass is listed per component\./.test(product.blurb);

const collectionPages=[{
 route:'/collections/peptide-blends',
 title:'Research Peptide Blends in Canada',
 description:'Compare PURE premixed research blends by listed components, total vial mass, strength and price, with product details and available testing documents.',
 productIds:catalog.filter(isListedBlend).map(product=>product.id)
}];

const styles=`
.ap-site .pure-collection-main{padding-block:40px 64px;color:#111}
.pure-collection-intro{max-width:80ch;margin-bottom:30px}.pure-collection-intro h1{font-size:clamp(32px,5vw,54px);line-height:1.08;margin:16px 0;letter-spacing:-.04em}.pure-collection-intro p{line-height:1.65}.pure-collection-breadcrumb{display:flex;flex-wrap:wrap;gap:8px 18px;font-size:14px}.pure-collection-main a{color:inherit;text-underline-offset:.18em}
.pure-blend-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px;margin:32px 0}.pure-blend-card{border:1px solid #ddd;border-radius:16px;overflow:hidden;min-width:0}.pure-blend-card-image{display:block;background:#f5f5f5;aspect-ratio:4/5;overflow:hidden}.pure-blend-card-image img{width:100%;height:100%;object-fit:cover}.pure-blend-card-copy{padding:20px}.pure-blend-card h2{font-size:25px;margin:0 0 12px}.pure-blend-card p{font-size:15px;line-height:1.6}.pure-blend-card table{border-collapse:collapse;width:100%;font-size:15px;font-variant-numeric:tabular-nums}.pure-blend-card :is(th,td){text-align:start;vertical-align:top;padding:10px 0;border-bottom:1px solid #e5e5e5}.pure-blend-card td:last-child{white-space:nowrap;text-align:end;padding-left:12px}.pure-blend-card small{display:block;color:#555;font-size:13px;font-weight:400;line-height:1.5;margin-top:4px}.pure-blend-card caption{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.pure-blend-links{display:flex;flex-wrap:wrap;gap:12px 20px;margin-top:18px;font-size:14px;font-weight:650}
.pure-blend-guide{max-width:80ch;border-top:1px solid #ddd;padding-top:24px;margin-top:36px}.pure-blend-guide h2{font-size:26px;line-height:1.25}.pure-blend-guide li{line-height:1.65;margin:10px 0}.pure-blend-guide p{line-height:1.65}.pure-blend-next{display:flex;flex-wrap:wrap;gap:14px 24px;margin-top:24px}
@media(max-width:1000px){.pure-blend-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:640px){.ap-site .pure-collection-main{padding-block:28px 44px}.pure-blend-grid{grid-template-columns:1fr}.pure-blend-card-image{aspect-ratio:4/3}.pure-blend-card-image img{object-fit:contain}.pure-blend-card-copy{padding:18px}}
`;

function massLabel(product,variant){
 // Only these catalog records explicitly define slash-separated strengths as
 // per-component mass. A blend name alone never supplies a component ratio.
 if(documentedPairBlends.has(product.id)&&/Mass is listed per component\./.test(product.blurb)){
  const parts=variant.size.split('/');
  if(parts.length===2&&parts.every(part=>/^\d+(?:\.\d+)?mg$/.test(part))){
   const total=parts.reduce((sum,part)=>sum+Number.parseFloat(part),0);
   return parts.join(' + ')+'; '+total+'mg total';
  }
 }
 return variant.size+' total; component masses are not listed';
}

function renderCard(product,index,currency){
 const first=product.variants[0];
 if(!first)throw Error('A blend collection requires a listed variant: '+product.id);
 const productURL='/product/'+encodeURIComponent(product.id);
 const image=productImages.get(product.id+':'+first.size);
 if(!image)throw Error('Missing collection product image: '+product.id);
 const rows=product.variants.map(variant=>{
  if(!Number.isFinite(variant.price)||variant.price<0)throw Error('Invalid blend price: '+product.id);
  return '<tr><th scope="row"><a href="'+productURL+'?size='+encodeURIComponent(variant.size)+'">'+escape(variant.size)+'</a><small>'+escape(massLabel(product,variant))+'</small></th><td>'+publicPriceMarkup(Math.round(variant.price*100),{currency,trimWhole:true})+'</td></tr>';
 }).join('');
 return '<article class="pure-blend-card" data-collection-product="'+escape(product.id)+'"><a class="pure-blend-card-image" href="'+productURL+'"><img src="'+escape(image)+'" alt="'+escape(product.name+' '+first.size+' PURE product label')+'" width="1081" height="1455" '+(index===0?'loading="eager" fetchpriority="high"':'loading="lazy"')+' decoding="async"></a><div class="pure-blend-card-copy"><h2><a href="'+productURL+'">'+escape(product.name)+'</a></h2><p>'+escape(product.blurb)+'</p><table><caption>'+escape(product.name)+' listed variants and prices per vial</caption><thead><tr><th scope="col">Listed strength</th><th scope="col">Price</th></tr></thead><tbody>'+rows+'</tbody></table><nav class="pure-blend-links" aria-label="'+escape(product.name)+' details"><a href="'+productURL+'">Product details</a><a href="/coas?product='+encodeURIComponent(product.id)+'">Available reports</a></nav></div></article>';
}

function collectionSchema(page,site){
 const canonical=new URL(page.route,site.origin).href;
 return [{
  '@type':'CollectionPage','@id':canonical+'#collection',url:canonical,name:page.title,description:page.description,
  inLanguage:'en-CA',isPartOf:{'@id':site.origin+'/#website'},
  mainEntity:{'@type':'ItemList',itemListOrder:'https://schema.org/ItemListUnordered',numberOfItems:page.productIds.length,
   itemListElement:page.productIds.map((id,index)=>({'@type':'ListItem',position:index+1,url:new URL('/product/'+encodeURIComponent(id),site.origin).href}))}
 }];
}

function buildCollections(out,site){
 const shell=fs.readFileSync(path.join(out,'shipping-policy.html'),'utf8');
 const currency=(site.currency?.defaultDisplay||'CAD').toUpperCase();
 for(const page of collectionPages){
  const products=page.productIds.map(id=>catalog.find(product=>product.id===id));
  if(products.length<2||products.some(product=>!product||!isListedBlend(product)))throw Error('The blend collection requires distinct catalogued premixed products.');
  const dom=new JSDOM(shell),doc=dom.window.document;
  const previous=doc.querySelector('main');
  if(!previous)throw Error('Missing static page shell for blend collection.');
  const main=doc.createElement('main');main.id='pure-collection-main';main.className='ap-container pure-collection-main';main.setAttribute('aria-labelledby','pure-collection-title');
  main.innerHTML='<header class="pure-collection-intro"><nav class="pure-collection-breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a><a href="/shop">Research catalogue</a><span aria-current="page">Peptide blends</span></nav><h1 id="pure-collection-title">'+escape(page.title)+'</h1><p>Compare premixed research blends by their listed components, strength and price per vial. This collection contains '+products.length+' blend products from the PURE catalogue.</p><p>Wolverine, CJC/Ipamorelin, Tesa/IPA and Semax/Selank list mass per component. GLOW and KLOW list total vial mass; their listings do not specify the mass of each component. Review the exact product and its documentation before comparing formulations.</p><p>'+escape(site.ruo||'Laboratory research only. Not for human or animal use.')+'</p></header><div class="pure-blend-grid">'+products.map((product,index)=>renderCard(product,index,currency)).join('')+'</div><section class="pure-blend-guide" aria-labelledby="pure-blend-compare"><h2 id="pure-blend-compare">Compare the components, not just total mass</h2><ul><li>A label of 5mg/5mg describes two component masses. In the Wolverine listing, these sum to 10mg per vial.</li><li>A 70mg or 80mg total does not state how that mass is divided. Ask for the component identities and amounts when the listing does not supply them.</li><li>Match the product name, strength and lot on the report to the material being supplied. A report for a supplier sample does not establish a match to a fulfilled lot.</li></ul><p>Read the <a href="/research-documentation/glow-vs-klow">GLOW and KLOW comparison</a> for the distinction between a blend name and a specific formulation, or review <a href="/research-documentation/reading-a-coa">how to read a certificate of analysis</a>.</p><p>Prices are per listed vial. Shipping and applicable taxes are calculated at checkout. For product availability or a particular report, <a href="/contact">contact PURE with the product and strength</a>.</p><nav class="pure-blend-next" aria-label="Ordering and documentation"><a href="/shop">Full research catalogue</a><a href="/bulk-orders">Bulk ordering terms</a><a href="/shipping-policy">Shipping information</a><a href="/coas">Testing reports</a></nav></section>';
  previous.replaceWith(main);doc.body.classList.remove('pure-policy-page');doc.body.classList.add('pure-collection-page');
  for(const link of doc.querySelectorAll('a[href="#pure-policy-main"],a[href="#ap-main"]'))link.setAttribute('href','#pure-collection-main');
  for(const tag of doc.head.querySelectorAll('meta[name="description"],meta[name="robots"],link[rel="canonical"],meta[property^="og:"],meta[name^="twitter:"],script[type="application/ld+json"]'))tag.remove();
  doc.title=page.title+' | '+site.name;
  const description=doc.createElement('meta');description.name='description';description.content=page.description;doc.head.append(description);
  const canonical=doc.createElement('link');canonical.rel='canonical';canonical.href=new URL(page.route,site.origin).href;doc.head.append(canonical);
  const style=doc.createElement('style');style.dataset.pureCollection='';style.textContent=styles;doc.head.append(style);
  const schema=doc.createElement('script');schema.type='application/ld+json';schema.textContent=JSON.stringify({'@context':'https://schema.org','@graph':collectionSchema(page,site)}).replace(/</g,'\\u003c');doc.head.append(schema);
  if(![...doc.querySelectorAll('script[src]')].some(script=>script.getAttribute('src').split('?')[0]==='/marketing-analytics.js')){
   const analytics=doc.createElement('script');analytics.src='/marketing-analytics.js';analytics.defer=true;doc.head.append(analytics);
  }
  const target=path.join(out,page.route.slice(1)+'.html');fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,dom.serialize());dom.window.close();
 }
}

module.exports={buildCollections,collectionPages,collectionSchema};
