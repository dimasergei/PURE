'use strict';

const vm = require('node:vm');
const views = require('./pure-art-catalog-views.cjs');
const catalog = require('./lib/catalog.json');
const manifest = require('./assets/products-pure/manifest.json');

const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const images = new Map(manifest.map(row => [row.product_id+':'+row.size,'/'+row.file]));
const image = (product, size) => images.get(product.id+':'+size) || '/assets/research-vials-pure.webp';
const options = {style:'currency',currency:'USD'};
const usd = new Intl.NumberFormat('en-US',options);
const compact = new Intl.NumberFormat('en-US',{...options,minimumFractionDigits:0});
const priceMarkup = (price, format = {}) => (format.trimWhole && Number.isInteger(price) ? compact : usd).format(price);

// These are the same locally authored render functions the storefront build embeds.
// Catalog and image data are passed as values. No HTML or product data is evaluated.
const definitions = Object.values(views).map(fn=>fn.toString()).join('\n');
const render = vm.runInNewContext(definitions+'\n;({card,shop,detail})',{
  esc, image, priceMarkup, catalog, product:id=>catalog.find(p=>p.id===id),
  cardVariant:p=>p.variants[0], cardBadge:()=>'', purchaseLabel:()=>'Add to cart',
  selections:{}, location:{search:''}, document:{}, URLSearchParams,
  shopCategories:['All','Peptides','Mist Applicators','Supplies'],
  state:{query:'',group:'All',sort:'popular'}, categoryOf:p=>p.category==='supplies'?'Supplies':'Peptides'
});
function productShell(product) {
  const variant=product.variants[0];
  const markup=render.detail(product.id);
  const rows=product.variants.map(v=>'<tr><th scope="row">'+esc(v.size)+'</th><td>'+usd.format(v.price)+'</td></tr>').join('');
  const fallback='<noscript><style>.product-options,.product-actions,.product-dock{display:none!important}</style><div class="product-no-script"><table><caption>Available sizes and USD unit prices</caption><tbody>'+rows+'</tbody></table><p>Enable JavaScript to select a size and order.</p></div></noscript>';
  // A static path can be requested with any valid size in its query. Before
  // external scripts load, resolve that exact label, image, price and report link.
  const variants=product.variants.map(v=>({size:v.size,image:image(product,v.size),amount:v.price,price:usd.format(v.price)}));
  const bootstrap=product.variants.length>1 ? '<script>('+initialProductVariant.toString()+')('+JSON.stringify(variant.size).replace(/</g,'\\u003c')+','+JSON.stringify(variants).replace(/</g,'\\u003c')+','+JSON.stringify(product.name).replace(/</g,'\\u003c')+')</script>' : '';
  return markup.replace('<div class="product-options">',fallback+'<div class="product-options">')+bootstrap;
}
function initialProductVariant(defaultSize,variants,name) {
  const size=new URLSearchParams(location.search).get('size');
  if(!size||size===defaultSize)return;
  const item=variants.find(v=>v.size===size);
  if(!item)return;
  const root=document.querySelector('#ap-main .product-spread');
  root.querySelector('.product-heading h1 span').textContent='('+size+')';
  root.querySelector('.product-unit-price').firstChild.nodeValue=item.price+' ';
  root.querySelector('[data-mobile-total]').textContent=item.price;
  root.querySelector('[data-unit-price]').dataset.unitPrice=String(item.amount);
  const timer=root.querySelector('[data-campaign-product]');
  timer.dataset.campaignProduct=timer.dataset.campaignProduct.split(':')[0]+':'+size;
  root.querySelector('.dock-options summary span').textContent=size;
  for(const img of root.querySelectorAll('.shot-full img,.shot-detail img')){
    img.src=item.image;
    img.alt=name+' '+size+(img.closest('.shot-detail')?' label close-up':' full product view');
  }
  for(const button of root.querySelectorAll('[data-action="detail-size"]'))button.setAttribute('aria-pressed',String(button.dataset.size===size));
  for(const button of root.querySelectorAll('[data-action="detail-add"],[data-action="detail-checkout"]'))button.dataset.size=size;
  for(const link of root.querySelectorAll('.product-report-link,.nl-product-saving-card-member')){
    const u=new URL(link.href);u.searchParams.set('size',size);link.href=u.pathname+u.search;
  }
  root.querySelector('.product-report-link small').textContent=size;
}
function applyCatalogFirstPaint(html,kind,filename) {
  let content;
  if(kind==='catalog'){
    const cards=catalog.slice(0,20).map(p=>render.card(p,{featured:true,quickAdd:true})).join('');
    const noScript='<noscript><style>.collection-controls,.collection-wall .merchandise-action,.collection-more{display:none!important}</style><p><a href="/shop/browse">Search all products by size and price</a></p></noscript>';
    content=render.shop().replace('<div class="collection-controls',noScript+'<div class="collection-controls')
      .replace('<div class="collection-wall" id="ap-catalog-grid"></div>','<div class="collection-wall" id="ap-catalog-grid">'+cards+'</div>')
      .replace('data-collection-results role="status"></span>','data-collection-results role="status">'+catalog.length+' products</span>');
  }else if(kind==='product'){
    const p=catalog.find(product=>product.id+'.html'===filename);
    if(!p)return html;
    content=productShell(p);
  }else return html;
  return html.replace(/(<main\b[^>]*id="ap-main"[^>]*>)[\s\S]*?(<\/main>)/,(_,open,close)=>open+content+close);
}
module.exports={applyCatalogFirstPaint};
