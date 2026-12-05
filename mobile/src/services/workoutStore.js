// The one running workout. It lives outside the screens, so changing tabs or locking
// the phone does not stop it, and it is saved to disk so it survives a restart.
import { useEffect, useState } from "react";
import { AppState, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import * as core from "../lib/workoutCore";
import { DEFAULT_WEIGHT_KG } from "../lib/calories";
import { getWorkoutThreshold } from "../utils/workoutVerification";
import { trackingType } from "../utils/tracking";

let Pedometer = null;
try { Pedometer = require("expo-sensors").Pedometer; } catch (_e) { Pedometer = null; }

export const LOCATION_TASK = "wegofit-workout-location";
const STORAGE_KEY = "gf_active_workout_v2";
// If the app was closed longer than this, the session is paused where it was last seen.
const ABANDONED_MS = 30 * 60000;

let state = { session: null, weightKg: DEFAULT_WEIGHT_KG, gps: "off", pedometer: null, now: Date.now() };
const listeners = new Set();
let stepSubscription = null;
let watchSubscription = null;
let ticker = null;
let operation = 0;
let writes = Promise.resolve();
let lastSaved = 0;
let hydration = null;
// After returning to the app, wait for the step counter to deliver its backlog.
let holdEnergyUntil = 0;

function emit(patch) {
  state = { ...state, ...patch, now: Date.now() };
  listeners.forEach(listener => listener(state));
}

function persist(force = false) {
  const now = Date.now();
  if (!force && now - lastSaved < 5000) return writes;
  lastSaved = now;
  const snapshot = state.session && { session: state.session, weightKg: state.weightKg };
  writes = writes.then(() => snapshot
    ? AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot))
    : AsyncStorage.removeItem(STORAGE_KEY)).catch(() => {});
  return writes;
}

function update(change, patch = {}, force = false) {
  if (!state.session) return;
  emit({ ...patch, session: change(state.session) });
  persist(force);
}

function tick() {
  const now = Date.now();
  if (state.session?.status !== "active") return emit({});
  const visible = AppState.currentState === "active";
  // Without live sensors (screen locked indoors) wait, then average over the whole gap.
  const commit = now >= holdEnergyUntil && (visible || state.session.outdoor);
  // lastSeenAt must advance even with no sensor data, or a restart would treat a
  // long indoor workout as abandoned at its first second.
  update(s => ({ ...(commit ? core.commitEnergy(s, state.weightKg, now) : s), lastSeenAt: now }));
}

function startTicker() {
  if (!ticker) ticker = setInterval(tick, 1000);
}
function stopTicker() {
  clearInterval(ticker);
  ticker = null;
}

async function ensurePermission(get, request) {
  const existing = await get();
  if (existing.status === "granted" || existing.canAskAgain === false) return existing;
  return request();
}

// Remembered on the session so calories can fall back to the exercise value.
function noStepSensor(reason) {
  update(s => ({ ...s, noStepSensor: true }), { pedometer: reason });
}

async function startSteps(current) {
  const threshold = getWorkoutThreshold(trackingType(state.session.exercise));
  if (!threshold.usesPedometer) return emit({ pedometer: null });
  try {
    if (!Pedometer || !(await Pedometer.isAvailableAsync())) return noStepSensor("unavailable");
    const { status } = await ensurePermission(Pedometer.getPermissionsAsync, Pedometer.requestPermissionsAsync);
    if (current !== operation) return undefined;
    if (status !== "granted") return noStepSensor("denied");
    // From here a step count of zero is a real measurement, not a missing one.
    update(s => ({ ...core.setSteps(s, s.steps, Date.now()), noStepSensor: false }), { pedometer: "ok" });
    const base = state.session.steps;
    const subscription = Pedometer.watchStepCount(event => {
      if (current !== operation) return;
      // Android sends a baseline event of one when the subscription starts.
      const count = Math.max(0, Math.round(event.steps || 0) - (Platform.OS === "android" ? 1 : 0));
      holdEnergyUntil = 0;
      update(s => core.setSteps(s, base + count, Date.now()));
    });
    if (current !== operation) subscription.remove();
    else stepSubscription = subscription;
  } catch (_error) {
    noStepSensor("unavailable");
  }
  return undefined;
}

function receiveLocations(locations) {
  if (state.session?.status !== "active" || !state.session.outdoor) return;
  const now = Date.now();
  update(s => locations.reduce((next, location) => core.addLocation(next, location, now), s), { gps: "ok" });
  update(s => core.commitEnergy(s, state.weightKg, now));
}

