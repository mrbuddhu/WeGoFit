import { C } from "../lib/constants";
import { deleteAuthenticatedAccount } from "../services/accountDeletion";
import { workout } from "../services/workoutStore";
import { reminderManager } from "../services/reminders";
import React, { useState, useEffect, useRef, useMemo, useContext, createContext } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import * as Crypto from "expo-crypto";
import { supabase } from "../lib/supabase";
import { POINTS, BADGES } from "../data/community";
import { recalc, emptyLog, todayKey, calcTargets } from "../utils/calculations";
import { syncFoodLog, syncSleepLog, syncExerciseLog, syncWaterLog, syncWeightLog } from "../services/sync";
import { createCloudSync } from "../services/cloudSync";
import { createExistingTableTransport } from "../services/existingTableTransport";

const Ctx = createContext(null);
const PaywallCtx = createContext({ subStatus: "loading", trialDays: 0, openPaywall: () => {}, unreadCoachMessages: 0, clearCoachUnread: () => {}, activeRoute: "Home" });
import { DarkCtx, useTheme } from "./AppearanceContext";
import { getTheme } from "../utils/theme";

function parseCache(raw, fallback) {
  try {
    const value = JSON.parse(raw);
    if (Array.isArray(fallback)) return Array.isArray(value) ? value : fallback;
    if (typeof fallback === "number") return Number.isFinite(value) && value >= 0 ? value : fallback;
    return value && typeof value === "object" && !Array.isArray(value) ? value : fallback;
  } catch (_invalidCache) { return fallback; }
}

