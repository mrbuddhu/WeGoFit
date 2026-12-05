// Feature access during a trial is not evidence of a paid subscription.
export function isActivePaidSubscription(record, nowMs = Date.now()) {
  if (!record || record.status !== "active" || !["monthly", "annual"].includes(record.plan)) return false;
  if (!record.next_billing_date) return true;
  const expiresAt = Date.parse(record.next_billing_date);
  return Number.isFinite(expiresAt) && expiresAt > nowMs;
}
