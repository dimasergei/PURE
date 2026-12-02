'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');

test('the published shared account footer links its working FAQ destination', () => {
  const {JSDOM}=require('jsdom');
  const account=new JSDOM(readFileSync(resolve(__dirname,'../public-build/account.html'),'utf8'));
  const faq=new JSDOM(readFileSync(resolve(__dirname,'../public-build/faq.html'),'utf8'));
  try {
    assert.ok(account.window.document.querySelector('footer a[href="/faq"]'));
    assert.ok(faq.window.document.querySelector('main h1'));
    assert.ok(faq.window.document.querySelector('main details summary'));
  } finally {account.window.close();faq.window.close();}
});