function GoFitProvider({ children, clientId, clientEmail }) {
  const pfx = clientId ? `_${clientId}` : "";
  const KEY_PROFILE  = `gf_profile${pfx}`;
  const KEY_LOG      = (date) => `gf_log${pfx}_${date}`;
  const KEY_WEIGHTS  = `gf_weights${pfx}`;
  const KEY_ONBOARD  = `gf_onboarded${pfx}`;
  const KEY_CHAT     = `gf_chat${pfx}`;
  const KEY_SLEEP    = `gf_sleep_history${pfx}`;
  const KEY_MEALPLAN = `gofit_mealplan${pfx}`;
  const KEY_POINTS   = `gofit_points${pfx}`;
  const KEY_BADGES   = `gofit_badges${pfx}`;

  const [profile,      setProfile]      = useState(null);
  const [dayLog,       setDayLog]       = useState(emptyLog(todayKey()));
  const [weights,      setWeights]      = useState([]);
  const [onboarded,    setOnboarded]    = useState(false);
  const [loading,      setLoading]      = useState(true);
  const [chatMsgs,     setChatMsgs]     = useState([]);
  const [sleepHistory, setSleepHistory] = useState([]);
  const [isOnline,     setIsOnline]     = useState(true);
  const [entitlement, setEntitlement] = useState("loading");
  const [mealPlan,     setMealPlan]     = useState(null);
  const [userPoints,   setUserPoints]   = useState(0);
  const [unlockedBadges, setUnlockedBadges] = useState([]);
  const [pointsToast,  setPointsToast] = useState(null);
  const { isDark, toggleDarkMode } = useTheme();
  const mutationQueueRef = useRef(Promise.resolve());
  const cloud = useMemo(() => clientId ? createCloudSync({ storage: AsyncStorage, remote: supabase, userId: clientId, uuid: Crypto.randomUUID, transport: createExistingTableTransport({ storage: AsyncStorage, remote: supabase, userId: clientId, hash: value => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256,value) }) }) : null, [clientId]);
  useEffect(() => NetInfo.addEventListener(state => {
    setIsOnline(state.isConnected === true && state.isInternetReachable !== false);
  }), []);

  useEffect(() => {
    setLoading(true);
    (async () => {
      try {
        if (cloud) await cloud.initialize();
        const [p, log, w, ob, chat, sh, mp, pts, bdg] = await Promise.all([
          AsyncStorage.getItem(KEY_PROFILE),
          AsyncStorage.getItem(KEY_LOG(todayKey())),
          AsyncStorage.getItem(KEY_WEIGHTS),
          AsyncStorage.getItem(KEY_ONBOARD),
          AsyncStorage.getItem(KEY_CHAT),
          AsyncStorage.getItem(KEY_SLEEP),
          AsyncStorage.getItem(KEY_MEALPLAN),
          AsyncStorage.getItem(KEY_POINTS),
          AsyncStorage.getItem(KEY_BADGES),
        ]);
        if (p) {
          const parsed = parseCache(p, null);
          if (parsed) setProfile({ ...parsed, id: clientId, email: parsed?.email || clientEmail || "" });
        }
        if (log)  setDayLog(parseCache(log, emptyLog(todayKey())));
        if (w)    setWeights(parseCache(w, []));
        if (ob === "true") setOnboarded(true);
        if (chat) setChatMsgs(parseCache(chat, []));
        if (sh)   setSleepHistory(parseCache(sh, []));
        if (mp)   setMealPlan(parseCache(mp, null));
        if (pts)  setUserPoints(parseCache(pts, 0));
        if (bdg)  setUnlockedBadges(parseCache(bdg, []));
      } catch (_e) {}
      setLoading(false);
      try { await AsyncStorage.removeItem("gofit_mock_workouts_seeded" + (clientId ? `_${clientId}` : "")); } catch (_e) {}
    })();
  }, [clientId]);

  useEffect(() => {
    if (!cloud || loading || !isOnline) return;
    let alive = true;
    const run = () => syncNow().catch(() => {});
    run();
    const timer = setInterval(() => { if (alive) run(); }, 30000);
    return () => { alive = false; clearInterval(timer); };
  }, [cloud, loading, isOnline]);
  useEffect(() => () => { cloud?.dispose(); }, [cloud]);

  async function commitLocal(entries) {
    if (!cloud) throw new Error("Sign in before saving account data.");
    return cloud.commit(entries);
  }
  async function syncNow(force = false) {
    if (!cloud || !isOnline) throw new Error("Connect to the internet and sign in before syncing.");
    const result = await cloud.flush(force);
    await runMutation(async () => {
      const [p, log, w, sh, mp, ob] = await Promise.all([KEY_PROFILE, KEY_LOG(todayKey()), KEY_WEIGHTS, KEY_SLEEP, KEY_MEALPLAN, KEY_ONBOARD].map(key => AsyncStorage.getItem(key)));
      const parsed = parseCache(p, null);
      if (parsed) setProfile({ ...parsed, id: clientId, email: parsed.email || clientEmail || "" });
      setDayLog(parseCache(log, emptyLog(todayKey())));
      setWeights(parseCache(w, [])); setSleepHistory(parseCache(sh, []));
      setMealPlan(parseCache(mp, null)); setOnboarded(ob === "true");
    });
    return result;
  }

  function runMutation(work) {
    const next = mutationQueueRef.current.then(work);
    mutationQueueRef.current = next.catch(() => {});
    return next;
  }
  async function mutateLog(update) {
    return runMutation(async () => {
      const date = todayKey();
      const raw = await AsyncStorage.getItem(KEY_LOG(date));
      const current = raw ? JSON.parse(raw) : emptyLog(date);
      return persistLog(update(current));
    });
  }
  async function recordSyncResult(kind, payload, result) {
    if (result?.ok) return { status: "synced" };
    // Legacy RPCs have no idempotency key. Preserve failures for reconciliation,
    // but do not blindly replay an uncertain insert and duplicate the record.
    await runMutation(async () => {
      const key = `gf_sync_failures${pfx}`;
      const raw = await AsyncStorage.getItem(key);
      const pending = raw ? JSON.parse(raw) : [];
      pending.push({ kind, payload, createdAt: new Date().toISOString(), error: result?.error || "Sync not acknowledged" });
      await AsyncStorage.setItem(key, JSON.stringify(pending));
    });
    return { status: "pending", error: result?.error || "Sync not acknowledged" };
  }
  async function persistLog(updated) {
    const final = recalc(updated);
    await commitLocal([[KEY_LOG(final.date), JSON.stringify(final)]]);
    setDayLog(final);
    return final;
  }
  async function saveProfile(p) {
    const withEmail = { ...p, id: clientId, email: p?.email || clientEmail || "" };
    return runMutation(async () => {
      const result = await commitLocal([[KEY_PROFILE, JSON.stringify(withEmail)]]);
      setProfile(withEmail);
      return result;
    });
  }

  async function deleteAccount() {
    const userId = clientId;
    if (!userId) throw new Error("Sign in before deleting your account.");
    await deleteAuthenticatedAccount(userId, {
      beforeLocalCleanup: () => Promise.allSettled([reminderManager.disable(userId), workout.clear()]),
    });
    setProfile(null);
    setDayLog(emptyLog(todayKey()));
    setOnboarded(false);
  }

  async function completeOnboarding(p) {
    // The durable journal is the only write path; do not race legacy RPC/REST
    // writes against queued profile changes or report unacknowledged success.
    const result = await saveProfile({ ...p, start_weight_kg: p?.start_weight_kg ?? p?.weight_kg, onboarded: true, email: p?.email || clientEmail || "" });
    await commitLocal([[KEY_ONBOARD, "true"]]);
    setOnboarded(true);
    return result;
  }

  async function addFood(meal, food) {
    await mutateLog(current => ({ ...current, meals: { ...current.meals, [meal]: [...(current.meals[meal] || []), { ...food, id: Crypto.randomUUID() }] } }));
    await awardPoints("log_meal", POINTS.log_meal);
    return { status: "pending" };
  }
  async function removeFood(meal, idx) {
    const id = dayLog.meals[meal]?.[idx]?.id;
    if (!id) throw new Error("Cannot identify the food record to delete.");
    await mutateLog(current => ({ ...current, meals: { ...current.meals, [meal]: current.meals[meal].filter(item => item.id !== id) } }));
    return { status: "pending" };
  }
  async function addExercise(ex, awardPointsFlag = true) {
    const record = { ...ex, id: ex.id || Crypto.randomUUID() };
    let inserted = false;
    await mutateLog(current => {
      if ((current.exercise || []).some(item => item.id === record.id)) return current;
      inserted = true;
      return { ...current, exercise: [...(current.exercise || []), record] };
    });
    if (!inserted) return;
    if (awardPointsFlag) await awardPoints("complete_workout", POINTS.complete_workout);
    if (clientId && awardPointsFlag && ex.verified === true) {
      await recordSyncResult("challenge_workout", ex, {
        ok: false,
        error: "Challenge progress requires server validation of workout identity and challenge units.",
      });
    }
  }
  async function removeExercise(idx) {
    const id = dayLog.exercise?.[idx]?.id;
    if (!id) throw new Error("Cannot identify the workout record to delete.");
    await mutateLog(current => ({ ...current, exercise: current.exercise.filter(item => item.id !== id) }));
    return { status: "pending" };
  }
  async function addWater(litres) {
    if (!Number.isFinite(litres)) throw new Error("Invalid water amount.");
    let prev = 0;
    const updated = await mutateLog(current => {
      prev = current.water_litres || 0;
      return { ...current, water_litres: Math.round(Math.max(0, Math.min(6, prev + litres)) * 100) / 100 };
    });
    const next = updated.water_litres;
    const wGoal = calcTargets(profile).waterGoal;
    if (prev < wGoal && next >= wGoal) await awardPoints("hit_water_goal", POINTS.hit_water_goal);
    return { status: "pending" };
  }
  async function logWeight(kg) {
    if (!Number.isFinite(kg) || kg <= 0) throw new Error("Invalid weight.");
    const entry = { id: Crypto.randomUUID(), date: todayKey(), weight_kg: kg };
    await runMutation(async () => {
      const raw = await AsyncStorage.getItem(KEY_WEIGHTS);
      const current = raw ? JSON.parse(raw) : [];
      const updated = [...current.filter(w => w.date !== entry.date), entry].sort((a, b) => a.date.localeCompare(b.date));
      await commitLocal([[KEY_WEIGHTS, JSON.stringify(updated)]]);
      setWeights(updated);
    });
    // The latest log is also the profile's current weight; the start weight never moves.
    const current = parseCache(await AsyncStorage.getItem(KEY_PROFILE), profile);
    if (current) await saveProfile({ ...current, start_weight_kg: current.start_weight_kg ?? current.weight_kg, weight_kg: kg });
    return { status: "pending" };
  }
  async function saveChat(msgs) {
    await AsyncStorage.setItem(KEY_CHAT, JSON.stringify(msgs));
    setChatMsgs(msgs);
  }
  async function logSleep(sleepData) {
    const entry = { ...sleepData, id: Crypto.randomUUID(), date: todayKey(), loggedAt: new Date().toISOString() };
    let first = false;
    await runMutation(async () => {
      const current = parseCache(await AsyncStorage.getItem(KEY_LOG(entry.date)), emptyLog(entry.date));
      first = !current.sleep;
      const history = parseCache(await AsyncStorage.getItem(KEY_SLEEP), []);
      const updatedLog = recalc({ ...current, sleep: entry });
      const updated = [...history.filter(s => s.date !== entry.date), entry].sort((a,b) => a.date.localeCompare(b.date));
      await commitLocal([[KEY_LOG(entry.date), JSON.stringify(updatedLog)], [KEY_SLEEP, JSON.stringify(updated)]]);
      setDayLog(updatedLog); setSleepHistory(updated);
    });
    if (first) await awardPoints("log_sleep", POINTS.log_sleep);
    return { status: "pending" };
  }

  const todaySleep = dayLog?.sleep || null;
  const emailForVIP = clientEmail || profile?.email;
  const isPremium = entitlement === "active" || entitlement === "trial";

  async function awardPoints(action, pts) {
    if (!Number.isFinite(pts) || pts < 0) throw new Error("Invalid point award.");
    return runMutation(async () => {
      const raw = await AsyncStorage.getItem(KEY_POINTS);
      const next = Number(raw ? JSON.parse(raw) : userPoints) + pts;
      await AsyncStorage.setItem(KEY_POINTS, JSON.stringify(next));
      setUserPoints(next);
      // Local projection only. The server must authorize awards from evidence;
      // never overwrite the cloud total with a client-provided balance.
      return { status: "pending", action, points: pts };
    });
  }

  async function unlockBadge(badgeId) {
    const awarded = await runMutation(async () => {
      const raw = await AsyncStorage.getItem(KEY_BADGES);
      const current = raw ? JSON.parse(raw) : unlockedBadges;
      if (current.includes(badgeId)) return false;
      const next = [...current, badgeId];
      await AsyncStorage.setItem(KEY_BADGES, JSON.stringify(next));
      setUnlockedBadges(next);
      return true;
    });
    if (!awarded) return false;
    const badge = BADGES.find(b => b.id === badgeId);
    if (badge) await awardPoints("badge_unlock", badge.points || 0);
    return true;
  }

  async function saveMealPlan(plan) {
    return runMutation(async () => {
      const result = await commitLocal([[KEY_MEALPLAN, JSON.stringify(plan)]]);
      setMealPlan(plan);
      return result;
    });
  }

  return (
    <Ctx.Provider value={{
      profile, dayLog, weights, onboarded, loading,
      chatMsgs, saveChat,
      sleepHistory, todaySleep, logSleep,
      saveProfile, completeOnboarding, deleteAccount,
      addFood, removeFood, addExercise, removeExercise,
      addWater, logWeight,
      isOnline, isPremium, setEntitlement,
      mealPlan, saveMealPlan,
      userPoints, awardPoints, unlockedBadges, unlockBadge, pointsToast,
      isDark, toggleDarkMode,
      storageClientId: clientId,
      syncNow,
      resolveSyncConflict: (key, choice) => cloud.resolveConflict(key, choice),
      getSyncStatus: async () => {
        const state = await cloud?.inspect();
        return { pending: state?.pending.length || 0, lastSynced: state?.lastSynced || null, conflicts: state?.pending.filter(op => op.conflict).map(op => op.key) || [] };
      },
    }}>
      {children}
    </Ctx.Provider>
  );
}

export { Ctx, PaywallCtx, DarkCtx, GoFitProvider, getTheme, useTheme };
