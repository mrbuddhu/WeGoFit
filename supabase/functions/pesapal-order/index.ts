import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { admin, corsHeaders, env, json, requireUser } from "../_shared/http.ts";
import { pesapal, pesapalIpnId, pesapalToken } from "../_shared/pesapal.ts";

// The app chooses only the plan and currency. Price, owner and reference are
// decided here, and only the server writes the subscription row.
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const user = await requireUser(req);
    if (!user?.email) return json({ error: "Sign in again before starting a payment." }, 401);
    const { plan, currency } = await req.json();
    if (currency !== "USD") return json({ error: "Payments are now in US dollars. Choose USD and try again." }, 400);
    const db = admin();

    const { data: price, error: priceError } = await db.from("plan_prices").select("amount")
      .eq("plan", plan).eq("currency", currency).maybeSingle();
    if (priceError) throw new Error(priceError.message);
    if (!price) return json({ error: "That plan is not available." }, 400);

    const { data: paid, error: paidError } = await db.rpc("has_paid_subscription", { uid: user.id });
    if (paidError) throw new Error(paidError.message);
    if (paid) return json({ error: "Your subscription is already active." }, 409);

    const reference = `GOFIT-${crypto.randomUUID().replace(/-/g, "").slice(0, 24).toUpperCase()}`;
    const row = {
      user_id: user.id, email: user.email, plan, currency, amount: price.amount, status: "pending",
      pesapal_order_id: reference, pesapal_tracking_id: "", paid_at: null, next_billing_date: null,
      updated_at: new Date().toISOString(),
    };
    const { data: existing, error: lookupError } = await db.from("subscriptions").select("id")
      .eq("user_id", user.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (lookupError) throw new Error(lookupError.message);
    const { error: saveError } = existing
      ? await db.from("subscriptions").update(row).eq("id", existing.id)
      : await db.from("subscriptions").insert(row);
    if (saveError) throw new Error(saveError.message);

    const ipnUrl = `${env("SUPABASE_URL")}/functions/v1/pesapal-ipn`;
    const token = await pesapalToken();
    const ipnId = await pesapalIpnId(token, ipnUrl);
    const [first, ...rest] = String(user.user_metadata?.name ?? "WeGoFit User").split(" ");
    const order = await pesapal("/api/Transactions/SubmitOrderRequest", {
      token,
      body: {
        id: reference, currency, amount: Number(price.amount),
        description: `WeGoFit ${plan === "annual" ? "Annual" : "Monthly"} Plan`,
        callback_url: ipnUrl, notification_id: ipnId,
        billing_address: { email_address: user.email, first_name: first, last_name: rest.join(" "), country_code: "" },
      },
    });
    if (!order.redirect_url) throw new Error("PesaPal did not return a payment page");
    return json({ redirect_url: order.redirect_url, order_tracking_id: order.order_tracking_id ?? "", merchant_reference: reference });
  } catch (err) {
    console.error("pesapal-order failed:", (err as Error).message);
    return json({ error: "The payment could not be started. Please try again." }, 500);
  }
});
