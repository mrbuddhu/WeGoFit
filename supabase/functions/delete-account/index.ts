import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { admin, corsHeaders, json, requireUser } from "../_shared/http.ts";

// Every table holding per-user rows. Most also cascade from auth.users; deleting
// explicitly covers tables whose owner column cannot carry a foreign key.
const TABLES = [
  "food_logs", "exercise_logs", "water_logs", "weight_logs", "sleep_logs", "meal_plans", "messages",
  "support_tickets", "badges_earned", "user_points", "challenge_progress", "squad_comments", "squad_feed",
  "subscriptions", "trials", "push_tokens",
];

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const user = await requireUser(req);
    if (!user) return json({ error: "Sign in again before deleting your account." }, 401);
    const db = admin();

    for (const table of TABLES) {
      const { error } = await db.from(table).delete().eq("user_id", user.id);
      // 42P01 / PGRST205: the table does not exist in this project.
      if (error && !["42P01", "PGRST205"].includes(error.code)) throw new Error(`Could not clear ${table}: ${error.message}`);
    }

    const { data: files, error: listError } = await db.storage.from("avatars").list(user.id, { limit: 1000 });
    if (listError && !/not found/i.test(listError.message)) throw new Error(`Could not list photos: ${listError.message}`);
    if (files?.length) {
      const { error } = await db.storage.from("avatars").remove(files.map((f) => `${user.id}/${f.name}`));
      if (error) throw new Error(`Could not delete photos: ${error.message}`);
    }

    const { error: profileError } = await db.from("profiles").delete().eq("id", user.id);
    if (profileError) throw new Error(`Could not clear profile: ${profileError.message}`);

    const { error } = await db.auth.admin.deleteUser(user.id);
    if (error) throw new Error(`Could not delete sign-in: ${error.message}`);
    return json({ deleted: true });
  } catch (err) {
    console.error("delete-account failed:", (err as Error).message);
    return json({ error: (err as Error).message }, 500);
  }
});
