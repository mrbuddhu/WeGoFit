// Canonical duration is seconds. Legacy minute fields are read only when seconds are absent.
export function workoutSeconds(record) {
  if (Number.isFinite(record?.duration_sec) && record.duration_sec >= 0) return record.duration_sec;
  const minutes = record?.duration_min ?? record?.durationMin;
  return Number.isFinite(minutes) && minutes >= 0 ? minutes * 60 : 0;
}

export function estimateWorkoutCalories(met, weightKg, seconds) {
  if (![met, weightKg, seconds].every(Number.isFinite) || met <= 0 || weightKg <= 0 || seconds < 0) return 0;
  // Gross MET energy estimate, not a sensor measurement; model version MET_TIME_V1.
  return Math.round(met * weightKg * seconds / 3600);
}

export function formatWorkoutDuration(seconds) {
  const safe = Math.floor(Math.max(0, Number(seconds) || 0));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}
