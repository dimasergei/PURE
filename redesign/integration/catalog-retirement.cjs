'use strict';

const archived = require('../../data/pure-cosmetics.json');
const retiredRoutes = new Set([
  '/cosmetic-peptides',
  ...archived.map(item => '/assortment/' + item.id),
  ...['finished-cosmetics', 'face-care', 'body-care', 'hair-care', 'skincare-assortment',
    'cosmetic-appearance', 'scalp-care', 'skin-care-formats'].map(slug => '/collections/' + slug)
]);

function removeRetiredTiles(document) {
  for (const link of document.querySelectorAll('main a[href]')) {
    if (retiredRoutes.has(link.getAttribute('href').replace(/\/$/, ''))) {
      (link.closest('.merch-tile') || link).remove();
    }
  }
  for (const grid of document.querySelectorAll('main .merch-section > .merch-tiles')) {
    if (!grid.children.length) grid.closest('.merch-section').remove();
  }
}

module.exports = {retiredRoutes, removeRetiredTiles};
