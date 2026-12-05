import React from "react";
import { Text, TouchableOpacity } from "react-native";
import { useWorkout } from "../services/workoutStore";
import { activeSeconds, clockText } from "../lib/workoutCore";
import { useAppearance } from "../contexts/AppearanceContext";
import { ROSE } from "../lib/constants";

// Reminds the member that a workout is still recording while they use other tabs.
export function WorkoutPill({ userId, onPress }) {
  const appearance = useAppearance();
  const { session, now } = useWorkout();
  if (!session || session.userId !== userId) return null;
  const label = session.status === "done" ? "Workout finished – save it"
    : `Workout ${session.status === "paused" ? "paused" : "in progress"} · ${clockText(activeSeconds(session, now))}`;
  return (
    <TouchableOpacity onPress={onPress} accessibilityRole="button"
      style={{ position: "absolute", alignSelf: "center", bottom: 92, backgroundColor: ROSE, borderRadius: 22, paddingHorizontal: 18, paddingVertical: 11, elevation: 6 }}>
      <Text style={{ color: appearance.color("#29272B", "onAccent"), fontWeight: "800", fontSize: 13 }}>🏃 {label}</Text>
    </TouchableOpacity>
  );
}
