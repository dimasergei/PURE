'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {JSDOM} = require('jsdom');
const {hero} = require('../obsidian/stage.cjs');
const {addSceneMedia} = require('../obsidian/build.cjs');
const scenes = require('../obsidian/scenes.json');

test('the homepage hero ships the original high-priority still and retains its catalog link', () => {
  const dom = new JSDOM(hero());
  try {
    const doc = dom.window.document;
    addSceneMedia(doc, scenes);
    const image = doc.querySelector('.ob-hero-art img');
    assert.equal(image.getAttribute('src'), '/obsidian/media/hero-keyframe.webp');
    assert.equal(image.getAttribute('fetchpriority'), 'high');
    assert.equal(image.width, 1344);
    assert.equal(image.height, 752);
    assert.equal(doc.querySelector('video,canvas,.ob-vial-flight'), null);
    assert.equal(doc.querySelector('h1').textContent, 'Cutting edge purity.');
    assert.equal(doc.querySelector('.ob-primary').getAttribute('href'), '#catalog');
  } finally { dom.window.close(); }
});
