'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const withoutTransaction = (sql) => sql.replace(/^begin;\s*$/gm, '').replace(/^commit;\s*$/gm, '');

test('partner payouts preserve reservations, payment evidence, reversals, and server-only access', async () => {
  const db = new PGlite();
  try {
    await db.exec('create role anon; create role authenticated; create role service_role bypassrls; create schema commerce_internal;');
    // Reuse the original schema and accounting functions instead of copying a
    // second implementation into the test. The rollback fixture is also usable
    // against a full QA schema.
    const invoices = read('supabase/migrations/20261110040926_manual_invoice_commerce.sql');
    await db.exec(invoices.slice(0, invoices.indexOf('create function public.commerce_request_invoice')));
    const partners = read('supabase/migrations/20261111163930_conversion_memberships_partners.sql');
    await db.exec(withoutTransaction(partners.slice(0, partners.indexOf('create function public.commerce_join_partner'))));
    const banks = read('supabase/migrations/20261111174353_partner_settings_supplier_queue.sql');
    await db.exec(withoutTransaction(banks.slice(0, banks.indexOf('create or replace function public.commerce_join_partner'))));
    await db.exec(partners.slice(partners.indexOf('create function public.commerce_refresh_partner'), partners.indexOf('create function commerce_internal.membership_term')));
    await db.exec(partners.slice(partners.indexOf('create function public.commerce_partner_summary'), partners.indexOf('-- Records an external payment')));
    await db.exec(read('supabase/migrations/20261202054000_partner_payout_batches_usdc.sql'));
    const results = await db.exec(read('tests/fixtures/partner-payout-batches-checks.sql'));
    const report = results.flatMap((result) => result.rows || []).find((row) => row.passed_checks);
    assert.ok(report, 'SQL fixture returned its assertion report');
    assert.equal(Number(report.passed_checks), 79);
    const remaining = await db.query('select count(*)::integer as partners from public.commerce_partners');
    assert.equal(remaining.rows[0].partners, 0, 'the fixture rolls back every partner and payout');
  } finally {
    await db.close();
  }
});
