// Canonical duration is seconds. Legacy minute fields are read only when seconds are absent.
export function workoutSeconds(record) {
  if (Number.isFinite(record?.duration_sec) && record.duration_sec >= 0) return record.duration_sec;
  const minutes = record?.duration_min ?? record?.durationMin;
  return Number.isFinite(minutes) && minutes >= 0 ? minutes * 60 : 0;
}

export function formatWorkoutDuration(seconds) {
  const safe = Math.floor(Math.max(0, Number(seconds) || 0));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}
