import { useAppearance } from "../contexts/AppearanceContext";
import { workoutSeconds, formatWorkoutDuration } from "../utils/workoutMetrics";
import React, { useState, useEffect, useContext, useRef } from "react";
import { View, Text, ScrollView, TouchableOpacity, Alert, Modal, Linking } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as Location from "expo-location";
import * as Haptics from "expo-haptics";
import { useIsFocused } from "@react-navigation/native";
import { trackingType } from "../utils/tracking";
import { ROSE } from "../lib/constants";
import { Ctx } from "../contexts/AppContext";
import { getWorkoutThreshold, calculateIntegrityScore } from "../utils/workoutVerification";
import { EX_LIBRARY, CAT_PILL, CATEGORY_META } from "../data/exercises";
import { Row, NudgeBanner } from "../components/shared";
import { RouteMap } from "../components/RouteMap";
import { workout, useWorkout } from "../services/workoutStore";
import { activeSeconds, averageKmh, paceText, clockText } from "../lib/workoutCore";
import { useBackHandler } from "../utils/useBackHandler";

const MOVING_TYPES = ["walking", "running", "cycling", "hiking"];
const GPS_WAIT_SEC = 30;

function usePalette() {
  const appearance = useAppearance();
  return {
    appearance,
    bg: appearance.color("#FFF9F5", "backgroundColor"),
    card: appearance.color("#FFFFFF", "backgroundColor"),
    soft: appearance.color("#FFF0E8", "backgroundColor"),
    border: appearance.color("#EDE7E3", "borderColor"),
    text: appearance.color("#29272B", "color"),
    muted: appearance.color("#777278", "color"),
    accent: appearance.colors.accentText,
    amber: appearance.colors.amber,
    onAccent: appearance.color("#29272B", "onAccent"),
  };
}

function BigButton({ label, onPress, outline, color }) {
  const p = usePalette();
  return (
    <TouchableOpacity onPress={onPress} style={{ flex: 1, minHeight: 54, borderRadius: 14, alignItems: "center", justifyContent: "center",
      backgroundColor: outline ? p.soft : ROSE, borderWidth: outline ? 2 : 0, borderColor: color }}>
      <Text style={{ color: outline ? color : p.onAccent, fontWeight: "800", fontSize: 16 }}>{label}</Text>
    </TouchableOpacity>
  );
}

function Stat({ icon, value, label }) {
  const p = usePalette();
  return (
    <View style={{ flex: 1, backgroundColor: p.soft, borderRadius: 14, padding: 14, alignItems: "center", borderWidth: 1, borderColor: p.border }}>
      <Text style={{ fontSize: 18, marginBottom: 4 }}>{icon}</Text>
      <Text style={{ color: p.text, fontWeight: "800", fontSize: 20 }}>{value}</Text>
      <Text style={{ color: p.muted, fontSize: 11, marginTop: 2, textAlign: "center" }}>{label}</Text>
    </View>
  );
}

// Full-screen 3-2-1 with a tap on each number, then recording starts.
function Countdown({ onDone, onCancel }) {
  const p = usePalette();
  const [count, setCount] = useState(3);
  useEffect(() => {
    if (count === 0) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onDone();
      return undefined;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    const timer = setTimeout(() => setCount(count - 1), 1000);
    return () => clearTimeout(timer);
  }, [count]);
  return (
    <Modal visible animationType="fade" onRequestClose={onCancel}>
      <View style={{ flex: 1, backgroundColor: p.bg, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ color: ROSE, fontSize: 160, fontWeight: "800" }}>{count || "GO"}</Text>
        <TouchableOpacity onPress={onCancel} style={{ padding: 16 }}>
          <Text style={{ color: p.muted, fontSize: 15, fontWeight: "700" }}>Cancel</Text>
        </TouchableOpacity>
      </View>
    </Modal>
  );
}

