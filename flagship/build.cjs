'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {JSDOM}=require('jsdom');
const {header,dock,footer,dialogs,esc}=require('./shell.cjs');
const {thumbnail}=require('./thumb.cjs');
const images=new Map(require('../assets/products-pure/manifest.json').map(r=>[r.product_id+':'+r.size,'/'+r.file]));
const catalog=require('../lib/catalog.json').map(p=>({...p,variants:p.variants.map(v=>{const source=images.get(p.id+':'+v.size);return {...v,image:source||'/assets/research-vials-pure.webp',thumb:source?thumbnail(source):'/assets/research-vials-pure.webp'};})}));
const root=path.dirname(__dirname), revisions=new Map();
function asset(url){return revisions.has(url)?url+'?v='+revisions.get(url):url;}
function script(url){return '<script src="'+esc(asset(url))+'" defer></script>';}
function style(url){return '<link rel="stylesheet" href="'+esc(asset(url))+'">';}
function documentFor({document,kind,route,html,styles=[],scripts=[],bodyClass='',drawer='',consent=true}){
 const checkout=kind==='checkout';
 const offers=['home','shop','product'].includes(kind);
 const meta=[...document.head.querySelectorAll('title,meta[name],meta[property],link[rel="canonical"],link[rel="icon"],link[rel="apple-touch-icon"],script[type="application/ld+json"]')]
  .filter(e=>!['viewport','theme-color'].includes(e.getAttribute('name'))).map(e=>e.outerHTML).join('\n');
 const handoff=route==='/pay'?[...document.head.querySelectorAll('script:not([src]):not([type])')].find(n=>n.textContent.includes("location.hash.startsWith('#wallet=')"))?.outerHTML||'':'';
 const analytics=checkout?'':[...document.querySelectorAll('script[id="pure-meta-pixel"],script[id="pure-trybe"],script[src="/marketing-analytics.js"]')].map(e=>e.outerHTML).join('');
 const main=/^\s*<main\b/i.test(html)?html:'<main id="fs-main">'+html+'</main>';
 const mainId=/<main[^>]*\bid="([^"]+)"/.exec(main)?.[1];
 const nav=header(route,checkout).replace('href="#fs-main"','href="#'+esc(mainId||'fs-main')+'"');
 const safeMain=mainId?main:main.replace('<main','<main id="fs-main"');
 const unique=list=>[...new Set(list)];
 return '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#f5f5ef">'+handoff+meta+'<link rel="preload" href="/assets/fonts/archivo-latin-variable.woff" as="font" type="font/woff" crossorigin>'+unique(['/flagship/base.css',...styles,...(offers?['/flagship/offers.css']:[]),'/flagship/cart.css']).map(style).join('')+'</head><body data-fs-view="'+kind+'" class="'+esc(bodyClass)+'">'+nav+safeMain+(checkout?'':footer())+dock(route,kind)+dialogs(route,drawer,consent)+unique(['/flagship/catalog-data.js','/locale.js','/mobile-funnel.js','/flagship/core.js',...scripts,...(offers?['/flagship/offers.js']:[]),'/flagship/cart.js']).map(script).join('')+analytics+'</body></html>';
}
function writeAssets(out){
 const dest=path.join(out,'flagship');fs.mkdirSync(dest,{recursive:true});
 fs.copyFileSync(path.join(root,'node_modules/@supabase/supabase-js/dist/umd/supabase.js'),path.join(dest,'supabase.js'));
 const files=fs.readdirSync(__dirname).filter(n=>/\.(css|js)$/.test(n));
 for(const f of files)fs.copyFileSync(path.join(__dirname,f),path.join(dest,f));
 fs.writeFileSync(path.join(dest,'catalog-data.js'),'window.FlagshipCatalog='+JSON.stringify(catalog).replace(/</g,'\\u003c')+';');
 for(const f of [...files,'catalog-data.js'])revisions.set('/flagship/'+f,crypto.createHash('sha256').update(fs.readFileSync(path.join(dest,f))).digest('hex').slice(0,12));
 const media=path.join(root,'assets','flagship');if(fs.existsSync(media))fs.cpSync(media,path.join(out,'assets','flagship'),{recursive:true});
}
function homeView(){return {kind:'home',html:require('./home.cjs').renderHome({catalog}),styles:['/flagship/home.css'],scripts:['/flagship/home.js']};}
function build(out=path.join(root,'public-build'),view='all'){
 writeAssets(out);
 const normalized=file=>file==='index.html'||file==='storefront-v2.html'?'/':'/'+file.replace(/\.html$/,'');
 const drawer=view==='home'?'':require('./cart.cjs').drawer({catalog});
 const filenames=fs.readdirSync(out,{recursive:true}).filter(f=>f.endsWith('.html')&&!/(?:^|\/)(?:admin-|team-|studio-|flagship-checkout)/.test(f)&&!f.includes('chrome-extension')&&!f.startsWith('companion/'));
 let count=0;
 for(const file of filenames){
  const route=normalized(file);
  if(view==='home'&&route!=='/')continue;
  const target=path.join(out,file),dom=new JSDOM(fs.readFileSync(target,'utf8'));
  const document=dom.window.document;
  let definition;
  if(route==='/')definition=homeView();
  else if(route==='/shop')definition={kind:'shop',html:require('./shop.cjs').renderShop({catalog}),styles:['/flagship/shop.css'],scripts:['/flagship/shop.js']};
  else if(route.startsWith('/product/')){
   const product=catalog.find(p=>p.id===route.slice(9));if(!product)throw Error('No SKU for '+route);
   definition={kind:'product',html:require('./product.cjs').renderProduct({product,catalog}),styles:['/flagship/product.css'],scripts:['/quantity-pricing.js','/flagship/product.js']};
  }else if(route==='/cart')definition={kind:'cart',html:require('./cart.cjs').cartPage({catalog})};
  else{
   const extras=require('./secondary.cjs').renderSecondary({path:route,document,catalog});
   if(!extras)throw Error('Missing customer view '+route);
   definition={kind:'secondary',...extras};
  }
  fs.writeFileSync(target,documentFor({document,route,drawer,...definition,consent:route==='/'||['shop','product','cart'].includes(definition.kind)||['/bulk-orders','/subscribe-and-save','/gift-cards','/memberships'].includes(route)}));count++;
  dom.window.close();
 }
 if(view!=='home'){
  const dom=new JSDOM(fs.readFileSync(path.join(out,'account.html'),'utf8'));
  const doc=dom.window.document;doc.title='Checkout | PURE';doc.querySelector('link[rel=canonical]')?.setAttribute('href','https://getpurelabs.com/checkout');
  for(const tag of doc.querySelectorAll('meta[property="og:title"],meta[name="twitter:title"]'))tag.content=doc.title;
  for(const tag of doc.querySelectorAll('meta[property="og:url"]'))tag.content='https://getpurelabs.com/checkout';
  for(const tag of doc.querySelectorAll('meta[name="description"],meta[property="og:description"],meta[name="twitter:description"]'))tag.content='Review your PURE order and choose delivery and payment.';
  for(const tag of doc.querySelectorAll('script[type="application/ld+json"]'))tag.remove();
  const checkout=require('./checkout.cjs');
  fs.writeFileSync(path.join(out,'flagship-checkout.html'),documentFor({document:doc,route:'/checkout',kind:'checkout',html:checkout.checkoutPage({catalog}),styles:['/flagship/checkout.css'],scripts:checkout.scripts||['/direct-checkout-client.js','/flagship/checkout.js'],consent:false,drawer}));
  dom.window.close();
  const q=new JSDOM(fs.readFileSync(path.join(out,'shop.html'),'utf8'));
  fs.writeFileSync(path.join(root,'lib/public-catalog-shell.html'),documentFor({document:q.window.document,kind:'query',route:'/shop/browse',html:'<main id="pure-query-main" class="fs-query"><!-- public-catalog-results --></main>',styles:['/flagship/query.css'],scripts:['/flagship/query.js'],drawer}));
  q.window.close();
 }
 console.log('Rendered '+count+' flagship storefront pages'+(view==='all'?', guest checkout and server search.':'.'));
}
if(require.main===module)build(process.argv[2]||undefined,process.argv[3]||'all');
module.exports={build,catalog,documentFor};
