-- Phase 5: weight tracker. weight_logs already exists with data, so alter it in place.
-- "date" stays because the app's sync writes it.

create table if not exists public.weight_logs (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null references auth.users(id) on delete cascade,
  date      date not null default current_date,
  weight_kg numeric(5,2) not null,
  logged_at timestamptz default now()
);
alter table public.weight_logs add column if not exists logged_at timestamptz default now();
alter table public.weight_logs alter column logged_at set default now();

do $$
begin
  -- Convert only when every stored value fits numeric(5,2); never discard data.
  if not exists (select 1 from public.weight_logs where weight_kg >= 1000 or weight_kg is null) then
    alter table public.weight_logs alter column weight_kg type numeric(5,2);
    alter table public.weight_logs alter column weight_kg set not null;
  else
    raise notice 'weight_logs has null or out-of-range values; column type left unchanged';
  end if;
end $$;

-- Starting weight captured once at sign-up (the profile weight changes with each log).
alter table public.profiles add column if not exists start_weight_kg numeric(5,2);
update public.profiles p set start_weight_kg = coalesce(
  (select w.weight_kg from public.weight_logs w where w.user_id = p.id order by w.date limit 1),
  case when p.weight_kg > 0 and p.weight_kg < 1000 then p.weight_kg end)
where p.start_weight_kg is null;

create or replace function public.keep_start_weight()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' and old.start_weight_kg is not null then
    new.start_weight_kg := old.start_weight_kg;
  elsif new.start_weight_kg is null and new.weight_kg > 0 and new.weight_kg < 1000 then
    new.start_weight_kg := new.weight_kg;
  end if;
  return new;
end $$;
drop trigger if exists keep_start_weight on public.profiles;
create trigger keep_start_weight before insert or update on public.profiles
  for each row execute function public.keep_start_weight();

-- Owner-only. Coaches read through coach_member_detail().
do $$
declare pol record;
begin
  for pol in select policyname from pg_policies where schemaname = 'public' and tablename = 'weight_logs' loop
    execute format('drop policy %I on public.weight_logs', pol.policyname);
  end loop;
end $$;
alter table public.weight_logs enable row level security;
create policy weight_logs_own on public.weight_logs for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
