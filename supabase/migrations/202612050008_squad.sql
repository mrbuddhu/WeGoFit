-- G: Squad comments, pinning, likes and a leaderboard built from logged records.
-- The deployed project has no squad_comments table and no pinned column.
-- Replaces the squad_feed access rules with a known, narrow set.

alter table public.squad_feed
  add column if not exists is_pinned boolean not null default false,
  add column if not exists is_coach boolean not null default false,
  add column if not exists comments integer not null default 0;
alter table public.squad_feed alter column likes set default 0;
alter table public.squad_feed alter column liked_by set default '{}';

create table if not exists public.squad_comments (
  id            uuid primary key default gen_random_uuid(),
  post_id       uuid not null references public.squad_feed(id) on delete cascade,
  user_id       uuid not null references auth.users(id) on delete cascade,
  user_name     text,
  user_initials text,
  is_coach      boolean not null default false,
  content       text not null check (char_length(btrim(content)) between 1 and 1000),
  created_at    timestamptz not null default now()
);
create index if not exists squad_comments_post_idx on public.squad_comments (post_id, created_at);

-- Drop whatever policies exist so none of them can widen the ones below.
do $$
declare p record;
begin
  for p in select policyname, tablename from pg_policies
           where schemaname = 'public' and tablename in ('squad_feed','squad_comments')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

alter table public.squad_feed enable row level security;
create policy squad_feed_read on public.squad_feed for select to authenticated using (true);
create policy squad_feed_insert on public.squad_feed for insert to authenticated with check (user_id = auth.uid());
create policy squad_feed_update on public.squad_feed for update to authenticated
  using (user_id = auth.uid() or public.is_staff()) with check (user_id = auth.uid() or public.is_staff());
create policy squad_feed_delete on public.squad_feed for delete to authenticated
  using (user_id = auth.uid() or public.is_staff());

alter table public.squad_comments enable row level security;
create policy squad_comments_read on public.squad_comments for select to authenticated using (true);
create policy squad_comments_insert on public.squad_comments for insert to authenticated with check (user_id = auth.uid());
create policy squad_comments_delete on public.squad_comments for delete to authenticated
  using (user_id = auth.uid() or public.is_staff());
revoke update on public.squad_comments from anon, authenticated;

-- Members cannot fake the coach badge, another name, pins or counters.
-- SECURITY INVOKER on purpose: the definer functions below pass through.
create or replace function public.protect_squad_post()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user not in ('anon','authenticated') then return new; end if;
  if tg_op = 'INSERT' then
    new.likes := 0;
    new.liked_by := '{}';
    new.comments := 0;
    new.is_pinned := false;
    new.is_coach := public.is_staff();
    new.created_at := now() at time zone 'utc';
    if not new.is_coach then
      new.user_name := coalesce((select nullif(btrim(name), '') from public.profiles where id = auth.uid()), new.user_name);
    end if;
    return new;
  end if;
  new.id := old.id;
  new.user_id := old.user_id;
  new.user_name := old.user_name;
  new.user_initials := old.user_initials;
  new.is_coach := old.is_coach;
  new.likes := old.likes;
  new.liked_by := old.liked_by;
  new.comments := old.comments;
  new.created_at := old.created_at;
  if not public.is_staff() then new.is_pinned := old.is_pinned; end if;
  if old.user_id is distinct from auth.uid() then
    new.content := old.content;
    new.post_type := old.post_type;
    new.edited := old.edited;
    new.edited_at := old.edited_at;
  end if;
  return new;
end $$;
drop trigger if exists protect_squad_post on public.squad_feed;
create trigger protect_squad_post before insert or update on public.squad_feed
  for each row execute function public.protect_squad_post();

create or replace function public.protect_squad_comment()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user not in ('anon','authenticated') then return new; end if;
  new.is_coach := public.is_staff();
  new.created_at := now();
  if not new.is_coach then
    new.user_name := coalesce((select nullif(btrim(name), '') from public.profiles where id = auth.uid()), new.user_name);
  end if;
  return new;
end $$;
drop trigger if exists protect_squad_comment on public.squad_comments;
create trigger protect_squad_comment before insert on public.squad_comments
  for each row execute function public.protect_squad_comment();

create or replace function public.count_squad_comments()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_post uuid := case when tg_op = 'DELETE' then old.post_id else new.post_id end;
begin
  update public.squad_feed
     set comments = (select count(*) from public.squad_comments where post_id = v_post)
   where id = v_post;
  return null;
end $$;
drop trigger if exists count_squad_comments on public.squad_comments;
create trigger count_squad_comments after insert or delete on public.squad_comments
  for each row execute function public.count_squad_comments();

