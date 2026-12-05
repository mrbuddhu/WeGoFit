// Energy estimate: kcal = MET x body weight (kg) x active hours.
// "Total" includes resting energy; "active" is what is above 1 MET.
// MET values follow the Compendium of Physical Activities.

export const REST_MET = 1.0;
export const DEFAULT_WEIGHT_KG = 65;
// Above this a step count is a delayed batch, not a real cadence.
const MAX_CADENCE = 200;

// [upper bound (exclusive), MET]
const WALK_SPEED = [[1, 1], [3.2, 2], [4, 2.8], [4.8, 3], [5.5, 3.8], [6.4, 4.8], [7.2, 5.8], [Infinity, 7]];
const RUN_SPEED = [[8, 6], [9.7, 8.3], [11.3, 9.8], [12.9, 11], [14.5, 11.8], [Infinity, 12.8]];
const CYCLE_SPEED = [[3, 1], [16, 4], [19, 6.8], [22.5, 8], [25.7, 10], [Infinity, 12]];
const CADENCE = [[20, 1], [60, 2], [80, 2.8], [100, 3], [110, 3.8], [130, 4.8], [145, 6], [165, 8.3], [Infinity, 9.8]];

const lookup = (table, value) => table.find(([limit]) => value < limit)[1];
const known = value => Number.isFinite(value) && value >= 0;

// speedKmh: from GPS, or null. cadence: steps per minute, or null.
export function metForIntensity({ type, speedKmh = null, cadence = null, catalogMet = REST_MET }) {
  const steps = known(cadence) ? Math.min(cadence, MAX_CADENCE) : null;
  if (type === "walking" || type === "hiking" || type === "running") {
    if (known(speedKmh) && speedKmh >= 1) {
      return type === "running" && speedKmh >= 6.4 ? lookup(RUN_SPEED, speedKmh) : lookup(WALK_SPEED, speedKmh);
    }
    return steps === null ? REST_MET : lookup(CADENCE, steps);
  }
  if (type === "cycling") {
    if (known(speedKmh)) return lookup(CYCLE_SPEED, speedKmh);
    return catalogMet;
  }
  // Exercises done on the spot: the sensor tells us whether the person is moving at all.
  if (["indoor_cardio", "hiit", "jumprope", "dancing"].includes(type)) {
    if (steps === null || steps < 20) return REST_MET;
    return steps < 60 ? REST_MET + (catalogMet - REST_MET) / 2 : catalogMet;
  }
  // Strength and recovery produce no steps or distance, so use the exercise value.
  return catalogMet;
}

export function energyFor(met, weightKg, seconds) {
  if (![met, weightKg, seconds].every(Number.isFinite) || met <= 0 || weightKg <= 0 || seconds <= 0) {
    return { total: 0, active: 0 };
  }
  const hours = seconds / 3600;
  return { total: met * weightKg * hours, active: Math.max(0, met - REST_MET) * weightKg * hours };
}
