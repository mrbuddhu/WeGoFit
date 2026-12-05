import { LB_PER_KG } from "./units";

export const round1 = value => Math.round(value * 10) / 10;
export const toUnit = (kg, units) => units === "imperial" ? round1(kg * LB_PER_KG) : round1(kg);
export const unitLabel = units => units === "imperial" ? "lbs" : "kg";

// Returns kg rounded to the database's two decimals, or null if not a plausible weight.
export function parseWeight(text, units) {
  const value = Number(String(text).trim().replace(",", "."));
  if (!Number.isFinite(value)) return null;
  const kg = units === "imperial" ? value / LB_PER_KG : value;
  return kg >= 20 && kg <= 400 ? Math.round(kg * 100) / 100 : null;
}

const positive = value => Number(value) > 0 ? Number(value) : null;

// Start is the sign-up weight, current the latest log, target the sign-up goal.
export function weightSummary(profile, logs) {
  const sorted = [...(logs || [])].filter(w => positive(w.weight_kg)).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const latest = sorted[sorted.length - 1] || null;
  const start = positive(profile?.start_weight_kg) ?? positive(sorted[0]?.weight_kg) ?? positive(profile?.weight_kg);
  const current = positive(latest?.weight_kg) ?? positive(profile?.weight_kg);
  const target = positive(profile?.goal_weight_kg ?? profile?.goal_weight);
  const change = start && current ? Math.round((current - start) * 100) / 100 : 0;
  let progress = 0;
  if (start && current && target) {
    progress = start === target ? (current === target ? 1 : 0) : (start - current) / (start - target);
    progress = Math.min(1, Math.max(0, progress));
  }
  return { logs: sorted, start, current, target, change, progress, currentDate: latest?.date || null };
}
