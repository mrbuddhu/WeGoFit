import { haversine } from "./calculations";

export function trackingType(exercise) {
  // Modes come from the catalog, never from a marketing category or name regex.
  return exercise?.trackingType || "timer";
}

// Reject stale/poor fixes and movement smaller than their reported uncertainty.
// The accepted anchor is preserved so genuine slow movement can accumulate.
export function assessFix(previous, location, maxKmh = 30, nowMs = Date.now()) {
  const c = location?.coords || {};
  const ts = location?.timestamp;
  if (![c.latitude, c.longitude, c.accuracy, ts].every(Number.isFinite) ||
      Math.abs(c.latitude) > 90 || Math.abs(c.longitude) > 180 || c.accuracy < 0 || c.accuracy > 35 ||
      ts < nowMs - 15000 || ts > nowMs + 2000) {
    return { accepted: false, metres: 0, speedKmh: 0, reason: "invalid_or_stale_fix" };
  }
  const point = { lat: c.latitude, lng: c.longitude, accuracy: c.accuracy, ts };
  const reportedSpeed = Number.isFinite(c.speed) && c.speed >= 0 ? c.speed * 3.6 : null;
  if (!previous) return { accepted: true, point, metres: 0, speedKmh: 0 };
  const seconds = (ts - previous.ts) / 1000;
  if (seconds <= 0) return { accepted: false, metres: 0, speedKmh: 0 };
  const metres = haversine(previous.lat, previous.lng, point.lat, point.lng);
  const inferredSpeed = metres / seconds * 3.6;
  const uncertainty = Math.max(5, Math.max(previous.accuracy || 0, c.accuracy) * 1.25);
  const tooFast = inferredSpeed > maxKmh || (reportedSpeed !== null && reportedSpeed > maxKmh);
  if (tooFast) return { accepted: false, metres: 0, speedKmh: 0, reason: "implausible_speed", vehicleFlag: true };
  // A long jump at a believable speed is lost signal: start again from here, adding nothing.
  if (metres >= 200) return { accepted: false, point, metres: 0, speedKmh: 0, reason: "gap" };
  if (metres <= uncertainty) return { accepted: false, metres: 0, speedKmh: 0, reason: "uncertain_displacement" };
  return { accepted: true, point, metres, speedKmh: Math.round((reportedSpeed > 0 ? reportedSpeed : inferredSpeed) * 10) / 10 };
}
