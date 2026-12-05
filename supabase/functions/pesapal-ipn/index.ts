import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { admin, corsHeaders, env, json } from "../_shared/http.ts";
import { pesapal, pesapalToken } from "../_shared/pesapal.ts";
import { decidePayment } from "../_shared/payments.ts";

// Public endpoint: nothing in the request is trusted. The transaction is looked up
// at PesaPal and applied only to the order it actually belongs to.
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const url = new URL(req.url);
    const input = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const read = (name: string) => url.searchParams.get(name) ?? input[name] ?? "";
    const trackingId = String(read("OrderTrackingId"));
    const reference = String(read("OrderMerchantReference"));
    const notificationType = String(read("OrderNotificationType"));
    if (!trackingId || !reference) return json({ error: "Missing parameters" }, 400);

    const token = await pesapalToken();
    const tx = await pesapal(`/api/Transactions/GetTransactionStatus?orderTrackingId=${encodeURIComponent(trackingId)}`, { token });

    const db = admin();
    const { data: row, error } = await db.from("subscriptions").select("*").eq("pesapal_order_id", reference).maybeSingle();
    if (error) throw new Error(error.message);
    const decision = decidePayment(row, reference, tx);
    if (decision.action === "ignore") {
      console.log("pesapal-ipn ignored:", decision.reason);
    } else {
      const { error: updateError } = await db.from("subscriptions")
        .update({ ...decision.update, pesapal_tracking_id: trackingId, updated_at: new Date().toISOString() })
        .eq("id", row.id);
      if (updateError) throw new Error(updateError.message);
    }

    if (decision.action === "activate") {
      // The payment is already recorded; a mail problem must not fail the notification.
      try {
        const receipt = await fetch(`${env("SUPABASE_URL")}/functions/v1/send-receipt-email`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${env("SUPABASE_SERVICE_ROLE_KEY")}` },
          body: JSON.stringify({ ...row, ...decision.update, pesapal_tracking_id: trackingId }),
        });
        if (!receipt.ok) console.error("receipt email failed:", receipt.status);
      } catch (mailError) {
        console.error("receipt email failed:", (mailError as Error).message);
      }
    }

    // Notifications want an acknowledgement; the browser redirect wants words.
    if (notificationType.toUpperCase() === "IPNCHANGE") {
      return json({ orderNotificationType: notificationType, orderTrackingId: trackingId, orderMerchantReference: reference, status: 200 });
    }
    return new Response("Thank you. Return to the WeGoFit app and tap Check Payment Status.", {
      headers: { ...corsHeaders, "Content-Type": "text/plain; charset=utf-8" },
    });
  } catch (err) {
    console.error("pesapal-ipn failed:", (err as Error).message);
    return json({ error: "Notification not processed" }, 500);
  }
});
