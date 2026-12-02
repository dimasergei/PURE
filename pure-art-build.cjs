'use strict';
const fs=require('node:fs'),path=require('node:path');
const {staticHero}=require('./pure-art-home-views.cjs');
const out=path.resolve('public-build');
const css=['pure-art.css','pure-art-catalog.css','pure-art-pages.css','pure-art-query.css','pure-art-commerce.css'];
const js=['pure-art-motion.js','pure-art-pages.js'];
for(const file of [...css,...js]){if(!fs.existsSync(file))throw Error('Missing art direction source: '+file);fs.copyFileSync(file,path.join(out,file));}
let count=0;
function decorate(html,isHome=false,isCheckoutResult=false){
 if(isCheckoutResult&&!/<body[^>]*\bap-site\b/.test(html))html=html.replace(/<body([^>]*)>/,'<body$1 class="ap-site">');
 if(!/<body[^>]*\bap-site\b/.test(html))return html;
 html=html.replace(/(<body[^>]*class=")([^"]*)(")/,(_,a,b,c)=>a+b.replace(/\s*pure-art-theme/g,'')+' pure-art-theme'+c);
 html=html.replace(/<link[^>]+href="\/pure-art[^"\n]+"[^>]*>/g,'').replace(/<script[^>]+src="\/pure-art[^"\n]+"[^>]*><\/script>/g,'');
 html=html.replace('</head>',css.map(file=>`<link rel="stylesheet" href="/${file}?v=20261202-art">`).join('')+'</head>');
 html=html.replace('</body>',js.map(file=>`<script src="/${file}?v=20261202-art" defer></script>`).join('')+'</body>');
 html=html.replace(/src="\/(storefront-v2|checkout-reference|cart-reference|conversion-ui|pure-cinema-motion)\.js(?:\?[^"\n]*)?"/g,'src="/$1.js?v=20261202-art"');
 if(isHome)html=html.replace(/(<main\b[^>]*id="ap-main"[^>]*>)[\s\S]*?(<\/main>)/,(_,open,close)=>open+staticHero()+close);
 return html;
}
function walk(dir){for(const item of fs.readdirSync(dir,{withFileTypes:true})){
 const file=path.join(dir,item.name);
 if(item.isDirectory()){walk(file);continue;}
 if(!item.name.endsWith('.html')||/^(?:admin-|studio-|team-)/.test(item.name))continue;
 const source=fs.readFileSync(file,'utf8');
 const result=decorate(source,file===path.join(out,'index.html'),item.name==='checkout-result.html');
 if(result!==source){fs.writeFileSync(file,result);count++;}
}}
walk(out);
const queryShell=path.resolve('lib/public-catalog-shell.html');
if(fs.existsSync(queryShell))fs.writeFileSync(queryShell,decorate(fs.readFileSync(queryShell,'utf8')));
console.log(`Applied complete PURE art direction to ${count} public pages and the query shell.`);
