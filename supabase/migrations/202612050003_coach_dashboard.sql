-- B3: coach dashboard. All cross-member reads go through definer functions that
-- check the caller's role. No service key in the app.

create or replace function public.require_staff()
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then
    raise exception 'Coach access required' using errcode = '42501';
  end if;
end $$;
revoke all on function public.require_staff() from public, anon;
grant execute on function public.require_staff() to authenticated;

create or replace function public.coach_members()
returns table (
  id uuid, name text, email text, goal text,
  current_weight double precision, goal_weight double precision,
  streak integer, last_active date, subscription_status text, plan text, joined timestamptz
)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_staff();
  return query
  with days as (
    select f.user_id, f.date from public.food_logs f
    union select e.user_id, e.date from public.exercise_logs e
    union select w.user_id, w.date from public.water_logs w
    union select s.user_id, s.date from public.sleep_logs s
    union select g.user_id, g.date from public.weight_logs g
  ),
  runs as (
    select d.user_id, d.date,
           d.date - (row_number() over (partition by d.user_id order by d.date))::int as grp
    from days d where d.date <= current_date
  ),
  grouped as (
    select r.user_id, max(r.date) as end_date, count(*)::int as len from runs r group by r.user_id, r.grp
  ),
  last_day as (select r.user_id, max(r.date) as last_active from runs r group by r.user_id)
  select p.id, p.name::text, p.email::text, p.goal::text,
    p.weight_kg::double precision, p.goal_weight::double precision,
    coalesce((select g.len from grouped g where g.user_id = p.id and g.end_date >= current_date - 1
              order by g.end_date desc limit 1), 0),
    l.last_active,
    case
      when public.has_paid_subscription(p.id) then 'paid'
      when p.role = 'owner_test' or p.premium_override then 'comped'
      when t.started_at > now() - make_interval(days => public.trial_days()) then 'trial'
      when t.started_at is not null
        or exists (select 1 from public.subscriptions s where s.user_id::text = p.id::text and s.status = 'active')
        then 'expired'
      else 'none'
    end,
    (select s.plan::text from public.subscriptions s where s.user_id::text = p.id::text
       order by s.created_at desc limit 1),
    p.created_at::timestamptz
  from public.profiles p
  left join last_day l on l.user_id = p.id
  left join public.trials t on t.user_id = p.id
  where p.role not in ('coach','admin')
  order by l.last_active desc nulls last, p.name;
end $$;

create or replace function public.coach_payments()
returns table (
  user_id text, name text, email text, plan text, status text,
  amount numeric, currency text, paid_at timestamptz, created_at timestamptz
)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_staff();
  return query
  select s.user_id::text, p.name::text, coalesce(p.email, s.email)::text, s.plan::text, s.status::text,
         s.amount::numeric, s.currency::text, s.paid_at::timestamptz, s.created_at::timestamptz
  from public.subscriptions s
  left join public.profiles p on p.id::text = s.user_id::text
  order by coalesce(s.paid_at, s.created_at) desc
  limit 500;
end $$;

-- Revenue is reported per currency; the two are never added together.
create or replace function public.coach_summary()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  perform public.require_staff();
  select jsonb_build_object(
    'total', count(*),
    'active_week', count(*) filter (where m.last_active >= current_date - 6),
    'inactive', count(*) filter (where m.last_active is null or m.last_active < current_date - 6),
    'paying', count(*) filter (where m.subscription_status = 'paid'),
    'revenue_month', coalesce((
      select jsonb_object_agg(r.currency, r.total) from (
        select s.currency, sum(s.amount) as total from public.subscriptions s
        where s.status = 'active' and s.paid_at >= date_trunc('month', now())
        group by s.currency
      ) r), '{}'::jsonb)
  ) into v
  from public.coach_members() m;
  return v;
end $$;

create or replace function public.coach_member_detail(p_member uuid, p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_from date := current_date - least(greatest(p_days, 1), 90) + 1;
begin
  perform public.require_staff();
  return jsonb_build_object(
    'weights', coalesce((select jsonb_agg(jsonb_build_object('date', w.date, 'weight_kg', w.weight_kg) order by w.date)
                         from public.weight_logs w where w.user_id = p_member), '[]'::jsonb),
    'workouts', coalesce((select jsonb_agg(jsonb_build_object('date', e.date, 'name', e.name,
                            'duration_min', e.duration_min, 'calories', e.calories_burned) order by e.date desc)
                         from public.exercise_logs e where e.user_id = p_member and e.date >= v_from), '[]'::jsonb),
    'intake', coalesce((select jsonb_agg(jsonb_build_object('date', d.date, 'calories', d.total) order by d.date)
                         from (select f.date, sum(f.calories) as total from public.food_logs f
                               where f.user_id = p_member and f.date >= v_from group by f.date) d), '[]'::jsonb)
  );
end $$;

do $$
declare f text;
begin
  foreach f in array array['coach_members()','coach_payments()','coach_summary()','coach_member_detail(uuid, integer)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Chat: members see their own thread; staff see and reply to any thread.
alter table public.messages enable row level security;
drop policy if exists messages_member_select on public.messages;
create policy messages_member_select on public.messages for select to authenticated using (auth.uid() = user_id);
drop policy if exists messages_member_insert on public.messages;
create policy messages_member_insert on public.messages for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists messages_staff_select on public.messages;
create policy messages_staff_select on public.messages for select to authenticated using (public.is_staff());
drop policy if exists messages_staff_insert on public.messages;
create policy messages_staff_insert on public.messages for insert to authenticated
  with check (public.is_staff() and sender = 'coach');
drop policy if exists messages_staff_update on public.messages;
create policy messages_staff_update on public.messages for update to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- Restrictive, so it applies even if an older deployed policy is broader:
-- a member cannot forge a message that looks like it was typed by the coach.
drop policy if exists messages_no_forged_coach on public.messages;
create policy messages_no_forged_coach on public.messages as restrictive for insert to authenticated
  with check (sender <> 'coach' or is_ai or public.is_staff());
