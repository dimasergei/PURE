'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

async function preparePublic({ root = process.cwd() } = {}) {
  const source = path.join(root, 'public-build');
  const target = path.join(root, 'public');
  for (const required of ['index.html', 'admin-studio.html', 'shop.html']) {
    await fs.access(path.join(source, required));
  }
  // public is generated and ignored. Remove old hashed assets so an obsolete
  // bundle cannot survive a release. Source documents stay in public-build.
  await fs.rm(target, { recursive: true, force: true });
  await fs.cp(source, target, { recursive: true, dereference: false });
}

if (require.main === module) preparePublic().catch(error => {
  console.error('Next static assets could not be prepared:', error.message);
  process.exitCode = 1;
});

module.exports = { preparePublic };
