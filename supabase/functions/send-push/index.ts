import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { admin, corsHeaders, json, requireUser } from "../_shared/http.ts";

// Tells a member the coach has written to them. Staff only.
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const user = await requireUser(req);
    if (!user) return json({ error: "Not signed in" }, 401);
    const db = admin();
    const { data: sender } = await db.from("profiles").select("role").eq("id", user.id).maybeSingle();
    if (!["coach", "admin"].includes(sender?.role)) return json({ error: "Coach access required" }, 403);

    const { user_id, preview } = await req.json();
    if (!user_id) return json({ error: "user_id is required" }, 400);
    const { data: tokens, error } = await db.from("push_tokens").select("token").eq("user_id", user_id);
    if (error) throw new Error(error.message);
    if (!tokens?.length) return json({ sent: 0 });

    const res = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(tokens.map(({ token }) => ({
        to: token, title: "Message from your coach", body: String(preview ?? "").slice(0, 120),
        channelId: "messages", sound: "default", data: { screen: "Coach" },
      }))),
    });
    const result = await res.json();
    if (!res.ok) throw new Error(`Expo push failed (${res.status})`);
    const dead = tokens.filter((_, i) => result.data?.[i]?.details?.error === "DeviceNotRegistered").map((t) => t.token);
    if (dead.length) await db.from("push_tokens").delete().in("token", dead);
    return json({ sent: tokens.length - dead.length });
  } catch (err) {
    console.error("send-push failed:", (err as Error).message);
    return json({ error: "Notification not sent" }, 500);
  }
});
