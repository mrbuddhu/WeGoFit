-- B3: the dashboard's "Coach's Choice" button. Staff only, and safe to repeat.
create or replace function public.wegofit_coach_award_badge(p_client_id uuid, p_badge_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_status text := 'already_awarded';
begin
  perform public.require_staff();
  if p_badge_id <> 'tinabarks_choice' then raise exception 'Unsupported coach award'; end if;
  if not exists (select 1 from public.profiles where id = p_client_id) then raise exception 'Unknown member'; end if;
  perform pg_advisory_xact_lock(hashtext(p_client_id::text || p_badge_id));
  if not exists (select 1 from public.badges_earned where user_id = p_client_id and badge_id = p_badge_id) then
    insert into public.badges_earned (user_id, badge_id) values (p_client_id, p_badge_id);
    v_status := 'awarded';
  end if;
  return jsonb_build_object('client_id', p_client_id, 'badge_id', p_badge_id, 'status', v_status);
end $$;
revoke all on function public.wegofit_coach_award_badge(uuid, text) from public, anon;
grant execute on function public.wegofit_coach_award_badge(uuid, text) to authenticated;
