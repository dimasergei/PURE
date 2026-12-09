'use strict';

const { enforceRateLimit, isAllowedOrigin } = require('./checkout-security');
const { networkKey } = require('./guest-checkout');
const { requireAdmin } = require('./admin-auth');

// These names are also the database allowlist. Keep the two original buckets
// stable so the coverage expansion does not relabel historical counts.
const BROWSER_GROUPS = Object.freeze([
  'iphone_safari', 'android_chrome', 'instagram_in_app', 'facebook_in_app',
  'other_in_app', 'other_mobile', 'desktop_browser'
]);
const automatedClient = /\b(?:bot|crawler|spider|Slurp|Googlebot(?:-\w+)?|bingbot|Baiduspider|YandexBot|DuckDuckBot|Applebot|GPTBot|OAI-SearchBot|ChatGPT-User|ClaudeBot|Bytespider|PetalBot|SemrushBot|AhrefsBot|MJ12bot|DotBot|HeadlessChrome|Lighthouse|PageSpeed|facebookexternalhit|Facebot|Twitterbot|LinkedInBot|Slackbot(?:-\w+)?|Discordbot|TelegramBot|Pinterestbot)\b/i;
const otherInApp = /Threads\/|TikTok|Twitter|LinkedInApp|MicroMessenger|Snapchat|Pinterest|WhatsApp\/|\bLine\//i;
const excludedIosBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|GSA\/|YaBrowser|Brave/i;
const excludedAndroidBrowser = /SamsungBrowser|EdgA\/|OPR\/|Firefox\/|DuckDuckGo|Vivaldi|YaBrowser|Brave|UCBrowser|MiuiBrowser|HuaweiBrowser|; wv\)|Version\/4\.0/i;
const optedOut = headers => headers['sec-gpc'] === '1' || headers.dnt === '1';
const speculativeRequest = headers => ['purpose', 'sec-purpose', 'x-purpose', 'x-moz'].some(name =>
  typeof headers[name] === 'string' && /\b(?:prefetch|prerender)\b/i.test(headers[name]));

function browserGroup(headers = {}) {
  const ua = headers['user-agent'];
  if (optedOut(headers) || speculativeRequest(headers) || typeof ua !== 'string' || ua.length > 1024 ||
      automatedClient.test(ua) || !/^Mozilla\/5\.0\b/i.test(ua) || !/AppleWebKit\/|Gecko\//i.test(ua)) return null;
  if (/Instagram/i.test(ua)) return 'instagram_in_app';
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return 'facebook_in_app';
  if (otherInApp.test(ua) || (/\bAndroid\b/.test(ua) && /;\s*wv[);]|Version\/4\.0/.test(ua)) ||
      (/\b(?:iPhone|iPad|iPod)\b/.test(ua) && !/Safari\//.test(ua) && !excludedIosBrowser.test(ua))) return 'other_in_app';
  if (/\biPhone\b/.test(ua) && /Version\/[\d.]+.*Safari\//.test(ua) && !excludedIosBrowser.test(ua)) {
    return 'iphone_safari';
  }
  if (/\bAndroid\b/.test(ua) && /Chrome\/[\d.]+.*Mobile Safari\//.test(ua) && !excludedAndroidBrowser.test(ua)) {
    const brands = headers['sec-ch-ua'];
    if (typeof brands !== 'string' || brands.includes('"Google Chrome"')) return 'android_chrome';
  }
  return /\b(?:Android|iPhone|iPad|iPod|Mobile|Tablet)\b|Silk\//i.test(ua) ? 'other_mobile' : 'desktop_browser';
}

function checkoutAttribution(req, body, record, now = new Date()) {
  if (record.kind !== 'goods' || record.request.bulk_order || record.request.research_builder_mode ||
      record.request.checkout.coupon === 'CARDTEST' || body.funnel_day !== now.toISOString().slice(0, 10)) return null;
  const browser = browserGroup(req.headers);
  return browser ? { browser, day: body.funnel_day } : null;
}

async function handle(req, res, mode, deps = {}) {
  const env = deps.env || process.env;
  if (mode === 'report') {
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed.' });
    if (!(await requireAdmin(req, res, { ...deps, env }))) return;
    try {
      const db = deps.db || require('./inventory-db').inventoryDb();
      const { data, error } = await db.rpc('pure_mobile_funnel_report');
      if (error || !Array.isArray(data)) throw Error('Checkout activity report unavailable.');
      return res.status(200).json({ rows: data });
    } catch {
      return res.status(503).json({ error: 'Checkout activity report unavailable.' });
    }
  }
  if (mode !== 'event') return res.status(404).end();
  if (req.method !== 'POST') return res.status(405).end();
  try {
    if (!isAllowedOrigin(req.headers.origin, env.SITE_URL)) return res.status(403).end();
    if (String(req.headers['content-type'] || '').split(';')[0] !== 'application/json') return res.status(415).end();
    const raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    if (typeof raw !== 'string' || Buffer.byteLength(raw) > 128) return res.status(400).end();
    const event = JSON.parse(raw);
    if (!event || !['cart', 'checkout'].includes(event.stage) || Object.keys(event).length !== 1) return res.status(400).end();
    const browser = browserGroup(req.headers);
    if (!browser) return res.status(204).end();
    const db = deps.db || require('./inventory-db').inventoryDb();
    await (deps.rateLimit || enforceRateLimit)(db, 'mobile-funnel:' + networkKey(req, env), env.CHECKOUT_RATE_LIMIT_SECRET);
    const { error } = await db.rpc('pure_record_mobile_funnel', { p_browser: browser, p_stage: event.stage });
    if (error) throw Error('Measurement unavailable.');
    return res.status(204).end();
  } catch (error) {
    return res.status(error instanceof SyntaxError ? 400 : error.status === 429 ? 429 : 503).end();
  }
}

module.exports = { BROWSER_GROUPS, browserGroup, checkoutAttribution, handle };
