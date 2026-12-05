-- Run ONLY in the WeGoFit dashboard for yswkyjfsxsbmshliphet.
-- Read-only catalog inspection: no user records, credentials, writes or DDL.
begin transaction read only;

select n.nspname as schema_name, c.relname as table_name,
       c.relrowsecurity as rls_enabled, c.relforcerowsecurity as rls_forced
from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
where n.nspname in ('public','storage') and c.relkind in ('r','p')
order by 1,2;

select table_schema,table_name,column_name,data_type,is_nullable,column_default
from information_schema.columns where table_schema in ('public','storage')
order by table_schema,table_name,ordinal_position;

select schemaname,tablename,policyname,permissive,roles,cmd,qual,with_check
from pg_catalog.pg_policies where schemaname in ('public','storage')
order by schemaname,tablename,policyname;

select table_schema,table_name,grantee,privilege_type
from information_schema.table_privileges
where table_schema in ('public','storage') and grantee in ('anon','authenticated','PUBLIC')
order by 1,2,3,4;

select table_schema,table_name,column_name,grantee,privilege_type
from information_schema.column_privileges
where table_schema='public' and grantee in ('anon','authenticated','PUBLIC')
order by 1,2,3,4,5;

select n.nspname as schema_name,p.proname,
       pg_catalog.pg_get_function_identity_arguments(p.oid) as arguments,
       pg_catalog.pg_get_function_result(p.oid) as result_type,
       p.prosecdef as security_definer,p.proconfig,
       exists(select 1 from pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner))) a
              where a.grantee=0 and a.privilege_type='EXECUTE') as public_can_execute
from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' order by 1,2,3;

select n.nspname as schema_name,c.relname as relation_name,con.conname,
       pg_catalog.pg_get_constraintdef(con.oid) as definition
from pg_catalog.pg_constraint con join pg_catalog.pg_class c on c.oid=con.conrelid
join pg_catalog.pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' order by 1,2,3;

select schemaname,viewname from pg_catalog.pg_views where schemaname='public' order by viewname;
select n.nspname as schema_name,c.relname as view_name,c.reloptions
from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind='v' order by 1,2;

with required(name) as (values
 ('wegofit_sync_apply'),('wegofit_sync_pull'),('wegofit_sync_read'),
 ('wegofit_coach_export'),('wegofit_coach_award_badge'),('update_profile'),
 ('insert_food_log'),('insert_sleep_log'),('insert_exercise_log'),
 ('upsert_water_log'),('insert_weight_log'),('delete_user'))
select required.name,exists(select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
                           where n.nspname='public' and p.proname=required.name) as exists
from required order by name;
commit;
