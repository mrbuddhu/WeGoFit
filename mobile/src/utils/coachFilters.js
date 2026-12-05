export const MEMBER_FILTERS = ["all", "active", "inactive", "trial", "paid", "expired"];
const DAY_MS = 86400000;

export function daysSince(date, nowMs = Date.now()) {
  if (!date) return null;
  const then = Date.parse(`${String(date).slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(then)) return null;
  return Math.max(0, Math.floor((nowMs - then) / DAY_MS));
}

// Inactive means nothing logged for 7 or more days (or ever).
export function matchesFilter(member, filter, nowMs = Date.now()) {
  const idle = daysSince(member.last_active, nowMs);
  if (filter === "active") return idle !== null && idle < 7;
  if (filter === "inactive") return idle === null || idle >= 7;
  if (filter === "all") return true;
  return member.subscription_status === filter;
}

export function searchMembers(members, query, filter, nowMs = Date.now()) {
  const q = query.trim().toLowerCase();
  return members.filter(m => matchesFilter(m, filter, nowMs) &&
    (!q || `${m.name || ""} ${m.email || ""}`.toLowerCase().includes(q)));
}

export function formatRevenue(byCurrency) {
  const parts = Object.entries(byCurrency || {}).map(([currency, total]) => `${currency} ${Number(total).toLocaleString()}`);
  return parts.length ? parts.join(" + ") : "0";
}
