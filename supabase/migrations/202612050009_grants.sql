-- The live project does not grant table access automatically, so new tables were
-- unreadable and the server's own functions could not reach most existing ones.
-- Row-level security still decides which rows a member sees.

-- The service role is used only inside Edge Functions.
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;

grant select on public.plan_prices to anon, authenticated;
grant select on public.food_catalog to authenticated;
grant select on public.trials to authenticated;
grant select, insert, update, delete on public.push_tokens to authenticated;
grant select, insert, delete on public.squad_comments to authenticated;
