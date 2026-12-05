import { supabase } from "../lib/supabase";

export function createCoachAwardClient(remote) {
  const pending = new Map();
  return async function awardCoachBadge(targetId, badgeId = "tinabarks_choice") {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(targetId || "")) throw new Error("Select a valid client account before awarding a badge.");
    if (badgeId !== "tinabarks_choice") throw new Error("Unsupported coach award.");
    const key = `${targetId}:${badgeId}`;
    if (pending.has(key)) return pending.get(key);
    const job = (async () => {
      const { data, error } = await remote.auth.getUser();
      if (error || !data?.user?.id) throw new Error("An authenticated coach account is required.");
      const { data: me } = await remote.from("profiles").select("role").eq("id", data.user.id).maybeSingle();
      if (!["coach", "admin"].includes(me?.role)) throw new Error("An authenticated coach account is required.");
      // This server endpoint must enforce coach assignment and award idempotency.
      // Never send points or call the current user's local badge projection.
      const { data: result, error: awardError } = await remote.rpc("wegofit_coach_award_badge", {
        p_client_id: targetId, p_badge_id: badgeId,
      });
      if (awardError) throw new Error("The server did not confirm this award: " + awardError.message);
      if (result?.client_id !== targetId || result?.badge_id !== badgeId || !["awarded", "already_awarded"].includes(result.status)) throw new Error("The server returned an unverified award result. No success was confirmed.");
      return result;
    })();
    pending.set(key, job);
    try { return await job; } finally { pending.delete(key); }
  };
}
export const awardCoachBadge = createCoachAwardClient(supabase);
