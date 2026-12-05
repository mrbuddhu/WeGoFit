-- B1 / H1 / H2: roles, server-side entitlements, plan prices, locked-down subscriptions.
-- Written against the deployed schema (subscriptions.user_id may be text, so compare as text).
-- Tightens access only.

alter table public.profiles
  add column if not exists role text not null default 'member',
  add column if not exists premium_override boolean not null default false;
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('member','coach','admin','owner_test'));

-- Users may edit their own profile, but never the columns that grant access.
-- SECURITY INVOKER on purpose: current_user is the API role for client requests,
-- and the owner for SQL editor, service role and definer functions.
create or replace function public.protect_profile_privileges()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('anon','authenticated') then
    if tg_op = 'INSERT' then
      new.role := 'member';
      new.premium_override := false;
      new.subscription := 'free';
      new.is_vip := false;
    else
      new.role := old.role;
      new.premium_override := old.premium_override;
      new.subscription := old.subscription;
      new.is_vip := old.is_vip;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists protect_profile_privileges on public.profiles;
create trigger protect_profile_privileges before insert or update on public.profiles
  for each row execute function public.protect_profile_privileges();

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('coach','admin'));
$$;
revoke all on function public.is_staff() from public, anon;
grant execute on function public.is_staff() to authenticated, service_role;

-- Columns present in the deployed project but missing from older migrations.
alter table public.subscriptions
  add column if not exists end_date timestamptz,
  add column if not exists paid_at timestamptz,
  add column if not exists next_billing_date timestamptz;

-- The live check does not allow 'failed', which the payment notification records.
alter table public.subscriptions drop constraint if exists subscriptions_status_check;
alter table public.subscriptions add constraint subscriptions_status_check
  check (status in ('pending','active','expired','cancelled','failed'));

-- Server-side trial, one per account.
create table if not exists public.trials (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  started_at timestamptz not null default now()
);
alter table public.trials enable row level security;
drop policy if exists trials_select_own on public.trials;
create policy trials_select_own on public.trials for select to authenticated using (auth.uid() = user_id);
revoke insert, update, delete on public.trials from anon, authenticated;

-- p_device_start honours a trial already started on a phone by an older build.
-- It can only move the start earlier, never later.
create or replace function public.start_trial(p_device_start timestamptz default null)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare v_start timestamptz;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  insert into public.trials (user_id, started_at)
  values (auth.uid(), least(coalesce(p_device_start, now()), now()))
  on conflict (user_id) do nothing;
  select started_at into v_start from public.trials where user_id = auth.uid();
  return v_start;
end $$;
revoke all on function public.start_trial(timestamptz) from public, anon;
grant execute on function public.start_trial(timestamptz) to authenticated;

create or replace function public.trial_days()
returns integer language sql immutable as $$ select 7 $$;

create or replace function public.has_paid_subscription(uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.subscriptions s
    where s.user_id::text = uid::text
      and s.status = 'active'
      and s.plan in ('monthly','annual')
      and coalesce(
            s.next_billing_date,
            s.end_date,
            coalesce(s.paid_at, s.updated_at, s.created_at)
              + case when s.plan = 'annual' then interval '1 year' else interval '1 month' end
          ) > now()
  );
$$;
revoke all on function public.has_paid_subscription(uuid) from public, anon, authenticated;
grant execute on function public.has_paid_subscription(uuid) to service_role;

create or replace function public.has_premium(uid uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  -- A signed-in user may ask about themselves; staff and the server may ask about anyone.
  if auth.uid() is not null and auth.uid() <> uid and not public.is_staff() then
    return false;
  end if;
  return public.has_paid_subscription(uid)
    or exists (select 1 from public.profiles p where p.id = uid
               and (p.role in ('coach','admin','owner_test') or p.premium_override))
    or exists (select 1 from public.trials t where t.user_id = uid
               and t.started_at > now() - make_interval(days => public.trial_days()));
end $$;
revoke all on function public.has_premium(uuid) from public, anon;
grant execute on function public.has_premium(uuid) to authenticated, service_role;

-- One call gives the app everything it needs for gating.
create or replace function public.get_entitlement()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_override boolean;
  v_start timestamptz;
  v_days integer;
  v_status text;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  select role, premium_override into v_role, v_override from public.profiles where id = v_uid;
  select started_at into v_start from public.trials where user_id = v_uid;
  v_days := case when v_start is null then null else floor(extract(epoch from now() - v_start) / 86400)::int end;
  v_status := case
    when public.has_paid_subscription(v_uid)
      or coalesce(v_role,'member') in ('coach','admin','owner_test')
      or coalesce(v_override,false) then 'active'
    when v_start is not null and v_days < public.trial_days() then 'trial'
    when v_start is not null then 'expired_trial'
    else 'none'
  end;
  return jsonb_build_object(
    'status', v_status,
    'has_premium', public.has_premium(v_uid),
    'role', coalesce(v_role,'member'),
    'trial_days_elapsed', coalesce(v_days, 0)
  );
end $$;
revoke all on function public.get_entitlement() from public, anon;
grant execute on function public.get_entitlement() to authenticated;

-- H1: one place to change prices. The payment function reads from here.
create table if not exists public.plan_prices (
  plan     text not null check (plan in ('monthly','annual')),
  currency text not null check (currency in ('UGX','USD')),
  amount   numeric(12,2) not null check (amount > 0),
  primary key (plan, currency)
);
insert into public.plan_prices (plan, currency, amount) values
  ('monthly','UGX',38000), ('annual','UGX',300000),
  ('monthly','USD',9.99),  ('annual','USD',79.99)
on conflict (plan, currency) do nothing;
alter table public.plan_prices enable row level security;
drop policy if exists plan_prices_read on public.plan_prices;
create policy plan_prices_read on public.plan_prices for select to anon, authenticated using (true);
revoke insert, update, delete on public.plan_prices from anon, authenticated;

-- H2: only the server writes subscriptions. Drop every existing policy, since the
-- deployed ones may differ from the repository and any write policy is a bypass.
do $$
declare pol record;
begin
  for pol in select policyname from pg_policies where schemaname = 'public' and tablename = 'subscriptions' loop
    execute format('drop policy %I on public.subscriptions', pol.policyname);
  end loop;
end $$;
alter table public.subscriptions enable row level security;
create policy subscriptions_select_own on public.subscriptions
  for select to authenticated using (user_id::text = auth.uid()::text);
revoke insert, update, delete on public.subscriptions from anon, authenticated;
create index if not exists subscriptions_order_idx on public.subscriptions (pesapal_order_id);