// Shown before Android asks for "Allow all the time".
function BackgroundLocationExplainer({ onAllow, onSkip }) {
  const p = usePalette();
  return (
    <Modal visible animationType="slide" onRequestClose={onSkip}>
      <SafeAreaView style={{ flex: 1, backgroundColor: p.bg, padding: 24, justifyContent: "center" }}>
        <Text style={{ fontSize: 56, textAlign: "center" }}>📍</Text>
        <Text style={{ color: p.text, fontSize: 22, fontWeight: "800", textAlign: "center", marginVertical: 16 }}>
          Keep recording with your screen off
        </Text>
        <Text style={{ color: p.muted, fontSize: 15, lineHeight: 23, textAlign: "center", marginBottom: 28 }}>
          WeGoFit uses your location, including in the background, to measure the distance, pace and route of outdoor
          workouts while your screen is locked or you use another app. Location is only recorded during a workout you
          start, and stops when you pause or finish it.{"\n\n"}On the next screen, choose "Allow all the time".
        </Text>
        <View style={{ flexDirection: "row" }}><BigButton label="Continue" onPress={onAllow} /></View>
        <TouchableOpacity onPress={onSkip} style={{ padding: 16, alignItems: "center" }}>
          <Text style={{ color: p.muted, fontWeight: "700" }}>Not now</Text>
        </TouchableOpacity>
      </SafeAreaView>
    </Modal>
  );
}

