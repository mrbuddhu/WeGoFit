// Pure payment rules, shared by the payment functions and unit-tested with Node.

export type OrderRow = { amount: number | string; currency: string; plan: string; status: string; paid_at?: string | null };
export type Transaction = { payment_status_description?: string; merchant_reference?: string; amount?: number | string; currency?: string };

export function nextBillingDate(plan: string, from: Date): Date {
  const next = new Date(from);
  const day = next.getUTCDate();
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + (plan === "annual" ? 12 : 1));
  const lastDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(day, lastDay));
  return next;
}

/**
 * Decides what a verified PesaPal transaction may change. A transaction only counts
 * for the order it was created for, at no less than that order's price.
 */
export function decidePayment(row: OrderRow | null, merchantRef: string, tx: Transaction, now = new Date()) {
  if (!row) return { action: "ignore", reason: "unknown order" } as const;
  if (tx.merchant_reference !== merchantRef) return { action: "ignore", reason: "reference mismatch" } as const;
  const state = String(tx.payment_status_description ?? "").toLowerCase();
  if (state === "completed") {
    if (String(tx.currency).toUpperCase() !== String(row.currency).toUpperCase()) return { action: "ignore", reason: "currency mismatch" } as const;
    if (!(Number(tx.amount) + 0.001 >= Number(row.amount))) return { action: "ignore", reason: "amount too low" } as const;
    // Repeated notifications must not extend the subscription.
    if (row.status === "active" && row.paid_at) return { action: "ignore", reason: "already applied" } as const;
    return {
      action: "activate",
      update: { status: "active", paid_at: now.toISOString(), next_billing_date: nextBillingDate(row.plan, now).toISOString() },
    } as const;
  }
  // A later failed or pending notice never removes an active subscription.
  if (row.status === "active") return { action: "ignore", reason: "already active" } as const;
  return { action: "update", update: { status: state === "failed" || state === "invalid" ? "failed" : "pending" } } as const;
}