async function startLocation(current) {
  if (!state.session.outdoor) return emit({ gps: "off" });
  emit({ gps: "searching" });
  try {
    const { status } = await ensurePermission(Location.getForegroundPermissionsAsync, Location.requestForegroundPermissionsAsync);
    if (current !== operation) return undefined;
    if (status !== "granted") return emit({ gps: "denied" });
    if (!(await Location.hasServicesEnabledAsync())) return emit({ gps: "disabled" });
    const options = { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 2000, distanceInterval: 5 };
    try {
      // A foreground service keeps recording with the screen locked.
      await Location.startLocationUpdatesAsync(LOCATION_TASK, {
        ...options,
        activityType: Location.ActivityType.Fitness,
        pausesUpdatesAutomatically: false,
        showsBackgroundLocationIndicator: true,
        foregroundService: {
          notificationTitle: "WeGoFit workout in progress",
          notificationBody: "Recording your route, distance and time.",
          notificationColor: "#FF5A1F",
        },
      });
      if (current !== operation) await stopLocationTask();
    } catch (error) {
      console.log("[workout] background location unavailable:", error?.message);
      const subscription = await Location.watchPositionAsync(options, location => receiveLocations([location]));
      if (current !== operation) subscription.remove();
      else watchSubscription = subscription;
    }
  } catch (error) {
    console.log("[workout] GPS could not start:", error?.message);
    emit({ gps: "disabled" });
  }
  return undefined;
}

async function stopLocationTask() {
  try {
    if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) await Location.stopLocationUpdatesAsync(LOCATION_TASK);
  } catch (_notRunning) {}
}

function startSensors() {
  const current = ++operation;
  startTicker();
  // One permission dialog at a time.
  startSteps(current).then(() => current === operation && startLocation(current)).catch(() => {});
}

async function stopSensors() {
  operation += 1;
  stepSubscription?.remove();
  stepSubscription = null;
  watchSubscription?.remove();
  watchSubscription = null;
  await stopLocationTask();
}

export function hydrateWorkout() {
  if (!hydration) {
    hydration = AsyncStorage.getItem(STORAGE_KEY).then(raw => {
      if (!raw || state.session) return;
      const saved = JSON.parse(raw);
      let session = saved.session;
      if (session?.version !== 2 || !session.exercise || !Number.isFinite(session.startedAt)) return;
      if (session.status === "active" && Date.now() - session.lastSeenAt > ABANDONED_MS) {
        session = core.pauseSession(session, saved.weightKg, session.lastSeenAt);
      }
      emit({ session, weightKg: saved.weightKg || DEFAULT_WEIGHT_KG });
      if (session.status === "active") startSensors();
    }).catch(() => {});
  }
  return hydration;
}

export const workout = {
  getState: () => state,
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  async start({ userId, exercise, outdoor, weightKg }) {
    await stopSensors();
    const maxKmh = getWorkoutThreshold(trackingType(exercise)).maxAvgSpeed_kmh;
    const session = core.createSession({ id: Crypto.randomUUID(), userId, exercise, outdoor, maxKmh }, Date.now());
    emit({ session, weightKg: weightKg > 0 ? weightKg : DEFAULT_WEIGHT_KG, gps: outdoor ? "searching" : "off", pedometer: null });
    persist(true);
    startSensors();
  },
  async pause() {
    update(s => core.pauseSession(s, state.weightKg, Date.now()), { gps: "off" }, true);
    await stopSensors();
  },
  resume() {
    if (state.session?.status !== "paused") return;
    update(s => core.resumeSession(s, Date.now()), {}, true);
    startSensors();
  },
  async finish() {
    update(s => core.finishSession(s, state.weightKg, Date.now()), {}, true);
    stopTicker();
    await stopSensors();
  },
  // Re-request GPS after the user changed a permission or turned location on.
  retryLocation() {
    if (state.session?.status !== "active") return;
    stopSensors().then(startSensors).catch(() => {});
  },
  async clear() {
    stopTicker();
    emit({ session: null, gps: "off", pedometer: null });
    await persist(true);
    await stopSensors();
  },
};

if (TaskManager.defineTask) {
  TaskManager.defineTask(LOCATION_TASK, async ({ data, error }) => {
    if (error || !data?.locations?.length) return;
    await hydrateWorkout();
    if (!state.session) { await stopLocationTask(); return; }
    receiveLocations(data.locations);
  });
}

AppState.addEventListener("change", async next => {
  if (next !== "active" || state.session?.status !== "active") return;
  holdEnergyUntil = Date.now() + 4000;
  // iOS can report the steps taken while the app was suspended; Android's
  // counter delivers them to the existing subscription by itself.
  if (Platform.OS === "ios" && Pedometer && state.pedometer === "ok") {
    try {
      const session = state.session;
      let from = session.startedAt, steps = 0;
      for (const pause of [...session.pauses, { from: Date.now(), to: null }]) {
        if (pause.from > from) steps += (await Pedometer.getStepCountAsync(new Date(from), new Date(pause.from))).steps;
        from = pause.to ?? pause.from;
      }
      update(s => core.setSteps(s, steps, Date.now()));
    } catch (_unsupported) {}
  }
});

export function useWorkout() {
  const [snapshot, setSnapshot] = useState(state);
  useEffect(() => {
    const unsubscribe = workout.subscribe(setSnapshot);
    setSnapshot(workout.getState());
    hydrateWorkout();
    return () => { unsubscribe(); };
  }, []);
  return snapshot;
}
