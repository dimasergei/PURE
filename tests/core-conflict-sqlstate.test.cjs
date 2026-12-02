'use strict';

const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), { randomUUID } = require('node:crypto');
const { PGlite } = require('@electric-sql/pglite');
const { normalizeCommand } = require('../lib/standalone-inventory');
const directory = path.join(__dirname, '../supabase/migrations');
const migrationFile = '20261130112750_core_conflict_sqlstate.sql';
const migration = fs.readFileSync(path.join(directory, migrationFile), 'utf8');
const read = name => fs.readFileSync(path.join(directory, name), 'utf8');
const pattern = /(errcode\s*=\s*)'40001'/gi;

// Load the reviewed real function definitions as they existed immediately before
// this migration. Later migrations must not overwrite its historical fixture.
// Non-exercised commerce dependencies need not exist to inspect a PL/pgSQL body;
// real stock, shipping and account schemas are installed for behavioral checks.
function definitions() {
  const latest = new Map();
  for (const file of fs.readdirSync(directory).filter(file => file.endsWith('.sql') && file < migrationFile).sort()) {
    const sql = read(file);
    for (const match of sql.matchAll(/create\s+(?:or\s+replace\s+)?function\s+([\w.]+)\s*\(/gi)) {
      const suffix = sql.slice(match.index), opening = /\bas\s+(\$\w*\$)/i.exec(suffix);
      if (!opening) continue;
      const end = suffix.indexOf(opening[1], opening.index + opening[0].length);
      if (end < 0) continue;
      latest.set(match[1].toLowerCase(), suffix.slice(0, end + opening[1].length) + ';');
    }
  }
  return [...latest].filter(([name, sql]) => sql.includes("'40001'") && !name.includes('studio') && !name.startsWith('pure_admin.work_'));
}

test('core conflict migration preserves all 28 real definitions and privileges while stale writes fail once with PT409', { timeout: 60000 }, async () => {
  const db = new PGlite(), functions = definitions(), names = functions.map(([name]) => name);
  try {
    assert.equal(functions.length, 28, 'Review any new deterministic business conflict before changing the migration allowlist.');
    const declared = [...migration.matchAll(/^    '([\w.]+)\([^']*\)'/gm)].map(match => match[1]);
    assert.deepEqual([...declared].sort(), [...names].sort(), 'The allowlist covers all reviewed core conflict functions and no Studio function.');
    await db.exec('create role anon; create role authenticated; create role service_role bypassrls; create role conflict_fixture_reader; create schema commerce_internal;');
    for (const file of ['20261118024600_pure_standalone_inventory.sql', '20261118013456_pure_shipping_preferences.sql',
      '20261117192716_pure_passwordless_admin_sessions.sql', '20261117204240_pure_admin_password_setup.sql',
      '20261128213908_pure_admin_team_accounts.sql', '20261128220258_pure_admin_team_management.sql']) await db.exec(read(file));
    await db.exec('set check_function_bodies=off;');
    for (const [, sql] of functions) await db.exec(sql.replace(/^create\s+(?:or\s+replace\s+)?function/i, 'create or replace function'));
    // Representative service-only and extra explicit ACLs must all survive.
    for (const signature of [...migration.matchAll(/^    '([^']+)'/gm)].map(match => match[1])) {
      await db.exec('revoke all on function ' + signature + ' from public,anon,authenticated; grant execute on function ' + signature + ' to service_role;');
    }
    await db.exec('grant execute on function public.commerce_admin_command(text,jsonb,text) to conflict_fixture_reader;');
    await db.exec("create function public.unrelated_serialization_failure() returns void language plpgsql as $$begin raise exception using errcode='40001',message='Unrelated transient serialization marker';end;$$;");
    const rows = async () => (await db.query(`select n.nspname||'.'||p.proname name,to_jsonb(p)-'prosrc' metadata,p.prosrc body
      from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname||'.'||p.proname=any($1::text[]) order by 1`, [names])).rows;
    const before = await rows(); assert.equal(before.length, 28);
    await db.exec(migration);
    const after = await rows();
    for (const [index, row] of after.entries()) {
      assert.equal(row.name, before[index].name);
      assert.deepEqual(row.metadata, before[index].metadata, row.name + ': OID, owner, ACLs, security, configuration, signatures and all other catalog properties are unchanged.');
      assert.equal(row.body, before[index].body.replace(pattern, "$1'PT409'"), row.name + ': only explicit raised SQLSTATE literals change.');
      assert.ok(!row.body.includes('40001'), row.name);
    }
    await db.exec(migration); assert.deepEqual(await rows(), after, 'Reapplication is idempotent.');
    await db.exec('set check_function_bodies=on;');
    await assert.rejects(db.query('select public.unrelated_serialization_failure()'), { code: '40001' });
    for (const role of ['anon', 'authenticated']) {
      await db.exec('set role ' + role);
      await assert.rejects(db.query('select public.pure_stock_command($1,$2,$3)', [randomUUID(), '{}', 'fixture']), { code: '42501' });
      await db.exec('reset role');
    }
    await db.exec('set role service_role');
    const stock = async (command, requestId = randomUUID()) => {
      const payload = normalizeCommand({ ...command, request_id: requestId }).payload;
      return (await db.query('select public.pure_stock_command($1,$2::jsonb,$3) result', [requestId, JSON.stringify(payload), 'conflict-fixture'])).rows[0].result;
    };
    const create = { action: 'create', item: { sku: 'ISOLATED-CONFLICT', product_name: 'Synthetic item' } }, requestId = randomUUID();
    const created = (await stock(create, requestId)).item;
    const updated = (await stock({ action: 'update', id: created.id, expected_version: 1, item: { notes: 'First edit' } })).item;
    await assert.rejects(stock({ action: 'update', id: created.id, expected_version: 1, item: { notes: 'Stale edit' } }), { code: 'PT409' });
    assert.equal(updated.version, 2); assert.deepEqual((await stock(create, requestId)).item, created, 'Conflict handling does not change request replay.');
    const retained = (await db.query('select version,notes from public.pure_stock_items where id=$1', [created.id])).rows[0];
    assert.deepEqual(retained, { version: 2, notes: 'First edit' });
    assert.equal((await db.query('select count(*)::int n from public.pure_stock_events')).rows[0].n, 2, 'The rejected write appends no success event.');

    const parcel = { length: '20', width: '15', height: '10', distance_unit: 'cm', mass_unit: 'g' };
    await db.query("select public.pure_admin_shipping_preferences_save('package',0,$1)", [JSON.stringify(parcel)]);
    await assert.rejects(db.query("select public.pure_admin_shipping_preferences_save('package',0,$1)", [JSON.stringify({ ...parcel, length: '21' })]), { code: 'PT409' });
    assert.deepEqual((await db.query('select version,package_defaults from public.admin_shipping_preferences')).rows[0], { version: 1, package_defaults: parcel });

    await db.exec('reset role');
    const owner = 'a'.repeat(64), team = 'b'.repeat(64), accountId = randomUUID();
    await db.query("insert into pure_admin.accounts(owner_hash,username,role) values($1,'conflict_owner','ADMIN')", [owner]);
    await db.query("insert into pure_admin.accounts(id,owner_hash,username,role,email) values($1,$2,'conflict_team','TEAM','team@example.test')", [accountId, team]);
    await db.exec('set role service_role');
    await db.query('select * from public.pure_admin_manage_team_account($1,$2,1,$3,null,null)', [owner, accountId, 'team_updated']);
    await assert.rejects(db.query('select * from public.pure_admin_manage_team_account($1,$2,1,$3,null,null)', [owner, accountId, 'team_stale']), { code: 'PT409' });
    await assert.rejects(db.query('select * from public.pure_admin_manage_team_account($1,$2,2,$3,null,null)', [team, accountId, 'team_forbidden']), { code: '42501' });
    assert.equal((await db.query('select username from pure_admin.accounts where id=$1', [accountId])).rows[0].username, 'team_updated');
    await db.exec('reset role');

    await db.exec('begin; drop function public.pure_stock_command(uuid,jsonb,text);');
    await assert.rejects(db.exec(migration), /Missing reviewed conflict function/);
    await db.exec('rollback;');
    assert.deepEqual(await rows(), after, 'A missing target fails the migration without partial function changes.');
  } finally { await db.close(); }
});
