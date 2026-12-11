'use strict';

// Exercise the actual PostgreSQL pricing validator in a disposable database.
// No production credentials, remote DDL, payment calls or customer records.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {PGlite} = require('@electric-sql/pglite');
const checkout = require('../lib/direct-checkout');
const config = require('../config/checkout.json');
const delivery = require('../lib/delivery-options');
const read = name => fs.readFileSync(path.join(__dirname, '../supabase/migrations', name), 'utf8');
const migration = read('20261209013029_cad_free_shipping_threshold.sql');
const membershipSource = read('20261118180549_pure_membership_checkout.sql');
const sqlFunction = name => {
  const start = membershipSource.indexOf('create function commerce_internal.' + name + '(');
  assert.notEqual(start, -1);
  return membershipSource.slice(start, membershipSource.indexOf('$$;', start) + 3);
};
function rateQuote(rate = 1490000) {
  const now = Date.now();
  return {fx_ppm: rate, source: 'Bank of Canada', series: 'FXUSDCAD',
    rate_date: new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date(now)),
    quoted_at: new Date(now).toISOString(), expires_at: new Date(now + 1800000).toISOString(), token: 'isolated-signed-rate-fixture'};
}

test('CAD shipping policy is enforced by PostgreSQL without changing old quote contracts', {timeout: 60000}, async t => {
  const db = new PGlite();
  const methods = {
    card: {id: randomUUID(), kind: 'hosted_link', provider_key: 'custom', native_provider: 'rampex', currency: 'USD', sale_scope: 'goods', version: 1},
    crypto: {id: randomUUID(), kind: 'hosted_link', provider_key: 'custom', native_provider: 'polygon_usdc', currency: 'USD', sale_scope: 'goods', version: 1},
    interac: {id: randomUUID(), kind: 'interac', provider_key: 'interac', native_provider: null, currency: 'CAD', sale_scope: 'goods', version: 1}
  };
  const validate = record => db.query('select commerce_internal.validate_membership_checkout($1::jsonb)', [JSON.stringify(record)]);
  const basis = (policy, currency, cents, paymentFx = null, checkSnapshot = true) => db.query(
    'select commerce_internal.cad_shipping_basis($1::jsonb,$2,$3,$4::jsonb,$5) as cents',
    [policy === null ? null : JSON.stringify(policy), currency, cents, paymentFx === null ? null : JSON.stringify(paymentFx), checkSnapshot]
  ).then(result => result.rows[0].cents);
  async function make({cents = 10000, route = 'card', country = route === 'interac' ? 'CA' : 'US', shipping = 'standard', extras = [],
    rate = 1490000, qty = 1, bulk = false, points = 0, credit = 0, newPolicy = true} = {}) {
    const method = methods[route], fx = rateQuote(rate);
    const user = {id: randomUUID(), email: 'shipping-fixture@example.test'};
    const catalog = [{id: 'shipping-fixture', name: 'Shipping fixture', category: 'injectables', variants: [{size: '5mg', price: cents / 100}]}];
    const body = {id: randomUUID(), kind: 'goods', method_id: method.id, checkout_version: config.version, consent: true, research_use: true,
      name: 'Isolated fixture', items: [{id: catalog[0].id, size: '5mg', qty}], points, credit_cents: credit,
      address: {line1: '123 Fixture Street', city: 'Fixture City', region: country === 'CA' ? 'ON' : 'NY', postal_code: country === 'CA' ? 'N2L 1A1' : '10001', country},
      delivery: {shipping, extras}, ...(bulk ? {bulk_order: true} : {})};
    const record = await checkout.normalize({}, user, body, catalog);
    if (route === 'interac') {
      record.request.checkout.input_digest = record.digest;
      record.request.preferred_payment = {method_id: method.id, provider_key: 'interac', currency: 'CAD'};
      record.request.checkout.payment_kind = 'interac';
      record.request.checkout.payment_method_version = method.version;
    }
    const priced = checkout.price(record, method, null, {points, credit_cents: credit}, null, delivery.defaults,
      route === 'interac' ? fx : null, null, false, null, newPolicy ? fx : null);
    return {...record, ...priced, checkout_version: route === 'interac' ? checkout.INTERAC_VERSION : config.version};
  }
  try {
    await db.exec(`create role anon;create role authenticated;create role service_role;
      create schema commerce_internal;
      create table public.commerce_payment_methods(id uuid primary key,kind text,provider_key text,native_provider text,currency text);
      create table public.commerce_memberships(invoice_id uuid,plan text);
      create table public.commerce_gateway_accounts(method_id uuid,provider text,rampex_provider text);
      create table public.commerce_delivery_options(id text primary key,kind text,label text,price_cents integer,enabled boolean,description text);
      create function commerce_internal.active_paid_membership(uuid,timestamptz) returns public.commerce_memberships language sql stable as $$select null::public.commerce_memberships$$;`);
    for (const method of Object.values(methods)) {
      await db.query('insert into public.commerce_payment_methods values($1,$2,$3,$4,$5)', [method.id, method.kind, method.provider_key, method.native_provider, method.currency]);
    }
    await db.query("insert into public.commerce_gateway_accounts values($1,'rampex','hosted')", [methods.card.id]);
    for (const option of delivery.defaults) {
      await db.query('insert into public.commerce_delivery_options values($1,$2,$3,$4,$5,$6)', [option.id, option.kind, option.label, option.price_cents, option.enabled, option.description]);
    }
    await db.exec(sqlFunction('checkout_discount_parts'));
    await db.exec(read('20261122001500_shipping_thresholds.sql'));
    await db.exec(sqlFunction('membership_delivery_quote'));
    await db.exec(read('20261122001300_compound_bulk_checkout.sql'));
    const before = (await db.query("select pg_get_functiondef('commerce_internal.validate_membership_checkout(jsonb)'::regprocedure) as body")).rows[0].body;
    await db.exec(migration);
    await db.exec(read('20261210235000_flat_shipping_thresholds.sql'));
    const after = (await db.query("select pg_get_functiondef('commerce_internal.validate_membership_checkout(jsonb)'::regprocedure) as body")).rows[0].body;
    assert.equal((after.match(/commerce_internal\.cad_shipping_basis\(/g) || []).length, 2, 'both candidate and final shipping calculations use the new policy');
    assert.ok(before.includes('if compound_bulk') && after.includes('if compound_bulk'), 'compound-volume validation remains in place');

    await t.test('USD card orders qualify at US$100, retaining USD totals and paid shipping extras', async () => {
      for (const country of ['US', 'CA']) for (const cents of [9999, 10000, 10001]) {
        const order = await make({country, cents, extras: ['protection']});
        assert.equal(order.currency, 'USD');
        assert.equal(order.pricing.fx_ppm, 1000000);
        assert.equal(order.pricing.shipping_policy.merchandise_cents, cents);
        assert.equal(order.pricing.delivery.shipping_cents, cents >= 10000 ? 0 : delivery.zones[country].standard);
        assert.equal(order.pricing.delivery.extras_cents, 500);
        await validate(order);
      }
    });
    await t.test('CAD Interac uses its actual rounded CAD invoice merchandise at 149.99, 150 and 150.01', async () => {
      for (const cents of [14999, 15000, 15001]) {
        const order = await make({route: 'interac', cents, rate: 1000000});
        assert.equal(order.pricing.shipping_policy.merchandise_cents, cents);
        assert.equal(order.pricing.delivery.shipping_cents, cents >= 15000 ? 0 : 2495);
        await validate(order);
      }
      const rounded = await make({route: 'interac', cents: 3333, qty: 3, rate: 1490000});
      assert.equal(rounded.subtotal_cents, 14898, 'CAD unit rounding happens before quantity multiplication');
      assert.equal(rounded.pricing.shipping_policy.merchandise_cents, 14898);
      assert.ok(rounded.pricing.delivery.shipping_cents > 0);
      await validate(rounded);
    });
    await t.test('prior signed CAD policies retain the CA$149 rule at the original rate', async () => {
      for (const cents of [9999, 10000, 10001]) {
        const quote = await make({cents});
        const legacy = {...quote.pricing.shipping_policy, version:'cad-shipping-2026-12-v1', currency:'CAD', threshold_cents:14900, merchandise_cents:Math.round(cents*1.49)};
        assert.equal(await basis(legacy, 'USD', cents), cents < 10000 ? 0 : 25000);
      }
    });
    await t.test('legacy USD and CAD quotes keep the original USD 250 threshold', async () => {
      for (const route of ['card', 'interac']) for (const cents of [24999, 25000]) {
        const order = await make({route, cents, newPolicy: false});
        assert.equal(order.pricing.shipping_policy, undefined);
        assert.equal(order.pricing.delivery.shipping_cents === 0, cents >= 25000);
        await validate(order);
      }
    });
    await t.test('existing worldwide service eligibility, bulk tiers and US express inclusion remain unchanged', async () => {
      for (const [country, shipping, expected] of [['US', 'express', 0], ['US', 'next_day', 5995], ['CA', 'express', 4995], ['GB', 'standard', 4995]]) {
        const order = await make({country, shipping, cents: 10000});
        assert.equal(order.pricing.delivery.shipping_cents, expected);
        await validate(order);
      }
      const bulk = await make({cents: 1000, qty: 10, bulk: true});
      assert.equal(bulk.pricing.delivery.selection.shipping, 'express');
      assert.equal(bulk.pricing.delivery.shipping_cents, 0);
      assert.equal(bulk.discount_cents, 5000);
      assert.equal(bulk.pricing.lines[0].qty, 10);
      await validate(bulk);
    });
    await t.test('crypto suppression recomputes eligibility without comparing a candidate against the final snapshot', async () => {
      const order = await make({route: 'crypto', cents: 11000, credit: 10500});
      assert.equal(order.pricing.crypto_discount_suppressed_for_balance, true);
      assert.equal(order.pricing.shipping_policy.merchandise_cents, 11000);
      assert.equal(order.pricing.delivery.shipping_cents, 0);
      await validate(order);
    });
    await t.test('forged snapshot fields, mismatched CAD rates and expired rates are rejected', async () => {
      const order = await make();
      const cases = [
        p => {p.merchandise_cents++;}, p => {p.threshold_cents = 100;}, p => {p.currency = 'CAD';}, p => {p.version = 'future-policy';},
        p => {p.extra = true;}, p => {p.fx.source = 'Browser';}, p => {p.fx.series = 'FXCADUSD';}, p => {p.fx.fx_ppm = 0;},
        p => {p.fx.token = 'untrusted';}, p => {p.fx.expires_at = new Date(Date.now() - 1000).toISOString();},
        p => {p.fx.expires_at = new Date(Date.parse(p.fx.quoted_at) + 3600000).toISOString();},
        p => {p.fx.quoted_at = 'infinity';p.fx.expires_at = 'infinity';}, p => {p.fx.rate_date = '2000-01-01';}
      ];
      for (const alter of cases) {
        const forged = structuredClone(order);alter(forged.pricing.shipping_policy);
        await assert.rejects(validate(forged), /CAD shipping/);
      }
      const cad = await make({route: 'interac'});
      cad.pricing.shipping_policy.fx.fx_ppm++;
      await assert.rejects(validate(cad), /CAD shipping exchange-rate/);
      const below = await make({cents: 9999});
      below.pricing.delivery.total_cents = 0;below.pricing.delivery.shipping_cents = 0;
      below.total_cents -= below.shipping_cents;below.shipping_cents = 0;
      await assert.rejects(validate(below), /totals or delivery changed/);
    });
    await t.test('the private helper cannot be called by public or backend API roles', async () => {
      for (const role of ['anon', 'authenticated', 'service_role']) {
        const row = (await db.query("select has_function_privilege($1,'commerce_internal.cad_shipping_basis(jsonb,text,integer,jsonb,boolean)','EXECUTE') as allowed", [role])).rows[0];
        assert.equal(row.allowed, false);
      }
      assert.equal(await basis(null, 'USD', 12345), 12345);
    });
  } finally {await db.close();}
});