function ReadyScreen({ exercise, onBack, onStart }) {
  const p = usePalette();
  const canGoOutside = MOVING_TYPES.includes(trackingType(exercise));
  const [outdoor, setOutdoor] = useState(canGoOutside);
  useBackHandler(onBack);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.bg }}>
      <StatusBar style={p.appearance.isDark ? "light" : "dark"} backgroundColor="transparent" translucent={true} />
      <ScrollView contentContainerStyle={{ paddingBottom: 110 }} showsVerticalScrollIndicator={false}>
        <TouchableOpacity onPress={onBack} style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
          <Text style={{ color: p.text, fontSize: 16, fontWeight: "700" }}>← Back</Text>
        </TouchableOpacity>
        <View style={{ alignItems: "center", paddingVertical: 24 }}>
          <Text style={{ fontSize: 80 }}>{exercise.emoji}</Text>
          <Text style={{ color: p.text, fontSize: 26, fontWeight: "800", marginTop: 12, textAlign: "center", paddingHorizontal: 24 }}>{exercise.name}</Text>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 14, flexWrap: "wrap", justifyContent: "center", paddingHorizontal: 16 }}>
            {[exercise.duration, exercise.calories, exercise.difficulty].map((v, i) => (
              <View key={i} style={{ backgroundColor: p.soft, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6 }}>
                <Text style={{ color: p.text, fontSize: 12, fontWeight: "600" }}>{v}</Text>
              </View>
            ))}
          </View>
        </View>

        {canGoOutside && (
          <View style={{ flexDirection: "row", gap: 10, paddingHorizontal: 16, marginBottom: 20 }}>
            {[[true, "🌳 Outdoor", "GPS distance and pace"], [false, "🏠 Indoor", "Steps and time"]].map(([value, label, note]) => (
              <TouchableOpacity key={label} onPress={() => setOutdoor(value)} accessibilityState={{ selected: outdoor === value }}
                style={{ flex: 1, borderRadius: 14, padding: 14, alignItems: "center", borderWidth: 2,
                  borderColor: outdoor === value ? ROSE : p.border, backgroundColor: outdoor === value ? p.soft : p.card }}>
                <Text style={{ color: p.text, fontWeight: "800" }}>{label}</Text>
                <Text style={{ color: p.muted, fontSize: 11, marginTop: 4 }}>{note}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        <View style={{ paddingHorizontal: 16, marginBottom: 20 }}>
          <Text style={{ color: p.text, fontWeight: "800", fontSize: 18, marginBottom: 12 }}>How To Do It</Text>
          {(exercise.instructions || []).map((step, i) => (
            <View key={i} style={{ backgroundColor: p.card, borderRadius: 10, padding: 12, marginBottom: 8, flexDirection: "row", alignItems: "flex-start" }}>
              <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: ROSE, alignItems: "center", justifyContent: "center", marginRight: 10 }}>
                <Text style={{ color: p.onAccent, fontSize: 11, fontWeight: "800" }}>{i + 1}</Text>
              </View>
              <Text style={{ color: p.text, fontSize: 14, flex: 1, lineHeight: 20 }}>{step.replace(/^\d+\.\s*/, "")}</Text>
            </View>
          ))}
        </View>

        {exercise.coachTip && (
          <View style={{ marginHorizontal: 16, marginBottom: 20, backgroundColor: p.soft, borderRadius: 12, borderLeftWidth: 4, borderLeftColor: ROSE, padding: 16 }}>
            <Text style={{ color: p.accent, fontWeight: "700", fontSize: 13, marginBottom: 6 }}>💪 Coach TinaBarks says:</Text>
            <Text style={{ color: p.text, fontSize: 14, lineHeight: 22 }}>{exercise.coachTip}</Text>
          </View>
        )}
      </ScrollView>
      <View style={{ position: "absolute", bottom: 0, left: 0, right: 0, flexDirection: "row", backgroundColor: p.bg, paddingHorizontal: 16, paddingBottom: 24, paddingTop: 12, borderTopWidth: 1, borderTopColor: p.border }}>
        <BigButton label="🏃 Start Workout" onPress={() => onStart(canGoOutside && outdoor)} />
      </View>
    </SafeAreaView>
  );
}

function LiveScreen({ snapshot, onLeave }) {
  const p = usePalette();
  const { session, gps, pedometer, now } = snapshot;
  const paused = session.status === "paused";
  const seconds = activeSeconds(session, now);
  const hasFix = gps === "ok";
  const gpsProblem = session.outdoor && !paused && (gps === "denied" || gps === "disabled" || (gps === "searching" && seconds >= GPS_WAIT_SEC));

  async function enableLocation() {
    const permission = await Location.getForegroundPermissionsAsync();
    if (permission.status !== "granted") {
      const asked = permission.canAskAgain === false ? permission : await Location.requestForegroundPermissionsAsync();
      if (asked.status !== "granted") { await Linking.openSettings(); return; }
    }
    if (!(await Location.hasServicesEnabledAsync())) {
      try { await Location.enableNetworkProviderAsync(); } catch (_declined) { return; }
    }
    workout.retryLocation();
  }

  return (
    <SafeAreaView style={p.appearance.styles.screen}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <Row style={{ justifyContent: "space-between", paddingVertical: 14 }}>
          <TouchableOpacity onPress={onLeave} accessibilityLabel="Back" hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
            <Text style={{ color: p.text, fontWeight: "700", fontSize: 16 }}>← Back</Text>
          </TouchableOpacity>
          <Text style={{ color: paused ? p.amber : "#EF4444", fontWeight: "800", fontSize: 13 }}>{paused ? "● PAUSED" : "● LIVE"}</Text>
          <Text style={{ color: p.text, fontWeight: "700", fontSize: 15 }}>{session.exercise.emoji} {session.exercise.name}</Text>
        </Row>

        <View style={{ alignItems: "center", paddingVertical: 28, backgroundColor: p.card, borderRadius: 20, marginBottom: 16, borderWidth: 1, borderColor: p.border }}>
          <Text style={{ color: p.muted, fontSize: 12, fontWeight: "600", letterSpacing: 2, marginBottom: 6 }}>DURATION</Text>
          <Text style={{ color: p.accent, fontSize: 56, fontWeight: "800" }}>{clockText(seconds)}</Text>
        </View>

        <View style={{ flexDirection: "row", gap: 10, marginBottom: 12 }}>
          <Stat icon="🔥" value={Math.round(session.kcalActive)} label="active kcal" />
          <Stat icon="⚡" value={Math.round(session.kcalTotal)} label="total kcal" />
        </View>

        {session.outdoor && (
          <>
            <View style={{ flexDirection: "row", gap: 10, marginBottom: 12 }}>
              <Stat icon="📍" value={(session.distance / 1000).toFixed(2)} label="km" />
              <Stat icon="⏱" value={paceText(session.speed)} label="current /km" />
              <Stat icon="📈" value={paceText(averageKmh(session, now))} label="average /km" />
            </View>
            {!hasFix && !gpsProblem && !paused && (
              <Text style={{ color: p.muted, textAlign: "center", marginBottom: 12 }}>Searching for GPS…</Text>
            )}
            {gpsProblem && (
              <View style={{ backgroundColor: p.soft, borderRadius: 14, padding: 14, marginBottom: 12, alignItems: "center", borderWidth: 1, borderColor: p.amber }}>
                <Text style={{ color: p.amber, fontWeight: "700" }}>📍 GPS unavailable</Text>
                <Text style={{ color: p.muted, fontSize: 12, textAlign: "center", marginTop: 4 }}>
                  {gps === "denied" ? "Location permission is off." : gps === "disabled" ? "Your phone's Location is off." : "No signal yet. Move into the open."}
                </Text>
                <TouchableOpacity onPress={() => enableLocation().catch(error => Alert.alert("Location", error.message))} style={{ marginTop: 10, backgroundColor: ROSE, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 9 }}>
                  <Text style={{ color: p.onAccent, fontWeight: "800" }}>Enable location</Text>
                </TouchableOpacity>
              </View>
            )}
          </>
        )}

        {pedometer === "ok" && (
          <View style={{ flexDirection: "row", marginBottom: 12 }}><Stat icon="👟" value={session.steps.toLocaleString()} label="steps this session" /></View>
        )}
        {pedometer === "ok" && !session.outdoor && (
          <Text style={{ color: p.muted, fontSize: 12, textAlign: "center", marginBottom: 12 }}>Keep your phone on you so your movement is counted.</Text>
        )}
        {(pedometer === "denied" || pedometer === "unavailable") && (
          <Text style={{ color: p.amber, fontSize: 12, textAlign: "center", marginBottom: 12 }}>
            👟 {pedometer === "denied" ? "Allow Physical activity to count steps." : "Step sensor is unavailable on this phone."}{session.outdoor ? "" : " Calories use the standard value for this exercise."}
          </Text>
        )}

        {session.route.length > 1 && (
          <View style={{ backgroundColor: p.card, borderRadius: 16, overflow: "hidden", marginBottom: 16, borderWidth: 1, borderColor: p.border }}>
            <RouteMap positions={session.route} height={180} />
          </View>
        )}

        <View style={{ flexDirection: "row", gap: 10 }}>
          <BigButton outline color={p.amber} label={paused ? "▶ RESUME" : "⏸ PAUSE"} onPress={() => paused ? workout.resume() : workout.pause()} />
          <BigButton label="⏹ FINISH" onPress={() => workout.finish()} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function SummaryScreen({ snapshot, onSaved }) {
  const p = usePalette();
  const { addExercise } = useContext(Ctx);
  const savingRef = useRef(false);
  const { session } = snapshot;
  const type = trackingType(session.exercise);
  const seconds = activeSeconds(session, snapshot.now);
  const distanceKm = Math.round(session.distance / 10) / 100;
  const avg = averageKmh(session, snapshot.now);
  // Indoor walking, running and cycling have no route to check.
  // A stationary bike gives the phone nothing to measure.
  const checkType = !session.outdoor && type === "cycling" ? "timer"
    : !session.outdoor && MOVING_TYPES.includes(type) ? "indoor_cardio" : type;
  const { usesGPS: usesGps, usesPedometer } = getWorkoutThreshold(checkType);
  // Without GPS or steps there is no score to show.
  const checkable = usesGps || (usesPedometer && !session.noStepSensor);
  const integrity = calculateIntegrityScore({ workoutType: checkType, distance_km: distanceKm, avgSpeed_kmh: avg, duration_sec: seconds, stepCount: session.steps });
  if (session.suspicious) { integrity.vehicleFlag = true; integrity.isVerified = false; }

  function discard() {
    Alert.alert("Discard this session?", "Your workout data will be lost.", [
      { text: "Cancel", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: () => workout.clear().then(onSaved) },
    ]);
  }
  useBackHandler(discard);

  async function handleSave() {
    if (savingRef.current) return;
    if (seconds < 1) { Alert.alert("Empty workout", "There is no recorded time to save."); return; }
    savingRef.current = true;
    try {
      await addExercise({
        id: session.id,
        name: session.exercise.name,
        exerciseId: session.exercise.id,
        type,
        durationMin: seconds / 60,
        duration_sec: seconds,
        // The diary counts active energy only; resting energy is already in the daily target.
        caloriesBurned: Math.round(session.kcalActive),
        totalCalories: Math.round(session.kcalTotal),
        caloriesEstimated: true,
        calorieModel: "MET_INTENSITY_V2",
        distance_km: usesGps ? distanceKm : 0,
        avgSpeed: usesGps ? avg : 0,
        maxSpeed: usesGps ? session.maxSpeed : 0,
        pace: usesGps ? paceText(avg) : "--",
        stepCount: session.steps,
        integrityScore: checkable ? integrity.score : null,
        verified: integrity.isVerified,
        suspiciousSpeed: session.suspicious,
        source: usesGps ? (integrity.isVerified ? "GPS_VERIFIED" : "GPS_UNVERIFIED") : (integrity.isVerified ? "STEPS_MET_VERIFIED" : "STEPS_MET_UNVERIFIED"),
        loggedAt: new Date().toISOString(),
      }, integrity.isVerified);
      await workout.clear();
      onSaved(!checkable || integrity.isVerified ? "Workout saved." : "Saved. It did not meet the minimum activity for challenge points.");
    } catch (_error) {
      Alert.alert("Could not save session", "Your session is still available. Please try again.");
    } finally { savingRef.current = false; }
  }

  return (
    <SafeAreaView style={p.appearance.styles.screen}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <Text style={{ color: p.text, fontSize: 26, fontWeight: "800", textAlign: "center", marginBottom: 4 }}>Session Complete! ✅</Text>
        <Text style={{ color: p.muted, fontSize: 16, textAlign: "center", marginBottom: 20 }}>{session.exercise.emoji} {session.exercise.name}</Text>
        <View style={{ flexDirection: "row", gap: 10, marginBottom: 12 }}>
          <Stat icon="⏱" value={clockText(seconds)} label="time" />
          <Stat icon="🔥" value={Math.round(session.kcalActive)} label="active kcal" />
          <Stat icon="⚡" value={Math.round(session.kcalTotal)} label="total kcal" />
        </View>
        {usesGps && (
          <View style={{ flexDirection: "row", gap: 10, marginBottom: 12 }}>
            <Stat icon="📍" value={distanceKm.toFixed(2)} label="km" />
            <Stat icon="📈" value={paceText(avg)} label="average /km" />
          </View>
        )}
        {session.steps > 0 && <Text style={{ color: p.text, fontWeight: "700", textAlign: "center", marginBottom: 8 }}>👟 {session.steps.toLocaleString()} steps</Text>}
        <Text style={{ color: p.muted, fontSize: 11, textAlign: "center", marginBottom: 14 }}>{!usesGps && (session.noStepSensor || !usesPedometer) ? "Estimated from your weight and the standard value for this exercise." : "Estimated from your weight and measured movement."}</Text>
        {session.route.length > 1 && (
          <View style={{ backgroundColor: p.card, borderRadius: 16, overflow: "hidden", marginBottom: 16, borderWidth: 1, borderColor: p.border }}>
            <RouteMap positions={session.route} height={180} />
          </View>
        )}

        {(checkable || integrity.vehicleFlag) && <View style={{ backgroundColor: p.card, borderRadius: 20, padding: 20, marginBottom: 20, borderWidth: 2, borderColor: integrity.isVerified ? "#4CAF50" : "#F59E0B" }}>
          {integrity.vehicleFlag ? (
            <Text style={{ color: p.muted, fontSize: 14, lineHeight: 20 }}>
              🚗 Unusual speed detected. This looks like a vehicle, so the session will not be saved.
            </Text>
          ) : (
            <>
              <Row style={{ justifyContent: "space-between", marginBottom: 12 }}>
                <Text style={{ fontSize: 16, fontWeight: "800", color: p.text }}>{integrity.isVerified ? "🏅" : "⚠️"} Workout Integrity Score</Text>
                <Text style={{ fontSize: 20, fontWeight: "800", color: p.accent }}>{integrity.score}/100</Text>
              </Row>
              {integrity.checks.map((check, i) => (
                <Row key={i} style={{ marginBottom: 8, gap: 8 }}>
                  <Text style={{ width: 20 }}>{check.passed === true ? "✅" : check.passed === null ? "⚡" : "❌"}</Text>
                  <Text style={{ color: p.muted, fontSize: 13, width: 70 }}>{check.label}</Text>
                  <Text style={{ flex: 1, color: p.text, fontSize: 13, fontWeight: "600" }}>{check.value}</Text>
                </Row>
              ))}
            </>
          )}
        </View>}

        {!integrity.vehicleFlag && <View style={{ flexDirection: "row", marginBottom: 12 }}><BigButton label="💾 Save Session" onPress={handleSave} /></View>}
        <TouchableOpacity onPress={integrity.vehicleFlag ? () => workout.clear().then(onSaved) : discard} style={{ alignItems: "center", paddingVertical: 10 }}>
          <Text style={{ color: p.muted, fontSize: 15 }}>{integrity.vehicleFlag ? "← Start New Session" : "🗑 Discard"}</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

// ─── EXERCISE ─────────────────────────────────────────────────────────────────
export function ExerciseScreen({ navigation, trainSubBar }) {
  const appearance = useAppearance();
  const { profile, dayLog, removeExercise, storageClientId } = useContext(Ctx);
  const snapshot = useWorkout();
  const focused = useIsFocused();
  const [screen, setScreen] = useState("library"); // library | ready
  const [selEx, setSelEx] = useState(null);
  const [catFilter, setCatFilter] = useState("all");
  const [toast, setToast] = useState(null);
  const [pending, setPending] = useState(null); // { outdoor, step: "explain" | "countdown" }
  const session = snapshot.session?.userId === storageClientId ? snapshot.session : null;

  // Back on the live screen leaves it running; a pill on other tabs brings you back.
  const leave = () => navigation?.navigate("Home");
  useBackHandler(leave, focused && !!session && session.status !== "done");

  async function prepare(outdoor) {
    if (!outdoor) { setPending({ outdoor, step: "countdown" }); return; }
    try {
      let permission = await Location.getForegroundPermissionsAsync();
      if (permission.status !== "granted" && permission.canAskAgain !== false) permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status === "granted") {
        const background = await Location.getBackgroundPermissionsAsync();
        if (background.status !== "granted" && background.canAskAgain !== false) { setPending({ outdoor, step: "explain" }); return; }
      }
    } catch (error) {
      console.log("[workout] permission check failed:", error?.message);
    }
    setPending({ outdoor, step: "countdown" });
  }

  async function allowBackground() {
    const { outdoor } = pending;
    setPending(null);
    try { await Location.requestBackgroundPermissionsAsync(); } catch (error) { console.log("[workout] background permission:", error?.message); }
    setPending({ outdoor, step: "countdown" });
  }

  async function begin() {
    const { outdoor } = pending;
    setPending(null);
    setScreen("library");
    await workout.start({ userId: storageClientId, exercise: selEx, outdoor, weightKg: Number(profile?.weight_kg || profile?.weight) });
  }

  function finished(message) {
    setSelEx(null);
    setScreen("library");
    if (typeof message === "string") {
      setToast(message);
      setTimeout(() => setToast(null), 3500);
    }
  }

  if (session?.status === "done") return <SummaryScreen snapshot={snapshot} onSaved={finished} />;
  if (session) return <LiveScreen snapshot={snapshot} onLeave={leave} />;

  if (screen === "ready" && selEx) {
    return (
      <>
        <ReadyScreen exercise={selEx} onBack={() => { setSelEx(null); setScreen("library"); }} onStart={prepare} />
        {pending?.step === "explain" && (
          <BackgroundLocationExplainer onAllow={allowBackground} onSkip={() => setPending({ ...pending, step: "countdown" })} />
        )}
        {pending?.step === "countdown" && <Countdown onDone={begin} onCancel={() => setPending(null)} />}
      </>
    );
  }

  const todayEx     = dayLog?.exercise || [];
  const totalBurned = dayLog?.totals?.caloriesBurned || 0;
  const totalMins   = Math.round(todayEx.reduce((s, e) => s + (workoutSeconds(e) / 60), 0));
  const filteredLib = catFilter === "all" ? EX_LIBRARY : EX_LIBRARY.filter(e => e.category === catFilter);

  // ── LIBRARY SCREEN (default) ─────────────────────────────────────────────────
  const catMeta = catFilter !== "all" ? CATEGORY_META[catFilter] : null;

  return (
    <SafeAreaView style={appearance.styles.screen}>
      {trainSubBar || null}
      {/* Toast */}
      {toast && (
        <View style={{ position: "absolute", top: 60, left: 24, right: 24, zIndex: 999,
          backgroundColor: appearance.color("#1A1A1A","backgroundColor"), borderRadius: 12, padding: 14, alignItems: "center",
          shadowColor: appearance.color("#000","shadowColor"), shadowRadius: 12, shadowOpacity: 0.2, shadowOffset: { width: 0, height: 4 } }}>
          <Text style={{ color: appearance.color("#FFFFFF","onAccent"), fontWeight: "700", fontSize: 14, textAlign: "center" }}>{toast}</Text>
        </View>
      )}

      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
          <Text style={{ color: appearance.color("#29272B","color"), fontSize: 22, fontWeight: "800" }}>
            Train with Coach TinaBarks
          </Text>
          <Text style={{ color: appearance.colors.accentText, fontSize: 13, fontWeight: "600", marginTop: 4 }}>
            All workouts are home-based — no gym equipment needed! 💪
          </Text>
        </View>

        {/* Home Workout Global Banner */}
        <View style={{ marginHorizontal: 16, marginTop: 10, marginBottom: 4,
          backgroundColor: appearance.color("rgba(255,107,53,0.1)","backgroundColor"), borderRadius: 10,
          paddingVertical: 8, paddingHorizontal: 14 }}>
          <Text style={{ color: appearance.color("#29272B","color"), fontSize: 12, fontWeight: "600", textAlign: "center" }}>
            Sweat at home today. Shine everywhere tomorrow. ✨
          </Text>
        </View>

        {/* Today's Summary Bar */}
        <View style={{ flexDirection: "row", paddingHorizontal: 16, gap: 10, marginTop: 12, marginBottom: 20 }}>
          {[
            { v: todayEx.length, l: "sessions"  },
            { v: totalMins,      l: "min total"  },
            { v: totalBurned,    l: "cal burned" },
          ].map((s, i) => (
            <View key={i} style={{ flex: 1, backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderRadius: 14, padding: 12,
              alignItems: "center", borderWidth: 1, borderColor: appearance.color("#EDE7E3","borderColor"), elevation: 1 }}>
              <Text style={{ color: appearance.colors.accentText, fontSize: 22, fontWeight: "800" }}>{s.v}</Text>
              <Text style={{ color: appearance.color("#777278","color"), fontSize: 11, marginTop: 2 }}>{s.l}</Text>
            </View>
          ))}
        </View>

        {/* Today's Sessions */}
        <View style={{ paddingHorizontal: 16, marginBottom: 20 }}>
          <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "700", fontSize: 17, marginBottom: 10 }}>
            Today's Sessions
          </Text>
          {todayEx.length === 0 ? (
            <View style={{ backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderRadius: 14,
              borderWidth: 1, borderColor: appearance.color("#EDE7E3","borderColor"), padding: 24, alignItems: "center" }}>
              <Text style={{ fontSize: 32, marginBottom: 8 }}>🏋️</Text>
              <Text style={{ color: appearance.color("#777278","color"), textAlign: "center", fontSize: 14 }}>
                No sessions today. Pick an exercise below! 👇
              </Text>
            </View>
          ) : (
            todayEx.map((ex, idx) => {
              const lib   = EX_LIBRARY.find(e => e.id === ex.exerciseId);
              const cat   = lib?.category || ex.type || "belly_fat";
              const pill  = CAT_PILL[cat] || CAT_PILL.belly_fat;
              const emoji = lib?.emoji || ex.emoji || "🏃";
              const hasScore = ex.integrityScore > 0;
              const scorePillBg    = !hasScore ? null : ex.integrityScore >= 60 ? "#ECFDF5" : "#FFFBEB";
              const scorePillColor = !hasScore ? null : ex.integrityScore >= 60 ? "#4CAF50" : "#F59E0B";
              const scorePillTxt   = !hasScore ? null : `${ex.verified ? "✅" : "⚠️"}${ex.integrityScore}`;
              return (
                <View key={idx} style={{ backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderRadius: 14, marginBottom: 8,
                  flexDirection: "row", alignItems: "center", padding: 14,
                  borderWidth: 1, borderColor: ex.verified === false ? appearance.color("#FDE68A","borderColor") : appearance.color("#EDE7E3","borderColor"),
                  elevation: 1 }}>
                  <Text style={{ fontSize: 26, marginRight: 12 }}>{emoji}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "700", fontSize: 15 }}>{ex.name}</Text>
                    <Text style={{ color: appearance.color("#777278","color"), fontSize: 12, marginTop: 2 }}>
                      {formatWorkoutDuration(workoutSeconds(ex))}
                      {ex.distance_km ? ` · ${ex.distance_km} km` : ""}
                      {ex.stepCount ? ` · ${ex.stepCount.toLocaleString()} steps` : ""}
                    </Text>
                  </View>
                  <View style={{ paddingHorizontal: 8, paddingVertical: 3,
                    borderRadius: 20, backgroundColor: pill.bg, marginRight: 6 }}>
                    <Text style={{ color: pill.text, fontSize: 11, fontWeight: "600" }}>
                      {ex.caloriesBurned} cal
                    </Text>
                  </View>
                  {hasScore && (
                    <View style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 20,
                      backgroundColor: scorePillBg, marginRight: 6 }}>
                      <Text style={{ color: scorePillColor, fontSize: 11, fontWeight: "700" }}>
                        {scorePillTxt}
                      </Text>
                    </View>
                  )}
                  <TouchableOpacity onPress={() => removeExercise(idx)}
                    style={{ width: 30, height: 30, borderRadius: 15,
                      backgroundColor: appearance.color("#FEF2F2","backgroundColor"), alignItems: "center", justifyContent: "center" }}>
                    <Text style={{ color: appearance.colors.red, fontSize: 14 }}>🗑</Text>
                  </TouchableOpacity>
                </View>
              );
            })
          )}
        </View>

        {/* Exercise Library */}
        <View style={{ paddingHorizontal: 16, marginBottom: 16 }}>
          <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "700", fontSize: 17, marginBottom: 12 }}>
            Exercise Library
          </Text>

          {/* Category Filter Pills */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingRight: 16, marginBottom: 14 }}>
            {[
              { id: "all",       label: "All"              },
              { id: "belly_fat", label: "🔥 Belly Fat & Weight Loss" },
              { id: "tone",      label: "💪 Tone & Sculpt" },
              { id: "recovery",  label: "😴 Energy & Recovery" },
            ].map(f => (
              <TouchableOpacity key={f.id} onPress={() => setCatFilter(f.id)}
                style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, marginRight: 8,
                  backgroundColor: catFilter === f.id ? ROSE : appearance.color("#FFF0E8","backgroundColor"),
                  borderWidth: 1, borderColor: catFilter === f.id ? ROSE : appearance.color("#EDE7E3","borderColor") }}>
                <Text style={{ color: catFilter === f.id ? appearance.color("#29272B","onAccent") : appearance.color("#777278","color"),
                  fontWeight: "600", fontSize: 12 }}>{f.label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {/* Category Banner */}
          {catMeta && (
            <View style={{ backgroundColor: catMeta.bannerBg, borderRadius: 16,
              borderLeftWidth: 4, borderLeftColor: catMeta.color, padding: 16, marginBottom: 16 }}>
              <Text style={{ color: catMeta.color, fontWeight: "800", fontSize: 18, marginBottom: 6 }}>
                {catMeta.title}
              </Text>
              <Text style={{ color: appearance.color("#29272B","color"), fontSize: 12, lineHeight: 18 }}>
                {catMeta.body}
              </Text>
            </View>
          )}

          {/* Exercise Cards */}
          {filteredLib.map(ex => {
            const pill = CAT_PILL[ex.category] || CAT_PILL.belly_fat;
            const diffColor = ex.difficulty === "Advanced" ? "#EF4444"
              : ex.difficulty === "Intermediate" ? ROSE : "#4CAF50";
            return (
              <TouchableOpacity key={ex.id} activeOpacity={0.7}
                onPress={() => { setSelEx(ex); setScreen("ready"); }}
                style={{ backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderRadius: 16, marginBottom: 10,
                  flexDirection: "row", alignItems: "center", padding: 14,
                  borderWidth: 1, borderColor: appearance.color("#EDE7E3","borderColor"), elevation: 1 }}>
                {/* Emoji circle */}
                <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: appearance.color("#FFF0E8","backgroundColor"),
                  alignItems: "center", justifyContent: "center", marginRight: 12 }}>
                  <Text style={{ fontSize: 20 }}>{ex.emoji}</Text>
                </View>
                {/* Middle info */}
                <View style={{ flex: 1 }}>
                  <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "700", fontSize: 15 }}>{ex.name}</Text>
                  <Text style={{ color: appearance.color("#777278","color"), fontSize: 11, marginTop: 2 }}>
                    {ex.duration} · {ex.calories}
                  </Text>
                  <Text style={{ color: diffColor, fontSize: 11, fontWeight: "600", marginTop: 2 }}>
                    {ex.difficulty}
                  </Text>
                </View>
                {/* Right side */}
                <View style={{ alignItems: "flex-end" }}>
                  <View style={{ width: 6, height: 6, borderRadius: 3,
                    backgroundColor: ex.categoryColor || pill.text, marginBottom: 4 }} />
                  <Text style={{ color: appearance.color("#777278","color"), fontSize: 11 }}>MET {ex.met}</Text>
                  <Text style={{ color: appearance.color("#777278","color"), fontSize: 18, marginTop: 2 }}>›</Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
