-- A1: make every per-user table follow the auth account when it is deleted.
-- NOT VALID keeps existing orphan rows from blocking the migration; cascades still apply.
do $$
declare
  t text;
  col text;
  coltype text;
  c record;
begin
  foreach t in array array[
    'profiles','food_logs','exercise_logs','water_logs','weight_logs','sleep_logs','meal_plans',
    'messages','support_tickets','badges_earned','user_points','challenge_progress','squad_feed',
    'trials','push_tokens'
  ] loop
    if to_regclass('public.' || t) is null then continue; end if;
    col := case when t = 'profiles' then 'id' else 'user_id' end;
    select data_type into coltype from information_schema.columns
      where table_schema = 'public' and table_name = t and column_name = col;
    -- Non-uuid owner columns cannot take a foreign key; the delete-account function clears them.
    if coltype is distinct from 'uuid' then continue; end if;
    for c in
      select con.conname from pg_constraint con
      join pg_attribute a on a.attrelid = con.conrelid and a.attnum = any(con.conkey)
      where con.contype = 'f' and con.conrelid = ('public.' || t)::regclass and a.attname = col
    loop
      execute format('alter table public.%I drop constraint %I', t, c.conname);
    end loop;
    execute format(
      'alter table public.%I add constraint %I foreign key (%I) references auth.users(id) on delete cascade not valid',
      t, t || '_' || col || '_auth_fk', col);
  end loop;
end $$;
