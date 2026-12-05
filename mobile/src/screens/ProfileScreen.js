import appConfig from "../../app.json";
import { useAppearance } from "../contexts/AppearanceContext";
import { reminderManager } from "../services/reminders";
import { useUnits } from "../utils/units";
import { parseSleepTime } from "../utils/sleep";
import { isActivePaidSubscription } from "../utils/subscriptions";
import { exportUserData, isExportableKey } from "../services/dataExport";
import { ContactSupportScreen } from "./ContactSupportScreen";
import { PrivacyPolicyScreen, TermsOfServiceScreen } from "./LegalScreens";
import React, { useState, useContext, useEffect, useRef } from "react"
import BrandLogo from "../components/BrandLogo";
import { View, Text, ScrollView, TouchableOpacity, TextInput, Switch, Alert, Modal, Platform, Linking, Image, ActivityIndicator, StyleSheet, TouchableWithoutFeedback, KeyboardAvoidingView } from "react-native"
import { useLeaderboard } from "../components/leaderboard";
import { SafeAreaView } from "react-native-safe-area-context"
import S from "../lib/styles"
import { ROSE, C, SH, COACH_CREDENTIALS, PLAN_PRICE, planMRR, formatPrice } from "../lib/constants"
import { Ctx, PaywallCtx, useTheme } from "../contexts/AppContext"
import { AuthCtx } from "../contexts/AuthContext"
import { pwStrengthFull, EyeBtn } from "./SignInScreen"
import * as Notifications from "expo-notifications"
import * as ImagePicker from "expo-image-picker"
import * as FileSystem from "expo-file-system"
import { todayKey, calcTargets, calcBMI, getBMICategory, getReferenceRange, getCalorieRangeNote } from "../utils/calculations"
import { Card, PrimaryBtn, SecondaryBtn, Row, Spacer } from "../components/shared"
import { RARITY_CONFIG, BADGES, MILESTONE_LEVELS, ACHIEVEMENTS } from "../data/community"
import { supabase } from "../lib/supabase"
import AsyncStorage from "@react-native-async-storage/async-storage"

// ─── PROFILE ─────────────────────────────────────────────────────────────────
// ─── PROFILE SCREEN ───────────────────────────────────────────────────────────

// Reusable settings row with iOS-style icon chip
function SettingsRow({ iconBg, icon, label, value, onPress, last, hideChevron, valueStyle }) {
  const appearance = useAppearance();
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={onPress ? 0.6 : 1}
      style={{
        flexDirection: "row", alignItems: "center",
        minHeight: 56, paddingHorizontal: 16,
        borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
        borderBottomColor: appearance.color("#EDE7E3","borderBottomColor"),
      }}
    >
      <View style={{
        width: 32, height: 32, borderRadius: 8,
        backgroundColor: iconBg || appearance.color("#FFF0E8","backgroundColor"),
        alignItems: "center", justifyContent: "center",
        marginRight: 12,
      }}>
        <Text style={{ fontSize: 16 }}>{icon}</Text>
      </View>
      <Text style={{ flexGrow: 1, flexShrink: 0, marginRight: 8, color: appearance.color("#29272B","color"), fontSize: 15 }}>{label}</Text>
      {value !== undefined && (
        <Text numberOfLines={1} ellipsizeMode="middle" style={[{ flexShrink: 1, textAlign: "right", color: appearance.color("#777278","color"), fontSize: 14, marginRight: 6 }, valueStyle]}>{value}</Text>
      )}
      {!hideChevron && onPress && (
        <Text style={{ color: appearance.color("#777278","color"), fontSize: 18, lineHeight: 22 }}>›</Text>
      )}
    </TouchableOpacity>
  );
}

// Section wrapper
function SettingsSection({ title, children }) {
  const appearance = useAppearance();
  return (
    <View style={{ marginHorizontal: 16, marginBottom: 20 }}>
      <Text style={{ color: appearance.color("#777278","color"), fontSize: 11, fontWeight: "700",
        letterSpacing: 1.2, textTransform: "uppercase",
        marginBottom: 8, marginLeft: 4 }}>{title}</Text>
      <View style={{ backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderRadius: 16, overflow: "hidden",
        borderWidth: 0.5, borderColor: appearance.color("#EDE7E3","borderColor") }}>
        {children}
      </View>
    </View>
  );
}

// Bottom sheet modal wrapper
function Sheet({ visible, onClose, children }) {
  const appearance = useAppearance();
  return (
    <Modal onRequestClose={onClose} visible={visible} animationType="slide" transparent presentationStyle="overFullScreen">
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={{ flex: 1, backgroundColor: appearance.color("rgba(0,0,0,0.6)","backgroundColor"), justifyContent: "flex-end" }}>
          <TouchableWithoutFeedback>
            <KeyboardAvoidingView
              behavior={Platform.OS === "ios" ? "padding" : "height"}
              keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 0}
            >
              <View style={{
                backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderTopLeftRadius: 24, borderTopRightRadius: 24,
                padding: 20, paddingBottom: 36, maxHeight: SH * 0.85,
                borderTopWidth: 0.5, borderColor: appearance.color("#EDE7E3","borderColor"),
              }}>
                {/* Drag handle */}
                <View style={{ width: 40, height: 4, borderRadius: 2,
                  backgroundColor: appearance.color("#EDE7E3","backgroundColor"), alignSelf: "center", marginBottom: 20 }} />
                {children}
              </View>
            </KeyboardAvoidingView>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
}

// Achievement badge data
const ACHIEVEMENTS_LOCAL = [
  { id: "a1", icon: "🔥", name: "7-Day Warrior",   desc: "Log food 7 days in a row",                    color: "#A83208" },
  { id: "a2", icon: "💧", name: "Hydration Hero",   desc: "Hit your 2.0L water goal 3 days running",     color: "#12666E" },
  { id: "a3", icon: "🥗", name: "Clean Eater",      desc: "Log all 4 meals in a single day",             color: "#256B28" },
  { id: "a4", icon: "🏃", name: "First 5K",         desc: "Complete a 5km GPS-tracked run",              color: "#00FF87" },
  { id: "a5", icon: "👑", name: "WeGoFit Pro",      desc: "Upgrade to a WeGoFit Premium plan",           color: "#F59E0B" },
  { id: "a6", icon: "⚡", name: "Speed Demon",      desc: "Reach 15 km/h during a tracked workout",      color: "#FACC15" },
  { id: "a7", icon: "🎯", name: "Goal Crusher",     desc: "Hit your calorie goal 5 days",                color: "#A78BFA" },
  { id: "a8", icon: "📅", name: "30-Day Legend",    desc: "Maintain a 30-day logging streak",            color: "#FB7185" },
  { id: "s1", icon: "🌙", name: "Early Bird",       desc: "Wake before 6 AM 3 days in a row",            color: ROSE      },
  { id: "s2", icon: "😴", name: "Sleep Champion",   desc: "Get 8+ hours of sleep 5 nights in a row",     color: "#8B5CF6" },
  { id: "s3", icon: "💤", name: "Consistent",       desc: "Log your sleep 7 days straight",              color: "#06B6D4" },
  { id: "s4", icon: "🌟", name: "Well Rested",      desc: "Hit the 7h+ sleep goal 14 days in a row",     color: "#F59E0B" },
  { id: "s5", icon: "🧘", name: "Recovery Pro",     desc: "Get 8h sleep the night before a workout",     color: "#256B28" },
];

