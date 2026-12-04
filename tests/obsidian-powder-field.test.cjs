'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');
const script = fs.readFileSync(require.resolve('../obsidian/field.js'), 'utf8');

test('the storefront dust gathers at the bulk anchor, disperses on exit and stops animating for reduced motion', () => {
  const dom = new JSDOM('<main><section id="bulk-orders"><div class="pg-bulk-intro"></div></section></main>', {runScripts:'outside-only', pretendToBeVisual:true});
  const w = dom.window, doc = w.document;
  let center = 2300, pending, drawn = [], filaments = 0, glints = 0;
  const preference = new w.EventTarget();
  w.matchMedia = () => preference;
  w.ResizeObserver = class { observe() {} };
  w.requestAnimationFrame = callback => { pending = callback; return 1; };
  w.Path2D = class {
    dots = [];
    rect(x, y) { this.dots.push([x,y]); }
  };
  w.HTMLCanvasElement.prototype.getContext = () => ({
    setTransform() {}, save() {}, restore() {}, translate() {}, rotate() {}, scale() {},
    createRadialGradient() {return {addColorStop() {}};}, createLinearGradient() {return {addColorStop() {}};},
    drawImage() {glints++;}, fillRect() {}, clearRect() {drawn = [];filaments = 0;glints = 0;},
    beginPath() {}, moveTo() {}, lineTo() {}, stroke() {filaments++;},
    fill(path) { drawn.push(...path.dots); }
  });
  w.HTMLElement.prototype.getBoundingClientRect = function () {
    if (this.className === 'pg-field-anchor') return {left:400, top:center - 140, width:400, height:280};
    return {left:0, top:0, width:1000, height:800};
  };
  function frame(time) {
    const draw = pending;
    pending = null;
    assert.ok(draw);
    draw(time);
    return [...drawn];
  }
  try {
    w.eval(script);
    assert.equal(doc.querySelectorAll('body > canvas.pg-field[aria-hidden="true"]').length, 1);
    const ambient = frame(50);
    assert.ok(ambient.length > 0 && Math.max(...ambient.map(([x]) => x)) > 900);
    assert.notDeepEqual(frame(100), ambient);
    center = 400;
    w.dispatchEvent(new w.Event('scroll'));
    const ring = frame(150);
    assert.ok(ring.length > ambient.length * 3);
    assert.ok(ring.every(([x, y]) => x > 400 && x < 810 && y > 200 && y < 600));
    assert.equal(filaments, 16, 'the original 14 filament strips and two precessing rims');
    assert.ok(glints >= 29, 'the original specular bloom');
    assert.equal(pending, null, 'the formed ring follows scroll and needs no idle repaint');
    center = 220;
    w.dispatchEvent(new w.Event('scroll'));
    assert.notDeepEqual(frame(155), ring, 'scroll updates the camera on the very next frame');
    center = -200;
    w.dispatchEvent(new w.Event('scroll'));
    assert.equal(frame(200).length, ambient.length);
    preference.matches = true;
    preference.dispatchEvent(new w.Event('change'));
    frame(250);
    assert.equal(pending, null);
  } finally {w.close();}
});
