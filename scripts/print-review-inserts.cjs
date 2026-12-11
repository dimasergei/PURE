'use strict';

// node scripts/print-review-inserts.cjs > ../review-inserts.svg
// Print on US Letter at actual size, with no scaling or added margins.
// Cut along the thin rules. Each finished card is 3.75 × 2.5 inches.
// Fixed payload generated with ReportLab QRCode(4, QRErrorCorrectLevel.Q).
// Re-encode and independently scan the printed QR before changing the URL.
const destination = 'https://getpurelabs.com/shop#write-review';
const matrix = `111111101100100011100100001111111
100000101111101000101010001000001
101110100100000000010110001011101
101110100101101100101100101011101
101110100101001011001111001011101
100000100001001111010100101000001
111111101010101010101010101111111
000000000010110010011001100000000
010000111001111111010010010000011
110010011110111011110011000011100
000110111111010101000010100010110
110101000010110101111000101111111
101111100100111011000001001000011
100001001011011100100001001100011
110100110000001001001110011010110
010101001100110000101000010111101
011011110010110111100011010110001
001010011011100100110101001001111
001001111101000001010111110101101
100101000111111000010010010011111
111110101001110101000010110011011
101101000001001111100111110111000
101111101011110100010110010011010
101000010101011010011000011001110
111110111010011010100001111110010
000000001100011010111001100010101
111111101100000101100111101010100
100000100001010111111001100011111
101110100100001111100010111111011
101110100100100011000011110110101
101110100111000101010110110111111
100000101011000111111010010110100
111111100111011000000011100100010`.split('\n');

function qr() {
  const path = matrix.map((row, y) => row.replace(/0+|1+/g, (run, x) =>
    run[0] === '0' ? '' : `M${x + 4} ${y + 4}h${run.length}v1h-${run.length}Z`
  )).join('');
  return `<g transform="translate(179 40) scale(2)"><path d="${path}" fill="black"/></g>`;
}

function card(index) {
  return `<g transform="translate(${36 + index % 2 * 270} ${36 + Math.floor(index / 2) * 180})">
    <rect width="270" height="180" fill="white" stroke="#aaa" stroke-width=".4"/>
    <text x="12" y="21" font-size="15" font-weight="bold" letter-spacing="1">PURE Labs</text>
    <text x="258" y="20" text-anchor="end" font-size="8" letter-spacing="1">PRODUCT FEEDBACK</text>
    <path d="M12 29h246" stroke="black" stroke-width=".8"/>
    <text x="12" y="49" font-size="13" font-weight="bold">How did it arrive?</text>
    <text x="12" y="66">We welcome honest feedback on</text>
    <text x="12" y="78">packaging and documentation.</text>
    <text x="12" y="95">Seven days after your order is marked</text>
    <text x="12" y="107">delivered, scan and enter the private</text>
    <text x="12" y="119">code in your email. No login needed.</text>
    ${qr()}
    <text x="12" y="137" font-weight="bold">${destination.slice('https://'.length)}</text>
    <text x="12" y="154" font-size="7.5">Reviews are optional and may be published. Omit personal details.</text>
    <text x="12" y="165" font-size="7.5">Laboratory research only. Not for human or animal use.</text>
  </g>`;
}

function sheet() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="8.5in" height="11in" viewBox="0 0 612 792" font-family="Arial, sans-serif" font-size="9">
  <title>PURE Labs | Eight product feedback inserts</title>
  <desc>Each QR code opens ${destination} for guest feedback.</desc>
  ${Array.from({length: 8}, (_, i) => card(i)).join('\n  ')}
</svg>\n`;
}

if (require.main === module) process.stdout.write(sheet());
module.exports = {sheet};
