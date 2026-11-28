'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { PGlite } = require('@electric-sql/pglite');
const migrationDir = path.join(__dirname, '../supabase/migrations');
const read = name => fs.readFileSync(path.join(migrationDir, name), 'utf8');
const digest = text => createHash('sha256').update(text).digest('hex');
const encoded = character => 'scrypt-v1$' + character.repeat(32) + '$' + character.repeat(128);
const owner = digest('management-owner'), team = digest('management-team'), second = digest('management-second');
const ownerSession = digest('owner-session'), teamSession = digest('team-session');

async function database() {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      alter default privileges in schema public grant execute on functions to anon, authenticated;`);
    for (const name of ['20261117192716_pure_passwordless_admin_sessions.sql',
      '20261117204240_pure_admin_password_setup.sql', '20261128213908_pure_admin_team_accounts.sql']) await db.exec(read(name));
    await db.query(`insert into pure_admin.accounts(owner_hash,username,role,email) values
      ($1,'owner_fixture','ADMIN',null),($2,'team_fixture','TEAM','team@example.test'),($3,'second_fixture','TEAM','second@example.test')`, [owner, team, second]);
    await db.query('insert into pure_admin.credentials(owner_hash,password_hash) values($1,$2),($3,$4),($5,$6)',
      [owner, encoded('a'), team, encoded('b'), second, encoded('c')]);
    for (const [hash, account, password] of [[ownerSession, owner, encoded('a')], [teamSession, team, encoded('b')]]) {
      await db.query("select public.pure_admin_create_password_session($1,$2,now()+interval '7 days',$3)", [hash, account, password]);
    }
    await db.exec(read('20261128220258_pure_admin_team_management.sql'));
    const accounts = (await db.query('select id,owner_hash from pure_admin.accounts')).rows;
    const ids = Object.fromEntries(accounts.map(row => [row.owner_hash, row.id]));
    await db.exec('set role service_role');
    return { db, ids };
  } catch (error) { await db.close(); throw error; }
}
async function manage(db, account, changes = {}, version = 1, actor = owner) {
  return (await db.query('select * from public.pure_admin_manage_team_account($1,$2,$3,$4,$5,$6)',
    [actor, account, version, changes.username ?? null, changes.email ?? null, changes.password ?? null])).rows[0];
}
async function view(db, target, actor = owner, session = ownerSession) {
  return (await db.query('select public.pure_admin_set_team_view($1,$2,$3) result', [actor, session, target])).rows[0].result;
}
async function resolve(db, session = ownerSession) {
  return (await db.query('select * from public.pure_admin_resolve_workspace_session($1)', [session])).rows[0];
}
async function login(db, name, account = team, password = encoded('b'), session = digest('new-login')) {
  return (await db.query("select public.pure_admin_create_account_password_session($1,$2,now()+interval '7 days',$3,$4) result",
    [session, account, password, name])).rows[0].result;
}
async function setup(db, label, name = 'team_fixture', email = 'team@example.test', account = team) {
  return (await db.query("select public.pure_admin_request_account_password_setup($1,$2,$3,now()+interval '30 minutes',$4,$5) result",
    [digest(label), account, digest(label + '-ip'), name, email])).rows[0].result;
}
async function audits(db) { return (await db.query('select * from pure_admin.team_account_audit order by created_at,id')).rows; }

test('staff management RPCs and append-only audits are service-role-only; existing account/session data survive migration', { timeout: 60000 }, async () => {
  const { db, ids } = await database();
  try {
    const signatures = ['pure_admin_resolve_workspace_session(text)', 'pure_admin_list_team_accounts(text)',
      'pure_admin_manage_team_account(text,uuid,integer,text,text,text)', 'pure_admin_set_team_view(text,text,uuid)',
      'pure_admin_create_account_password_session(text,text,timestamptz,text,text)',
      'pure_admin_request_account_password_setup(text,text,text,timestamptz,text,text)'];
    for (const role of ['anon', 'authenticated', 'service_role']) {
      for (const signature of signatures) assert.equal((await db.query("select has_function_privilege($1,$2,'EXECUTE') allowed", [role, 'public.' + signature])).rows[0].allowed, role === 'service_role');
      for (const operation of ['SELECT','INSERT','UPDATE','DELETE']) assert.equal((await db.query('select has_table_privilege($1,$2,$3) allowed', [role, 'pure_admin.team_account_audit', operation])).rows[0].allowed, role === 'service_role' && ['SELECT','INSERT'].includes(operation));
    }
    assert.equal((await db.query("select relrowsecurity from pg_class where oid='pure_admin.team_account_audit'::regclass")).rows[0].relrowsecurity, true);
    assert.ok((await db.query("select prosecdef from pg_proc where proname like 'pure_admin_%'")).rows.every(row => !row.prosecdef));
    assert.equal(new Set(Object.values(ids)).size, 3);
    assert.equal((await db.query('select password_hash from pure_admin.credentials where owner_hash=$1', [owner])).rows[0].password_hash, encoded('a'));
    const session = await resolve(db);
    assert.equal(session.owner_hash, owner); assert.equal(session.username, 'owner_fixture'); assert.equal(session.role, 'ADMIN');
    assert.equal(session.acting_as_id, null);
    assert.equal((await db.query('select * from public.pure_admin_resolve_session($1)', [ownerSession])).rows.length, 1, 'legacy resolver unchanged');
    const staff = (await db.query('select * from public.pure_admin_list_team_accounts($1)', [owner])).rows;
    assert.equal(staff.length, 2);
    assert.ok(staff.every(row => row.role === 'TEAM' && row.version === 1));
    assert.deepEqual(Object.keys(staff[0]).sort(), ['active','email','id','role','username','version']);
    await db.exec('reset role');
    for (const role of ['anon', 'authenticated']) {
      await db.exec('set role ' + role);
      await assert.rejects(db.query('select * from public.pure_admin_list_team_accounts($1)', [owner]), { code: '42501' });
      await assert.rejects(db.query('select * from pure_admin.team_account_audit'), { code: '42501' });
      await db.exec('reset role');
    }
  } finally { await db.close(); }
});

test('ADMIN profile/password changes are atomic, versioned, audit-safe, and revoke only target sessions and reset proofs', { timeout: 60000 }, async () => {
  const { db, ids } = await database();
  try {
    assert.equal(await setup(db, 'old-team-reset'), 'created');
    assert.equal(await view(db, ids[team]), true);
    const result = await manage(db, ids[team], { username: ' TEAM_RENAMED ', email: ' NEW@example.test ', password: encoded('d') });
    assert.equal(result.username, 'team_renamed'); assert.equal(result.email, 'new@example.test'); assert.equal(result.version, 2);
    assert.equal(result.role, 'TEAM'); assert.equal(result.active, true);
    assert.equal(await resolve(db, teamSession), undefined);
    const admin = await resolve(db);
    assert.equal(admin.owner_hash, owner); assert.equal(admin.role, 'ADMIN'); assert.equal(admin.acting_as_username, 'team_renamed');
    assert.equal((await db.query('select public.pure_admin_password_setup_valid($1,$2) valid', [digest('old-team-reset'), team])).rows[0].valid, false);
    assert.equal((await db.query('select password_hash from pure_admin.credentials where owner_hash=$1', [owner])).rows[0].password_hash, encoded('a'));
    assert.equal((await db.query('select password_hash from pure_admin.credentials where owner_hash=$1', [team])).rows[0].password_hash, encoded('d'));
    assert.equal(await login(db, 'team_renamed', team, encoded('b')), false);
    assert.equal(await login(db, 'team_renamed', team, encoded('d')), true);
    const log = (await audits(db)).find(row => row.action === 'team_account_updated');
    assert.equal(log.actor_account_id, ids[owner]); assert.equal(log.target_account_id, ids[team]);
    assert.deepEqual(log.changed_fields, ['username','email','password']);
    assert.doesNotMatch(JSON.stringify(log), /scrypt-v1|new@example|team_renamed/);
    assert.ok(!JSON.stringify(log).includes(owner) && !JSON.stringify(log).includes(team));
    assert.equal(await view(db, null), true);
    assert.equal((await resolve(db)).acting_as_id, null);
  } finally { await db.close(); }
});

test('TEAM and stale/nonactive actors cannot manage accounts, and ADMIN accounts cannot be targeted', { timeout: 60000 }, async () => {
  const { db, ids } = await database();
  try {
    await assert.rejects(manage(db, ids[team], { username: 'changed' }, 1, team), { code: '42501' });
    await assert.rejects(db.query('select * from public.pure_admin_list_team_accounts($1)', [team]), { code: '42501' });
    await assert.rejects(manage(db, ids[owner], { password: encoded('f') }), { code: 'P0002' });
    await assert.rejects(manage(db, '00000000-0000-4000-8000-000000000000', { username: 'changed' }), { code: 'P0002' });
    await db.query('update pure_admin.accounts set active=false where owner_hash=$1', [owner]);
    await assert.rejects(manage(db, ids[team], { username: 'changed' }), { code: '42501' });
    await assert.rejects(db.query('select * from public.pure_admin_list_team_accounts($1)', [owner]), { code: '42501' });
    assert.equal(await resolve(db), undefined);
    assert.equal((await audits(db)).length, 0);
    assert.equal((await resolve(db, teamSession)).role, 'TEAM');
  } finally { await db.close(); }
});

test('version conflicts, duplicate usernames, invalid values and no-op saves cannot partially change credentials or revoke sessions', { timeout: 60000 }, async () => {
  const { db, ids } = await database();
  try {
    const unchanged = await manage(db, ids[team], { username: 'TEAM_FIXTURE', email: 'team@example.test', password: encoded('b') });
    assert.equal(unchanged.version, 1); assert.ok(await resolve(db, teamSession)); assert.equal((await audits(db)).length, 0);
    await assert.rejects(manage(db, ids[team], { username: 'owner_fixture', password: encoded('d') }), { code: '23505' });
    await assert.rejects(manage(db, ids[team], { username: 'changed' }, 9), { code: '40001' });
    await assert.rejects(manage(db, ids[team], { username: 'changed' }, null), { code: '22023' });
    for (const changes of [{ username: 'bad user' }, { email: '' }, { email: 'one@example.test,two@example.test' }, { password: 'plaintext must never be stored' }]) {
      await assert.rejects(manage(db, ids[team], changes), { code: '22023' });
    }
    assert.equal((await db.query('select password_hash from pure_admin.credentials where owner_hash=$1', [team])).rows[0].password_hash, encoded('b'));
    assert.ok(await resolve(db, teamSession)); assert.equal((await audits(db)).length, 0);
    await manage(db, ids[team], { username: 'first_change' });
    await assert.rejects(manage(db, ids[team], { email: 'stale@example.test' }), { code: '40001' });
    assert.equal((await db.query('select email from pure_admin.accounts where owner_hash=$1', [team])).rows[0].email, 'team@example.test');
  } finally { await db.close(); }
});

test('delegated TEAM view keeps base ADMIN identity, isolates the partner session, audits transitions and safely returns', { timeout: 60000 }, async () => {
  const { db, ids } = await database();
  try {
    assert.equal(await view(db, ids[team]), true);
    let result = await resolve(db);
    assert.equal(result.owner_hash, owner); assert.equal(result.username, 'owner_fixture'); assert.equal(result.role, 'ADMIN');
    assert.equal(result.acting_as_id, ids[team]); assert.equal(result.acting_as_owner_hash, team); assert.equal(result.acting_as_username, 'team_fixture');
    const partner = await resolve(db, teamSession);
    assert.equal(partner.owner_hash, team); assert.equal(partner.role, 'TEAM'); assert.equal(partner.acting_as_id, null);
    assert.equal(await view(db, ids[team]), true);
    assert.equal((await audits(db)).length, 1, 'repeating the same view is idempotent');
    assert.equal(await view(db, ids[second]), true);
    result = await resolve(db); assert.equal(result.acting_as_id, ids[second]);
    assert.equal(await view(db, null), true);
    result = await resolve(db); assert.equal(result.acting_as_id, null); assert.equal(result.role, 'ADMIN');
    assert.equal((await audits(db)).filter(row => row.action === 'team_view_started').length, 2);
    assert.equal((await audits(db)).filter(row => row.action === 'team_view_stopped').length, 2);
    assert.equal((await db.query('select owner_hash from pure_admin.sessions where session_hash=$1', [ownerSession])).rows[0].owner_hash, owner);
    assert.ok(await resolve(db, teamSession));
  } finally { await db.close(); }
});

test('view mode requires a valid matching ADMIN session and active TEAM target; disabled/deleted target preserves ADMIN access', { timeout: 60000 }, async () => {
  const { db, ids } = await database();
  try {
    await assert.rejects(view(db, ids[team], team, teamSession), { code: '42501' });
    await assert.rejects(view(db, ids[team], owner, teamSession), { code: '42501' });
    await assert.rejects(view(db, ids[owner]), { code: 'P0002' });
    await assert.rejects(view(db, ids[team], owner, digest('missing-session')), { code: '42501' });
    await view(db, ids[team]);
    await db.query('update pure_admin.accounts set active=false where owner_hash=$1', [team]);
    let result = await resolve(db);
    assert.equal(result.role, 'ADMIN'); assert.equal(result.owner_hash, owner); assert.equal(result.acting_as_id, null);
    await assert.rejects(view(db, ids[team]), { code: 'P0002' });
    assert.equal(await view(db, null), true, 'ADMIN may leave view even if target was disabled');
    await view(db, ids[second]);
    await db.query('delete from pure_admin.accounts where owner_hash=$1', [second]);
    result = await resolve(db);
    assert.equal(result.role, 'ADMIN'); assert.equal(result.acting_as_id, null);
    assert.equal((await db.query('select acting_as_owner_hash from pure_admin.sessions where session_hash=$1', [ownerSession])).rows[0].acting_as_owner_hash, null);
    await db.query('select public.pure_admin_revoke_session($1)', [ownerSession]);
    assert.equal(await resolve(db), undefined);
    await assert.rejects(view(db, null), { code: '42501' });
  } finally { await db.close(); }
});

test('base actor demotion immediately removes delegated authority; a TEAM pointer cannot create an ADMIN role', { timeout: 60000 }, async () => {
  const { db, ids } = await database();
  try {
    await view(db, ids[team]);
    await db.query("update pure_admin.accounts set role='TEAM',email='former-owner@example.test' where owner_hash=$1", [owner]);
    const result = await resolve(db);
    assert.equal(result.role, 'TEAM'); assert.equal(result.owner_hash, owner); assert.equal(result.acting_as_id, null);
    await assert.rejects(view(db, null), { code: '42501' });
    await assert.rejects(manage(db, ids[team], { username: 'forbidden' }), { code: '42501' });
    await db.query('update pure_admin.sessions set acting_as_owner_hash=$1 where session_hash=$2', [owner, teamSession]);
    assert.equal((await resolve(db, teamSession)).role, 'TEAM');
    assert.equal((await resolve(db, teamSession)).acting_as_id, null);
  } finally { await db.close(); }
});

test('account-bound password login denies stale usernames and password hashes after management changes', { timeout: 60000 }, async () => {
  const { db, ids } = await database();
  try {
    const stale = (await db.query("select * from public.pure_admin_get_account('team_fixture')")).rows[0];
    assert.equal(await login(db, stale.username), true);
    await manage(db, ids[team], { username: 'new_username' });
    assert.equal(await login(db, stale.username, stale.owner_hash, encoded('b'), digest('stale-username-login')), false);
    assert.equal(await login(db, 'new_username', team, encoded('b'), digest('renamed-login')), true);
    await manage(db, ids[team], { password: encoded('e') }, 2);
    assert.equal(await login(db, 'new_username', team, encoded('b'), digest('stale-password-login')), false);
    assert.equal(await login(db, 'new_username', team, encoded('e'), digest('new-password-login')), true);
    await db.query('update pure_admin.accounts set active=false where owner_hash=$1', [team]);
    assert.equal(await login(db, 'new_username', team, encoded('e'), digest('inactive-login')), false);
  } finally { await db.close(); }
});

test('account-bound setup prevents old-mailbox and old-username snapshots from issuing usable reset links', { timeout: 60000 }, async () => {
  const { db, ids } = await database();
  try {
    assert.equal(await setup(db, 'issued-before-change'), 'created');
    const stale = (await db.query("select * from public.pure_admin_get_account('team_fixture')")).rows[0];
    await manage(db, ids[team], { email: 'new-mailbox@example.test' });
    assert.equal((await db.query('select public.pure_admin_password_setup_valid($1,$2) valid', [digest('issued-before-change'), team])).rows[0].valid, false);
    assert.equal(await setup(db, 'stale-mailbox', stale.username, stale.email), 'account_changed');
    assert.equal((await db.query('select count(*)::int count from pure_admin.login_requests where nonce_hash=$1', [digest('stale-mailbox')])).rows[0].count, 0);
    await db.query("update pure_admin.login_requests set created_at=now()-interval '2 minutes' where owner_hash=$1", [team]);
    assert.equal(await setup(db, 'new-mailbox', 'team_fixture', 'new-mailbox@example.test'), 'created');
    await manage(db, ids[team], { username: 'new_username' }, 2);
    assert.equal(await setup(db, 'stale-name', 'team_fixture', 'new-mailbox@example.test'), 'account_changed');
    assert.equal((await db.query('select public.pure_admin_password_setup_valid($1,$2) valid', [digest('new-mailbox'), team])).rows[0].valid, false);
    assert.equal(await setup(db, 'owner-null-mailbox', 'owner_fixture', null, owner), 'created', 'ADMIN env-fallback email snapshot is represented by null');
    assert.equal(await setup(db, 'wrong-owner-mailbox', 'owner_fixture', 'arbitrary@example.test', owner), 'account_changed');
  } finally { await db.close(); }
});
