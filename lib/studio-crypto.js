'use strict';
const { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } = require('node:crypto');
const { problem } = require('./studio-network');
function key(env = process.env) {
  const raw = env.STUDIO_ENCRYPTION_KEY;
  if (typeof raw !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(raw)) throw problem('CONNECTIONS_NOT_CONFIGURED', 'Account connections need the workspace encryption key configured.', 503);
  const bytes = Buffer.from(raw, 'base64url');
  if (bytes.length !== 32 || bytes.toString('base64url') !== raw) throw problem('CONNECTIONS_NOT_CONFIGURED', 'Account connections need server setup.', 503);
  return bytes;
}
function configured(env = process.env) { try { key(env); return true; } catch { return false; } }
function digest(value) { return createHash('sha256').update(String(value)).digest('hex'); }
function sameDigest(a, b) {
  return /^[a-f0-9]{64}$/.test(a || '') && /^[a-f0-9]{64}$/.test(b || '') && timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}
function seal(value, context, env = process.env) {
  const bytes = Buffer.from(JSON.stringify(value));
  if (bytes.length > 49152) throw problem('CONNECTION_TOO_LARGE', 'The connection configuration is too large.', 413);
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key(env), iv);
  cipher.setAAD(Buffer.from('pure-studio:v1:' + context));
  const ciphertext = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), ciphertext.toString('base64url')].join('.');
}
function open(value, context, env = process.env) {
  try {
    const parts = value.split('.');
    if (parts.length !== 4 || parts[0] !== 'v1' || value.length > 70000 || parts.slice(1).some(part => !/^[A-Za-z0-9_-]+$/.test(part)) || Buffer.from(parts[1], 'base64url').length !== 12 || Buffer.from(parts[2], 'base64url').length !== 16) throw Error('Invalid');
    const decipher = createDecipheriv('aes-256-gcm', key(env), Buffer.from(parts[1], 'base64url'));
    decipher.setAAD(Buffer.from('pure-studio:v1:' + context)); decipher.setAuthTag(Buffer.from(parts[2], 'base64url'));
    return JSON.parse(Buffer.concat([decipher.update(Buffer.from(parts[3], 'base64url')), decipher.final()]).toString('utf8'));
  } catch { throw problem('CONNECTION_KEY_CHANGED', 'Reconnect this account to restore access.', 409); }
}
module.exports = { configured, digest, sameDigest, seal, open };
