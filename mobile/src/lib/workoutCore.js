// Workout session as plain data. Time comes from timestamps, never from a ticking
// counter, so it stays correct while the screen is locked or another tab is open.
import { metForIntensity, energyFor } from "./calories";
import { assessFix } from "../utils/tracking";

const ENERGY_WINDOW_SEC = 20;
const GPS_STALE_MS = 30000;
const MAX_ROUTE_POINTS = 3000;
// The activity limits are averages, so single fixes get headroom above them.
const SPIKE_ALLOWANCE = 1.5;
// Only movement that stays too fast this long is treated as a vehicle.
const VEHICLE_AFTER_MS = 60000;
const STILL_AFTER_MS = 10000;

export function createSession({ id, userId, exercise, outdoor, maxKmh }, now) {
  return {
    version: 2, id, userId, exercise, outdoor: !!outdoor, maxKmh: maxKmh || 30,
    status: "active", startedAt: now, endedAt: null, pauses: [],
    steps: 0, hasSteps: false,
    distance: 0, route: [], anchor: null, segment: 1, speed: 0, maxSpeed: 0, lastFixAt: 0, suspicious: false,
    kcalTotal: 0, kcalActive: 0, committed: { seconds: 0, steps: 0, distance: 0 },
    lastSeenAt: now,
  };
}

export function activeMs(session, now) {
  const end = session.endedAt ?? now;
  const paused = session.pauses.reduce((sum, p) => sum + Math.max(0, (p.to ?? end) - p.from), 0);
  return Math.max(0, end - session.startedAt - paused);
}
export const activeSeconds = (session, now) => Math.floor(activeMs(session, now) / 1000);

function intensity(session, seconds, now) {
  const catalogMet = session.exercise.met || 1;
  // Indoors with no step sensor there is nothing to measure, so use the exercise value.
  if (!session.outdoor && session.noStepSensor) return catalogMet;
  const cadence = session.hasSteps ? (session.steps - session.committed.steps) * 60 / seconds : null;
  const moved = session.distance - session.committed.distance;
  const hasFix = session.outdoor && session.lastFixAt > 0 && (now - session.lastFixAt < GPS_STALE_MS || moved > 0);
  const speedKmh = hasFix ? moved / seconds * 3.6 : session.outdoor && session.exercise.trackingType === "cycling" ? 0 : null;
  return metForIntensity({ type: session.exercise.trackingType || "timer", speedKmh, cadence, catalogMet });
}

// Turns the time since the last commit into energy. Called often; it only commits
// once a window is long enough to measure, unless forced (pause or finish).
export function commitEnergy(session, weightKg, now, force = false) {
  const total = activeMs(session, now) / 1000;
  const seconds = total - session.committed.seconds;
  if (seconds <= 0 || (!force && seconds < ENERGY_WINDOW_SEC)) return session;
  const energy = energyFor(intensity(session, seconds, now), weightKg, seconds);
  return {
    ...session,
    kcalTotal: session.kcalTotal + energy.total,
    kcalActive: session.kcalActive + energy.active,
    committed: { seconds: total, steps: session.steps, distance: session.distance },
  };
}

export function pauseSession(session, weightKg, now) {
  if (session.status !== "active") return session;
  const committed = commitEnergy(session, weightKg, now, true);
  return { ...committed, status: "paused", pauses: [...session.pauses, { from: now, to: null }], speed: 0, anchor: null, lastSeenAt: now };
}

export function resumeSession(session, now) {
  if (session.status !== "paused") return session;
  const pauses = session.pauses.map(p => p.to === null ? { ...p, to: now } : p);
  // A new route segment, so the line does not jump across the pause.
  return { ...session, status: "active", pauses, segment: session.segment + 1, anchor: null, lastFixAt: 0, lastSeenAt: now };
}

export function finishSession(session, weightKg, now) {
  if (session.status === "done") return session;
  const closed = session.status === "active" ? commitEnergy(session, weightKg, now, true) : session;
  const pauses = closed.pauses.map(p => p.to === null ? { ...p, to: now } : p);
  return { ...closed, status: "done", pauses, endedAt: now, speed: 0 };
}

export function setSteps(session, steps, now) {
  if (session.status !== "active") return session;
  return { ...session, hasSteps: true, steps: Math.max(session.steps, Math.round(steps)), lastSeenAt: now };
}

export function addLocation(session, location, now) {
  if (session.status !== "active") return session;
  // Background updates arrive in batches, so judge each fix against its own time.
  const fix = assessFix(session.anchor, location, session.maxKmh * SPIKE_ALLOWANCE, Math.min(now, location.timestamp));
  const next = { ...session, lastSeenAt: now };
  if (fix.reason === "invalid_or_stale_fix") return next;
  next.fastSince = fix.vehicleFlag ? session.fastSince ?? location.timestamp : null;
  if (fix.vehicleFlag && location.timestamp - next.fastSince >= VEHICLE_AFTER_MS) next.suspicious = true;
  next.speed = fix.speedKmh;
  if (!fix.accepted) {
    // Standing still still counts as having a fix.
    next.lastFixAt = location.timestamp;
    if (fix.reason === "gap") {
      next.anchor = fix.point;
      next.segment = session.segment + 1;
    }
    // Between two counted fixes, keep showing the last pace.
    if (fix.reason === "uncertain_displacement" && location.timestamp - session.anchor.ts < STILL_AFTER_MS) next.speed = session.speed;
    return next;
  }
  return {
    ...next,
    lastFixAt: location.timestamp,
    anchor: fix.point,
    distance: session.distance + fix.metres,
    maxSpeed: Math.max(session.maxSpeed, fix.speedKmh),
    route: [...session.route, { ...fix.point, segment: session.segment }].slice(-MAX_ROUTE_POINTS),
  };
}

export function averageKmh(session, now) {
  const seconds = activeMs(session, now) / 1000;
  if (seconds < 5 || session.distance < 10) return 0;
  return Math.round(session.distance / seconds * 36) / 10;
}

export function paceText(kmh) {
  if (!kmh || kmh < 0.5) return "--:--";
  const perKm = Math.round(3600 / kmh);
  return `${Math.floor(perKm / 60)}:${String(perKm % 60).padStart(2, "0")}`;
}

export function clockText(seconds) {
  const pad = n => String(n).padStart(2, "0");
  const h = Math.floor(seconds / 3600);
  const rest = `${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`;
  return h > 0 ? `${pad(h)}:${rest}` : rest;
}
