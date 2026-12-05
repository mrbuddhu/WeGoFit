// The server decides who has access (get_entitlement). The app only caches the
// last answer so a member who is offline is not locked out.
import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../lib/supabase";

export const TRIAL_DAYS = 7;
const DAY_MS = 86400000;
const cacheKey = userId => `gf_entitlement_${userId}`;
const deviceTrialKey = userId => `gf_trial_start_${userId}`;

// A cached trial keeps counting down while offline.
export function fromCache(cached, nowMs = Date.now()) {
  if (!cached || !["active", "trial", "expired_trial", "none"].includes(cached.status)) return null;
  if (cached.status !== "trial") return { status: cached.status, trialDays: cached.trialDays || 0 };
  const elapsed = (cached.trialDays || 0) + Math.max(0, Math.floor((nowMs - cached.savedAt) / DAY_MS));
  return { status: elapsed < TRIAL_DAYS ? "trial" : "expired_trial", trialDays: elapsed };
}

async function readServer() {
  const { data, error } = await supabase.rpc("get_entitlement");
  if (error) throw error;
  return data;
}

export async function startTrial(deviceStartMs) {
  const { error } = await supabase.rpc("start_trial",
    deviceStartMs ? { p_device_start: new Date(deviceStartMs).toISOString() } : {});
  if (error) throw new Error("Could not start your free trial. " + error.message);
}

export async function fetchEntitlement(userId) {
  try {
    let data = await readServer();
    if (data.status === "none") {
      // A trial started on this phone by an older version is carried over once.
      const local = Number(await AsyncStorage.getItem(deviceTrialKey(userId)));
      if (Number.isFinite(local) && local > 0) {
        await startTrial(local);
        data = await readServer();
      }
    }
    const result = { status: data.status, trialDays: data.trial_days_elapsed || 0 };
    await AsyncStorage.setItem(cacheKey(userId), JSON.stringify({ ...result, savedAt: Date.now() }));
    return result;
  } catch (error) {
    const cached = fromCache(JSON.parse(await AsyncStorage.getItem(cacheKey(userId)) || "null"));
    if (cached) return cached;
    return { status: "none", trialDays: 0, error: error.message };
  }
}

async function activitySummary(userId) {
  try {
    const keys = await AsyncStorage.getAllKeys();
    let meals = 0;
    for (const key of keys.filter(k => k.startsWith(`gf_log_${userId}_`))) {
      const log = JSON.parse(await AsyncStorage.getItem(key) || "{}");
      meals += Object.values(log.meals || {}).reduce((sum, list) => sum + (list?.length || 0), 0);
    }
    const workouts = JSON.parse(await AsyncStorage.getItem(`gf_workouts_${userId}`) || "[]").length;
    const sleepDays = JSON.parse(await AsyncStorage.getItem(`gf_sleep_history_${userId}`) || "[]").length;
    return { meals, workouts, sleepDays };
  } catch (_unreadableCache) {
    return { meals: 0, workouts: 0, sleepDays: 0 };
  }
}

// status: "loading" | "active" | "trial" | "expired_trial" | "none"
export function useEntitlement(userId) {
  const [state, setState] = useState({ status: "loading", trialDays: 0 });
  const [trialStats, setTrialStats] = useState(null);

  const check = useCallback(async () => {
    if (!userId) { setState({ status: "none", trialDays: 0 }); return; }
    const next = await fetchEntitlement(userId);
    if (next.status === "expired_trial") setTrialStats(await activitySummary(userId));
    setState(next);
  }, [userId]);

  useEffect(() => {
    check().catch(() => {});
    const interval = setInterval(() => check().catch(() => {}), 60000);
    const listener = AppState.addEventListener("change", next => {
      if (next === "active") check().catch(() => {});
    });
    return () => { clearInterval(interval); listener.remove(); };
  }, [check]);

  return { subStatus: state.status, trialDays: state.trialDays, trialStats, recheck: check };
}
