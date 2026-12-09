'use strict';

const {writeFileSync} = require('node:fs');
const {join} = require('node:path');

function publishIndexNowKey(out, env = process.env) {
  const key = env.INDEXNOW_SITE_KEY;
  if (!key || (env.VERCEL_ENV && env.VERCEL_ENV !== 'production')) return;
  if (key.length < 8 || key.length > 128 || /[^a-zA-Z0-9-]/.test(key)) {
    throw new Error('INDEXNOW_SITE_KEY must contain 8–128 ASCII letters, numbers or hyphens.');
  }
  writeFileSync(join(out, key + '.txt'), key, 'utf8');
}

module.exports = {publishIndexNowKey};
