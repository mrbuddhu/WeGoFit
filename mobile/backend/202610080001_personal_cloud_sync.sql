-- REVIEW AND TEST IN STAGING BEFORE DEPLOYING. Personal backup documents are
-- deliberately separate from privileged billing, points, roles and coach data.
begin;
create table public.wegofit_sync_documents (
  user_id uuid not null references auth.users(id) on delete cascade,
  doc_key text not null check (length(doc_key) between 1 and 200),
  value text check (octet_length(value) <= 1048576),
  revision integer not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, doc_key)
);
create table public.wegofit_sync_operations (
  user_id uuid not null references auth.users(id) on delete cascade,
  op_id uuid not null,
  request jsonb not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key(user_id, op_id)
);
alter table public.wegofit_sync_documents enable row level security;
alter table public.wegofit_sync_operations enable row level security;
revoke all on public.wegofit_sync_documents, public.wegofit_sync_operations from public, anon, authenticated;
-- No direct client table writes. Definer RPCs bind every operation to auth.uid().
create function public.wegofit_sync_apply(p_op_id uuid, p_doc_key text, p_value text, p_expected_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); existing public.wegofit_sync_documents%rowtype;
  operation public.wegofit_sync_operations%rowtype;
  req jsonb := jsonb_build_object('key', p_doc_key, 'value', p_value, 'revision', p_expected_revision);
  answer jsonb; allowed boolean;
begin
  if uid is null then raise exception 'Authentication required' using errcode='42501'; end if;
  allowed := p_doc_key = any(array['gf_profile_'||uid, 'gf_weights_'||uid, 'gf_onboarded_'||uid, 'gf_sleep_history_'||uid, 'gofit_mealplan_'||uid])
    or p_doc_key ~ ('^gf_log_'||uid||'_[0-9]{4}-[0-9]{2}-[0-9]{2}$');
  if not coalesce(allowed,false) or octet_length(coalesce(p_value,'')) > 1048576 then raise exception 'Invalid document' using errcode='22023'; end if;
  if p_value is not null then perform p_value::jsonb; end if;
  -- Serialize per account, including simultaneous inserts of the same key.
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));
  select * into operation from public.wegofit_sync_operations where user_id=uid and op_id=p_op_id;
  if found then
    if operation.request <> req then raise exception 'Operation ID reused with different content' using errcode='22023'; end if;
    return operation.result;
  end if;
  select * into existing from public.wegofit_sync_documents where user_id=uid and doc_key=p_doc_key;
  if found and p_expected_revision is distinct from existing.revision then
    answer := jsonb_build_object('op_id',p_op_id,'status','conflict','revision',existing.revision);
  elsif not found and p_expected_revision is not null then
    raise exception 'Invalid initial revision' using errcode='22023';
  else
    insert into public.wegofit_sync_documents(user_id,doc_key,value,revision)
      values(uid,p_doc_key,p_value,coalesce(existing.revision,0)+1)
      on conflict(user_id,doc_key) do update set value=excluded.value,revision=excluded.revision,updated_at=now()
      returning revision into existing.revision;
    answer := jsonb_build_object('op_id',p_op_id,'status','applied','revision',existing.revision);
  end if;
  insert into public.wegofit_sync_operations(user_id,op_id,request,result) values(uid,p_op_id,req,answer);
  return answer;
end $$;
create function public.wegofit_sync_pull(p_after text default '')
returns table(doc_key text,value text,revision integer) language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  return query select d.doc_key,d.value,d.revision from public.wegofit_sync_documents d
    where d.user_id=auth.uid() and d.doc_key > coalesce(p_after,'') order by d.doc_key limit 100;
end $$;
create function public.wegofit_sync_read(p_doc_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare answer jsonb;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select jsonb_build_object('doc_key',d.doc_key,'value',d.value,'revision',d.revision) into answer
    from public.wegofit_sync_documents d where d.user_id=auth.uid() and d.doc_key=p_doc_key;
  return answer;
end $$;
revoke all on function public.wegofit_sync_apply(uuid,text,text,integer), public.wegofit_sync_pull(text), public.wegofit_sync_read(text) from public, anon;
grant execute on function public.wegofit_sync_apply(uuid,text,text,integer), public.wegofit_sync_pull(text), public.wegofit_sync_read(text) to authenticated;
commit;
