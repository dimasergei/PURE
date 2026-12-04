'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');
const hero = require('../obsidian/stage.cjs');
const css = fs.readFileSync(require.resolve('../obsidian/page.css'), 'utf8');

function fixture(t) {
  const dom = new JSDOM('<head><style>' + css + '</style></head><body><main id="ob-main">' + hero() + '</main></body>');
  t.after(() => dom.window.close());
  const doc = dom.window.document;
  const rules = [...doc.styleSheets[0].cssRules];
  const preference = mode => {
    const media = rules.find(rule => rule.media?.mediaText.replace(/\s/g,'') === '(prefers-reduced-motion:' + mode + ')');
    assert.ok(media, 'missing motion preference ' + mode);
    return [...media.cssRules];
  };
  return {doc, preference};
}

test('the CSS entrance selects only the heading, support copy and CTA with 60ms offsets', t => {
  const {doc, preference} = fixture(t);
  const motion = preference('no-preference');
  const entrance = motion.find(rule => rule.style?.getPropertyValue('animation').includes('ob-hero-enter'));
  const targets = [...doc.querySelectorAll(entrance.selectorText)];
  assert.deepEqual(targets.map(node => node.tagName), ['H1','P','A']);
  assert.match(entrance.style.getPropertyValue('animation'), /300ms ease-out var\(--ob-hero-delay,\s*0ms\)/);
  const delays = targets.map(node => {
    const rule = motion.find(rule => rule.selectorText && node.matches(rule.selectorText) && rule.style.getPropertyValue('--ob-hero-delay'));
    return rule?.style.getPropertyValue('--ob-hero-delay') || '0ms';
  });
  assert.deepEqual(delays, ['0ms','60ms','120ms']);
});

test('the hero keyframes change only opacity and an eight-pixel vertical offset', t => {
  const {preference} = fixture(t);
  const frames = preference('no-preference').find(rule => rule.name === 'ob-hero-enter');
  const values = [...frames.cssRules].map(rule => {
    assert.deepEqual(Array.from(rule.style).sort(), ['opacity','transform']);
    return [rule.keyText, rule.style.opacity, rule.style.transform];
  });
  assert.deepEqual(values, [['from','0','translateY(8px)'],['to','1','translateY(0)']]);
});

test('each hero entrance target immediately disables animation and transition under reduced motion', t => {
  const {doc, preference} = fixture(t);
  const override = preference('reduce').find(rule => rule.style?.getPropertyValue('animation') === 'none');
  for (const target of doc.querySelectorAll('#hero h1,#hero .ob-hero-description,#hero .ob-primary')) {
    assert.ok(target.matches(override.selectorText));
  }
  assert.equal(override.style.getPropertyPriority('animation'), 'important');
  assert.equal(override.style.getPropertyValue('transition'), 'none');
});
