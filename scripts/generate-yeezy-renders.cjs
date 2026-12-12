'use strict';

const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'nextzy-app', 'public', 'assets', 'yeezy-products');

function esc(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function shell(content) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
  <defs>
    <filter id="shadow" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur in="SourceAlpha" stdDeviation="22"/>
      <feOffset dy="18"/>
      <feComponentTransfer><feFuncA type="linear" slope=".23"/></feComponentTransfer>
      <feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <linearGradient id="glass" x1="0" x2="1">
      <stop offset="0" stop-color="#fff" stop-opacity=".96"/>
      <stop offset=".22" stop-color="#eef1f2" stop-opacity=".78"/>
      <stop offset=".72" stop-color="#d7dcde" stop-opacity=".88"/>
      <stop offset="1" stop-color="#fff" stop-opacity=".76"/>
    </linearGradient>
    <linearGradient id="metal" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#404040"/>
      <stop offset=".45" stop-color="#161616"/>
      <stop offset="1" stop-color="#050505"/>
    </linearGradient>
    <linearGradient id="whiteBox" x1="0" x2="1" y1="0" y2="1">
      <stop offset="0" stop-color="#fff"/>
      <stop offset=".65" stop-color="#efefec"/>
      <stop offset="1" stop-color="#d7d7d2"/>
    </linearGradient>
    <linearGradient id="blackFabric" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#252525"/>
      <stop offset=".45" stop-color="#0f0f0f"/>
      <stop offset="1" stop-color="#1b1b1b"/>
    </linearGradient>
  </defs>
  ${content}
  </svg>`;
}

function labelBlock(title, code, x=310, y=325, width=180, height=190) {
  const fontSize = title.length > 15 ? 14 : title.length > 11 ? 16 : 19;
  return `<g>
    <rect x="${x}" y="${y}" width="${width}" height="${height}" rx="10" fill="#090909"/>
    <text x="${x+16}" y="${y+34}" fill="#fff" font-family="Arial,Helvetica,sans-serif" font-size="18" font-weight="700">PURE.</text>
    <line x1="${x+16}" y1="${y+49}" x2="${x+width-16}" y2="${y+49}" stroke="#fff" stroke-opacity=".16"/>
    <text x="${x+16}" y="${y+92}" fill="#fff" font-family="ui-monospace,Menlo,monospace" font-size="${fontSize}" font-weight="700">${esc(title.toUpperCase())}</text>
    <text x="${x+16}" y="${y+height-20}" fill="#aaa" font-family="ui-monospace,Menlo,monospace" font-size="11">${esc(code)}</text>
  </g>`;
}

function vialSvg(title, code) {
  const capRidges = Array.from({length:10},(_,i)=>{
    const x=323+i*16;
    return `<line x1="${x}" y1="131" x2="${x}" y2="181" stroke="#fff" stroke-opacity=".12" stroke-width="2"/>`;
  }).join('');
  return shell(`
    <ellipse cx="400" cy="660" rx="145" ry="28" fill="#000" opacity=".12" filter="url(#shadow)"/>
    <g filter="url(#shadow)">
      <rect x="290" y="215" width="220" height="405" rx="48" fill="url(#glass)" stroke="#cfd3d5" stroke-opacity=".65"/>
      <rect x="336" y="166" width="128" height="82" rx="22" fill="url(#glass)" stroke="#cfd3d5" stroke-opacity=".55"/>
      <rect x="315" y="118" width="170" height="72" rx="15" fill="url(#metal)"/>
      ${capRidges}
      <path d="M315 132H485" stroke="#fff" stroke-opacity=".3" stroke-width="2"/>
      <rect x="307" y="237" width="20" height="300" rx="10" fill="#fff" opacity=".42"/>
      <rect x="480" y="255" width="12" height="265" rx="6" fill="#fff" opacity=".25"/>
      <ellipse cx="400" cy="552" rx="73" ry="22" fill="#f4f4f4" opacity=".82"/>
      ${labelBlock(title,code)}
    </g>`);
}

function syringeGroup() {
  const syringe = (x,y,rot)=>`<g transform="translate(${x} ${y}) rotate(${rot})" filter="url(#shadow)">
      <line x1="-240" y1="0" x2="-80" y2="0" stroke="#777d80" stroke-width="4"/>
      <line x1="-265" y1="0" x2="-240" y2="0" stroke="#444" stroke-width="2"/>
      <rect x="-82" y="-39" width="280" height="78" rx="24" fill="#eef3f4" fill-opacity=".92" stroke="#9da4a8" stroke-width="3"/>
      <rect x="168" y="-31" width="64" height="62" fill="#1a1a1a"/>
      <rect x="222" y="-50" width="24" height="100" fill="#080808"/>
      ${Array.from({length:6},(_,i)=>`<line x1="${-38+i*38}" y1="-29" x2="${-38+i*38}" y2="-6" stroke="#555" stroke-opacity=".65" stroke-width="2"/>`).join('')}
      <text x="10" y="7" font-family="ui-monospace,Menlo,monospace" font-size="13" fill="#333">1 mL</text>
    </g>`;
  return shell(`
    <ellipse cx="400" cy="630" rx="250" ry="35" fill="#000" opacity=".1" filter="url(#shadow)"/>
    ${syringe(390,390,-18)}
    ${syringe(400,430,-2)}
    ${syringe(410,470,16)}
    ${labelBlock('Syringes','SY-01',300,560,200,100)}
  `);
}

function alcoholPadsSvg() {
  const sachet=(x,y,rot)=>`<g transform="translate(${x} ${y}) rotate(${rot})" filter="url(#shadow)">
    <rect x="-105" y="-62" width="210" height="124" rx="10" fill="#fbfbf9" stroke="#b9b9b5" stroke-width="2"/>
    <text x="-78" y="-22" font-family="Arial" font-size="18" font-weight="700">PURE.</text>
    <text x="-78" y="18" font-family="ui-monospace,monospace" font-size="12" font-weight="700">ALCOHOL PAD</text>
  </g>`;
  return shell(`
    <ellipse cx="420" cy="650" rx="235" ry="30" fill="#000" opacity=".1" filter="url(#shadow)"/>
    <g filter="url(#shadow)">
      <path d="M255 220L315 180H610L550 220Z" fill="#fff"/>
      <path d="M550 220L610 180V490L550 550Z" fill="#d7d7d3"/>
      <rect x="255" y="220" width="295" height="330" rx="26" fill="url(#whiteBox)" stroke="#ccc"/>
      ${labelBlock('Alcohol Pads','AP-01',300,318,200,105)}
      <text x="315" y="478" font-family="ui-monospace,monospace" font-size="14" fill="#444">70% IPA · 100</text>
    </g>
    ${sachet(220,560,-15)}
    ${sachet(590,585,12)}
  `);
}

function organizerSvg() {
  const holes=[];
  for(let row=0;row<3;row++){
    for(let col=0;col<4;col++){
      const x=260+col*92+row*17;
      const y=470+row*34;
      holes.push(`<ellipse cx="${x}" cy="${y}" rx="28" ry="13" fill="#020202" stroke="#555"/>`);
    }
  }
  const vials=[];
  for(let i=0;i<5;i++){
    const row=Math.floor(i/4), col=i%4;
    const x=260+col*92+row*17, y=470+row*34;
    vials.push(`<g>
      <rect x="${x-20}" y="${y-132}" width="40" height="135" rx="14" fill="url(#glass)" stroke="#aaa"/>
      <rect x="${x-25}" y="${y-150}" width="50" height="24" rx="5" fill="url(#metal)"/>
      <rect x="${x-16}" y="${y-88}" width="32" height="44" fill="#111"/>
    </g>`);
  }
  return shell(`
    <ellipse cx="420" cy="650" rx="275" ry="38" fill="#000" opacity=".14" filter="url(#shadow)"/>
    <g filter="url(#shadow)">
      <path d="M175 420H575L675 520H275Z" fill="#222"/>
      <path d="M275 520H675L635 610H235Z" fill="#080808"/>
      <path d="M175 420L275 520L235 610L140 500Z" fill="#3d3d3d"/>
      ${holes.join('')}
      ${vials.join('')}
      ${labelBlock('Vial Organizer','VO-01',300,260,200,100)}
    </g>
  `);
}

function pouchSvg() {
  const texture=Array.from({length:28},(_,i)=>`<line x1="220" y1="${245+i*11}" x2="580" y2="${245+i*11}" stroke="#fff" stroke-opacity=".025" stroke-width="7"/>`).join('');
  return shell(`
    <ellipse cx="400" cy="650" rx="255" ry="35" fill="#000" opacity=".14" filter="url(#shadow)"/>
    <g filter="url(#shadow)">
      <rect x="190" y="225" width="420" height="360" rx="62" fill="url(#blackFabric)"/>
      ${texture}
      <line x1="235" y1="265" x2="565" y2="265" stroke="#aaa" stroke-width="4"/>
      <circle cx="558" cy="265" r="11" fill="#bdbdbd"/>
      ${labelBlock('Travel Pouch','TP-01',300,345,200,100)}
      <text x="278" y="505" font-family="ui-monospace,monospace" font-size="13" fill="#aaa">THERMAL / GEL PACK</text>
    </g>
  `);
}

function sharpsSvg() {
  return shell(`
    <ellipse cx="400" cy="650" rx="190" ry="28" fill="#000" opacity=".12" filter="url(#shadow)"/>
    <g filter="url(#shadow)">
      <rect x="270" y="220" width="260" height="370" rx="38" fill="url(#whiteBox)" stroke="#c9c9c5"/>
      <rect x="245" y="190" width="310" height="90" rx="25" fill="#111"/>
      <ellipse cx="400" cy="235" rx="65" ry="25" fill="#444"/>
      ${labelBlock('Sharps','SC-01',300,330,200,100)}
      <path d="M400 485L362 548H438Z" fill="none" stroke="#222" stroke-width="3"/>
      <text x="391" y="532" font-family="Arial" font-size="34" font-weight="700">!</text>
    </g>
  `);
}

function capsSvg() {
  const coords=[[270,330],[400,290],[525,350],[325,460],[465,455],[600,480],[210,475]];
  return shell(`
    <ellipse cx="400" cy="625" rx="240" ry="38" fill="#000" opacity=".12" filter="url(#shadow)"/>
    <g filter="url(#shadow)">
      ${coords.map(([x,y])=>`<g>
        <circle cx="${x}" cy="${y}" r="54" fill="#0a0a0a" stroke="#555" stroke-width="3"/>
        <circle cx="${x}" cy="${y}" r="39" fill="#262626" stroke="#777" stroke-width="2"/>
        <circle cx="${x}" cy="${y}" r="27" fill="#070707"/>
        <path d="M${x-34} ${y+26}A44 44 0 0 1 ${x+35} ${y-24}" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="4"/>
      </g>`).join('')}
      ${labelBlock('Vial Caps','VC-01',300,550,200,100)}
    </g>
  `);
}

function fridgeSvg() {
  return shell(`
    <ellipse cx="400" cy="660" rx="190" ry="28" fill="#000" opacity=".12" filter="url(#shadow)"/>
    <g filter="url(#shadow)">
      <rect x="270" y="145" width="260" height="465" rx="42" fill="url(#whiteBox)" stroke="#bdbdb9" stroke-width="3"/>
      <path d="M500 175L530 145V610L500 580Z" fill="#cdcdca"/>
      <line x1="285" y1="300" x2="515" y2="300" stroke="#aaa" stroke-width="3"/>
      <rect x="325" y="190" width="150" height="68" rx="13" fill="#111"/>
      <text x="356" y="235" fill="#fff" font-family="ui-monospace,monospace" font-size="24" font-weight="700">4.0°C</text>
      <rect x="480" y="350" width="15" height="102" rx="6" fill="#555"/>
      ${labelBlock('Portable Fridge','PF-01',300,390,200,100)}
    </g>
  `);
}

const renders = [
  ['retatrutide.webp', vialSvg('Retatrutide','RT-01')],
  ['tirzepatide.webp', vialSvg('Tirzepatide','TZ-01')],
  ['semaglutide.webp', vialSvg('Semaglutide','SM-01')],
  ['cagrilintide.webp', vialSvg('Cagrilintide','CG-01')],
  ['bpc-157.webp', vialSvg('BPC-157','BP-01')],
  ['tb-500.webp', vialSvg('TB-500','TB-01')],
  ['wolverine.webp', vialSvg('Wolverine','WV-01')],
  ['kpv.webp', vialSvg('KPV','KP-01')],
  ['ghk-cu.webp', vialSvg('GHK-Cu','GH-01')],
  ['glow.webp', vialSvg('Glow','GL-01')],
  ['cjc-ipamorelin.webp', vialSvg('CJC/Ipamorelin','CI-01')],
  ['nad.webp', vialSvg('NAD+','ND-01')],
  ['syringes.webp', syringeGroup()],
  ['alcohol-pads.webp', alcoholPadsSvg()],
  ['bac-water.webp', vialSvg('Bac Water','BW-01')],
  ['vial-organizer.webp', organizerSvg()],
  ['travel-pouch.webp', pouchSvg()],
  ['sharps-container.webp', sharpsSvg()],
  ['silicone-caps.webp', capsSvg()],
  ['portable-fridge.webp', fridgeSvg()]
];

async function main() {
  fs.mkdirSync(output, { recursive: true });
  await Promise.all(renders.map(async ([filename, svg]) => {
    await sharp(Buffer.from(svg))
      .resize(800, 800, { fit: 'contain' })
      .webp({ quality: 90, alphaQuality: 100, effort: 5 })
      .toFile(path.join(output, filename));
  }));
  const written = fs.readdirSync(output).filter(name => name.endsWith('.webp'));
  if (written.length !== renders.length) {
    throw new Error(`Expected ${renders.length} renders, found ${written.length}.`);
  }
  console.log(`Generated ${renders.length} studio product renders.`);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
