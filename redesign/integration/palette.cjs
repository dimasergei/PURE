'use strict';

// Normalize only CSS declaration values, not selectors, IDs, quoted strings,
// asset URLs, scientific reports, photographs or third-party brand artwork.
const fs=require('node:fs');
const path=require('node:path');
const gamma=n=>{n/=255;return n<=.04045?n/12.92:((n+.055)/1.055)**2.4;};
const lum=([r,g,b])=>.2126*gamma(r)+.7152*gamma(g)+.0722*gamma(b);
const byte=n=>Math.min(255,Math.max(0,Math.round(n)));
const hex=n=>byte(n).toString(16).padStart(2,'0');
const gray=y=>byte(255*(y<=.0031308?12.92*y:1.055*y**(1/2.4)-.055));
function hue([r,g,b]){
 const hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo;
 if(!d)return 0;
 return ((hi===r?(g-b)/d:hi===g?2+(b-r)/d:4+(r-g)/d)*60+360)%360;
}
function hsl(h,s,l){
 const a=s*Math.min(l,1-l);
 return [0,8,4].map(n=>{const k=(n+h/30)%12;return byte(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1))));});
}
function normalized(rgb){
 const [r,g,b]=rgb;
 if(r===g&&g===b)return null;
 const hi=Math.max(...rgb),lo=Math.min(...rgb),spread=hi-lo;
 const h=hue(rgb);
 if(h>=252&&h<=292&&spread>=24)return null;
 const y=lum(rgb);
 if(hi<=32)return [0,0,0];
 if(spread<26||hi<78){const g=gray(y);return [g,g,g];}
 // Preserve approximate relative luminance for text, backgrounds, borders
 // and gradients. Saturated hues all resolve to the same violet family.
 let low=0,high=1;
 for(let i=0;i<20;i++){const mid=(low+high)/2;if(lum(hsl(267,.78,mid))<y)low=mid;else high=mid;}
 return hsl(267,.78,(low+high)/2);
}
function hexColor(raw){
 let s=raw.slice(1);
 if(![3,4,6,8].includes(s.length))return raw;
 if(s.length<5)s=s.split('').map(c=>c+c).join('');
 const rgb=[0,2,4].map(i=>parseInt(s.slice(i,i+2),16));
 const converted=normalized(rgb);
 return converted?'#'+converted.map(hex).join('')+s.slice(6):raw;
}
const named={red:'#ff0000',green:'#008000',blue:'#0000ff',navy:'#000080',teal:'#008080',aqua:'#00ffff',cyan:'#00ffff',lime:'#00ff00',yellow:'#ffff00',orange:'#ffa500',gold:'#ffd700',tomato:'#ff6347',coral:'#ff7f50',salmon:'#fa8072',pink:'#ffc0cb',magenta:'#ff00ff',fuchsia:'#ff00ff',purple:'#800080',violet:'#ee82ee',indigo:'#4b0082',rebeccapurple:'#663399',brown:'#a52a2a',beige:'#f5f5dc',ivory:'#fffff0',whitesmoke:'#f5f5f5',aliceblue:'#f0f8ff',steelblue:'#4682b4',royalblue:'#4169e1',dodgerblue:'#1e90ff',lightblue:'#add8e6',darkblue:'#00008b',darkgreen:'#006400',lightgreen:'#90ee90',seagreen:'#2e8b57',crimson:'#dc143c',maroon:'#800000',orangered:'#ff4500',darkred:'#8b0000',slategray:'#708090',slategrey:'#708090'};
function functionColor(raw){
 const m=raw.match(/^(rgba?|hsla?)\(\s*(.*?)\s*\)$/i);if(!m)return raw;
 const values=m[2].replace(/,/g,' ').replace(/\//g,' / ').trim().split(/\s+/);
 const slash=values.indexOf('/');
 const parts=slash<0?values.slice(0,3):values.slice(0,slash);
 const alpha=slash<0?values[3]:values[slash+1];
 if(parts.length!==3||parts.some(x=>!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:%|deg|turn|rad|grad)?$/i.test(x)))return raw;
 let rgb;
 if(/^hsl/i.test(m[1])){
   if(!parts[1].endsWith('%')||!parts[2].endsWith('%'))return raw;
   const angle=parts[0];let h=parseFloat(angle);
   if(angle.endsWith('turn'))h*=360;else if(angle.endsWith('grad'))h*=.9;else if(angle.endsWith('rad'))h*=180/Math.PI;
   rgb=hsl((h%360+360)%360,Math.min(1,Math.max(0,parseFloat(parts[1])/100)),Math.min(1,Math.max(0,parseFloat(parts[2])/100)));
 }else{
   if(parts.some(x=>/[a-z]/i.test(x)))return raw;
   rgb=parts.map(x=>byte(parseFloat(x)*(x.endsWith('%')?2.55:1)));
 }
 const converted=normalized(rgb);if(!converted)return raw;
 return 'rgb('+converted.join(' ')+(alpha!==undefined?' / '+alpha:'')+')';
}
function recolorValue(value,allowNamed=true){
 // Keep CSS comments, strings and URLs completely intact. Match functions
 // only when their arguments are numeric; variable/calc functions are kept.
 const tokens=/\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|url\(\s*(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|(?:\\.|[^)])*)\)|\b(?:rgba?|hsla?)\([^()]*\)|#[\da-f]{3,8}(?![\da-z_-])|\b[a-z][a-z-]*\b/gi;
 return value.replace(tokens,(token,offset,whole)=>{
   if(token.startsWith('/*')||token[0]==='"'||token[0]==="'"||/^url\(/i.test(token))return token;
   if(token[0]==='#')return hexColor(token);
   if(/^(rgb|hsl)/i.test(token)&&token.includes('('))return functionColor(token);
   if(!allowNamed||!Object.hasOwn(named,token.toLowerCase()))return token;
   // Do not touch a custom-property identifier, e.g. var(--blue).
   if(offset>0&&/[\w-]/.test(whole[offset-1]))return token;
   return hexColor(named[token.toLowerCase()]);
 });
}
const paintProperty=/^(?:color|background(?:-color|-image)?|(?:border|outline)(?:-[a-z-]+)?|(?:box|text)-shadow|fill|stroke|stop-color|flood-color|lighting-color|accent-color|caret-color|text-decoration(?:-color)?|column-rule(?:-color)?|filter|backdrop-filter|scrollbar-color|(?:-webkit-)?text-fill-color|(?:-webkit-)?text-stroke(?:-color)?)$/i;
function declaration(s){
 const m=s.match(/^(\s*(?:\/\*[\s\S]*?\*\/\s*)*([\w-]+)\s*:\s*)([\s\S]*)$/);
 if(!m)return s;
 const custom=m[2].startsWith('--');
 if(!custom&&!paintProperty.test(m[2]))return s;
 return m[1]+recolorValue(m[3],!custom||/color|accent|ink|muted|paper|line|bg|surface|white|black|blue|green|purple|teal|violet|shadow|glow|border|fill|stroke|mist|success|danger|warn|focus|red|ice|pale|deep|night|gradient|cream|soft/i.test(m[2]));
}
function recolorCss(css){
 // Identify declaration boundaries outside quoted strings, parentheses and
 // brackets. A segment ending in "{" is a rule/selector, never a declaration.
 const delimiters=/\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|url\(\s*(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|(?:\\.|[^)])*)\)|[()[\]{};]/gi;
 let from=0,depth=0,out='';
 for(const match of css.matchAll(delimiters)){
   const t=match[0],i=match.index;
   if(t==='('||t==='['){depth++;continue;}
   if(t===')'||t===']'){depth=Math.max(0,depth-1);continue;}
   if(depth||!['{','}',';'].includes(t))continue;
   const part=css.slice(from,i);
   out+=(t==='{'?part:declaration(part))+t;
   from=i+1;
 }
 return out+declaration(css.slice(from));
}
function nativeStyles(out){
 const changed=[];
 for(const entry of fs.readdirSync(out,{withFileTypes:true})){
   if(!entry.isFile()||!entry.name.endsWith('.css')||/^admin[-.]/i.test(entry.name))continue;
   const file=path.join(out,entry.name),source=fs.readFileSync(file,'utf8'),result=recolorCss(source);
   if(result!==source){fs.writeFileSync(file,result);changed.push(entry.name);}
 }
 return changed;
}
const preserve='[data-preserve-original-color],.payment-brand,.payment-brands,.payment-logos,[data-payment-brand]';
function applyPalette(document){
 document.documentElement.dataset.purePalette='monochrome-violet';
 for(const node of document.querySelectorAll('style')){
   node.textContent=recolorCss(node.textContent);
 }
 for(const node of document.querySelectorAll('[style]')){
   if(!node.closest(preserve))node.setAttribute('style',recolorCss(node.getAttribute('style')));
 }
 for(const node of document.querySelectorAll('svg[fill],svg[stroke],svg [fill],svg [stroke],svg [stop-color],svg [flood-color],svg [lighting-color]')){
   if(node.closest(preserve))continue;
   for(const a of ['fill','stroke','stop-color','flood-color','lighting-color'])if(node.hasAttribute(a))node.setAttribute(a,recolorValue(node.getAttribute(a)));
 }
}
module.exports={recolorCss,recolorValue,applyPalette,nativeStyles};
