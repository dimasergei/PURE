'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {PGlite} = require('@electric-sql/pglite');
const fixture = require('./fixtures/cad-card-commerce-sql.cjs');
const checkout = require('../lib/direct-checkout');
const config = require('../config/checkout.json');
const active = require('../lib/catalog.json');
const historical = require('../lib/cosmetics-catalog');
const manual = require('../lib/manual-commerce');
const {FX_PPM} = require('../lib/storefront-fx');
const retired = historical.cosmeticsCatalog();
const item = product => ({id:product.id, size:product.variants[0].size, qty:1});
const customer = {id:randomUUID(), email:'research@example.test'};

test('stale regular, mixed and bulk baskets reject every retired SKU before payment', async () => {
  assert.equal(retired.length, 12);
  for (const product of retired) {
    assert.equal(active.some(row => row.id === product.id), false);
    const stale = {...item(product), invoice_replay:true, unit_price_usd_cents:1};
    for (const bulk of [false, true]) {
      assert.throws(() => manual.itemsFromCatalog([stale], active, {bulk}), /has been retired/);
      // Even a cached server-side catalog entry must not reactivate purchases.
      assert.throws(() => manual.itemsFromCatalog([item(active[0]), stale], [...active, product], {bulk}), /has been retired/);
    }
    const payload = {id:randomUUID(), kind:'goods', method_id:randomUUID(), checkout_version:config.version,
      name:'Fixture Customer', items:[stale], address:{line1:'123 Example Road', city:'Ottawa', region:'ON',
        postal_code:'K1A 0A9', country:'CA'}, delivery:{shipping:'standard', extras:[]},
      consent:true, research_use:true, cosmetics_confirmed:true};
    await assert.rejects(checkout.normalize({}, customer, payload, active), /has been retired/);
  }
});

test('explicitly unavailable sizes fail new regular and bulk checkout', () => {
  const product = active[0];
  const catalog = [{...product, variants:product.variants.map(variant => ({...variant, stock_status:'out_of_stock'}))}];
  for (const bulk of [false, true]) {
    assert.throws(() => manual.itemsFromCatalog([item(product)], catalog, {bulk}), /currently unavailable/);
    assert.equal(manual.itemsFromCatalog([item(product)], active, {bulk}).length, 1);
  }
});

test('archived prices and replay snapshots retain their original CAD and USD line amounts', () => {
  for (const product of retired) {
    for (const qty of [1, 3, 5, 10]) {
      const price = historical.unit(product, product.variants[0], qty);
      const snapshot = {...product, variants:[{size:product.variants[0].size, price:price.usd_cents/100, invoice_replay:true}]};
      const lines = manual.itemsFromCatalog([{...item(product), qty}], [snapshot]);
      assert.equal(manual.priceLines(lines, 'member', 'CAD', FX_PPM).subtotal_cents, price.cad_cents * qty);
      assert.equal(manual.priceLines(lines).subtotal_cents, price.usd_cents * qty);
      assert.throws(() => manual.priceLines([{...lines[0], unit_price_usd_cents:1}]), /cosmetic price/);
    }
  }
});

test('database retirement rejects new invoices and preserves historical records and status transitions', {timeout:120000}, async () => {
  const db = new PGlite();
  try {
    await fixture.current(db);
    const create = (items, id = randomUUID()) => db.query(
      "insert into public.commerce_invoices (id,customer_id,customer_name,customer_email,kind,request_digest,request_data) values ($1,$2,'Fixture Customer',$3,'goods',$4,$5)",
      [id,customer.id,customer.email,'a'.repeat(64),JSON.stringify({items})]);
    const old = randomUUID();
    await create([item(retired[0])], old);
    await db.exec(fixture.read('20261210130100_retire_finished_cosmetics.sql'));
    for (const product of retired) {
      await assert.rejects(create([item(active[0]),item(product)]), /product has been retired/);
    }
    await create([item(active[0])]);
    const history = await db.query("update public.commerce_invoices set status='void' where id=$1 returning request_data", [old]);
    assert.deepEqual(history.rows[0].request_data.items, [item(retired[0])]);
  } finally {
    await db.close();
  }
});
