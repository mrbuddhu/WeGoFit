-- Depends on 202610080001. The project owner provisions assignments; clients
-- and coaches cannot grant themselves access. Export is restricted to assignments.
begin;
create table public.wegofit_coach_assignments (
  coach_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid not null references auth.users(id) on delete cascade,
  active boolean not null default true,
  primary key(coach_id,client_id),
  check(coach_id <> client_id)
);
alter table public.wegofit_coach_assignments enable row level security;
revoke all on public.wegofit_coach_assignments from public, anon, authenticated;
create function public.wegofit_coach_export()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); answer jsonb;
begin
  if uid is null or not exists(select 1 from public.wegofit_coach_assignments a where a.coach_id=uid and a.active)
    then raise exception 'Authorized coach assignment required' using errcode='42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('client_id',a.client_id,'documents',
    (select coalesce(jsonb_agg(jsonb_build_object('key',d.doc_key,'value',d.value::jsonb,'revision',d.revision)),'[]'::jsonb)
     from public.wegofit_sync_documents d where d.user_id=a.client_id and d.value is not null))), '[]'::jsonb)
    into answer from public.wegofit_coach_assignments a where a.coach_id=uid and a.active;
  return answer;
end $$;
revoke all on function public.wegofit_coach_export() from public, anon;
grant execute on function public.wegofit_coach_export() to authenticated;
commit;
