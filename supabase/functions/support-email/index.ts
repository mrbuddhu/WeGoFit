import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { admin, corsHeaders, env, json, requireUser } from "../_shared/http.ts";

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const user = await requireUser(req);
    if (!user) return json({ error: "Sign in to contact support." }, 401);
    const body = await req.json();
    const subject = String(body.subject ?? "Support request").slice(0, 150);
    const message = String(body.message ?? "").trim().slice(0, 4000);
    const appVersion = String(body.appVersion ?? "unknown").slice(0, 40);
    const ref = String(body.ref ?? "").replace(/[^A-Za-z0-9-]/g, "").slice(0, 40);
    if (!message) return json({ error: "Write a message first." }, 400);

    const db = admin();
    const since = new Date(Date.now() - 3600_000).toISOString();
    const { count } = await db.from("support_tickets").select("id", { count: "exact", head: true })
      .eq("user_id", user.id).gte("created_at", since);
    if ((count ?? 0) >= 5) return json({ error: "Too many messages in the last hour. Please try again later." }, 429);

    const { error: saveError } = await db.from("support_tickets").insert({
      user_id: user.id, ref, subject, message, from_email: user.email ?? "",
      from_name: String(user.user_metadata?.name ?? ""), status: "pending",
    });
    if (saveError) console.error("support ticket not saved:", saveError.message);

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: Deno.env.get("RESEND_FROM_EMAIL") ?? "WeGoFit <support@wegofit.app>",
        to: [Deno.env.get("SUPPORT_EMAIL") ?? "support@wegofit.app"],
        reply_to: user.email,
        subject: `[WeGoFit] ${subject} ${ref}`.trim(),
        html: `<p>${escape(message).replace(/\n/g, "<br>")}</p><hr><p>User ID: ${user.id}<br>Email: ${escape(user.email ?? "")}<br>App version: ${escape(appVersion)}</p>`,
      }),
    });
    if (!res.ok) {
      console.error("support-email Resend failure:", res.status, await res.text());
      return json({ error: "The message could not be emailed. Please use your email app instead." }, 502);
    }
    return json({ sent: true });
  } catch (err) {
    console.error("support-email failed:", (err as Error).message);
    return json({ error: "The message could not be sent." }, 500);
  }
});
