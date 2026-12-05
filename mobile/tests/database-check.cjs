// Applies the release migrations to an in-memory copy of the deployed schema and
// exercises the access rules. Auth is stubbed; this is not a live Supabase project.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..', '..');
const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b';
const COACH = '00000000-0000-4000-8000-00000000000c';

(async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const { pg_trgm } = await import('@electric-sql/pglite/contrib/pg_trgm');
  const db = await PGlite.create({ extensions: { pg_trgm } });
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema extensions;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  `);
  await db.exec(fs.readFileSync(path.join(__dirname, 'fixtures/deployed_schema.sql'), 'utf8'));
  // Own-row policies standing in for the deployed ones.
  await db.exec(`
    alter table public.profiles enable row level security;
    create policy p_own on public.profiles for all to authenticated using (auth.uid() = id) with check (auth.uid() = id);
    alter table public.subscriptions enable row level security;
    create policy legacy_write on public.subscriptions for all to authenticated using (true) with check (true);
  `);
  const dir = path.join(root, 'supabase/migrations');
  const files = fs.readdirSync(dir).filter(f => f.startsWith('202612')).sort();
  for (const f of files) await db.exec(fs.readFileSync(path.join(dir, f), 'utf8'));
  for (const f of files) await db.exec(fs.readFileSync(path.join(dir, f), 'utf8'));

  let checks = 0;
  const as = async (uid, fn) => {
    await db.exec(`select set_config('test.uid', '${uid}', false); set role authenticated;`);
    try { return await fn(); } finally { await db.exec(`reset role; select set_config('test.uid', '', false);`); }
  };
  const one = async (sql) => (await db.query(sql)).rows[0];
  const rows = async (sql) => (await db.query(sql)).rows;
  const test = async (name, fn) => { await fn(); checks++; console.log('PASS ' + name); };

  await db.exec(`
    insert into auth.users values ('${A}','a@example.test'), ('${B}','b@example.test'), ('${COACH}','c@example.test');
    insert into public.profiles (id,email,name,weight_kg,goal_weight,subscription,is_vip)
      values ('${A}','a@example.test','Amina',70,65,'free',false), ('${B}','b@example.test','Brian',80,75,'free',false),
             ('${COACH}','c@example.test','Coach',60,60,'free',false);
    update public.profiles set role='coach' where id='${COACH}';
  `);
  const entitlement = uid => as(uid, async () => (await one('select public.get_entitlement() as e')).e);

  await test('migrations apply twice without error', async () => assert.ok(files.length >= 6));

  await test('members cannot promote themselves', async () => {
    await as(A, () => db.exec(`update public.profiles set role='admin', premium_override=true, is_vip=true, subscription='annual', name='Amina K' where id='${A}'`));
    const p = await one(`select role, premium_override, is_vip, subscription, name from public.profiles where id='${A}'`);
    assert.deepEqual([p.role, p.premium_override, p.is_vip, p.subscription, p.name], ['member', false, false, 'free', 'Amina K']);
  });

  await test('members cannot create or edit subscriptions, even with an old permissive policy', async () => {
    await assert.rejects(as(A, () => db.exec(`insert into public.subscriptions (user_id,plan,status) values ('${A}','annual','active')`)), /permission denied|row-level/);
    await db.exec(`insert into public.subscriptions (user_id,plan,status,currency,amount) values ('${B}','monthly','pending','UGX',38000)`);
    await assert.rejects(as(B, () => db.exec(`update public.subscriptions set status='active'`)), /permission denied/);
  });

  await test('a member sees only their own subscription rows', async () => {
    assert.equal((await as(A, () => rows('select * from public.subscriptions'))).length, 0);
    assert.equal((await as(B, () => rows('select * from public.subscriptions'))).length, 1);
  });

  await test('trial starts once and cannot be restarted or pushed later', async () => {
    assert.equal((await entitlement(A)).status, 'none');
    await as(A, () => db.exec(`select public.start_trial(now() - interval '8 days')`));
    await as(A, () => db.exec(`select public.start_trial(now())`));
    assert.equal((await entitlement(A)).status, 'expired_trial');
    await assert.rejects(as(A, () => db.exec(`delete from public.trials`)), /permission denied/);
  });

  await test('has_premium follows trial, paid, role and override', async () => {
    const premium = async uid => (await one(`select public.has_premium('${uid}') as v`)).v;
    assert.equal(await premium(A), false);
    assert.equal(await premium(COACH), true);
    await db.exec(`update public.profiles set role='owner_test' where id='${A}'`);
    assert.equal(await premium(A), true);
    await db.exec(`update public.profiles set role='member', premium_override=true where id='${A}'`);
    assert.equal(await premium(A), true);
    await db.exec(`update public.profiles set premium_override=false where id='${A}'`);
    await db.exec(`update public.subscriptions set status='active', paid_at=now(), next_billing_date=now()+interval '1 month' where user_id::text='${B}'`);
    assert.equal(await premium(B), true);
    assert.equal((await entitlement(B)).status, 'active');
    await db.exec(`update public.subscriptions set next_billing_date=now()-interval '1 day' where user_id::text='${B}'`);
    assert.equal(await premium(B), false);
    await db.exec(`update public.subscriptions set next_billing_date=now()+interval '1 month' where user_id::text='${B}'`);
  });

  await test('one member cannot probe another member for premium', async () => {
    assert.equal(await as(A, async () => (await one(`select public.has_premium('${COACH}') as v`)).v), false);
  });

  await test('coach functions refuse members and answer staff', async () => {
    for (const call of ['coach_members()', 'coach_payments()', 'coach_summary()', `coach_member_detail('${B}')`]) {
      await assert.rejects(as(A, () => db.query(`select * from public.${call}`)), /Coach access required/);
    }
    await db.exec(`insert into public.food_logs (user_id,date,meal,food_name,calories) values ('${B}',current_date,'lunch','Matoke',200), ('${B}',current_date-1,'lunch','Matoke',200)`);
    const members = await as(COACH, () => rows('select * from public.coach_members()'));
    assert.equal(members.length, 2);
    const brian = members.find(m => m.id === B);
    assert.deepEqual([brian.streak, brian.subscription_status], [2, 'paid']);
    const summary = await as(COACH, async () => (await one('select public.coach_summary() as s')).s);
    assert.deepEqual([summary.total, summary.active_week, summary.inactive, summary.paying], [2, 1, 1, 1]);
    assert.equal(Number(summary.revenue_month.UGX), 38000);
    const detail = await as(COACH, async () => (await one(`select public.coach_member_detail('${B}', 7) as d`)).d);
    assert.equal(detail.intake.length, 2);
  });

  await test('members cannot forge coach messages; the coach can reply', async () => {
    await assert.rejects(as(A, () => db.exec(`insert into public.messages (user_id,sender,text,is_ai,read) values ('${A}','coach','fake',false,false)`)), /row-level/);
    await as(A, () => db.exec(`insert into public.messages (user_id,sender,text,is_ai,read) values ('${A}','client','hi',false,false), ('${A}','coach','auto',true,true)`));
    await as(COACH, () => db.exec(`insert into public.messages (user_id,sender,text,is_ai,read) values ('${A}','coach','hello',false,false)`));
    assert.equal((await as(B, () => rows('select * from public.messages'))).length, 0);
    assert.equal((await as(COACH, () => rows('select * from public.messages'))).length, 3);
  });

  await test('weight logs are owner-only, two decimals, and the start weight is fixed', async () => {
    await as(A, () => db.exec(`insert into public.weight_logs (user_id,date,weight_kg) values ('${A}',current_date,69.456)`));
    assert.equal(Number((await one('select weight_kg from public.weight_logs')).weight_kg), 69.46);
    assert.equal((await as(B, () => rows('select * from public.weight_logs'))).length, 0);
    await as(A, () => db.exec(`update public.profiles set weight_kg=68, start_weight_kg=999 where id='${A}'`));
    assert.equal(Number((await one(`select start_weight_kg from public.profiles where id='${A}'`)).start_weight_kg), 70);
  });

  await test('food search finds staples and African foods, ranked', async () => {
    const search = async q => (await as(A, () => rows(`select name from public.search_foods('${q}')`))).map(r => r.name);
    assert.equal((await search('fried egg'))[0], 'Fried egg');
    assert.equal((await search('FRIED EGGS'))[0], 'Fried egg');
    assert.ok((await search('chapati')).some(n => /chapati/i.test(n)));
    assert.ok((await search('matoke')).length > 0);
    assert.ok((await search('ugali')).some(n => /ugali/i.test(n)));
    assert.ok((await search('chiken')).some(n => /chicken/i.test(n)));
    assert.equal((await search('zzqxv')).length, 0);
    assert.equal((await search('')).length, 0);
  });

  await test('push tokens are private and validated', async () => {
    await as(A, () => db.exec(`select public.register_push_token('ExponentPushToken[abc]')`));
    assert.equal((await as(B, () => rows('select * from public.push_tokens'))).length, 0);
    await assert.rejects(as(A, () => db.exec(`select public.register_push_token('nonsense')`)), /Invalid push token/);
  });

  await test('only staff can award the coach badge, once', async () => {
    const award = uid => as(uid, async () => (await one(`select public.wegofit_coach_award_badge('${B}', 'tinabarks_choice') as r`)).r);
    await assert.rejects(award(A), /Coach access required/);
    assert.equal((await award(COACH)).status, 'awarded');
    assert.equal((await award(COACH)).status, 'already_awarded');
  });

  await test('deleting the auth user removes their rows only', async () => {
    await db.exec(`delete from auth.users where id='${A}'`);
    for (const t of ['profiles', 'messages', 'weight_logs', 'trials', 'push_tokens']) {
      const column = t === 'profiles' ? 'id' : 'user_id';
      assert.equal((await rows(`select * from public.${t} where ${column}='${A}'`)).length, 0, t);
    }
    assert.equal((await rows(`select * from public.food_logs where user_id='${B}'`)).length, 2);
  });

  console.log(checks + ' database checks passed on an in-memory copy of the deployed schema.');
  await db.close();
})().catch(error => { console.error(error); process.exit(1); });
