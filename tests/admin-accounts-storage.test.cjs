'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { PGlite } = require('@electric-sql/pglite');

const migrationPath = path.join(__dirname, '../supabase/migrations');
const source = name => fs.readFileSync(path.join(migrationPath, name), 'utf8');
const migrations = [
  source('20261117192716_pure_passwordless_admin_sessions.sql'),
  source('20261117204240_pure_admin_password_setup.sql'),
  source('20261128213908_pure_admin_team_accounts.sql')
];
const digest = value => createHash('sha256').update(value).digest('hex');
const password = byte => 'scrypt-v1$' + byte.repeat(32) + '$' + byte.repeat(128);
const owner = digest('test-admin-owner');
const team = digest('test-team-owner');

async function database({ beforeAccounts } = {}) {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      alter default privileges in schema public grant execute on functions to anon, authenticated;`);
    await db.exec(migrations[0]);
    await db.exec(migrations[1]);
    if (beforeAccounts) await beforeAccounts(db);
    await db.exec(migrations[2]);
    return db;
  } catch (error) { await db.close(); throw error; }
}

async function provision(db) {
  await db.query(`insert into pure_admin.accounts(owner_hash,username,role,email) values
    ($1,'owner_test','ADMIN',null),($2,'team_test','TEAM','team@example.test')`, [owner, team]);
  await db.query('insert into pure_admin.credentials(owner_hash,password_hash) values($1,$2),($3,$4)', [owner, password('a'), team, password('b')]);
}

async function createSession(db, account, label, encoded) {
  return (await db.query("select public.pure_admin_create_password_session($1,$2,now()+interval '7 days',$3) ok", [digest(label), account, encoded])).rows[0].ok;
}
async function resolve(db, label) {
  return (await db.query('select * from public.pure_admin_resolve_session($1)', [digest(label)])).rows;
}
async function resetRequest(db, account, label) {
  return (await db.query("select public.pure_admin_request_password_setup($1,$2,$3,now()+interval '30 minutes') result", [digest(label), account, digest(label + '-ip')])).rows[0].result;
}
async function resetPassword(db, account, proof, encoded, session) {
  return (await db.query("select public.pure_admin_set_password($1,$2,$3,$4,now()+interval '7 days') ok", [digest(proof), account, encoded, digest(session)])).rows[0].ok;
}

test('account mapping and RPCs are private, invoker-only, and unavailable to public client roles', { timeout: 60000 }, async () => {
  const db = await database();
  try {
    const functions = [
      'pure_admin_get_account(text)', 'pure_admin_get_account_by_owner(text)', 'pure_admin_resolve_session(text)',
      'pure_admin_create_password_session(text,text,timestamptz,text)', 'pure_admin_set_password(text,text,text,text,timestamptz)'
    ];
    for (const role of ['anon', 'authenticated', 'service_role']) {
      for (const signature of functions) {
        const grant = (await db.query("select has_function_privilege($1,$2,'EXECUTE') allowed", [role, 'public.' + signature])).rows[0];
        assert.equal(grant.allowed, role === 'service_role', role + ' ' + signature);
      }
      const table = (await db.query("select has_table_privilege($1,'pure_admin.accounts','SELECT,INSERT,UPDATE,DELETE') allowed", [role])).rows[0];
      assert.equal(table.allowed, role === 'service_role', role + ' accounts access');
    }
    assert.equal((await db.query("select relrowsecurity from pg_class where oid='pure_admin.accounts'::regclass")).rows[0].relrowsecurity, true);
    assert.ok((await db.query("select prosecdef from pg_proc where proname like 'pure_admin_%'")).rows.every(row => row.prosecdef === false));
    await provision(db);
    for (const role of ['anon', 'authenticated']) {
      await db.exec('set role ' + role);
      await assert.rejects(db.query('select * from pure_admin.accounts'), /permission denied/);
      await assert.rejects(db.query("select * from public.pure_admin_get_account('owner_test')"), /permission denied/);
      await assert.rejects(db.query('select * from public.pure_admin_get_account_by_owner($1)', [owner]), /permission denied/);
      await assert.rejects(db.query('select * from public.pure_admin_resolve_session($1)', [digest('session')]), /permission denied/);
      await db.exec('reset role');
    }
    await db.exec('set role service_role');
    const account = (await db.query("select * from public.pure_admin_get_account('  TEAM_TEST  ')")).rows[0];
    assert.deepEqual(account, { owner_hash: team, username: 'team_test', role: 'TEAM', email: 'team@example.test' });
    assert.equal(Object.hasOwn(account, 'password_hash'), false);
    assert.equal((await db.query("select * from public.pure_admin_get_account('missing_test')")).rows.length, 0);
    assert.equal((await db.query('select * from public.pure_admin_get_account_by_owner($1)', [owner])).rows[0].username, 'owner_test');
  } finally { await db.close(); }
});

test('account constraints require distinct normalized identities, valid roles, and a TEAM recovery mailbox', { timeout: 60000 }, async () => {
  const db = await database();
  try {
    await provision(db);
    await assert.rejects(db.query("insert into pure_admin.accounts(owner_hash,username,role) values($1,'OWNER_TEST','ADMIN')", [digest('uppercase')]), /check constraint/);
    await assert.rejects(db.query("insert into pure_admin.accounts(owner_hash,username,role) values($1,'owner_test','ADMIN')", [digest('duplicate')]), /duplicate key/);
    await assert.rejects(db.query("insert into pure_admin.accounts(owner_hash,username,role) values($1,'team_missing','TEAM')", [digest('missing-email')]), /check constraint/);
    await assert.rejects(db.query("insert into pure_admin.accounts(owner_hash,username,role,email) values($1,'bad_role','OWNER','test@example.test')", [digest('wrong-role')]), /check constraint/);
    await assert.rejects(db.query("insert into pure_admin.accounts(owner_hash,username,role,email) values($1,'bad_mail','TEAM',$2)", [digest('bad-mail'), 'one@example.test\r\nBcc:two@example.test']), /check constraint/);
    await assert.rejects(db.query("insert into pure_admin.accounts(owner_hash,username,role,email) values($1,'bad_mail','TEAM',$2)", [digest('bad-mail'), 'one@example.test,two@example.test']), /check constraint/);
  } finally { await db.close(); }
});

test('adding a username preserves the existing password and active owner session without granting unmapped sessions access', { timeout: 60000 }, async () => {
  const db = await database({ beforeAccounts: async db => {
    await db.query('insert into pure_admin.credentials(owner_hash,password_hash) values($1,$2)', [owner, password('a')]);
    assert.equal(await createSession(db, owner, 'existing-owner-session', password('a')), true);
  } });
  try {
    assert.equal((await db.query('select password_hash from pure_admin.credentials where owner_hash=$1', [owner])).rows[0].password_hash, password('a'));
    assert.equal((await resolve(db, 'existing-owner-session')).length, 0, 'no role is inferred for an unmapped owner');
    await db.query("insert into pure_admin.accounts(owner_hash,username,role) values($1,'owner_test','ADMIN')", [owner]);
    const session = (await resolve(db, 'existing-owner-session'))[0];
    assert.equal(session.username, 'owner_test');
    assert.equal(session.role, 'ADMIN');
    assert.equal(session.owner_hash, owner);
    assert.equal(await createSession(db, owner, 'same-password', password('a')), true);
    assert.equal(await createSession(db, owner, 'wrong-password', password('b')), false);
    const legacy = digest('unmapped-legacy');
    await db.query('insert into pure_admin.credentials(owner_hash,password_hash) values($1,$2)', [legacy, password('c')]);
    assert.equal(await createSession(db, legacy, 'legacy-compatible', password('c')), true, 'old deployment login remains functional during provisioning');
    assert.equal((await resolve(db, 'legacy-compatible')).length, 0, 'new role lookup denies unprovisioned account');
  } finally { await db.close(); }
});

test('session resolution uses current role and active state, and refuses expired or revoked sessions', { timeout: 60000 }, async () => {
  const db = await database();
  try {
    await provision(db);
    await db.exec('set role service_role');
    assert.equal(await createSession(db, owner, 'admin-active', password('a')), true);
    assert.equal(await createSession(db, team, 'team-active', password('b')), true);
    assert.equal((await resolve(db, 'team-active'))[0].role, 'TEAM');
    await db.query("update pure_admin.accounts set role='ADMIN' where owner_hash=$1", [team]);
    assert.equal((await resolve(db, 'team-active'))[0].role, 'ADMIN', 'session role is read from current account state');
    await db.query("update pure_admin.accounts set role='TEAM',active=false where owner_hash=$1", [team]);
    assert.equal((await resolve(db, 'team-active')).length, 0);
    assert.equal((await db.query("select * from public.pure_admin_get_account('team_test')")).rows.length, 0);
    assert.equal((await db.query('select * from public.pure_admin_get_account_by_owner($1)', [team])).rows.length, 0);
    assert.equal(await createSession(db, team, 'inactive-login', password('b')), false);
    assert.equal((await resolve(db, 'admin-active')).length, 1, 'disabling TEAM leaves ADMIN sessions usable');
    await db.query('select public.pure_admin_revoke_session($1)', [digest('admin-active')]);
    assert.equal((await resolve(db, 'admin-active')).length, 0);
    await db.query("insert into pure_admin.sessions(session_hash,owner_hash,created_at,expires_at) values($1,$2,now()-interval '8 days',now()-interval '1 day')", [digest('expired-admin'), owner]);
    assert.equal((await resolve(db, 'expired-admin')).length, 0);
  } finally { await db.close(); }
});

test('TEAM password reset is account-bound, single-use, atomic, and leaves ADMIN password and sessions intact', { timeout: 60000 }, async () => {
  const db = await database();
  try {
    await provision(db);
    await db.exec('set role service_role');
    assert.equal(await createSession(db, owner, 'admin-before-reset', password('a')), true);
    assert.equal(await createSession(db, team, 'team-before-reset', password('b')), true);
    assert.equal(await createSession(db, team, 'team-before-reset-2', password('b')), true);
    assert.equal(await resetRequest(db, team, 'team-reset'), 'created');
    assert.equal(await resetPassword(db, owner, 'team-reset', password('c'), 'wrong-owner-reset'), false);
    assert.equal((await db.query('select public.pure_admin_password_setup_valid($1,$2) valid', [digest('team-reset'), team])).rows[0].valid, true);
    await assert.rejects(resetPassword(db, team, 'team-reset', password('c'), 'admin-before-reset'), /duplicate key/);
    assert.equal((await db.query('select password_hash from pure_admin.credentials where owner_hash=$1', [team])).rows[0].password_hash, password('b'));
    assert.equal((await resolve(db, 'team-before-reset')).length, 1, 'failed reset rolls back session revocation');
    assert.equal(await resetPassword(db, team, 'team-reset', password('c'), 'team-after-reset'), true);
    assert.equal(await resetPassword(db, team, 'team-reset', password('d'), 'replayed-reset'), false);
    assert.equal((await resolve(db, 'team-before-reset')).length, 0);
    assert.equal((await resolve(db, 'team-before-reset-2')).length, 0);
    assert.equal((await resolve(db, 'team-after-reset'))[0].username, 'team_test');
    assert.equal((await resolve(db, 'admin-before-reset')).length, 1);
    assert.equal((await db.query('select password_hash from pure_admin.credentials where owner_hash=$1', [owner])).rows[0].password_hash, password('a'));
    assert.equal(await createSession(db, team, 'stale-password', password('b')), false);
    assert.equal(await createSession(db, team, 'current-password', password('c')), true);
    assert.equal(await createSession(db, owner, 'admin-unchanged-password', password('a')), true);
  } finally { await db.close(); }
});

test('an account disabled after a reset request cannot consume its proof or replace its credential', { timeout: 60000 }, async () => {
  const db = await database();
  try {
    await provision(db);
    assert.equal(await resetRequest(db, team, 'disabled-team-reset'), 'created');
    await db.query('update pure_admin.accounts set active=false where owner_hash=$1', [team]);
    assert.equal(await resetPassword(db, team, 'disabled-team-reset', password('d'), 'inactive-reset-session'), false);
    assert.equal((await db.query('select password_hash from pure_admin.credentials where owner_hash=$1', [team])).rows[0].password_hash, password('b'));
    assert.equal((await db.query('select consumed_at from pure_admin.login_requests where nonce_hash=$1', [digest('disabled-team-reset')])).rows[0].consumed_at, null);
    assert.equal((await resolve(db, 'inactive-reset-session')).length, 0);
  } finally { await db.close(); }
});
