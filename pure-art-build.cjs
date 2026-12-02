'use strict';
const fs=require('node:fs'),path=require('node:path');
const {staticHero}=require('./pure-art-home-views.cjs');
const out=path.resolve('public-build');
const {decorateInterior}=require('./pure-rebuild-pages.cjs');
const {applyCatalogFirstPaint}=require('./pure-catalog-first-paint.cjs');
const bundle=require('./scripts/storefront-styles.cjs').createBundler(out);
const css=['pure-art.css','pure-art-catalog.css','pure-art-pages.css','pure-art-query.css','pure-art-commerce.css','pure-rebuild-shell.css'];
const homeCss='pure-rebuild-home.css';
const js=['pure-art-motion.js','pure-art-pages.js'];
const homeJs='pure-rebuild-home.js';
for(const file of [...css,...js,homeCss,homeJs]){if(!fs.existsSync(file))throw Error('Missing art direction source: '+file);fs.copyFileSync(file,path.join(out,file));}
let count=0;
function decorate(html,kind,filename){
 const isHome=kind==='home',isCheckoutResult=filename==='checkout-result.html';
 if(isCheckoutResult&&!/<body[^>]*\bap-site\b/.test(html))html=html.replace(/<body([^>]*)>/,'<body$1 class="ap-site">');
 if(!/<body[^>]*\bap-site\b/.test(html))return html;
 html=html.replace(/(<body[^>]*class=")([^"]*)(")/,(_,a,b,c)=>a+b.replace(/\s*pure-art-theme/g,'')+' pure-art-theme'+c);
 html=html.replace(/<link[^>]+href="\/pure-art[^"\n]+"[^>]*>/g,'').replace(/<script[^>]+src="\/pure-art[^"\n]+"[^>]*><\/script>/g,'');
 // Static policy and local shells need the same promotion bootstrap as the storefront.
 // Add only missing assets, keeping config before UI and all original attributes intact.
 if(/class="[^"]*\bap-header-compact\b/.test(html)&&/data-default-offer\b/.test(html)){
  const config=/<script\b[^>]*src="\/conversion-config\.js(?:\?[^"\n]*)?"[^>]*><\/script>/;
  const conversion=/<script\b[^>]*src="\/conversion-ui\.js(?:\?[^"\n]*)?"[^>]*><\/script>/;
  const configTag='<script src="/conversion-config.js?v=20261202-mobile1" defer></script>';
  const conversionTag='<script src="/conversion-ui.js?v=20261202-mobile1" defer></script>';
  if(!config.test(html)&&conversion.test(html))html=html.replace(conversion,match=>configTag.replace(' defer','')+match);
  if(!conversion.test(html))html=html.replace('</body>',(config.test(html)?'':configTag)+conversionTag+'</body>');
  const configMatch=html.match(config),conversionMatch=html.match(conversion);
  if(configMatch&&conversionMatch&&configMatch.index>conversionMatch.index){
   html=html.replace(config,'').replace(conversion,match=>configMatch[0]+match);
  }
 }
 const styles=css.filter(file=>{
  if(file==='pure-art-pages.css')return kind==='interior';
  if(file==='pure-art-catalog.css')return ['home','catalog','product','query'].includes(kind);
  if(file==='pure-art-query.css')return kind==='query';
  return true;
 });
 html=html.replace('</head>',styles.map(file=>`<link rel="stylesheet" href="/${file}?v=20261202-mobile1">`).join('')+'</head>');
 const scripts=js.filter(file=>file!=='pure-art-pages.js'||kind==='interior');
 html=html.replace('</body>',scripts.map(file=>`<script src="/${file}?v=20261202-mobile1" defer></script>`).join('')+'</body>');
 html=html.replace(/src="\/?(storefront-v2|storefront-navigation|checkout-reference|checkout-result|cart-reference|saved-cart-entry|reference-ui|conversion-ui|pure-cinema-motion)\.js(?:\?[^"\n]*)?"/g,'src="/$1.js?v=20261202-mobile1"');
 if (!html.includes('class="pure-search-field"')) {
  html=html.replace(/<input\b[^>]*id="ap-global-search"[^>]*>/,input=>'<form class="pure-search-field" action="/shop/browse" method="get" role="search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>'+input.replace('<input ','<input name="q" enterkeyhint="search" ')+'<button type="submit">Search</button></form><nav class="pure-search-links" aria-label="Search shortcuts"><a href="/shop">Shop all</a><a href="/coas">Testing</a><a href="/track-order">Track order</a></nav>');
 }
 html=html.replace(/(<meta[^>]*name="viewport"[^>]*content=")([^"]*)"/i,(_,a,b)=>a+b.replace(/,?\s*viewport-fit=[^,]*/,'')+',viewport-fit=cover"');
 if(isHome){
  html=html.replace('</head>','<link rel="stylesheet" href="/'+homeCss+'?v=20261202-mobile1"></head>').replace('</body>','<script src="/'+homeJs+'?v=20261202-mobile1" defer></script></body>');
 }
 if(isHome)html=html.replace(/(<main\b[^>]*id="ap-main"[^>]*>)[\s\S]*?(<\/main>)/,(_,open,close)=>open+staticHero()+close);
 return applyCatalogFirstPaint(html,kind,filename);
}
function walk(dir){for(const item of fs.readdirSync(dir,{withFileTypes:true})){
 const file=path.join(dir,item.name);
 if(item.isDirectory()){walk(file);continue;}
 if(!item.name.endsWith('.html')||/^(?:admin-|studio-|team-)/.test(item.name))continue;
 const source=fs.readFileSync(file,'utf8');
 const filename=item.name;
 const kind=filename==='index.html'||filename==='storefront-v2.html'?'home'
  :path.basename(dir)==='product'?'product'
  :filename==='shop.html'?'catalog':'interior';
 const decorated=decorate(source,kind,filename);
 const result=decorated===source?source:bundle(decorateInterior(decorated,item.name));
 if(result!==source){fs.writeFileSync(file,result);count++;}
}}
walk(out);
const queryShell=path.resolve('lib/public-catalog-shell.html');
if(fs.existsSync(queryShell))fs.writeFileSync(queryShell,bundle(decorate(fs.readFileSync(queryShell,'utf8'),'query','public-catalog-shell.html')));
console.log(`Applied complete PURE art direction to ${count} public pages and the query shell.`);
