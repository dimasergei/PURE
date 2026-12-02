const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");

const read = (path) => readFileSync(resolve(__dirname, "..", path), "utf8");

test("storefront toolbar exposes the home link, account, search, cart and controlled mobile menu", () => {
  const { JSDOM } = require("jsdom");
  const { header } = require("../lib/storefront-frame.cjs");
  const page = JSDOM.fragment(header);
  const toolbar = page.querySelector(".atlas-toolbar");
  assert.equal(toolbar.querySelector('a[aria-label="PURE home"]').getAttribute("href"), "/");
  const actions = toolbar.querySelector(".ap-header-actions");
  const account = actions.querySelector('a[aria-label="My account"]');
  assert.equal(account.getAttribute("href"), "/my-account");
  assert.ok(page.querySelector("#" + account.getAttribute("aria-controls")));
  assert.ok(account.querySelector('svg[aria-hidden="true"]'));
  for (const name of ["search", "cart"]) {
    const button = actions.querySelector('button[data-action="' + name + '"]');
    assert.ok(button.getAttribute("aria-label"));
    assert.equal(button.type, "button");
  }
  const menu = actions.querySelector('button[aria-controls="ap-mobile-menu"]');
  assert.equal(menu.getAttribute("aria-expanded"), "false");
  assert.equal(menu.getAttribute("aria-haspopup"), "dialog");
  const dialog = page.getElementById(menu.getAttribute("aria-controls"));
  assert.equal(dialog.tagName, "DIALOG");
  assert.ok(dialog.querySelector("button[data-mobile-menu-close]"));
});

test("order detail shipping address uses real line breaks, not literal backslash-n", () => {
  const account = read("account.js");
  assert.ok(account.includes(".filter(Boolean).join('\\n')"));
  assert.ok(!account.includes(".filter(Boolean).join('\\\\n')"));
});

test("account navigation exposes the requested sections in order", () => {
  const account = read("account.js");
  const start = account.indexOf("function accountNav(active)");
  const end = account.indexOf("async function overview()", start);
  assert.ok(start >= 0 && end > start);
  const nav = account.slice(start, end);
  const labels = ["Overview", "Orders", "Profile", "Partner", "Log out"];
  assert.doesNotMatch(nav,/\[\x27(?:Points|Store Credit)\x27,/);
  let previous = -1;
  for (const label of labels) {
    const next = nav.indexOf(label);
    assert.ok(next > previous, `Navigation item out of order: ${label}`);
    previous = next;
  }
});

test("profile editing updates only the authenticated user's display name", () => {
  const account = read("account.js");
  assert.match(account, /auth\.auth\.updateUser\(\{data:\{\.\.\.\(user\.user_metadata\|\|\{\}\),full_name:value\}\}\)/);
  assert.match(account, /readonly aria-readonly="true"/);
  assert.doesNotMatch(account, /updateUser\(\{email:/);
});

test("Google sign-in is present on account, login, and signup routes", () => {
  const account = read("account.js");
  assert.match(account, /function googleOption\(\)[\s\S]*?Continue with Google/);
  assert.match(account, /signInWithIdToken\(\{provider:'google',token:response\.credential,nonce\}\)/);
  assert.match(account, /function bindGoogle\(\)[\s\S]*?redirectTo:signInCallbackUrl\(\)/);
  assert.match(account, /function login\(error=''\)[\s\S]*?googleOption\(\)[\s\S]*?bindGoogle\(\)/);
  assert.match(account, /function signup\(error=''\)[\s\S]*?googleOption\(\)[\s\S]*?bindGoogle\(\)/);
  assert.match(account, /head\('Your account'[\s\S]*?googleOption\(\)[\s\S]*?bindGoogle\(\)/);
});

test('Google sign-in reuses the clean Google Pay G asset instead of a stroked inline symbol',()=>{
 const account=require('node:fs').readFileSync('account.js','utf8');
 assert.match(account,/class="pure-google-mark" src="\/assets\/payment-brands\/google-g-clean\.svg"/);
 assert.doesNotMatch(account,/<svg viewBox="0 0 48 48"/);
});