function ClientChangePwModal({ visible, onClose }) {
  const appearance = useAppearance();
  const { profile } = useContext(Ctx);
  const { session } = useContext(AuthCtx);
  const [curPw,    setCurPw]    = useState("");
  const [newPw,    setNewPw]    = useState("");
  const [confPw,   setConfPw]   = useState("");
  const [showCur,  setShowCur]  = useState(false);
  const [showNew,  setShowNew]  = useState(false);
  const [showConf, setShowConf] = useState(false);
  const [error,    setError]    = useState("");
  const [busy,     setBusy]     = useState(false);
  const [done,     setDone]     = useState(false);

  const str     = pwStrengthFull(newPw);
  const match   = newPw && confPw && newPw === confPw;
  const mismatch = confPw.length > 0 && newPw !== confPw;

  function reset() { setCurPw(""); setNewPw(""); setConfPw(""); setError(""); setDone(false); }

  async function handleUpdate() {
    if (busy) return;
    setError("");
    if (!curPw) { setError("Enter your current password."); return; }
    if (!newPw || newPw.length < 8) { setError("New password must be at least 8 characters."); return; }
    if (!match) { setError("New passwords do not match."); return; }
    setBusy(true);
    try {
      const { data: currentAuth, error: currentAuthError } = await supabase.auth.getUser();
      if (currentAuthError || !currentAuth?.user) throw new Error("Sign in again before changing your password.");
      const userEmail = currentAuth.user.email || "";
      if (!userEmail) throw new Error("Could not verify account. Please try again.");
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: userEmail,
        password: curPw,
      });
      if (signInErr) throw new Error("Current password is incorrect.");
      const { error: updateErr } = await supabase.auth.updateUser({ password: newPw });
      if (updateErr) throw new Error(updateErr.message);
      setBusy(false);
      setDone(true);
      setTimeout(() => { onClose(); reset(); }, 1800);
    } catch (e) {
      setBusy(false);
      setError(e?.message || "Could not update password. Please try again.");
    }
  }

  const newPwRef  = useRef(null);
  const confPwRef = useRef(null);
  const [focused, setFocused] = useState(null);

  return (
    <Modal onRequestClose={() => { onClose(); reset(); }} visible={visible} animationType="slide" transparent presentationStyle="overFullScreen">
      <KeyboardAvoidingView style={{ flex: 1, justifyContent: "flex-end" }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <TouchableWithoutFeedback onPress={() => { onClose(); reset(); }} accessible={false}>
          <View style={{ flex: 1, backgroundColor: appearance.color("rgba(0,0,0,0.4)","backgroundColor") }} />
        </TouchableWithoutFeedback>
        <View style={{ backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderTopLeftRadius: 24, borderTopRightRadius: 24,
          paddingHorizontal: 24, paddingBottom: Platform.OS === "ios" ? 44 : 36, paddingTop: 16, maxHeight: "92%" }}>
          <View style={{ width: 40, height: 4, backgroundColor: appearance.color("#EDE7E3","backgroundColor"), borderRadius: 2,
            alignSelf: "center", marginBottom: 20 }} />
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {done ? (
              <View style={{ alignItems: "center", paddingVertical: 32 }}>
                <Text style={{ fontSize: 48 }}>🎉</Text>
                <Text style={{ color: appearance.color("#29272B","color"), fontSize: 20, fontWeight: "800", marginTop: 16 }}>Password Updated!</Text>
                <Text style={{ color: appearance.color("#777278","color"), fontSize: 14, marginTop: 8, textAlign: "center" }}>Your new password is now active.</Text>
              </View>
            ) : (
              <>
                <Text style={{ color: appearance.color("#29272B","color"), fontSize: 20, fontWeight: "800", marginBottom: 20 }}>🔒 Change Password</Text>
                {error ? (
                  <View style={{ backgroundColor: appearance.color("#FEF2F2","backgroundColor"), borderRadius: 10, padding: 12, marginBottom: 14,
                    borderWidth: 1, borderColor: appearance.color("#FECACA","borderColor") }}>
                    <Text style={{ color: appearance.color("#EF4444","color"), fontSize: 13 }}>{error}</Text>
                  </View>
                ) : null}

                <Text style={{ color: appearance.color("#777278","color"), fontSize: 13, fontWeight: "600", marginBottom: 6 }}>Current Password</Text>
                <View style={{ position: "relative", justifyContent: "center", marginBottom: 14 }}>
                  <TextInput style={[appearance.styles.input, { paddingRight: 50 }, focused === "cur" && appearance.styles.inputFocused]}
                    placeholder="Current password" placeholderTextColor={appearance.color("#777278","color")}
                    value={curPw} onChangeText={v => { setCurPw(v); setError(""); }}
                    secureTextEntry={!showCur} autoCapitalize="none" autoCorrect={false}
                    returnKeyType="next" onSubmitEditing={() => newPwRef.current?.focus()} blurOnSubmit={false}
                    onFocus={() => setFocused("cur")} onBlur={() => setFocused(null)} />
                  <EyeBtn show={showCur} onToggle={() => setShowCur(v => !v)} />
                </View>

                <Text style={{ color: appearance.color("#777278","color"), fontSize: 13, fontWeight: "600", marginBottom: 6 }}>New Password</Text>
                <View style={{ position: "relative", justifyContent: "center", marginBottom: 8 }}>
                  <TextInput ref={newPwRef} style={[appearance.styles.input, { paddingRight: 50 }, focused === "new" && appearance.styles.inputFocused]}
                    placeholder="New password" placeholderTextColor={appearance.color("#777278","color")}
                    value={newPw} onChangeText={setNewPw}
                    secureTextEntry={!showNew} autoCapitalize="none" autoCorrect={false}
                    returnKeyType="next" onSubmitEditing={() => confPwRef.current?.focus()} blurOnSubmit={false}
                    onFocus={() => setFocused("new")} onBlur={() => setFocused(null)} />
                  <EyeBtn show={showNew} onToggle={() => setShowNew(v => !v)} />
                </View>
                {newPw.length > 0 && (
                  <View style={{ marginBottom: 14 }}>
                    <View style={{ height: 6, backgroundColor: appearance.color("#EDE7E3","backgroundColor"), borderRadius: 3, marginBottom: 4 }}>
                      <View style={{ height: 6, borderRadius: 3, backgroundColor: str.color, width: `${str.pct * 100}%` }} />
                    </View>
                    <Text style={{ color: str.color, fontSize: 12, fontWeight: "600" }}>{str.level}</Text>
                  </View>
                )}

                <Text style={{ color: appearance.color("#777278","color"), fontSize: 13, fontWeight: "600", marginBottom: 6 }}>Confirm New Password</Text>
                <View style={{ position: "relative", justifyContent: "center", marginBottom: 8 }}>
                  <TextInput ref={confPwRef} style={[appearance.styles.input, { paddingRight: 50 }, focused === "conf" && appearance.styles.inputFocused]}
                    placeholder="Repeat new password" placeholderTextColor={appearance.color("#777278","color")}
                    value={confPw} onChangeText={setConfPw}
                    secureTextEntry={!showConf} autoCapitalize="none" autoCorrect={false}
                    returnKeyType="done" onSubmitEditing={handleUpdate}
                    onFocus={() => setFocused("conf")} onBlur={() => setFocused(null)} />
                  <EyeBtn show={showConf} onToggle={() => setShowConf(v => !v)} />
                </View>
                {confPw.length > 0 && (
                  <Text style={{ color: match ? appearance.color("#256B28","color") : appearance.color("#EF4444","color"), fontSize: 13, fontWeight: "600", marginBottom: 16 }}>
                    {match ? "✅ Passwords match" : "❌ Passwords don't match"}
                  </Text>
                )}

                <TouchableOpacity onPress={handleUpdate} disabled={busy || !match || !curPw}
                  style={{ backgroundColor: ROSE, borderRadius: 14, paddingVertical: 16, alignItems: "center",
                    opacity: busy || !match || !curPw ? 0.5 : 1,
                    shadowColor: ROSE, shadowRadius: 8, shadowOpacity: 0.25, shadowOffset: { width: 0, height: 3 } }}>
                  {busy ? <ActivityIndicator color={appearance.color("#29272B","color")} /> : <Text style={{ color: appearance.color("#29272B","onAccent"), fontWeight: "800", fontSize: 16 }}>Update Password</Text>}
                </TouchableOpacity>
                <TouchableOpacity onPress={() => { onClose(); reset(); }} style={{ alignItems: "center", marginTop: 16, padding: 8 }}>
                  <Text style={{ color: appearance.color("#777278","color"), fontSize: 14 }}>Cancel</Text>
                </TouchableOpacity>
              </>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function ProfileScreen({ navigation }) {
  const appearance = useAppearance();
  const { profile, saveProfile, weights, dayLog, sleepHistory, isOnline, isPremium, unlockedBadges, userPoints, mealPlan, deleteAccount, syncNow, getSyncStatus, resolveSyncConflict } = useContext(Ctx);
  const { logout, session } = useContext(AuthCtx);
  const paywallCtx = useContext(PaywallCtx);
  const { theme } = useTheme();
  const targets = calcTargets(profile);

  // Edit field modal
  const [editField,    setEditField]    = useState(null); // { key, label, keyboard, options }
  const [editValue,    setEditValue]    = useState("");
  const [toast,        setToast]        = useState(null);

  // Account modals
  const [showLogout,   setShowLogout]   = useState(false);
  const [showChangePw, setShowChangePw] = useState(false);

  // Contact support
  const [showSupport,  setShowSupport]  = useState(false);
  const [showPrivacy,  setShowPrivacy]  = useState(false);
  const [showTerms,    setShowTerms]    = useState(false);

  // Badge grid

  const [reminders,    setReminders]    = useState(false);
  const [units, setUnits] = useUnits(); // "metric" | "imperial"

  const reminderBusy = useRef(false);
  useEffect(() => {
    let alive = true;
    if (session?.userId) reminderManager.activate(session.userId)
      .then(state => { if (alive) setReminders(state.enabled); })
      .catch(() => { if (alive) setReminders(false); });
    return () => { alive = false; };
  }, [session?.userId]);

  async function handleRemindersToggle(value) {
    if (reminderBusy.current) return;
    reminderBusy.current = true;
    try {
      const state = await reminderManager.setEnabled(session?.userId, value);
      setReminders(state.enabled);
      Alert.alert(value ? "Reminders Set" : "Reminders Off", value
        ? "Meal reminders at 8:00 AM, 12:30 PM and 9:00 PM, water at 3:00 PM, workout at 6:00 PM, and a weigh-in every Monday at 7:30 AM."
        : "Your reminders have been cancelled.");
    } catch (error) {
      Alert.alert("Reminder Error", error.message || "Could not change reminder settings.");
    } finally { reminderBusy.current = false; }
  }

  async function handleProfilePhoto() {
    try {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        "Photos permission needed",
        "Allow photo access in Android Settings to choose a profile picture."
      );
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (result.canceled || !result.assets?.[0]?.uri) return;
    let uri = result.assets[0].uri;
    if (Platform.OS !== "web") {
      const folder = FileSystem.documentDirectory + "avatars/";
      await FileSystem.makeDirectoryAsync(folder, { intermediates: true });
      const destination = folder + session.userId + "-" + Date.now() + ".jpg";
      await FileSystem.copyAsync({ from: uri, to: destination });
      uri = destination;
    }
    await saveProfile({ ...profile, avatarUri: uri });
    } catch (error) { Alert.alert("Profile photo", error?.message || "Could not save your photo. Please try again."); }
  }

  const { completeOnboarding } = useContext(Ctx);

  // Derived
  const initial      = (profile?.name || "A")[0].toUpperCase();
  const memberSince  = profile?.member_since || todayKey();
  const memberMonth  = new Date(memberSince).toLocaleString("default", { month: "long", year: "numeric" });
  const plan         = profile?.plan || "free";

  const GOAL_LABELS = { lose: "🔥 Losing Weight", gain: "💪 Building Muscle", maintain: "⚖️ Maintaining", fitness: "🏃 Improving Fitness" };
  const ACT_LABELS  = { sedentary: "Sedentary", light: "Light", active: "Active", very: "Very Active" };

  // Same streak as the Squad leaderboard.
  const streak = useLeaderboard("week").board?.me?.streak || 0;

  // Unlocked achievements (simple heuristics)
  function isUnlocked(id) {
    if (id === "a5") return paywallCtx.subStatus === "active" && isActivePaidSubscription(subRecord);
    if (id === "a4") return (dayLog?.exercise || []).some(e => (e.distance_km || 0) >= 5);
    if (id === "s1") {
      // Wake before 6 AM 3 days
      const early = sleepHistory.filter(s => {
        const { h } = parseSleepTime(s.wakeTime);
        return h < 6;
      });
      return early.length >= 3;
    }
    if (id === "s2") {
      // 8+ hours 5 nights in a row — find any 5-consecutive run
      if (sleepHistory.length < 5) return false;
      let run = 0;
      for (const s of sleepHistory) { run = s.duration >= 8 ? run + 1 : 0; if (run >= 5) return true; }
      return false;
    }
    if (id === "s3") return sleepHistory.length >= 7;
    if (id === "s4") {
      // 7h+ goal 14 days in a row
      if (sleepHistory.length < 14) return false;
      const last14 = sleepHistory.slice(-14);
      return last14.every(s => s.duration >= 7);
    }
    if (id === "s5") {
      // 8h sleep day before a workout
      return sleepHistory.some(s => s.duration >= 8);
    }
    return false;
  }

  function showToast(msg) {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  }

  function openEdit(field) {
    setEditField(field);
    setEditValue(String(profile?.[field.key] || ""));
  }

  async function saveEdit() {
    if (!editField) return;
    let val = editValue.trim();
    if (!val) { setEditField(null); return; }
    // Coerce numeric fields
    if (["age","height_cm","weight_kg","goal_weight_kg"].includes(editField.key)) {
      val = parseFloat(val);
      if (isNaN(val) || val <= 0) { Alert.alert("Invalid value"); return; }
    }
    const updated = { ...profile, [editField.key]: val };
    await saveProfile(updated);
    setEditField(null);
    showToast("Targets updated! ✅");
  }

  async function handleLogout() {
    setShowLogout(false);
    await logout();
  }

  function handleDelete() {
    Alert.alert(
      "Delete Account",
      "This will permanently delete your WeGoFit account and all data:\n\n• Profile\n• Food logs\n• Workout history\n• Progress data\n\nThis cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete Forever",
          style: "destructive",
          onPress: () => {
            Alert.alert(
              "Are you sure?",
              "Your account will be permanently deleted.",
              [
                { text: "Cancel", style: "cancel" },
                {
                  text: "Yes, Delete",
                  style: "destructive",
                  onPress: async () => {
                    try {
                      await deleteAccount();
                      await logout();
                    } catch (e) {
                      Alert.alert("Account not deleted", e.message);
                    }
                  },
                },
              ]
            );
          },
        },
      ]
    );
  }

  // Data sync state
  const [lastSynced,     setLastSynced]     = useState(null);
  const [localEntries,   setLocalEntries]   = useState(0);
  const [syncing,        setSyncing]        = useState(false);
  const syncBusy = useRef(false);
  const exportBusy = useRef(false);

  // Sync runs in the background, so keep re-reading the status while this screen is open.
  const readSyncStatus = useRef(getSyncStatus);
  readSyncStatus.current = getSyncStatus;
  useEffect(() => {
    let alive = true;
    const refresh = async () => {
      const keys = await AsyncStorage.getAllKeys();
      const status = await readSyncStatus.current();
      if (!alive) return;
      setLocalEntries(keys.filter(key => isExportableKey(key, session?.userId)).length);
      setLastSynced(status.lastSynced);
    };
    const run = () => refresh().catch(() => {});
    run();
    const timer = setInterval(run, 5000);
    return () => { alive = false; clearInterval(timer); };
  }, [session?.userId]);

  async function handleForceSync() {
    if (!isOnline) { Alert.alert("Offline", "Cannot sync while offline. Please connect to the internet."); return; }
    if (syncBusy.current) return;
    syncBusy.current = true; setSyncing(true);
    try {
      const result = await syncNow(true);
      if (result.status === "synced") {
        setLastSynced(result.lastSynced);
        Alert.alert("Sync complete", "Your personal profile, diary, measurements and meal plan are backed up.");
      } else {
        const state = await getSyncStatus();
        const conflictKey = state.conflicts[0];
        if (conflictKey) {
          const resolve = async choice => {
            try {
              await resolveSyncConflict(conflictKey, choice);
              const next = await syncNow(true);
              if (next.status === "synced") setLastSynced(next.lastSynced);
              Alert.alert("Conflict reviewed", next.pending ? `${next.pending} changes remain pending. Tap Force Sync to review the next conflict.` : "Your personal data is synchronized.");
            } catch (error) { Alert.alert("Conflict not resolved", error.message); }
          };
          Alert.alert("Sync conflict", `Another device changed ${conflictKey.startsWith("gf_log_") ? "this diary day" : "this personal record"}. Choose which version to use. Both versions are retained in the recovery journal.`, [
            { text: "Review later", style: "cancel" },
            { text: "Keep this device", onPress: () => resolve("local") },
            { text: "Use cloud version", onPress: () => resolve("cloud") },
          ]);
        } else Alert.alert("Sync pending", `${result.pending} changes remain pending. Your local data is retained.`);
      }
    } catch (error) { Alert.alert("Sync not confirmed", error.message || "Cloud sync is unavailable. Your local changes remain queued."); }
    finally { syncBusy.current = false; setSyncing(false); }
  }

  // Plan badge config
  const PLAN_BADGE = {
    free:    { label: "FREE",       bg: appearance.color("#F3F4F6","backgroundColor"),  text: appearance.color("#888888","color") },
    monthly: { label: "⚡ PREMIUM", bg: appearance.color("#6366F1","backgroundColor"),  text: appearance.color("#29272B","color") },
    annual:  { label: "👑 ANNUAL",  bg: appearance.color("#B45309","backgroundColor"),  text: appearance.color("#FDE68A","color") },
    vip:     { label: "👑 VIP",     bg: appearance.color("#B45309","backgroundColor"),  text: appearance.color("#FDE68A","color") },
  };

  // Full subscription record for active subscriber card
  const [subRecord,      setSubRecord]      = useState(null);
  const [subRecordLoaded, setSubRecordLoaded] = useState(false);
  const [showManageSub,  setShowManageSub]  = useState(false);
  // Access without a payment record is complimentary (coach, test account or override).
  const isVIP = subRecordLoaded && paywallCtx.subStatus === "active" && !isActivePaidSubscription(subRecord);
  const pb = isVIP ? PLAN_BADGE.vip
    : paywallCtx.subStatus === "trial" ? { ...PLAN_BADGE.free, label: "FREE TRIAL" }
    : paywallCtx.subStatus === "active" && isActivePaidSubscription(subRecord)
      ? PLAN_BADGE[subRecord.plan] : PLAN_BADGE.free;

  useEffect(() => {
    if (!session?.userId) return;
    (async () => {
      const { data } = await supabase
        .from("subscriptions")
        .select("*")
        .eq("user_id", session.userId)
        .eq("status", "active")
        .in("plan", ["monthly", "annual"])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      setSubRecord(data || null);
      setSubRecordLoaded(true);
    })();
  }, [session?.userId, paywallCtx.subStatus]);

  const PROFILE_FIELDS = [
    { key: "name",           icon: "🧑", label: "Full Name",      iconBg: "#DBEAFE", keyboard: "default" },
    { key: "age",            icon: "🎂", label: "Age",            iconBg: "#DBEAFE", keyboard: "numeric" },
    { key: "gender",         icon: "⚥",  label: "Gender",         iconBg: "#DBEAFE", options: ["male","female","other"] },
    { key: "height_cm",      icon: "📏", label: "Height (cm)",    iconBg: "#DBEAFE", keyboard: "decimal-pad" },
    { key: "weight_kg",      icon: "⚖️", label: "Current Weight", iconBg: "#DBEAFE", keyboard: "decimal-pad" },
    { key: "goal_weight_kg", icon: "🎯", label: "Goal Weight",    iconBg: "#DBEAFE", keyboard: "decimal-pad" },
    { key: "activity_level", icon: "🏃", label: "Activity Level", iconBg: "#DBEAFE", options: ["sedentary","light","active","very"] },
    { key: "goal",           icon: "🥅", label: "My Goal",        iconBg: "#DBEAFE", options: ["lose","gain","maintain","fitness"] },
  ];

  function fieldDisplayValue(field) {
    const v = profile?.[field.key];
    if (!v) return "—";
    if (field.key === "gender")         return v.charAt(0).toUpperCase() + v.slice(1);
    if (field.key === "activity_level") return ACT_LABELS[v] || v;
    if (field.key === "goal")           return { lose:"Lose Weight", gain:"Build Muscle", maintain:"Maintain", fitness:"Improve Fitness" }[v] || v;
    if (["height_cm","weight_kg","goal_weight_kg"].includes(field.key)) {
      if (units === "metric") return `${v} ${field.key === "height_cm" ? "cm" : "kg"}`;
      if (field.key === "height_cm") {
        const inches = Math.round(Number(v) / 2.54);
        return `${Math.floor(inches / 12)} ft ${inches % 12} in`;
      }
      return `${(Number(v) * 2.2046226218).toFixed(1)} lbs`;
    }
    if (field.key === "age") return `${v} yrs`;
    return String(v);
  }

  return (
    <SafeAreaView style={appearance.styles.screen}>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>

        {/* ── HEADER BANNER ── */}
        <View style={{
          backgroundColor: appearance.color("#FFFFFF","backgroundColor"),
          paddingTop: 100, paddingBottom: 24,
          alignItems: "center",
          borderBottomWidth: 0.5, borderBottomColor: appearance.color("#EDE7E3","borderBottomColor"),
        }}>
          {/* Logo top-left */}
          <View style={{ position: "absolute", top: 16, left: 16 }}>
            <BrandLogo width={160} height={65} />
          </View>

          {/* Plan badge top-right */}
          <View style={{ position: "absolute", top: 16, right: 16,
            backgroundColor: pb.bg === appearance.color("#F3F4F6","backgroundColor") ? appearance.color("#FFF0E8","backgroundColor") : pb.bg, borderRadius: 20,
            paddingHorizontal: 10, paddingVertical: 4 }}>
            <Text style={{ color: pb.bg === appearance.color("#F3F4F6","color") ? appearance.color("#777278","color") : pb.text, fontSize: 11, fontWeight: "800" }}>{pb.label}</Text>
          </View>

          {/* Avatar with glow ring */}
          <View style={{ marginBottom: 14 }}>
            <View style={{
              width: 84, height: 84, borderRadius: 42,
              backgroundColor: appearance.color("#FFF0E8","backgroundColor"),
              borderWidth: 3, borderColor: ROSE,
              alignItems: "center", justifyContent: "center",
            }}>
              {profile?.avatarUri ? (
                <Image source={{ uri: profile.avatarUri }} style={{ width: 78, height: 78, borderRadius: 39 }} />
              ) : (
                <Text style={{ color: appearance.colors.accentText, fontSize: 32, fontWeight: "800" }}>{initial}</Text>
              )}
            </View>
            {/* Camera badge */}
            <TouchableOpacity
              onPress={() => handleProfilePhoto().catch(() => Alert.alert("Photo picker", "Could not open your photos. Please try again."))}
              style={{
                position: "absolute", bottom: 0, right: 0,
                width: 26, height: 26, borderRadius: 13,
                backgroundColor: ROSE, alignItems: "center", justifyContent: "center",
                borderWidth: 2, borderColor: appearance.color("#FFFFFF","borderColor"),
              }}
            >
              <Text style={{ fontSize: 12 }}>📷</Text>
            </TouchableOpacity>
          </View>

          <Text style={{ color: appearance.color("#29272B","color"), fontSize: 24, fontWeight: "700", letterSpacing: -0.5 }}>
            {profile?.name || "Athlete"}
          </Text>

          {!!(profile?.email || session?.email) && (
            <Text style={{ fontSize: 13, color: appearance.color("#777278","color"), marginTop: 2, textAlign: "center" }}>
              {profile?.email || session?.email}
            </Text>
          )}

          {/* Goal pill */}
          <View style={{ backgroundColor: appearance.color("rgba(255,107,53,0.12)","backgroundColor"), borderRadius: 20,
            paddingHorizontal: 14, paddingVertical: 5, marginTop: 8,
            borderWidth: 1, borderColor: appearance.color("rgba(255,107,53,0.25)","borderColor") }}>
            <Text style={{ color: appearance.colors.accentText, fontSize: 13, fontWeight: "700" }}>
              {GOAL_LABELS[profile?.goal] || "🏃 Getting Fit"}
            </Text>
          </View>

          <Text style={{ color: appearance.color("#777278","color"), fontSize: 12, marginTop: 8 }}>
            WeGoFit Member since {memberMonth}
          </Text>
        </View>

        {/* ── STATS ROW ── */}
        <View style={{ flexDirection: "row", marginHorizontal: 16, marginTop: 16, marginBottom: 4,
          backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderRadius: 16, overflow: "hidden",
          borderWidth: 0.5, borderColor: appearance.color("#EDE7E3","borderColor") }}>
          {[
            { v: targets.calories.toLocaleString(), l: "Cal/day" },
            { v: profile?.weight_kg ? `${profile.weight_kg}kg` : "—", l: "Current" },
            { v: `${streak}d`, l: "Streak" },
          ].map((s, i) => (
            <View key={s.l} style={{ flex: 1, alignItems: "center", paddingVertical: 16,
              borderRightWidth: i < 2 ? StyleSheet.hairlineWidth : 0,
              borderRightColor: appearance.color("#EDE7E3","borderRightColor") }}>
              <Text style={{ color: appearance.colors.accentText, fontSize: 22, fontWeight: "800" }}>{s.v}</Text>
              <Text style={{ color: appearance.color("#777278","color"), fontSize: 11, marginTop: 2 }}>{s.l}</Text>
            </View>
          ))}
        </View>

        {/* ── HEALTH METRICS (BMI + Calorie Target) ── */}
        {profile?.weight_kg && profile?.height_cm && (
          <View style={{ marginHorizontal: 16, marginTop: 16, backgroundColor: appearance.color("#FFFFFF","backgroundColor"),
            borderRadius: 16, padding: 16, borderWidth: 0.5, borderColor: appearance.color("#EDE7E3","borderColor") }}>
            <Row style={{ marginBottom: 14 }}>
              <Text style={{ fontSize: 18, marginRight: 8 }}>📊</Text>
              <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "700", fontSize: 15 }}>Your Health Metrics</Text>
            </Row>

            {/* BMI + Calorie Target tiles */}
            {(() => {
              const bmi      = calcBMI(profile.weight_kg, profile.height_cm);
              const bmiInfo  = getBMICategory(bmi);
              const rangeNote = getCalorieRangeNote(targets.calories, profile.gender, profile.goal, profile.activityLevel);
              const refRange  = getReferenceRange(profile.gender, profile.goal, profile.activityLevel);
              return (
                <>
                  <Row style={{ gap: 10, marginBottom: 14 }}>
                    {/* BMI tile */}
                    <View style={{ flex: 1, backgroundColor: bmiInfo.color + "20", borderRadius: 12,
                      padding: 14, alignItems: "center", borderWidth: 1, borderColor: bmiInfo.color + "40" }}>
                      <Text style={{ color: bmiInfo.color, fontSize: 26, fontWeight: "800" }}>{bmi}</Text>
                      <Text style={{ color: bmiInfo.color, fontSize: 12, fontWeight: "700", marginTop: 2 }}>
                        {bmiInfo.label}
                      </Text>
                      <Text style={{ color: appearance.color("#777278","color"), fontSize: 10, marginTop: 2 }}>BMI Score</Text>
                    </View>
                    {/* Calorie target tile */}
                    <View style={{ flex: 1, backgroundColor: appearance.color("rgba(255,107,53,0.12)","backgroundColor"), borderRadius: 12,
                      padding: 14, alignItems: "center", borderWidth: 1, borderColor: appearance.color("rgba(255,107,53,0.25)","borderColor") }}>
                      <Text style={{ color: appearance.colors.accentText, fontSize: 26, fontWeight: "800" }}>
                        {targets.calories.toLocaleString()}
                      </Text>
                      <Text style={{ color: appearance.colors.accentText, fontSize: 12, fontWeight: "700", marginTop: 2 }}>kcal / day</Text>
                      <Text style={{ color: appearance.color("#777278","color"), fontSize: 10, marginTop: 2 }}>Calorie Target</Text>
                    </View>
                  </Row>

                  {/* Reference range — grey info only, no warning */}
                  <View style={{ backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderRadius: 10, padding: 10, marginBottom: 14 }}>
                    <Text style={{ color: appearance.color("#777278","color"), fontSize: 11 }}>
                      Reference: {refRange}
                    </Text>
                    <Text style={{ color: rangeNote.color, fontSize: 12, fontWeight: "600", marginTop: 4 }}>
                      {rangeNote.icon} {rangeNote.text}
                    </Text>
                  </View>

                  {/* BMI scale bar */}
                  {(() => {
                    const MAX_BMI = 40;
                    const zones = [
                      { start: 0,    end: 18.5,    color: appearance.color("#12666E","color"), label: "Under"   },
                      { start: 18.5, end: 25,      color: appearance.color("#256B28","color"), label: "Healthy" },
                      { start: 25,   end: 30,      color: appearance.color("#F59E0B","color"), label: "Over"    },
                      { start: 30,   end: MAX_BMI, color: appearance.color("#FB923C","color"), label: "High"    },
                    ];
                    const dotPct = Math.min(bmi / MAX_BMI, 1);
                    return (
                      <View style={{ marginBottom: 12 }}>
                        <Text style={{ color: appearance.color("#777278","color"), fontSize: 11, marginBottom: 6 }}>BMI Scale</Text>
                        <View style={{ height: 10, borderRadius: 5, flexDirection: "row", overflow: "hidden", marginBottom: 6 }}>
                          {zones.map(z => (
                            <View key={z.label}
                              style={{ flex: (z.end - z.start) / MAX_BMI, backgroundColor: z.color }} />
                          ))}
                        </View>
                        <View style={{ position: "relative", height: 16 }}>
                          <View style={{ position: "absolute", left: `${dotPct * 100}%`,
                            transform: [{ translateX: -6 }] }}>
                            <View style={{ width: 12, height: 12, borderRadius: 6,
                              backgroundColor: bmiInfo.color, borderWidth: 2, borderColor: appearance.color("#FFF","borderColor"),
                              shadowColor: bmiInfo.color, shadowRadius: 3, shadowOpacity: 0.5 }} />
                          </View>
                        </View>
                        <Row style={{ justifyContent: "space-between", marginTop: 2 }}>
                          {["18.5", "25.0", "30.0", "35+"].map(l => (
                            <Text key={l} style={{ color: appearance.color("#777278","color"), fontSize: 9 }}>{l}</Text>
                          ))}
                        </Row>
                        <Row style={{ justifyContent: "space-between" }}>
                          {zones.map(z => (
                            <Text key={z.label} style={{ color: z.color, fontSize: 9, fontWeight: "600", flex: 1, textAlign: "center" }}>
                              {z.label}
                            </Text>
                          ))}
                        </Row>
                      </View>
                    );
                  })()}

                  {/* Motivational advice */}
                  <View style={{ backgroundColor: bmiInfo.color + "12", borderRadius: 10, padding: 10,
                    borderLeftWidth: 3, borderLeftColor: bmiInfo.color }}>
                    <Text style={{ color: bmiInfo.color, fontSize: 13, fontWeight: "600" }}>
                      {bmiInfo.emoji} {bmiInfo.advice}
                    </Text>
                  </View>
                  <Text style={{ color: appearance.color("#777278","color"), fontSize: 10, marginTop: 8, textAlign: "center" }}>
                    Calculated using Mifflin-St Jeor formula based on your profile
                  </Text>
                </>
              );
            })()}
          </View>
        )}

        {/* ── SECTION 3: NUTRITION TARGETS ── */}
        <SettingsSection title="Nutrition Targets 🥗">
          {[
            { icon: "🔥", label: "Daily Calories",       value: `${targets.calories.toLocaleString()} kcal` },
            { icon: "🥩", label: "Protein Target",       value: `${targets.protein}g` },
            { icon: "🍞", label: "Carbs Target",         value: `${targets.carbs}g` },
            { icon: "🥑", label: "Fat Target",           value: `${targets.fat}g` },
            { icon: "💧", label: "Water Goal",           value: `${targets.waterGoal.toFixed(1)}L daily` },
            { icon: "🔥", label: "Weekly Burn Goal",     value: `${targets.weeklyBurnTarget.toLocaleString()} kcal`, orange: true },
            { icon: "🏋️", label: "Recommended Sessions", value: `${targets.recommendedSessions}x per week · ~${targets.perSessionBurn.toLocaleString()} kcal each`, orange: true },
          ].map((row, i, arr) => (
            <SettingsRow key={row.label} iconBg={appearance.color("#FFF0E8","backgroundColor")} icon={row.icon}
              label={row.label} value={row.value}
              valueStyle={row.orange ? { color: appearance.color("#F97316","color") } : undefined}
              last={i === arr.length - 1} hideChevron />
          ))}
          <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
            <Text style={{ color: appearance.color("#777278","color"), fontSize: 11, marginTop: 4, marginBottom: 10 }}>
              Calculated using Mifflin-St Jeor formula
            </Text>
            <TouchableOpacity
              onPress={() => showToast("Targets recalculated! ✅")}
              style={{ borderWidth: 1, borderColor: ROSE, borderRadius: 10,
                paddingVertical: 10, alignItems: "center" }}>
              <Text style={{ color: appearance.colors.accentText, fontWeight: "700", fontSize: 14 }}>Recalculate Targets</Text>
            </TouchableOpacity>
          </View>
        </SettingsSection>

        {/* ── MEAL PLAN ROW ── */}
        <SettingsSection title="My Meal Plan 🗓️">
          <TouchableOpacity onPress={() => navigation.navigate("MealPlan")} activeOpacity={0.75}
            style={{ height: 56, flexDirection: "row", alignItems: "center", paddingHorizontal: 16 }}>
            <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: appearance.color("#FFF0E8","backgroundColor"),
              alignItems: "center", justifyContent: "center", marginRight: 12 }}>
              <Text style={{ fontSize: 18 }}>🗓️</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: appearance.color("#29272B","color"), fontSize: 15, fontWeight: "700" }}>Weekly Meal Plan</Text>
              <Text style={{ color: appearance.color("#777278","color"), fontSize: 12, marginTop: 1 }}>
                {mealPlan?.weekStart
                  ? `Generated ${new Date(mealPlan.weekStart).toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short" })}`
                  : "No plan yet — tap to create"}
              </Text>
            </View>
            <Text style={{ color: appearance.color("#777278","color"), fontSize: 20 }}>›</Text>
          </TouchableOpacity>
        </SettingsSection>

        <Spacer h={20} />

        {/* ── SECTION 1: MY PLAN ── */}
        <SettingsSection title="My Plan 💎">
          {(() => {
            const COACH_IMG = { uri: "/Coach_TinaBarks.PNG" };

            const FEATURES = [
              { emoji: "👑", title: "Direct Coach TinaBarks Support",
                description: "Message your personal coach anytime. Real guidance, real accountability, real results." },
              { emoji: "🧠", title: "AI Nutrition Planner",
                description: "Know exactly what to eat for YOUR body and YOUR goals. No guessing. No confusion." },
              { emoji: "🔥", title: "Squad Accountability",
                description: "Join a community of people on the same journey. We push each other. We celebrate together." },
              { emoji: "📈", title: "Transformation Tracking",
                description: "See your progress in real time. Every workout, every meal, every win — tracked and celebrated." },
              { emoji: "🏆", title: "Rewards & Streaks",
                description: "Earn badges, build streaks, unlock achievements. Your consistency deserves recognition." },
            ];

            // Hero section with emotional copy + coach
            const HeroBlock = () => (
              <View style={{ backgroundColor: appearance.color("rgba(255,107,53,0.08)","backgroundColor"), borderRadius: 16,
                borderLeftWidth: 4, borderLeftColor: ROSE, padding: 20, marginBottom: 20 }}>
                <Text style={{ color: appearance.color("#29272B","color"), fontSize: 20, fontWeight: "800", marginBottom: 8 }}>
                  Become Your Strongest Self. 💪
                </Text>
                <Text style={{ color: appearance.color("#777278","color"), fontSize: 14, lineHeight: 22, marginBottom: 16 }}>
                  Transform your body. Build better habits.{"\n"}Feel unstoppable every single day.
                </Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <Image source={COACH_IMG}
                    style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: ROSE }} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: appearance.color("#29272B","color"), fontSize: 13, lineHeight: 18 }}>
                      Coach TinaBarks personally supports YOUR transformation journey.
                    </Text>
                    <Text style={{ color: appearance.colors.accentText, fontSize: 12, fontWeight: "600", marginTop: 2 }}>
                      Not an algorithm. A real human coach.
                    </Text>
                  </View>
                </View>
              </View>
            );

            // Emotional feature list
            const FeatureList = () => (
              <View style={{ marginBottom: 4 }}>
                {FEATURES.map((f, i) => (
                  <View key={i}>
                    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12, marginBottom: 14 }}>
                      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: appearance.color("rgba(255,107,53,0.15)","backgroundColor"),
                        justifyContent: "center", alignItems: "center" }}>
                        <Text style={{ fontSize: 18 }}>{f.emoji}</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "700", fontSize: 14, marginBottom: 3 }}>{f.title}</Text>
                        <Text style={{ color: appearance.color("#777278","color"), fontSize: 12, lineHeight: 18 }}>{f.description}</Text>
                      </View>
                    </View>
                    {i < FEATURES.length - 1 && (
                      <View style={{ height: 1, backgroundColor: appearance.color("#EDE7E3","backgroundColor"), marginBottom: 4 }} />
                    )}
                  </View>
                ))}
              </View>
            );

            // Social proof quote
            const SocialProof = () => (
              <View style={{ backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderRadius: 12, padding: 14, marginBottom: 16 }}>
                <Text style={{ color: appearance.colors.accentText, fontSize: 16, marginBottom: 6 }}>⭐⭐⭐⭐⭐</Text>
                <Text style={{ color: appearance.color("#777278","color"), fontSize: 13, fontStyle: "italic", lineHeight: 20, marginBottom: 8 }}>
                  "WeGoFit changed how I see myself. Coach TinaBarks noticed when I skipped a day and sent me a message. I have never felt so supported."
                </Text>
                <Text style={{ color: appearance.colors.accentText, fontSize: 12, fontWeight: "600" }}>
                  — Sarah K., lost 8kg in 3 months 🇺🇬
                </Text>
              </View>
            );

            // Urgency + pricing
            const PricingCards = ({ daysLeft }) => (
              <>
                {daysLeft != null && (
                  <Text style={{ color: appearance.colors.accentText, fontSize: 13, fontWeight: "700", textAlign: "center", marginBottom: 6 }}>
                    🔥 Your free trial ends in {daysLeft} day{daysLeft !== 1 ? "s" : ""}
                  </Text>
                )}
                <Text style={{ color: appearance.color("#777278","color"), fontSize: 12, textAlign: "center", marginBottom: 16 }}>
                  Join 500+ members already transforming with Coach TinaBarks
                </Text>
                {/* Annual */}
                <TouchableOpacity onPress={paywallCtx.openPaywall}
                  style={{ backgroundColor: ROSE, borderRadius: 14, padding: 16, marginBottom: 10,
                    flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <View style={{ flex: 1, minWidth: 0, marginRight: 8 }}>
                    <Text style={{ color: appearance.color("#29272B","onAccent"), fontWeight: "700", fontSize: 15 }}>Annual Plan 🏆</Text>
                    <Text style={{ color: appearance.color("#777278","color"), fontSize: 12 }}>{`${formatPrice("annual", "USD")}/year · Best Value`}</Text>
                  </View>
                  <View style={{ alignItems: "flex-end", maxWidth: "45%", flexShrink: 1 }}>
                    <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: appearance.color("#29272B","onAccent"), fontWeight: "700", fontSize: 18 }}>{`${formatPrice("annual", "USD")}/yr`}</Text>
                    <Text style={{ color: appearance.color("#777278","color"), fontSize: 10 }}>{`${formatPrice("annual", "UGX")}/yr`}</Text>
                    <View style={{ backgroundColor: appearance.color("#EDE7E3","backgroundColor"), borderRadius: 10,
                      paddingHorizontal: 8, paddingVertical: 2, marginTop: 2 }}>
                      <Text style={{ color: appearance.color("#29272B","onAccent"), fontSize: 10, fontWeight: "700" }}>MOST POPULAR</Text>
                    </View>
                  </View>
                </TouchableOpacity>
                {/* Monthly */}
                <TouchableOpacity onPress={paywallCtx.openPaywall}
                  style={{ backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderColor: ROSE, borderWidth: 1,
                    borderRadius: 14, padding: 16, marginBottom: 16,
                    flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <View style={{ flex: 1, minWidth: 0, marginRight: 8 }}>
                    <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "700", fontSize: 15 }}>Monthly Plan</Text>
                    <Text style={{ color: appearance.color("#777278","color"), fontSize: 12 }}>Flexible · No automatic renewal</Text>
                  </View>
                  <View style={{ alignItems: "flex-end", maxWidth: "45%", flexShrink: 1 }}>
                    <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: appearance.colors.accentText, fontWeight: "700", fontSize: 18 }}>{`${formatPrice("monthly", "USD")}/mo`}</Text>
                    <Text style={{ color: appearance.color("#777278","color"), fontSize: 10 }}>{`${formatPrice("monthly", "UGX")}/mo`}</Text>
                  </View>
                </TouchableOpacity>
                {/* Trust footer */}
                <Text style={{ color: appearance.color("#777278","color"), fontSize: 12, fontWeight: "600", textAlign: "center" }}>
                  🔒 Secure Payment
                </Text>
                <Text style={{ color: appearance.color("#777278","color"), fontSize: 12, textAlign: "center", marginTop: 4 }}>
                  MTN Mobile Money · Airtel Money · Visa · Mastercard
                </Text>
                <Text style={{ color: appearance.color("#777278","color"), fontSize: 11, textAlign: "center", marginTop: 6 }}>
                  No automatic renewal · No hidden fees · Your data is always private.
                </Text>
              </>
            );

            // VIP or active paid subscriber
            if (isVIP || (paywallCtx.subStatus === "active" && isActivePaidSubscription(subRecord))) {
              const activePlan = subRecord?.plan;
              const isAnnual   = activePlan === "annual";
              const fmt = (iso) => iso
                ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
                : null;
              // Prefer stored next_billing_date; fall back to computing from paid_at, then updated_at
              const nextBilling = fmt(subRecord?.next_billing_date) || (() => {
                const ref = subRecord?.paid_at || subRecord?.updated_at;
                if (!ref) return null;
                const d = new Date(ref);
                d.setMonth(d.getMonth() + (isAnnual ? 12 : 1));
                return fmt(d.toISOString());
              })();
              const lastPayment = fmt(subRecord?.paid_at);
              return (
                <View style={{ padding: 16 }}>
                  <View style={{ backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderRadius: 20, padding: 20 }}>
                    {/* Header */}
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                      <Text style={{ color: appearance.color("#29272B","color"), fontSize: 16, fontWeight: "700" }}>My Subscription</Text>
                      <View style={{ backgroundColor: isVIP ? appearance.color("rgba(253,230,138,0.15)","backgroundColor") : appearance.color("rgba(34,197,94,0.15)","backgroundColor"),
                        borderRadius: 20, paddingHorizontal: 12, paddingVertical: 4 }}>
                        <Text style={{ color: isVIP ? appearance.color("#FDE68A","color") : appearance.color("#256B28","color"), fontSize: 12, fontWeight: "700" }}>
                          {isVIP ? "VIP" : (isAnnual ? "ANNUAL" : "MONTHLY")}
                        </Text>
                      </View>
                    </View>
                    {/* Plan detail */}
                    <View style={{ backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderRadius: 12, padding: 14, marginBottom: 14 }}>
                      <Text style={{ color: isVIP ? appearance.color("#FDE68A","color") : ROSE, fontWeight: "800", fontSize: 15, marginBottom: 4 }}>
                        {isVIP ? "👑 VIP Access" : (isAnnual ? "👑 WeGoFit Annual" : "⚡ WeGoFit Monthly")}
                      </Text>
                      <Text style={{ color: appearance.color("#777278","color"), fontSize: 13 }}>
                        {isVIP ? "Full premium access · Complimentary"
                          : isAnnual ? `${formatPrice("annual", "USD")} (${formatPrice("annual", "UGX")}) · Billed yearly`
                          : `${formatPrice("monthly", "USD")} (${formatPrice("monthly", "UGX")}) · Billed monthly`}
                      </Text>
                      {!isVIP && lastPayment && (
                        <Text style={{ color: appearance.color("#777278","color"), fontSize: 12, marginTop: 4 }}>
                          Last payment: {lastPayment}
                        </Text>
                      )}
                      {!isVIP && nextBilling && (
                        <Text style={{ color: appearance.color("#777278","color"), fontSize: 12, marginTop: 2 }}>
                          Next billing: {nextBilling}
                        </Text>
                      )}
                    </View>
                    {/* Payment method */}
                    {!isVIP && subRecord?.currency && (
                      <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 14 }}>
                        <View style={{ backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderRadius: 8, paddingHorizontal: 10,
                          paddingVertical: 6, flexDirection: "row", alignItems: "center", gap: 6 }}>
                          <Text style={{ fontSize: 16 }}>💳</Text>
                          <Text style={{ color: appearance.color("#777278","color"), fontSize: 13 }}>
                            Paid via Pesapal · {subRecord.currency}
                          </Text>
                        </View>
                      </View>
                    )}
                    {/* Manage button */}
                    {!isVIP && (
                      <TouchableOpacity onPress={() => setShowManageSub(true)}
                        style={{ borderWidth: 1, borderColor: appearance.color("#EDE7E3","borderColor"),
                          borderRadius: 12, padding: 12, alignItems: "center", marginBottom: 14 }}>
                        <Text style={{ color: appearance.color("#777278","color"), fontWeight: "600", fontSize: 14 }}>
                          Manage Subscription
                        </Text>
                      </TouchableOpacity>
                    )}
                    {/* Manage modal */}
                    <Modal visible={showManageSub} transparent animationType="slide"
                      onRequestClose={() => setShowManageSub(false)}>
                      <View style={{ flex: 1, backgroundColor: appearance.color("rgba(0,0,0,0.7)","backgroundColor"), justifyContent: "flex-end" }}>
                        <View style={{ backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24 }}>
                          <Text style={{ color: appearance.color("#29272B","color"), fontSize: 18, fontWeight: "700", marginBottom: 20, textAlign: "center" }}>
                            Manage Subscription
                          </Text>
                          {!isAnnual && (
                            <TouchableOpacity onPress={() => { setShowManageSub(false); paywallCtx.openPaywall(); }}
                              style={{ backgroundColor: ROSE, borderRadius: 14, padding: 16,
                                flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                              <View>
                                <Text style={{ color: appearance.color("#29272B","onAccent"), fontWeight: "700", fontSize: 15 }}>Switch to Annual 🏆</Text>
                                <Text style={{ color: appearance.color("#777278","color"), fontSize: 12 }}>{`${formatPrice("annual", "USD")} (${formatPrice("annual", "UGX")}) / year`}</Text>
                              </View>
                              <Text style={{ color: appearance.color("#29272B","onAccent"), fontSize: 20 }}>›</Text>
                            </TouchableOpacity>
                          )}
                          <TouchableOpacity onPress={() => {
                            setShowManageSub(false);
                            Alert.alert(
                              "Cancel Subscription",
                              "To cancel your subscription, please contact support at support@wegofit.app",
                              [{ text: "OK" }]
                            );
                          }}
                            style={{ backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderRadius: 14, padding: 16,
                              alignItems: "center", marginBottom: 12 }}>
                            <Text style={{ color: appearance.color("#EF4444","color"), fontWeight: "600", fontSize: 15 }}>Cancel Subscription</Text>
                          </TouchableOpacity>
                          <TouchableOpacity onPress={() => setShowManageSub(false)}
                            style={{ padding: 12, alignItems: "center" }}>
                            <Text style={{ color: appearance.color("#777278","color"), fontSize: 14 }}>Close</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    </Modal>
                  </View>
                </View>
              );
            }

            // Active trial
            if (paywallCtx.subStatus === "trial") {
              const dLeft = Math.max(0, 7 - paywallCtx.trialDays);
              const progress = Math.min(1, (7 - dLeft) / 7);
              return (
                <View style={{ padding: 16 }}>
                  <View style={{ backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderRadius: 20, padding: 20 }}>
                    {/* Badge row */}
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                      <Text style={{ color: appearance.color("#29272B","color"), fontSize: 16, fontWeight: "700" }}>My Subscription</Text>
                      <View style={{ backgroundColor: appearance.color("rgba(255,107,53,0.2)","backgroundColor"), borderRadius: 20, paddingHorizontal: 12, paddingVertical: 4 }}>
                        <Text style={{ color: appearance.colors.accentText, fontSize: 12, fontWeight: "700" }}>FREE TRIAL</Text>
                      </View>
                    </View>
                    {/* Trial progress bar */}
                    <View style={{ backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderRadius: 12, padding: 14, marginBottom: 20 }}>
                      <Text style={{ color: appearance.color("#777278","color"), fontSize: 12, marginBottom: 8 }}>Trial Progress</Text>
                      <View style={{ height: 6, backgroundColor: appearance.color("#EDE7E3","backgroundColor"), borderRadius: 3, marginBottom: 6 }}>
                        <View style={{ height: 6, backgroundColor: ROSE, borderRadius: 3, width: `${progress * 100}%` }} />
                      </View>
                      <Text style={{ color: appearance.colors.accentText, fontSize: 13, fontWeight: "600" }}>
                        {dLeft} day{dLeft !== 1 ? "s" : ""} remaining of your 7-day free trial
                      </Text>
                    </View>
                    <HeroBlock />
                    <FeatureList />
                    <SocialProof />
                    <PricingCards daysLeft={dLeft} />
                  </View>
                </View>
              );
            }

            // Expired trial
            if (paywallCtx.subStatus === "expired_trial") {
              return (
                <View style={{ padding: 16 }}>
                  <View style={{ backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderRadius: 20, padding: 20 }}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                      <Text style={{ color: appearance.color("#29272B","color"), fontSize: 16, fontWeight: "700" }}>My Subscription</Text>
                      <View style={{ backgroundColor: appearance.color("rgba(239,68,68,0.2)","backgroundColor"), borderRadius: 20, paddingHorizontal: 12, paddingVertical: 4 }}>
                        <Text style={{ color: appearance.color("#EF4444","color"), fontSize: 12, fontWeight: "700" }}>EXPIRED</Text>
                      </View>
                    </View>
                    <View style={{ backgroundColor: appearance.color("rgba(239,68,68,0.1)","backgroundColor"), borderRadius: 12, padding: 14, marginBottom: 20,
                      borderWidth: 1, borderColor: appearance.color("rgba(239,68,68,0.2)","borderColor") }}>
                      <Text style={{ color: appearance.color("#EF4444","color"), fontWeight: "700", fontSize: 14, marginBottom: 4 }}>Your trial has ended</Text>
                      <Text style={{ color: appearance.color("#777278","color"), fontSize: 13, lineHeight: 19 }}>
                        Subscribe now to keep your progress and unlock all premium features.
                      </Text>
                    </View>
                    <HeroBlock />
                    <FeatureList />
                    <SocialProof />
                    <PricingCards daysLeft={null} />
                  </View>
                </View>
              );
            }

            // No trial yet
            return (
              <View style={{ padding: 16 }}>
                <View style={{ backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderRadius: 20, padding: 20 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                    <Text style={{ color: appearance.color("#29272B","color"), fontSize: 16, fontWeight: "700" }}>My Subscription</Text>
                    <View style={{ backgroundColor: appearance.color("rgba(255,107,53,0.2)","backgroundColor"), borderRadius: 20, paddingHorizontal: 12, paddingVertical: 4 }}>
                      <Text style={{ color: appearance.colors.accentText, fontSize: 12, fontWeight: "700" }}>FREE TRIAL</Text>
                    </View>
                  </View>
                  <HeroBlock />
                  <FeatureList />
                  <SocialProof />
                  <PricingCards daysLeft={null} />
                </View>
              </View>
            );
          })()}
        </SettingsSection>

        {/* ── SECTION 2: MY PROFILE ── */}
        <SettingsSection title="My Profile 👤">
          <SettingsRow
            iconBg={appearance.color("#FFF0E8","backgroundColor")}
            icon="📧"
            label="Login Email"
            value={profile?.email || session?.email || "No email found"}
            hideChevron
          />
          {PROFILE_FIELDS.map((field, i) => (
            <SettingsRow
              key={field.key}
              iconBg={appearance.color("#FFF0E8","backgroundColor")}
              icon={field.icon}
              label={field.label}
              value={fieldDisplayValue(field)}
              onPress={() => openEdit(field)}
              last={i === PROFILE_FIELDS.length - 1}
            />
          ))}
        </SettingsSection>

        {/* ── SECTION 5: COACH & SUPPORT ── */}
        <SettingsSection title="Coach & Support 💬">
          {[
            { icon: "💬", label: "Message Coach TinaBarks",
              onPress: () => navigation?.navigate("Coach") },
            { icon: "⭐", label: "Rate WeGoFit",
              onPress: () => Linking.openURL("market://details?id=app.wegofit.mobile")
                .catch(() => Linking.openURL("https://play.google.com/store/apps/details?id=app.wegofit.mobile"))
                .catch(() => Alert.alert("Rate WeGoFit", "Search for WeGoFit in your app store.")) },
            { icon: "📧", label: "Contact Support",
              onPress: () => setShowSupport(true) },
            { icon: "📜", label: "Privacy Policy",
              onPress: () => setShowPrivacy(true) },
            { icon: "📋", label: "Terms of Service",
              onPress: () => setShowTerms(true), last: true },
          ].map((row, i, arr) => (
            <SettingsRow key={row.label} iconBg={appearance.color("#FFF0E8","backgroundColor")} icon={row.icon}
              label={row.label} onPress={row.onPress} last={row.last} />
          ))}
        </SettingsSection>

        {/* ── SECTION 4: PREFERENCES ── */}
        <SettingsSection title="App Preferences ⚙️">
          <SettingsRow iconBg={appearance.colors.cardLight} icon="◐" label="Appearance"
            value={appearance.isDark ? "Dark" : "Light"}
            onPress={() => appearance.toggleDarkMode().catch(error => Alert.alert("Appearance not saved", error.message))} />
          <View style={{ flexDirection: "row", alignItems: "center", minHeight: 56,
            paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: appearance.color("#EDE7E3","borderBottomColor") }}>
            <View style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: appearance.color("#FFF0E8","backgroundColor"),
              alignItems: "center", justifyContent: "center", marginRight: 12 }}>
              <Text style={{ fontSize: 16 }}>🔔</Text>
            </View>
            <Text style={{ flex: 1, color: appearance.color("#29272B","color"), fontSize: 15 }}>Reminders</Text>
            <Switch
              value={reminders}
              onValueChange={handleRemindersToggle}
              trackColor={{ false: "#EDE7E3", true: ROSE }}
              thumbColor={reminders ? "#ffffff" : "#f4f3f4"}
              ios_backgroundColor="#EDE7E3"
            />
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", minHeight: 56, paddingHorizontal: 16,
            borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: appearance.color("#EDE7E3","borderBottomColor") }}>
            <View style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: appearance.color("#FFF0E8","backgroundColor"),
              alignItems: "center", justifyContent: "center", marginRight: 12 }}>
              <Text style={{ fontSize: 16 }}>📊</Text>
            </View>
            <Text style={{ flex: 1, color: appearance.color("#29272B","color"), fontSize: 15 }}>Units</Text>
            <Row style={{ gap: 6 }}>
              {["metric","imperial"].map(u => (
                <TouchableOpacity key={u} onPress={() => setUnits(u)}
                  style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8,
                    backgroundColor: units === u ? ROSE : appearance.color("#FFF0E8","backgroundColor") }}>
                  <Text style={{ color: units === u ? appearance.color("#29272B","onAccent") : appearance.color("#777278","color"), fontSize: 12, fontWeight: "700" }}>
                    {u === "metric" ? "kg/cm" : "lbs/ft"}
                  </Text>
                </TouchableOpacity>
              ))}
            </Row>
          </View>

          <SettingsRow iconBg={appearance.color("#FFF0E8","backgroundColor")} icon="🌍" label="Language" value="English" last hideChevron />
        </SettingsSection>

        {/* ── SECTION 6: DATA SYNC ── */}
        <SettingsSection title="Data Sync">
          <View style={{ paddingHorizontal: 16, paddingVertical: 14 }}>
            <Row style={{ marginBottom: 12 }}>
              <View style={{ width: 10, height: 10, borderRadius: 5,
                backgroundColor: isOnline ? appearance.color("#4CAF50","backgroundColor") : appearance.color("#F59E0B","backgroundColor"), marginRight: 8, marginTop: 2 }} />
              <Text style={{ color: appearance.color("#29272B","color"), fontSize: 14, fontWeight: "600" }}>
                {isOnline ? "Connected" : "Offline"}
              </Text>
            </Row>
            <Row style={{ gap: 10, marginBottom: 14 }}>
              <View style={{ flex: 1, backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderRadius: 12, padding: 12 }}>
                <Text style={{ color: appearance.colors.accentText, fontWeight: "800", fontSize: 18 }}>{localEntries}</Text>
                <Text style={{ color: appearance.color("#777278","color"), fontSize: 11, marginTop: 2 }}>Local records</Text>
              </View>
              <View style={{ flex: 1, backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderRadius: 12, padding: 12 }}>
                <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "700", fontSize: 12 }} numberOfLines={2}>
                  {lastSynced
                    ? new Date(lastSynced).toLocaleDateString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
                    : "Never synced"}
                </Text>
                <Text style={{ color: appearance.color("#777278","color"), fontSize: 11, marginTop: 2 }}>Last synced</Text>
              </View>
            </Row>
            {!isOnline && (
              <View style={{ backgroundColor: appearance.color("rgba(245,158,11,0.12)","backgroundColor"), borderRadius: 10, padding: 10, marginBottom: 12,
                borderWidth: 1, borderColor: appearance.color("rgba(245,158,11,0.25)","borderColor") }}>
                <Text style={{ color: appearance.color("#F59E0B","color"), fontSize: 12 }}>
                  You are offline. Your data is saved locally and will sync when you reconnect.
                </Text>
              </View>
            )}
            <TouchableOpacity
              onPress={handleForceSync}
              disabled={syncing || !isOnline}
              style={{ borderWidth: 1, borderColor: isOnline ? ROSE : appearance.color("#EDE7E3","borderColor"), borderRadius: 10,
                paddingVertical: 10, alignItems: "center", opacity: (!isOnline || syncing) ? 0.5 : 1 }}>
              <Text style={{ color: isOnline ? ROSE : appearance.color("#777278","color"), fontWeight: "700", fontSize: 14 }}>
                {syncing ? "Syncing..." : "Force Sync Now"}
              </Text>
            </TouchableOpacity>
          </View>
        </SettingsSection>

        {/* ── SECTION 7: ACCOUNT ── */}
        <SettingsSection title="Account">
          <SettingsRow iconBg={appearance.color("#FFF0E8","backgroundColor")} icon="🔐" label="Change Password"
            onPress={() => setShowChangePw(true)} />
          <SettingsRow iconBg={appearance.color("#FFF0E8","backgroundColor")} icon="📤" label="Export My Data"
            onPress={async () => {
              if (exportBusy.current) return;
              exportBusy.current = true;
              try { await exportUserData(session?.userId); }
              catch (error) { Alert.alert("Export failed", error.message); }
              finally { exportBusy.current = false; }
            }} last />
        </SettingsSection>

        {/* Log out / Delete */}
        <View style={{ alignItems: "center", marginBottom: 28 }}>
          <TouchableOpacity onPress={() => setShowLogout(true)}
            style={{ paddingVertical: 12, paddingHorizontal: 48, borderRadius: 14,
              backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderWidth: 1, borderColor: appearance.color("#EDE7E3","borderColor") }}>
            <Text style={{ color: appearance.color("#29272B","color"), fontSize: 15, fontWeight: "600" }}>Log Out</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={handleDelete}
            style={{ paddingVertical: 10, paddingHorizontal: 32, marginTop: 12 }}>
            <Text style={{ color: appearance.color("#EF4444","color"), fontSize: 13, fontWeight: "500" }}>Delete Account</Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="link"
            accessibilityLabel="Crafted with love at SanganakHQ. Open SanganakHQ website"
            onPress={() => Linking.openURL("https://SanganakHQ.com").catch(() => {
              Alert.alert("Could not open website", "Please open https://SanganakHQ.com in your browser.");
            })}
            style={{ paddingVertical: 12, paddingHorizontal: 16, marginTop: 4 }}>
            <Text style={{ color: appearance.color("#777278","color"), fontSize: 12, textAlign: "center", lineHeight: 18 }}>
              Crafted with ❤️ @SanganakHQ
            </Text>
          </TouchableOpacity>
        </View>

        {/* Version footer */}
        <View style={{ alignItems: "center", marginBottom: 24 }}>
          <Text style={{ color: appearance.color("#777278","color"), fontSize: 12 }}>WeGoFit v{appConfig.expo.version}</Text>
          <Text style={{ color: appearance.color("#777278","color"), fontSize: 11, marginTop: 2 }}>© 2026 WeGoFit. All rights reserved.</Text>
        </View>

      </ScrollView>

      {/* ── TOAST ── */}
      {toast && (
        <View style={{ position: "absolute", bottom: 80, alignSelf: "center",
          backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderRadius: 20, paddingHorizontal: 20, paddingVertical: 10,
          borderWidth: 1, borderColor: ROSE }}>
          <Text style={{ color: appearance.colors.accentText, fontWeight: "700", fontSize: 14 }}>{toast}</Text>
        </View>
      )}

      {/* ── EDIT FIELD SHEET ── */}
      <Sheet visible={!!editField} onClose={() => setEditField(null)}>
        {editField && (
          <View>
            <Text style={[appearance.styles.heading, { marginBottom: 16 }]}>Edit {editField.label}</Text>
            {editField.options ? (
              <ScrollView style={{ maxHeight: 280 }} showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled">
                {editField.options.map(opt => {
                  const OPTION_LABELS = {
                    male: "Male", female: "Female", other: "Other",
                    sedentary: "Sedentary", light: "Light", active: "Active", very: "Very Active",
                    lose: "Lose Weight", gain: "Build Muscle", maintain: "Maintain Weight", fitness: "Improve Fitness",
                  };
                  return (
                    <TouchableOpacity key={opt} onPress={() => setEditValue(opt)} activeOpacity={0.7}
                      style={{ flexDirection: "row", alignItems: "center", paddingVertical: 14,
                        borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: appearance.colors.cardLight,
                        paddingHorizontal: 4 }}>
                      <Text style={{ flex: 1, color: appearance.colors.text, fontSize: 15 }}>{OPTION_LABELS[opt] || opt}</Text>
                      {editValue === opt && <Text style={{ color: appearance.colors.green, fontSize: 18 }}>✓</Text>}
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            ) : (
              <TextInput
                style={[appearance.styles.input, { marginBottom: 4 }]}
                value={editValue}
                onChangeText={setEditValue}
                keyboardType={editField.keyboard || "default"}
                autoFocus
                returnKeyType="done"
                onSubmitEditing={saveEdit}
                blurOnSubmit={true}
                placeholder={`Enter ${editField.label.toLowerCase()}`}
                placeholderTextColor={appearance.colors.grey}
              />
            )}
            <Spacer h={16} />
            <PrimaryBtn label="Save" onPress={saveEdit} />
            <TouchableOpacity onPress={() => setEditField(null)} style={{ alignItems: "center", marginTop: 12 }}>
              <Text style={{ color: appearance.colors.grey, fontSize: 14 }}>Cancel</Text>
            </TouchableOpacity>
          </View>
        )}
      </Sheet>

      {/* ── LOG OUT SHEET ── */}
      <Sheet visible={showLogout} onClose={() => setShowLogout(false)}>
        <Text style={[appearance.styles.heading, { textAlign: "center", marginBottom: 8 }]}>Log out of WeGoFit?</Text>
        <Text style={{ color: appearance.colors.grey, textAlign: "center", fontSize: 14, marginBottom: 24, lineHeight: 20 }}>
          Your data will be saved and ready when you return.
        </Text>
        <PrimaryBtn label="Log Out" onPress={handleLogout} style={{ backgroundColor: appearance.colors.greyDim }} />
        <TouchableOpacity onPress={() => setShowLogout(false)} style={{ alignItems: "center", marginTop: 12 }}>
          <Text style={{ color: appearance.colors.grey, fontSize: 15 }}>Cancel</Text>
        </TouchableOpacity>
      </Sheet>

      {/* ── CHANGE PASSWORD MODAL ── */}
      <ClientChangePwModal visible={showChangePw} onClose={() => setShowChangePw(false)} />

      {/* ── CONTACT SUPPORT MODAL ── */}
      <Modal visible={showSupport} animationType="slide" onRequestClose={() => setShowSupport(false)}>
        <ContactSupportScreen onBack={() => setShowSupport(false)} />
      </Modal>

      {/* ── PRIVACY POLICY MODAL ── */}
      <Modal visible={showPrivacy} animationType="slide" onRequestClose={() => setShowPrivacy(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: appearance.color("#FFFFFF","backgroundColor") }}>
          <PrivacyPolicyScreen onBack={() => setShowPrivacy(false)} theme={theme} />
        </SafeAreaView>
      </Modal>

      {/* ── TERMS OF SERVICE MODAL ── */}
      <Modal visible={showTerms} animationType="slide" onRequestClose={() => setShowTerms(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: appearance.color("#FFFFFF","backgroundColor") }}>
          <TermsOfServiceScreen onBack={() => setShowTerms(false)} theme={theme} />
        </SafeAreaView>
      </Modal>

    </SafeAreaView>
  );
}

export {
  SettingsRow,
  SettingsSection,
  Sheet,
  ClientChangePwModal,
  ProfileScreen,
};
