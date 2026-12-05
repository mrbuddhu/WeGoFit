import { useAppearance } from "../contexts/AppearanceContext";
import { estimateWorkoutCalories, workoutSeconds, formatWorkoutDuration } from "../utils/workoutMetrics";
import React, { useState, useEffect, useContext, useRef } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Alert,
  Dimensions,
  AppState,
  Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as Location from "expo-location";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
import { useIsFocused } from "@react-navigation/native";
import { trackingType, assessFix } from "../utils/tracking";
import Svg, { Circle, Polyline, Rect, Text as SvgText } from "react-native-svg";

import S from "../lib/styles";
import { ROSE, C, SH, SW } from "../lib/constants";
import { Ctx } from "../contexts/AppContext";
import { haversine, fmtDur, fmtPace } from "../utils/calculations";
import {
  getWorkoutThreshold,
  calculateIntegrityScore,
  fmtDurationSec,
} from "../utils/workoutVerification";
import { EX_LIBRARY, CAT_PILL, CATEGORY_META } from "../data/exercises";
import { Card, Row, Spacer, NudgeBanner } from "../components/shared";

let Pedometer = null;
try { Pedometer = require("expo-sensors").Pedometer; } catch (_e) { Pedometer = null; }

// ─── ROUTE MAP ───────────────────────────────────────────────────────────────
function RouteMap({ positions, height = 200 }) {
  const appearance = useAppearance();
  if (positions.length === 0) {
    return (
      <View style={{ height, backgroundColor: appearance.colors.cardLight, borderRadius: 12, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ color: appearance.colors.greyDim, fontSize: 13 }}>Waiting for GPS...</Text>
      </View>
    );
  }

  const W = SW - 32 - 32; // padding
  const PAD = 20;
  const lats = positions.map(p => p.lat);
  const lngs = positions.map(p => p.lng);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  const latSpan = maxLat - minLat || 0.0001;
  const lngSpan = maxLng - minLng || 0.0001;
  const scaleX = (W - PAD * 2) / lngSpan;
  const scaleY = (height - PAD * 2) / latSpan;
  const scale = Math.min(scaleX, scaleY);

  const toX = lng => PAD + (W - PAD * 2 - lngSpan * scale) / 2 + (lng - minLng) * scale;
  const toY = lat => PAD + (height - PAD * 2 - latSpan * scale) / 2 + (maxLat - lat) * scale;

  const segments = [];
  for (const point of positions) {
    const segment = point.segment ?? 0;
    if (!segments.length || segments[segments.length - 1].id !== segment) segments.push({ id: segment, points: [] });
    segments[segments.length - 1].points.push(`${toX(point.lng)},${toY(point.lat)}`);
  }
  const last = positions[positions.length - 1];
  const first = positions[0];

  return (
    <View style={{ borderRadius: 12, overflow: "hidden", backgroundColor: appearance.colors.cardLight }}>
      <Svg width={W} height={height}>
        <Rect width={W} height={height} fill={appearance.colors.cardLight} />
        {segments.filter(segment => segment.points.length >= 2).map(segment => (
          <Polyline key={segment.id} points={segment.points.join(" ")} fill="none" stroke={appearance.colors.green} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {/* Start dot */}
        <Circle cx={toX(first.lng)} cy={toY(first.lat)} r={6} fill={appearance.colors.white} />
        <SvgText x={toX(first.lng)} y={toY(first.lat) + 4} textAnchor="middle" fill={appearance.colors.bg} fontSize={7} fontWeight="bold">S</SvgText>
        {/* Current dot */}
        <Circle cx={toX(last.lng)} cy={toY(last.lat)} r={8} fill={appearance.colors.green} opacity={0.25} />
        <Circle cx={toX(last.lng)} cy={toY(last.lat)} r={5} fill={appearance.colors.green} />
        <Circle cx={toX(last.lng)} cy={toY(last.lat)} r={2} fill={appearance.colors.white} />
      </Svg>
    </View>
  );
}

// ─── EXERCISE ─────────────────────────────────────────────────────────────────
export function ExerciseScreen({ navigation, trainSubBar }) {
  const appearance = useAppearance();
  const { profile, dayLog, addExercise, removeExercise, storageClientId } = useContext(Ctx);

  // screen: "library" | "ready" | "active" | "paused" | "done"
  const [screen,    setScreen]   = useState("library");
  const [selEx,     setSelEx]    = useState(null);
  const [catFilter, setCatFilter] = useState("all");
  const [toast,     setToast]    = useState(null);

  // live session state
  const [elapsed,   setElapsed]  = useState(0);   // seconds
  const [liveCal,   setLiveCal]  = useState(0);
  const [positions, setPositions] = useState([]);
  const [dist,      setDist]     = useState(0);    // metres
  const [speed,     setSpeed]    = useState(0);    // km/h
  const [maxSpeed,  setMaxSpeed] = useState(0);
  const [gpsOk,     setGpsOk]   = useState(false);

  const timerRef   = useRef(null);
  const locSub     = useRef(null);
  const appStateRef = useRef(AppState.currentState);
  const focused = useIsFocused();
  const mountedRef = useRef(true);
  const phaseRef = useRef("library");
  const operationRef = useRef(0);
  const startingRef = useRef(false);
  const permissionDepthRef = useRef(0);
  const backgroundPauseRef = useRef(null);
  async function requestSensorPermission(getPermission, requestPermission, operation) {
    const existing = await getPermission();
    if (operation !== operationRef.current || !mountedRef.current) return existing;
    if (existing.status === "granted" || existing.canAskAgain === false) return existing;
    permissionDepthRef.current += 1;
    try { return await requestPermission(); }
    finally {
      permissionDepthRef.current -= 1;
      clearTimeout(backgroundPauseRef.current);
      // Let Android restore its Activity after dismissing a permission sheet.
      backgroundPauseRef.current = setTimeout(() => {
        if (mountedRef.current && permissionDepthRef.current === 0 && appStateRef.current === "background" && phaseRef.current === "active") pauseSession("permission-background");
      }, 1000);
    }
  }
  const clockRef = useRef({ accumulated: 0, startedAt: null });
  const stepsRef = useRef(0);
  const stepBaseRef = useRef(0);
  const lastFixRef = useRef(0);
  const suspiciousSpeedRef = useRef(false);
  const anchorRef = useRef(null);
  const savingRef = useRef(false);
  const routeSegmentRef = useRef(0);
  const sessionIdRef = useRef(null);
  const checkpointQueueRef = useRef(Promise.resolve());
  const checkpointKey = storageClientId ? `gf_active_workout_${storageClientId}` : null;

  // pedometer state
  const [stepCount,      setStepCount]      = useState(0);
  const [pedometerAvail, setPedometerAvail] = useState(false);
  const [pedometerMessage, setPedometerMessage] = useState(null);
  const pedometerSub          = useRef(null);

  // nudge banner
  const [nudgeMsg,  setNudgeMsg]  = useState(null);
  const nudgeShown5 = useRef(false);
  const nudgeShown10 = useRef(false);
  const distRef    = useRef(0);
  const maxSpeedRef = useRef(0);
  const posRef     = useRef([]);

  async function checkpointSession() {
    if (!checkpointKey || !selEx || !["active", "paused", "done"].includes(phaseRef.current)) return;
    const clock = clockRef.current;
    const durationMs = clock.accumulated + (clock.startedAt === null ? 0 : Math.max(0, Date.now() - clock.startedAt));
    const payload = { version: 1, sessionId: sessionIdRef.current, exercise: selEx, durationMs,
      steps: stepsRef.current, distance: distRef.current, maxSpeed: maxSpeedRef.current, positions: posRef.current,
      suspiciousSpeed: suspiciousSpeedRef.current, phase: phaseRef.current };
    const next = checkpointQueueRef.current.then(() => {
      if (payload.sessionId !== sessionIdRef.current || phaseRef.current === "library") return;
      return AsyncStorage.setItem(checkpointKey, JSON.stringify(payload));
    });
    checkpointQueueRef.current = next.catch(() => {});
    await next;
  }
  function clearCheckpoint() {
    phaseRef.current = "library";
    const next = checkpointQueueRef.current.then(() => checkpointKey ? AsyncStorage.removeItem(checkpointKey) : undefined);
    checkpointQueueRef.current = next.catch(() => {});
    return next;
  }
  useEffect(() => {
    let cancelled = false;
    if (checkpointKey) AsyncStorage.getItem(checkpointKey).then(raw => {
      if (!raw || cancelled || phaseRef.current !== "library") return;
      const saved = JSON.parse(raw);
      if (saved.version !== 1 || !saved.exercise || !Number.isFinite(saved.durationMs) || saved.durationMs < 0) return;
      saved.exercise = EX_LIBRARY.find(ex => ex.id === saved.exercise.id) || saved.exercise;
      sessionIdRef.current = saved.sessionId || Crypto.randomUUID();
      clockRef.current = { accumulated: saved.durationMs, startedAt: null };
      stepsRef.current = Math.max(0, Number(saved.steps) || 0);
      distRef.current = Math.max(0, Number(saved.distance) || 0);
      maxSpeedRef.current = Math.max(0, Number(saved.maxSpeed) || 0);
      suspiciousSpeedRef.current = saved.suspiciousSpeed === true;
      posRef.current = Array.isArray(saved.positions) ? saved.positions.filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lng)).slice(-3000) : [];
      routeSegmentRef.current = Math.max(0, ...posRef.current.map(p => Number(p.segment) || 0)) + 1;
      phaseRef.current = saved.phase === "done" ? "done" : "paused";
      setSelEx(saved.exercise); setElapsed(Math.floor(saved.durationMs / 1000)); setStepCount(stepsRef.current);
      setDist(Math.round(distRef.current)); setPositions(posRef.current); setMaxSpeed(maxSpeedRef.current);
      setScreen(phaseRef.current); setToast("Recovered your saved workout. Tap Resume to continue.");
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [checkpointKey]);
  useEffect(() => {
    const timer = setInterval(() => checkpointSession().catch(() => {}), 5000);
    return () => { clearInterval(timer); checkpointSession().catch(() => {}); };
  }, [selEx, checkpointKey]);

  // formatted timer HH:MM:SS
  function fmtElapsed(s) {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    const pad = n => String(n).padStart(2, "0");
    return h > 0 ? `${pad(h)}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
  }

  // avg speed km/h from distance + elapsed
  function avgSpeedKmh() {
    if (elapsed < 5 || dist < 10) return 0;
    return Math.round((dist / 1000) / (elapsed / 3600) * 10) / 10;
  }

  // pace MM:SS /km
  function paceStr(kmh) {
    if (!kmh || kmh < 0.5) return "--:--";
    const secPerKm = Math.round(3600 / kmh);
    const m = Math.floor(secPerKm / 60);
    const s = secPerKm % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  function refreshClock() {
    const clock = clockRef.current;
    const seconds = Math.floor((clock.accumulated + (clock.startedAt === null ? 0 : Date.now() - clock.startedAt)) / 1000);
    setElapsed(seconds);
    if (lastFixRef.current && Date.now() - lastFixRef.current > 15000) { setGpsOk(false); setSpeed(0); }
    if (selEx) {
      const weightKg = Number(profile?.weight_kg || profile?.weight) || 65;
      const t = getWorkoutThreshold(trackingType(selEx));
      const met = selEx.met || 8;
      const calories = estimateWorkoutCalories(met, weightKg, seconds);
      setLiveCal(calories);
    }
  }

  function startTimer() {
    if (timerRef.current !== null) return;
    clockRef.current.startedAt = Date.now();
    refreshClock();
    timerRef.current = setInterval(refreshClock, 1000);
  }

  function stopTimer() {
    if (clockRef.current.startedAt !== null) {
      clockRef.current.accumulated += Math.max(0, Date.now() - clockRef.current.startedAt);
      clockRef.current.startedAt = null;
    }
    clearInterval(timerRef.current);
    timerRef.current = null;
    if (mountedRef.current) refreshClock();
  }

  function stopPedometer() {
    pedometerSub.current?.remove();
    pedometerSub.current = null;
  }

  function stopSensors() {
    locSub.current?.remove();
    locSub.current = null;
    stopPedometer();
    anchorRef.current = null;
  }

  async function startPedometer(operation) {
    try {
      if (!Pedometer || !(await Pedometer.isAvailableAsync())) {
        if (mountedRef.current && operation === operationRef.current) {
          setPedometerAvail(false);
          setPedometerMessage("Step sensor is unavailable on this device.");
        }
        return;
      }
      const { status } = await requestSensorPermission(Pedometer.getPermissionsAsync, Pedometer.requestPermissionsAsync, operation);
      if (!mountedRef.current || operation !== operationRef.current) return;
      if (status !== "granted") {
        setPedometerAvail(false);
        setPedometerMessage("Enable Physical activity permission to count steps.");
        return;
      }
      setPedometerAvail(true);
      setPedometerMessage(null);
      stepBaseRef.current = stepsRef.current;
      const subscription = Pedometer.watchStepCount(evt => {
        if (!mountedRef.current || operation !== operationRef.current || phaseRef.current !== "active") return;
        // SDK 53 Android publishes a synthetic first baseline event of one.
        const count = Math.max(0, Math.round(evt.steps || 0) - (Platform.OS === "android" ? 1 : 0));
        stepsRef.current = Math.max(stepsRef.current, stepBaseRef.current + count);
        setStepCount(stepsRef.current);
      });
      if (operation !== operationRef.current || !mountedRef.current) subscription.remove();
      else pedometerSub.current = subscription;
    } catch (_e) {
      if (mountedRef.current && operation === operationRef.current) {
        setPedometerAvail(false);
        setPedometerMessage("Step counting could not start. Check Physical activity permission.");
      }
    }
  }

  async function acquireSensors(operation) {
    const threshold = getWorkoutThreshold(trackingType(selEx));
    const needsGps = threshold.usesGPS;
    if (!needsGps) {
      if (mountedRef.current && operation === operationRef.current) setGpsOk(false);
      if (threshold.usesPedometer) await startPedometer(operation);
      else { setPedometerAvail(false); setPedometerMessage(null); }
      return;
    }
    // Start motion independently of GPS acquisition; an indoor GPS wait must not
    // delay counting steps or prevent the workout clock from running.
    if (threshold.usesPedometer) await startPedometer(operation);
    if (!mountedRef.current || operation !== operationRef.current) return;
    try {
      const { status } = await requestSensorPermission(Location.getForegroundPermissionsAsync, Location.requestForegroundPermissionsAsync, operation);
      if (!mountedRef.current || operation !== operationRef.current) return;
      setGpsOk(false);
      if (status !== "granted") {
        setToast("Location permission is unavailable. The timer still runs; enable precise Location in Android settings to record a route.");
      }
      if (status === "granted") {
        const enabled = await Location.hasServicesEnabledAsync();
        if (!mountedRef.current || operation !== operationRef.current) return;
        if (!enabled) {
          setToast("Turn on your phone's Location to record distance. The workout timer still runs.");
          return;
        }
        const subscription = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 2000, distanceInterval: 5 },
          location => {
            if (!mountedRef.current || operation !== operationRef.current || phaseRef.current !== "active") return;
            const maxKmh = getWorkoutThreshold(trackingType(selEx)).maxAvgSpeed_kmh;
            const fix = assessFix(anchorRef.current, location, maxKmh);
            if (fix.vehicleFlag) suspiciousSpeedRef.current = true;
            if (fix.reason === "invalid_or_stale_fix") setGpsOk(false);
            setSpeed(fix.speedKmh);
            if (!fix.accepted) return;
            lastFixRef.current = location.timestamp;
            setGpsOk(true);
            anchorRef.current = fix.point;
            distRef.current += fix.metres;
            setDist(Math.round(distRef.current));
            // Bound display history; accumulated distance remains independent.
            posRef.current = [...posRef.current, { ...fix.point, segment: routeSegmentRef.current }].slice(-3000);
            setPositions(posRef.current);
            if (fix.speedKmh > maxSpeedRef.current) {
              maxSpeedRef.current = fix.speedKmh;
              setMaxSpeed(fix.speedKmh);
            }
          }
        );
        if (!mountedRef.current || operation !== operationRef.current) subscription.remove();
        else locSub.current = subscription;
      }
    } catch (_error) {
      if (mountedRef.current && operation === operationRef.current) {
        setGpsOk(false);
        setToast("GPS could not start. Your timer continues; check Location settings.");
      }
    }
  }

  function pauseSession(reason = "user") {
    // No tokens, identity or coordinates in lifecycle diagnostics.
    console.info("[WeGoFitWorkout] pause", { reason: typeof reason === "string" ? reason : "user", phase: phaseRef.current, appState: appStateRef.current });
    ++operationRef.current;
    startingRef.current = false;
    stopTimer();
    stopSensors();
    phaseRef.current = "paused";
    checkpointSession().catch(() => {});
    if (mountedRef.current) { setSpeed(0); setScreen("paused"); }
  }

  useEffect(() => {
    const subscription = AppState.addEventListener("change", next => {
      // Permission sheets can report inactive OR background on Android.
      // Defer only permission transitions; real background/navigation still pauses.
      appStateRef.current = next;
      if (next === "active") clearTimeout(backgroundPauseRef.current);
      if (next === "background" && permissionDepthRef.current > 0) return;
      if (next === "background" && phaseRef.current === "active") {
        pauseSession("background");
        setToast("Workout paused in the background. Tap Resume to continue.");
      } else if (next === "background" && phaseRef.current === "starting") {
        pauseSession("background-during-start");
      }
      appStateRef.current = next;
    });
    return () => subscription.remove();
  }, [selEx, profile]);

  useEffect(() => {
    if (!focused && ["active", "starting"].includes(phaseRef.current)) pauseSession("navigation");
  }, [focused]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimeout(backgroundPauseRef.current);
      ++operationRef.current;
      clearInterval(timerRef.current);
      timerRef.current = null;
      stopSensors();
    };
  }, []);

  async function beginSession(reset) {
    console.info("[WeGoFitWorkout] begin", { reset, phase: phaseRef.current, appState: appStateRef.current, nativeState: AppState.currentState });
    if (startingRef.current || phaseRef.current === "active") return;
    startingRef.current = true;
    phaseRef.current = "starting";
    const operation = ++operationRef.current;
    if (reset) {
      sessionIdRef.current = Crypto.randomUUID();
      clockRef.current = { accumulated: 0, startedAt: null };
      stepsRef.current = 0; stepBaseRef.current = 0; suspiciousSpeedRef.current = false; lastFixRef.current = 0;
      setElapsed(0); setLiveCal(0); setDist(0); setSpeed(0); setMaxSpeed(0); setPositions([]);
      setStepCount(0); setPedometerAvail(false); setPedometerMessage(null); setNudgeMsg(null);
      distRef.current = 0; maxSpeedRef.current = 0; posRef.current = [];
      nudgeShown5.current = false; nudgeShown10.current = false;
    }
    anchorRef.current = null;
    routeSegmentRef.current += 1;
    startingRef.current = false;
    // A foreground button tap is authoritative; a stale native AppState value
    // must not silently reject Resume. Subsequent background events still pause.
    appStateRef.current = "active";
    phaseRef.current = "active";
    startTimer();
    setScreen("active");
    setToast(null);
    console.info("[WeGoFitWorkout] active", { timerRunning: timerRef.current !== null });
    // Sensor/permission setup must not block the visible Resume action. The
    // operation token prevents a late setup from reviving a paused session.
    acquireSensors(operation).catch(() => {});
  }

  function startSession() { return beginSession(true); }
  function resumeSession() { return beginSession(false); }

  function finishSession() {
    ++operationRef.current;
    startingRef.current = false;
    stopTimer();
    stopSensors();
    phaseRef.current = "done";
    checkpointSession().catch(() => {});
    setSpeed(0);
    setScreen("done");
  }

  function discardSession() {
    Alert.alert(
      "Discard this session?",
      "Your workout data will be lost.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Discard", style: "destructive", onPress: () => {
          ++operationRef.current;
          startingRef.current = false;
          stopTimer();
          stopSensors();
          phaseRef.current = "library";
          clearCheckpoint().catch(() => {}); setScreen("library"); setSelEx(null);
        }},
      ]
    );
  }

  const todayEx     = dayLog?.exercise || [];
  const totalBurned = dayLog?.totals?.caloriesBurned || 0;
  const totalMins   = todayEx.reduce((s, e) => s + (workoutSeconds(e) / 60), 0);
  const filteredLib = catFilter === "all" ? EX_LIBRARY : EX_LIBRARY.filter(e => e.category === catFilter);
  const distKm      = (dist / 1000).toFixed(2);
  const avg         = avgSpeedKmh();

  // Mid-session nudge alerts
  useEffect(() => {
    if (screen !== "active" || !selEx) return;
    const t = getWorkoutThreshold(trackingType(selEx));
    const elapsed_min = elapsed / 60;
    const distanceKm  = dist / 1000;

    if (t.usesGPS) {
      if (!nudgeShown5.current && elapsed_min >= 5 && distanceKm < 0.1) {
        nudgeShown5.current = true;
        setNudgeMsg("🏃 Still warming up? We haven't detected much movement yet!");
      }
      if (!nudgeShown10.current && elapsed_min >= 10 && distanceKm < 0.2) {
        nudgeShown10.current = true;
        Alert.alert(
          "Are you still working out? 🤔",
          "We haven't detected much movement in the last 10 minutes.\n\nSessions without movement won't count toward challenges.",
          [
            { text: "Yes, I'm going! 💪", style: "default" },
            { text: "End Session", style: "destructive", onPress: finishSession },
          ]
        );
      }
      const threshold = getWorkoutThreshold(trackingType(selEx));
      if (speed > threshold.maxAvgSpeed_kmh && speed > 0) {
        setNudgeMsg("🚗 You're moving very fast — are you in a vehicle?");
      }
    }
  }, [elapsed, screen]);

  // ── READY SCREEN ────────────────────────────────────────────────────────────
  if (screen === "ready" && selEx) {
    const catColor = selEx.categoryColor || ROSE;
    const diffColor = selEx.difficulty === "Advanced" ? "#EF4444"
      : selEx.difficulty === "Intermediate" ? ROSE : "#4CAF50";
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: appearance.color("#FFF9F5","backgroundColor") }}>
        <StatusBar style={appearance.isDark ? "light" : "dark"} backgroundColor="transparent" translucent={true} />
        <ScrollView contentContainerStyle={{ paddingBottom: 100 }} showsVerticalScrollIndicator={false}>
          {/* Back button */}
          <TouchableOpacity onPress={() => { setSelEx(null); clearCheckpoint().catch(() => {}); setScreen("library"); }}
            style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
            <Text style={{ color: appearance.color("#29272B","color"), fontSize: 16, fontWeight: "700" }}>← Back</Text>
          </TouchableOpacity>

          {/* Hero */}
          <View style={{ alignItems: "center", paddingVertical: 24 }}>
            <Text style={{ fontSize: 80 }}>{selEx.emoji}</Text>
            <Text style={{ color: appearance.color("#29272B","color"), fontSize: 26, fontWeight: "800", marginTop: 12, textAlign: "center",
              paddingHorizontal: 24 }}>{selEx.name}</Text>
            {/* Badge row */}
            <View style={{ flexDirection: "row", gap: 8, marginTop: 14, flexWrap: "wrap",
              justifyContent: "center", paddingHorizontal: 16 }}>
              {[selEx.duration, selEx.calories, selEx.difficulty].map((v, i) => (
                <View key={i} style={{ backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderRadius: 20,
                  paddingHorizontal: 12, paddingVertical: 6 }}>
                  <Text style={{ color: i === 2 ? diffColor : appearance.color("#29272B","color"), fontSize: 12, fontWeight: "600" }}>{v}</Text>
                </View>
              ))}
            </View>
            {/* Home workout badge */}
            <View style={{ marginTop: 14, backgroundColor: appearance.color("rgba(255,107,53,0.15)","backgroundColor"), borderRadius: 20,
              paddingHorizontal: 14, paddingVertical: 6,
              borderWidth: 1, borderColor: ROSE }}>
              <Text style={{ color: appearance.colors.accentText, fontSize: 12, fontWeight: "700" }}>🏠 Home Workout — No Equipment</Text>
            </View>
          </View>

          {/* Instructions */}
          <View style={{ paddingHorizontal: 16, marginBottom: 20 }}>
            <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "800", fontSize: 18, marginBottom: 12 }}>
              How To Do It
            </Text>
            {(selEx.instructions || []).map((step, i) => (
              <View key={i} style={{ backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderRadius: 10, padding: 12,
                marginBottom: 8, flexDirection: "row", alignItems: "flex-start" }}>
                <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: ROSE,
                  alignItems: "center", justifyContent: "center", marginRight: 10, marginTop: 1, flexShrink: 0 }}>
                  <Text style={{ color: appearance.color("#29272B","color"), fontSize: 11, fontWeight: "800" }}>{i + 1}</Text>
                </View>
                <Text style={{ color: appearance.color("#29272B","color"), fontSize: 14, flex: 1, lineHeight: 20 }}>
                  {step.replace(/^\d+\.\s*/, "")}
                </Text>
              </View>
            ))}
          </View>

          {/* Coach Tip */}
          {selEx.coachTip && (
            <View style={{ marginHorizontal: 16, marginBottom: 20,
              backgroundColor: appearance.color("rgba(255,107,53,0.1)","backgroundColor"), borderRadius: 12,
              borderLeftWidth: 4, borderLeftColor: ROSE, padding: 16 }}>
              <Text style={{ color: appearance.colors.accentText, fontWeight: "700", fontSize: 13, marginBottom: 6 }}>
                💪 Coach TinaBarks says:
              </Text>
              <Text style={{ color: appearance.color("#29272B","color"), fontSize: 14, lineHeight: 22 }}>
                {selEx.coachTip}
              </Text>
            </View>
          )}

          {/* Cal/min info */}
          <View style={{ marginHorizontal: 16, backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderRadius: 14, padding: 16,
            borderWidth: 1, borderColor: appearance.color("#EDE7E3","borderColor"), marginBottom: 16 }}>
            <Row>
              <Text style={{ fontSize: 18, marginRight: 10 }}>🔥</Text>
              <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "600", fontSize: 15 }}>
                ~{selEx.calPerMin} cal/min · MET {selEx.met}
              </Text>
            </Row>
          </View>
        </ScrollView>

        {/* Start Workout CTA — fixed bottom */}
        <View style={{ position: "absolute", bottom: 0, left: 0, right: 0,
          backgroundColor: appearance.color("#FFF9F5","backgroundColor"), paddingHorizontal: 16, paddingBottom: 24, paddingTop: 12,
          borderTopWidth: 1, borderTopColor: appearance.color("#EDE7E3","borderTopColor") }}>
          <TouchableOpacity onPress={startSession}
            style={{ height: 56, borderRadius: 14, backgroundColor: ROSE,
              alignItems: "center", justifyContent: "center",
              shadowColor: ROSE, shadowRadius: 12, shadowOpacity: 0.35, shadowOffset: { width: 0, height: 4 } }}>
            <Text style={{ color: appearance.color("#29272B","onAccent"), fontWeight: "800", fontSize: 16 }}>🏃 Start Workout</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // ── ACTIVE / PAUSED SCREEN ───────────────────────────────────────────────────
  if (screen === "active" || screen === "paused") {
    const isPaused = screen === "paused";
    const usesGps = getWorkoutThreshold(trackingType(selEx)).usesGPS;
    return (
      <SafeAreaView style={appearance.styles.screen}>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
          {/* Status bar */}
          <Row style={{ justifyContent: "space-between", paddingVertical: 14 }}>
            <Row>
              <View style={{ width: 10, height: 10, borderRadius: 5, marginRight: 6,
                backgroundColor: isPaused ? appearance.colors.amber : appearance.color("#EF4444","backgroundColor") }} />
              <Text style={{ color: isPaused ? appearance.colors.amber : appearance.color("#EF4444","color"), fontWeight: "700", fontSize: 13 }}>
                {isPaused ? "PAUSED" : "LIVE"}
              </Text>
            </Row>
            <Row>
              <Text style={{ fontSize: 20, marginRight: 6 }}>{selEx?.emoji}</Text>
              <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "700", fontSize: 15 }}>{selEx?.name}</Text>
            </Row>
          </Row>

          {toast && <NudgeBanner message={toast} onDismiss={() => setToast(null)} />}
          {/* Big timer */}
          <View style={{ alignItems: "center", paddingVertical: 28,
            backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderRadius: 20, marginBottom: 16,
            borderWidth: 1, borderColor: appearance.color("#EDE7E3","borderColor"),
            shadowColor: appearance.color("#000","shadowColor"), shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 2 } }}>
            <Text style={{ color: appearance.color("#777278","color"), fontSize: 12, fontWeight: "600", letterSpacing: 2, marginBottom: 6 }}>
              DURATION
            </Text>
            <Text style={{ color: appearance.colors.accentText, fontSize: 56, fontWeight: "800", letterSpacing: -1 }}>
              {fmtElapsed(elapsed)}
            </Text>
          </View>

          {/* Stat boxes */}
          <View style={{ flexDirection: "row", gap: 10, marginBottom: 12 }}>
            <View style={{ flex: 1, backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderRadius: 14, padding: 14, alignItems: "center",
              borderWidth: 1, borderColor: appearance.color("#EDE7E3","borderColor") }}>
              <Text style={{ fontSize: 20, marginBottom: 4 }}>🔥</Text>
              <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "800", fontSize: 22 }}>{liveCal}</Text>
              <Text style={{ color: appearance.color("#777278","color"), fontSize: 11, marginTop: 2 }}>calories</Text>
            </View>
            {gpsOk ? (
              <View style={{ flex: 1, backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderRadius: 14, padding: 14, alignItems: "center",
                borderWidth: 1, borderColor: appearance.color("#EDE7E3","borderColor") }}>
                <Text style={{ fontSize: 20, marginBottom: 4 }}>📍</Text>
                <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "800", fontSize: 22 }}>{distKm}</Text>
                <Text style={{ color: appearance.color("#777278","color"), fontSize: 11, marginTop: 2 }}>km</Text>
              </View>
            ) : (
              <View style={{ flex: 1, backgroundColor: appearance.color("rgba(245,158,11,0.12)","backgroundColor"), borderRadius: 14, padding: 14, alignItems: "center",
                borderWidth: 1, borderColor: appearance.color("rgba(245,158,11,0.25)","borderColor"), justifyContent: "center" }}>
                <Text style={{ color: appearance.colors.amber, fontSize: 11, textAlign: "center", fontWeight: "600" }}>
                  {usesGps ? "📍 GPS unavailable" : "👟 Indoor tracking"}
                </Text>
              </View>
            )}
          </View>

          {gpsOk && (
            <View style={{ flexDirection: "row", gap: 10, marginBottom: 12 }}>
              <View style={{ flex: 1, backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderRadius: 14, padding: 14, alignItems: "center",
                borderWidth: 1, borderColor: appearance.color("#EDE7E3","borderColor") }}>
                <Text style={{ fontSize: 18, marginBottom: 4 }}>⚡</Text>
                <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "800", fontSize: 20 }}>{speed}</Text>
                <Text style={{ color: appearance.color("#777278","color"), fontSize: 11, marginTop: 2 }}>km/h speed</Text>
              </View>
              <View style={{ flex: 1, backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderRadius: 14, padding: 14, alignItems: "center",
                borderWidth: 1, borderColor: appearance.color("#EDE7E3","borderColor") }}>
                <Text style={{ fontSize: 18, marginBottom: 4 }}>📈</Text>
                <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "800", fontSize: 20 }}>{paceStr(avg)}</Text>
                <Text style={{ color: appearance.color("#777278","color"), fontSize: 11, marginTop: 2 }}>/km pace</Text>
              </View>
            </View>
          )}

          {/* Step counter */}
          {pedometerAvail && (
            <View style={{ backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderRadius: 14, padding: 14, marginBottom: 12,
              borderWidth: 1, borderColor: appearance.color("#EDE7E3","borderColor"), flexDirection: "row", alignItems: "center" }}>
              <Text style={{ fontSize: 20, marginRight: 10 }}>👟</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "800", fontSize: 20 }}>
                  {stepCount.toLocaleString()}
                </Text>
                <Text style={{ color: appearance.color("#777278","color"), fontSize: 11, marginTop: 1 }}>steps this session</Text>
              </View>
              <View style={{ backgroundColor: appearance.color("rgba(16,185,129,0.12)","backgroundColor"), borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 }}>
                <Text style={{ color: appearance.color("#256B28","color"), fontSize: 11, fontWeight: "700" }}>{isPaused ? "PAUSED" : stepCount > 0 ? "ACTIVE" : "WARMING UP"}</Text>
              </View>
            </View>
          )}
          {!!pedometerMessage && (
            <View style={{ backgroundColor: appearance.color("rgba(245,158,11,0.12)","backgroundColor"), borderRadius: 12, padding: 12, marginBottom: 12,
              borderWidth: 1, borderColor: appearance.color("rgba(245,158,11,0.25)","borderColor") }}>
              <Text style={{ color: appearance.color("#825500","color"), fontSize: 12, textAlign: "center" }}>👟 {pedometerMessage}</Text>
            </View>
          )}

          {/* Nudge banner */}
          {nudgeMsg && (
            <NudgeBanner message={nudgeMsg} onDismiss={() => setNudgeMsg(null)} />
          )}

          {/* Route map */}
          {gpsOk && positions.length > 1 && (
            <View style={{ backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderRadius: 16, overflow: "hidden", marginBottom: 16,
              borderWidth: 1, borderColor: appearance.color("#EDE7E3","borderColor") }}>
              <RouteMap positions={positions} height={180} />
            </View>
          )}

          {/* Controls */}
          <Row style={{ gap: 10 }}>
            <TouchableOpacity
              onPress={isPaused ? resumeSession : pauseSession}
              style={{ flex: 1, paddingVertical: 16, borderRadius: 14, alignItems: "center",
                backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderWidth: 2, borderColor: appearance.colors.amber }}>
              <Text style={{ color: appearance.colors.amber, fontWeight: "800", fontSize: 16 }}>
                {isPaused ? "▶ RESUME" : "⏸ PAUSE"}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={finishSession}
              style={{ flex: 1, paddingVertical: 16, borderRadius: 14, alignItems: "center",
                backgroundColor: ROSE,
                shadowColor: ROSE, shadowRadius: 8, shadowOpacity: 0.3, shadowOffset: { width: 0, height: 3 } }}>
              <Text style={{ color: appearance.color("#29272B","onAccent"), fontWeight: "800", fontSize: 16 }}>⏹ FINISH</Text>
            </TouchableOpacity>
          </Row>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // ── DONE / SUMMARY SCREEN ────────────────────────────────────────────────────
  if (screen === "done" && selEx) {
    const avg2           = avgSpeedKmh();
    const distKmFinal    = Math.round(distRef.current / 10) / 100;
    const isStationary   = !getWorkoutThreshold(trackingType(selEx)).usesGPS;
    const weightKg       = Number(profile?.weight_kg || profile?.weight) || 65;
    const durationHr     = elapsed / 3600;
    const met            = selEx.met || 8;
    const finalCal = estimateWorkoutCalories(met, weightKg, elapsed);
    const calSource = "📊 Estimated from weight, exercise & active duration";
    const integrity   = calculateIntegrityScore({
      workoutType:  trackingType(selEx),
      distance_km:  distKmFinal,
      avgSpeed_kmh: avg2,
      duration_sec: elapsed,
      stepCount,
    });
    if (suspiciousSpeedRef.current) { integrity.vehicleFlag = true; integrity.isVerified = false; }
    const scoreColor = integrity.score >= 80 ? ROSE : integrity.score >= 60 ? "#4CAF50" : integrity.score >= 41 ? "#F59E0B" : "#EF4444";
    const scoreBarW  = `${integrity.score}%`;

    async function handleSave() {
      if (savingRef.current) return;
      if (elapsed < 1) { Alert.alert("Empty workout", "Resume and record some workout time before saving, or discard this session."); return; }
      savingRef.current = true;
      try {
      if (integrity.vehicleFlag || suspiciousSpeedRef.current) {
        Alert.alert(
          "Session Not Counted 🚗",
          "This session detected vehicle-speed movement and won't be saved.\n\nStart a new session when ready to run!",
          [{ text: "OK", style: "default", onPress: () => { clearCheckpoint().catch(() => {}); setScreen("library"); setSelEx(null); } }]
        );
        return;
      }
      const durationMin = elapsed / 60;
      await addExercise({
        id:             sessionIdRef.current || Crypto.randomUUID(),
        name:           selEx.name,
        exerciseId:     selEx.id,
        type:           trackingType(selEx),
        durationMin,
        duration_sec: elapsed,
        caloriesBurned: finalCal,
        caloriesEstimated: true,
        calorieModel: "MET_TIME_V1",
        distance_km:    isStationary ? 0 : distKmFinal,
        avgSpeed:       isStationary ? 0 : avg2,
        maxSpeed:       isStationary ? 0 : maxSpeedRef.current,
        pace:           isStationary ? "--" : paceStr(avg2),
        stepCount,
        integrityScore: integrity.score,
        verified:       integrity.isVerified && !suspiciousSpeedRef.current,
        suspiciousSpeed: suspiciousSpeedRef.current,
        source:         isStationary
          ? (integrity.isVerified ? "STEPS_MET_VERIFIED" : "STEPS_MET_UNVERIFIED")
          : (integrity.isVerified ? "GPS_VERIFIED"       : "GPS_UNVERIFIED"),
        loggedAt:       new Date().toISOString(),
      }, integrity.isVerified);
      await clearCheckpoint();
      if (integrity.isVerified) {
        clearCheckpoint().catch(() => {}); setScreen("library"); setSelEx(null);
        setToast("Workout saved on this device. Cloud sync is checked separately.");
        setTimeout(() => setToast(null), 3500);
      } else {
        Alert.alert(
          "Session Saved ⚠️",
          "Your session was saved but didn't meet the minimum activity thresholds.\n\nNo challenge credit or points awarded this time — keep pushing! 💪",
          [{ text: "Got it!", style: "default", onPress: () => { clearCheckpoint().catch(() => {}); setScreen("library"); setSelEx(null); } }]
        );
      }
      } catch (_error) {
        Alert.alert("Could not save session", "Your session is still available. Please try again.");
      } finally { savingRef.current = false; }
    }

    return (
      <SafeAreaView style={appearance.styles.screen}>
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
          <Text style={{ color: appearance.color("#29272B","color"), fontSize: 26, fontWeight: "800", textAlign: "center", marginBottom: 4 }}>
            Session Complete! ✅
          </Text>
          <Row style={{ justifyContent: "center", marginBottom: 20 }}>
            <Text style={{ fontSize: 22, marginRight: 6 }}>{selEx.emoji}</Text>
            <Text style={{ color: appearance.color("#777278","color"), fontSize: 16 }}>{selEx.name}</Text>
          </Row>

          {/* Stats summary */}
          <View style={{ backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderRadius: 20, padding: 20, marginBottom: 16,
            borderWidth: 1, borderColor: appearance.color("#EDE7E3","borderColor"),
            shadowColor: appearance.color("#000","shadowColor"), shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 2 } }}>
            <View style={{ flexDirection: "row", gap: 10, marginBottom: 12 }}>
              {[
                { v: fmtElapsed(elapsed),                                    l: "time"     },
                ...(!isStationary ? [{ v: gpsOk ? `${distKmFinal}km` : "--", l: "distance" }] : []),
                { v: `${finalCal}`,                                          l: "calories" },
              ].map(s => (
                <View key={s.l} style={{ flex: 1, alignItems: "center", backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderRadius: 12, padding: 12 }}>
                  <Text style={{ color: appearance.colors.accentText, fontWeight: "800", fontSize: 18 }}>{s.v}</Text>
                  <Text style={{ color: appearance.color("#777278","color"), fontSize: 11, marginTop: 2 }}>{s.l}</Text>
                </View>
              ))}
            </View>
            {pedometerAvail && (
              <Row style={{ justifyContent: "center", gap: 6 }}>
                <Text style={{ fontSize: 16 }}>👟</Text>
                <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "700" }}>{stepCount.toLocaleString()} steps</Text>
              </Row>
            )}
            <Text style={{ color: appearance.color("#777278","color"), fontSize: 10, textAlign: "center", marginTop: 8 }}>
              {calSource}
            </Text>
            {gpsOk && (
              <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
                {[
                  { l: "Avg Speed", v: `${avg2} km/h` },
                  { l: "Max Speed", v: `${maxSpeed} km/h` },
                  { l: "Avg Pace",  v: `${paceStr(avg2)} /km` },
                ].map(s => (
                  <View key={s.l} style={{ flex: 1, alignItems: "center" }}>
                    <Text style={{ color: appearance.color("#777278","color"), fontSize: 12 }}>{s.l}</Text>
                    <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "700", fontSize: 15 }}>{s.v}</Text>
                  </View>
                ))}
              </View>
            )}
          </View>

          {/* Route map */}
          {gpsOk && positions.length > 1 && (
            <View style={{ backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderRadius: 16, overflow: "hidden", marginBottom: 16,
              borderWidth: 1, borderColor: appearance.color("#EDE7E3","borderColor") }}>
              <RouteMap positions={positions} height={180} />
            </View>
          )}

          {/* ── INTEGRITY CARD ── */}
          <View style={{
            backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderRadius: 20, padding: 20, marginBottom: 20,
            borderWidth: 2,
            borderColor: integrity.vehicleFlag ? appearance.color("#F59E0B","borderColor") : integrity.isVerified ? appearance.color("#4CAF50","borderColor") : appearance.color("#F59E0B","borderColor"),
            shadowColor: appearance.color("#000","shadowColor"), shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 2 },
          }}>
            {integrity.vehicleFlag ? (
              <>
                <Text style={{ fontSize: 18, fontWeight: "800", color: appearance.color("#F59E0B","color"), marginBottom: 8 }}>🚗 Unusual Speed Detected</Text>
                <Text style={{ color: appearance.color("#777278","color"), fontSize: 14, lineHeight: 20 }}>
                  Average speed was {avg2} km/h — too fast for {selEx.name}.{"\n\n"}
                  Looks like you might have been in a vehicle! No worries — start a fresh session when you're ready to run! 🏃
                </Text>
                <View style={{ backgroundColor: appearance.color("rgba(245,158,11,0.12)","backgroundColor"), borderRadius: 10, padding: 10, marginTop: 12 }}>
                  <Text style={{ color: appearance.color("#F59E0B","color"), fontWeight: "700", fontSize: 13, textAlign: "center" }}>Session will not be saved</Text>
                </View>
              </>
            ) : (
              <>
                <Row style={{ justifyContent: "space-between", marginBottom: 12 }}>
                  <Text style={{ fontSize: 16, fontWeight: "800", color: appearance.color("#29272B","color") }}>
                    {integrity.isVerified ? "🏅" : "⚠️"} Workout Integrity Score
                  </Text>
                  <Text style={{ fontSize: 20, fontWeight: "800", color: scoreColor }}>
                    {integrity.score}<Text style={{ fontSize: 12, color: appearance.color("#777278","color") }}>/100</Text>
                  </Text>
                </Row>

                {/* Score bar */}
                <View style={{ height: 8, backgroundColor: appearance.color("#EDE7E3","backgroundColor"), borderRadius: 4, marginBottom: 16, overflow: "hidden" }}>
                  <View style={{ height: 8, width: scoreBarW, backgroundColor: scoreColor, borderRadius: 4 }} />
                </View>

                {/* Check rows */}
                {integrity.checks.map((c, i) => (
                  <Row key={i} style={{ marginBottom: 8, gap: 8 }}>
                    <Text style={{ width: 20, fontSize: 14 }}>
                      {c.passed === true ? "✅" : c.passed === null ? "⚡" : "❌"}
                    </Text>
                    <Text style={{ color: appearance.color("#777278","color"), fontSize: 13, width: 70 }}>{c.label}</Text>
                    <Text style={{ flex: 1, color: appearance.color("#29272B","color"), fontSize: 13, fontWeight: "600" }}>{c.value}</Text>
                    <Text style={{ color: scoreColor, fontSize: 12, fontWeight: "700" }}>+{c.points}</Text>
                  </Row>
                ))}

                {/* Verdict */}
                <View style={{
                  marginTop: 12, borderRadius: 12, padding: 12,
                  backgroundColor: integrity.isVerified ? appearance.color("rgba(16,185,129,0.12)","backgroundColor") : appearance.color("rgba(245,158,11,0.12)","backgroundColor"),
                }}>
                  <Text style={{ color: integrity.isVerified ? appearance.color("#256B28","color") : appearance.color("#F59E0B","color"), fontWeight: "800", fontSize: 14, textAlign: "center" }}>
                    {integrity.isVerified
                      ? "✅ VERIFIED SESSION — Full challenge credit awarded!"
                      : "⚠️ LOW ACTIVITY — Minimum thresholds not met. You've got this next time! 💪"}
                  </Text>
                </View>
              </>
            )}
          </View>

          {!integrity.vehicleFlag && (
            <TouchableOpacity onPress={handleSave}
              style={{ paddingVertical: 17, borderRadius: 16, alignItems: "center",
                backgroundColor: ROSE, marginBottom: 12,
                shadowColor: ROSE, shadowRadius: 12, shadowOpacity: 0.35, shadowOffset: { width: 0, height: 4 } }}>
              <Text style={{ color: appearance.color("#29272B","onAccent"), fontWeight: "800", fontSize: 17 }}>💾 Save Session</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity onPress={discardSession} style={{ alignItems: "center", paddingVertical: 10 }}>
            <Text style={{ color: appearance.color("#777278","color"), fontSize: 15 }}>{integrity.vehicleFlag ? "← Start New Session" : "🗑 Discard"}</Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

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
          <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "700", fontSize: 14 }}>{toast}</Text>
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
              const hasScore = ex.integrityScore != null;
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