-- Liking changes someone else's post, so it goes through this function only.
create or replace function public.toggle_squad_like(p_post uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_me text := auth.uid()::text;
  v_by text[];
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  select coalesce(liked_by, '{}') into v_by from public.squad_feed where id = p_post for update;
  if not found then raise exception 'Post not found'; end if;
  v_by := case when v_me = any(v_by) then array_remove(v_by, v_me) else array_append(v_by, v_me) end;
  update public.squad_feed set liked_by = v_by, likes = cardinality(v_by) where id = p_post;
  return jsonb_build_object('likes', cardinality(v_by), 'liked', v_me = any(v_by));
end $$;
revoke all on function public.toggle_squad_like(uuid) from public, anon;
grant execute on function public.toggle_squad_like(uuid) to authenticated;

-- Points come from what members logged, with a daily cap on each kind:
--   meal logged 10 (up to 4 meals), workout of 5+ minutes 50 (up to 2),
--   2 L of water 20, sleep logged 15, a Squad post 25, every 7th day in a row 100.
-- Only members appear. Names are shortened to first name and last initial.
create or replace function public.squad_leaderboard(p_period text default 'week')
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_today date := (now() at time zone 'Africa/Kampala')::date;
  v_since date;
  v_result jsonb;
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  v_since := case p_period
    when 'week' then date_trunc('week', v_today)::date
    when 'month' then date_trunc('month', v_today)::date
    when 'all' then date '2000-01-01'
  end;
  if v_since is null then raise exception 'Unknown period'; end if;

  with members as (
    select id, name from public.profiles where coalesce(role, 'member') = 'member'
  ), activity as (
    select user_id, date as d from public.food_logs where date <= v_today
    union select user_id, date from public.exercise_logs where date <= v_today
    union select user_id, date from public.water_logs where date <= v_today and litres > 0
    union select user_id, date from public.sleep_logs where date <= v_today
  ), numbered as (
    select user_id, d, d - (row_number() over (partition by user_id order by d))::int as island
    from activity
  ), runs as (
    select user_id, d, island, row_number() over (partition by user_id, island order by d) as day_in_run
    from numbered
  ), streaks as (
    select user_id, count(*)::int as streak from runs
    group by user_id, island having max(d) >= v_today - 1
  ), earned as (
    select user_id, date as d, 10 * least(count(distinct meal), 4) as pts
      from public.food_logs group by user_id, date
    union all
    select user_id, date, 50 * least(count(*), 2) from public.exercise_logs
      where duration_min >= 5 group by user_id, date
    union all
    select user_id, date, 20 from public.water_logs group by user_id, date having max(litres) >= 2
    union all
    select user_id, date, 15 from public.sleep_logs group by user_id, date
    union all
    select distinct user_id, ((created_at at time zone 'utc') at time zone 'Africa/Kampala')::date, 25
      from public.squad_feed
    union all
    select user_id, d, 100 from runs where day_in_run % 7 = 0
  ), totals as (
    select m.id as user_id, m.name, sum(e.pts)::int as points
    from earned e join members m on m.id = e.user_id
    where e.d between v_since and v_today
    group by m.id, m.name
    having sum(e.pts) > 0
  ), ranked as (
    select t.user_id, t.points, coalesce(s.streak, 0) as streak,
      (rank() over (order by t.points desc))::int as position,
      case
        when coalesce(btrim(t.name), '') = '' or t.name like '%@%' then 'Member'
        else split_part(btrim(t.name), ' ', 1) ||
          case when btrim(t.name) like '% %'
            then ' ' || upper(left(regexp_replace(btrim(t.name), '^.*\s', ''), 1)) || '.'
            else '' end
      end as name
    from totals t left join streaks s on s.user_id = t.user_id
  )
  select jsonb_build_object(
    'members', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', user_id, 'name', name, 'points', points,
                                          'streak', streak, 'rank', position)
                       order by position, streak desc, user_id)
      from (select * from ranked order by position, streak desc, user_id limit 50) top), '[]'::jsonb),
    'me', (select jsonb_build_object('points', points, 'streak', streak, 'rank', position)
           from ranked where user_id = v_me),
    'stats', jsonb_build_object(
      'active_members', (select count(*) from ranked),
      'total_points', (select coalesce(sum(points), 0) from ranked),
      'workouts', (select count(*) from public.exercise_logs x join members m on m.id = x.user_id
                   where x.date between v_since and v_today)),
    'challenge_counts', coalesce((
      select jsonb_object_agg(challenge_id, joined)
      from (select challenge_id, count(distinct user_id) as joined from public.challenge_progress
            where challenge_id is not null group by challenge_id) c), '{}'::jsonb)
  ) into v_result;
  return v_result;
end $$;
revoke all on function public.squad_leaderboard(text) from public, anon;
grant execute on function public.squad_leaderboard(text) to authenticated;
