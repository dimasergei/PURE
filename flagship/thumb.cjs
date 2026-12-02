'use strict';
const path = require('node:path');
function thumbnail(file) {
  return '/assets/flagship/catalog/' + path.posix.basename(file, '.svg') + '.webp';
}
module.exports = {thumbnail};
