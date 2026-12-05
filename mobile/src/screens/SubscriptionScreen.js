import { useAppearance } from "../contexts/AppearanceContext";
import React, { useState, useContext, useEffect, useCallback } from "react";
import { View, Text, ScrollView, TouchableOpacity, TextInput, Alert, Image, Linking, ActivityIndicator, AppState } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import S from "../lib/styles";
import { ROSE, C, SH, LOGO_URI, PLAN_PRICES, PLAN_DISPLAY, CURRENCY_SYMBOLS, formatPrice, PESAPAL_ORDER_URL, SUPABASE_ANON_KEY_FOR_EDGE, isVIPAccount } from "../lib/constants";
import { Ctx, PaywallCtx } from "../contexts/AppContext";
import { AuthCtx } from "../contexts/AuthContext";
import { deleteAuthenticatedAccount } from "../services/accountDeletion";
import { isActivePaidSubscription } from "../utils/subscriptions";
import { Card, PrimaryBtn, Row, Spacer } from "../components/shared";
import { supabase, SUPABASE_URL, SUPABASE_ANON_KEY } from "../lib/supabase";
import AsyncStorage from "@react-native-async-storage/async-storage";

// ─── SUBSCRIPTION SCREEN ──────────────────────────────────────────────────────

async function submitPesapalOrder(payload, accessToken) {
  const res = await fetch(PESAPAL_ORDER_URL, {
    method: "POST",
    headers: {
      "Content-Type":  "application/json",
      "Authorization": `Bearer ${accessToken}`,
      "Apikey":        SUPABASE_ANON_KEY_FOR_EDGE,
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Payment service error");
  return data;
}

// ─── TRIAL HELPERS ────────────────────────────────────────────────────────────
function trialKey(userId)        { return `gf_trial_start_${userId}`; }
function trialStatusKey(userId)  { return `gf_trial_status_${userId}`; }

async function getTrialDaysElapsed(userId) {
  try {
    // Primary: AsyncStorage (fast local cache)
    const raw = await AsyncStorage.getItem(trialKey(userId));
    if (raw) {
      const start = parseInt(raw, 10);
      if (!isNaN(start)) return Math.floor((Date.now() - start) / (1000 * 60 * 60 * 24));
    }
    // Fallback: Supabase (survives device change / data clear)
    const { data } = await supabase
      .from("subscriptions")
      .select("start_date")
      .eq("user_id", userId)
      .eq("plan", "trial")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (data?.start_date) {
      const start = new Date(data.start_date).getTime();
      // Repopulate local cache so subsequent reads are fast
      await AsyncStorage.setItem(trialKey(userId), String(start)).catch(() => {});
      return Math.floor((Date.now() - start) / (1000 * 60 * 60 * 24));
    }
    return null;
  } catch (_e) { return null; }
}

async function startFreeTrial(userId) {
  await AsyncStorage.setItem(`gf_trial_start_${userId}`, String(Date.now()));
  await AsyncStorage.setItem(`gf_trial_status_${userId}`, "active");
}

async function clearTrialKeys(userId) {
  try {
    await AsyncStorage.multiRemove([trialKey(userId), trialStatusKey(userId)]);
  } catch (_e) {}
}

export function SubscriptionScreen({ onSubscribed, expiredTrial, trialStats, onBack, isOnTrial }) {
  const appearance = useAppearance();
  const { session, logout }    = useContext(AuthCtx);
  const [plan,       setPlan]       = useState("annual");
  const [currency,   setCurrency]   = useState("UGX");
  const [loading,    setLoading]    = useState(false);
  const [trialLoading, setTrialLoading] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [error,      setError]      = useState("");
  const [pendingMsg, setPendingMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const amount = PLAN_PRICES[plan][currency];

  async function getAccessToken() {
    const { data: { session: sess } } = await supabase.auth.getSession();
    if (!sess?.access_token) throw new Error("Sign in again before starting a payment.");
    return sess.access_token;
  }

  async function checkSubscriptionStatus() {
    if (!session?.userId) return;
    setCheckingStatus(true);
    try {
      const { data } = await supabase
        .from("subscriptions")
        .select("status, plan, amount, currency, paid_at, next_billing_date, pesapal_tracking_id")
        .eq("user_id", session.userId)
        .in("plan", ["monthly", "annual"])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (isActivePaidSubscription(data)) {
        // Payment timestamps, expiry and receipts belong to the verified server transaction.
        setSuccessMsg("Payment confirmed! Welcome to WeGoFit Premium.");
        setTimeout(() => onSubscribed && onSubscribed(), 1500);
      } else if (data?.status === "pending") {
        setPendingMsg("Your payment is still being processed. Please wait a moment and check again.");
      } else {
        setPendingMsg("No active subscription found yet. If you just paid, please wait a minute and try again.");
      }
    } catch (_e) {
      setPendingMsg("Could not check status. Please try again.");
    }
    setCheckingStatus(false);
  }

  async function handleSubscribe() {
    setError(""); setPendingMsg(""); setSuccessMsg("");
    // Pre-auth flow: no session yet, just advance to next step
    if (!session?.userId || !session?.email) {
      onSubscribed && onSubscribed();
      return;
    }
    setLoading(true);
    try {
      const { data: existing, error: lookupError } = await supabase.from("subscriptions")
        .select("status, next_billing_date").eq("user_id", session.userId).maybeSingle();
      if (lookupError) throw new Error("Could not verify your existing subscription. Please try again.");
      if (existing?.status === "active" && (!existing.next_billing_date || Date.parse(existing.next_billing_date) > Date.now())) {
        throw new Error("Your subscription is already active. Contact support to change or renew it without interrupting access.");
      }
      const merchantRef = `GOFIT-${session.userId.replace(/-/g, "").slice(0, 12).toUpperCase()}-${Date.now()}`;
      const { error: dbErr } = await supabase.from("subscriptions").upsert({
        user_id: session.userId, email: session.email,
        plan, currency, amount, status: "pending", pesapal_order_id: merchantRef,
      }, { onConflict: 'user_id' });
      if (dbErr) throw new Error("Could not save subscription: " + dbErr.message);
      const token = await getAccessToken();
      const nameParts = (session.name || "WeGoFit User").split(" ");
      const orderData = await submitPesapalOrder({
        merchant_reference: merchantRef, currency, amount,
        description: `WeGoFit ${plan === "annual" ? "Annual" : "Monthly"} Plan`,
        email: session.email, first_name: nameParts[0] || "",
        last_name: nameParts.slice(1).join(" ") || "",
      }, token);
      if (!orderData.redirect_url) throw new Error("No payment URL returned from Pesapal.");
      if (!/^https:\/\//i.test(orderData.redirect_url)) throw new Error("The payment service returned an insecure URL.");
      if (typeof window !== "undefined" && window.open) {
        window.open(orderData.redirect_url, "_blank");
      } else {
        const { Linking } = require("react-native");
        await Linking.openURL(orderData.redirect_url);
      }
      setPendingMsg("Payment page opened. Complete your payment, then tap 'Check Payment Status' below.");
    } catch (e) {
      setError(e.message || "Payment failed. Please try again.");
    }
    setLoading(false);
  }

  async function handleFreeTrial() {
    if (!session?.userId) {
      onSubscribed && onSubscribed("trial");
      return;
    }
    setTrialLoading(true);
    setError("");
    let trialSaved = false;
    try {
      await AsyncStorage.setItem("gf_trial_start_" + session.userId, String(Date.now()));
      await AsyncStorage.setItem("gf_trial_status_" + session.userId, "active");
      trialSaved = true;
    } catch (e) {
      setTrialLoading(false);
      setError("Could not start trial. Please try again.");
      return;
    }
    setTrialLoading(false);
    if (trialSaved) {
      onSubscribed && onSubscribed("trial");
    }
  }

  async function handleDeleteAccount() {
    Alert.alert(
      "Delete Account",
      "Are you sure? This will permanently delete all your WeGoFit data. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Yes, Delete My Account",
          style: "destructive",
          onPress: async () => {
            setDeletingAccount(true);
            try {
              await deleteAuthenticatedAccount(session?.userId);
              await logout();
            } catch (_e) {
              Alert.alert("Error", "Could not delete account. Please contact support at support@wegofit.app");
            }
            setDeletingAccount(false);
          },
        },
      ]
    );
  }

  async function handleContactSupport() {
    const url = "mailto:support@wegofit.app?subject=WeGoFit%20Support%20Request";
    try {
      if (typeof window !== "undefined" && window.open) {
        window.open(url, "_blank");
      } else {
        const { Linking } = require("react-native");
        await Linking.openURL(url);
      }
    } catch (_e) {}
  }

  function handleSignOut() {
    Alert.alert("Sign Out", "Sign out of WeGoFit?", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign Out", style: "destructive", onPress: logout },
    ]);
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: appearance.color("#FFF9F5","backgroundColor") }}>
      {/* Top bar — always visible */}
      <View style={{
        flexDirection: "row", alignItems: "center",
        paddingHorizontal: 20, paddingVertical: 10,
        backgroundColor: appearance.color("#FFF9F5","backgroundColor"),
      }}>
        {/* Left slot */}
        <View style={{ flex: 1, alignItems: "flex-start" }}>
          {onBack ? (
            <TouchableOpacity onPress={onBack} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
              <Text style={{ fontSize: 15, fontWeight: "700", color: ROSE }}>← Back</Text>
            </TouchableOpacity>
          ) : (
            <View />
          )}
        </View>
        {/* Centre logo */}
        <Image source={LOGO_URI} style={{ backgroundColor: appearance.color("#29272B","image"), borderRadius: 12, width: 90, height: 40, resizeMode: "contain" }} />
        {/* Right slot — balanced spacer */}
        <View style={{ flex: 1 }} />
      </View>

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 48, flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Logo */}
        <View style={{ alignItems: "center", marginTop: 8, marginBottom: 4 }}>
        </View>
        {/* Hero */}
        <View style={{ alignItems: "center", paddingTop: 12, paddingBottom: 16 }}>
          <Text style={{ fontSize: 26, fontWeight: "800", color: appearance.color("#29272B","color"), letterSpacing: -0.5, textAlign: "center" }}>
            Your Transformation Starts Now 👑
          </Text>
          <Text style={{ fontSize: 15, color: appearance.color("#777278","color"), marginTop: 8, textAlign: "center", lineHeight: 22 }}>
            Join a community already seeing real results
          </Text>
        </View>

        {/* Expired trial summary */}
        {expiredTrial && trialStats && (
          <View style={{
            backgroundColor: appearance.color("rgba(255,107,53,0.1)","backgroundColor"), borderRadius: 16, padding: 18,
            borderWidth: 1.5, borderColor: appearance.color("rgba(255,107,53,0.3)","borderColor"), marginBottom: 20,
          }}>
            <Text style={{ fontSize: 15, fontWeight: "800", color: appearance.color("#A83208","color"), marginBottom: 10 }}>
              Your free trial has ended.{"\n"}Subscribe to keep your progress!
            </Text>
            <Text style={{ fontSize: 13, color: appearance.color("#777278","color"), marginBottom: 4 }}>During your trial you:</Text>
            {trialStats.meals > 0    && <Text style={{ fontSize: 13, color: appearance.color("#777278","color"), marginTop: 3 }}>✅ Logged {trialStats.meals} meals</Text>}
            {trialStats.workouts > 0 && <Text style={{ fontSize: 13, color: appearance.color("#777278","color"), marginTop: 3 }}>✅ Completed {trialStats.workouts} workouts</Text>}
            {trialStats.sleepDays > 0 && <Text style={{ fontSize: 13, color: appearance.color("#777278","color"), marginTop: 3 }}>✅ Tracked {trialStats.sleepDays} days of sleep</Text>}
          </View>
        )}

        {/* Features */}
        <Text style={{ fontSize: 12, color: appearance.color("#777278","color"), textAlign: "center", marginBottom: 14, lineHeight: 18 }}>
          Trusted by busy professionals, parents, and fitness beginners looking to build healthier habits and achieve lasting results.
        </Text>
        {[
          "Personalized fitness coaching",
          "Smart nutrition guidance",
          "Daily accountability from Coach TinaBarks",
          "Belly fat & weight loss programs",
          "Personalized local & global meal plans",
        ].map((f, i) => (
          <View key={i} style={{ flexDirection: "row", alignItems: "center", marginBottom: 10 }}>
            <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: ROSE, alignItems: "center", justifyContent: "center", marginRight: 10 }}>
              <Text style={{ color: appearance.color("#29272B","color"), fontSize: 12, fontWeight: "800" }}>✓</Text>
            </View>
            <Text style={{ flex: 1, flexShrink: 1, fontSize: 14, color: appearance.color("#777278","color"), fontWeight: "500" }}>{f}</Text>
          </View>
        ))}

        {/* Social proof 2x2 grid */}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 24, marginBottom: 8 }}>
          {[
            { emoji: "🔥", text: "For busy professionals" },
            { emoji: "🥗", text: "Foods you actually eat" },
            { emoji: "💪", text: "Daily accountability" },
            { emoji: "🏆", text: "Habits not just weight" },
          ].map(({ emoji, text }) => (
            <View key={text} style={{
              width: "47%", flexDirection: "row", alignItems: "center",
              backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderRadius: 12, padding: 12,
              borderWidth: 1, borderColor: appearance.color("#EDE7E3","borderColor"),
            }}>
              <Text style={{ fontSize: 20, marginRight: 8 }}>{emoji}</Text>
              <Text style={{ fontSize: 12, color: appearance.color("#777278","color"), fontWeight: "600", flex: 1 }}>{text}</Text>
            </View>
          ))}
        </View>

        {/* Currency selector */}
        <Text style={{ fontSize: 12, fontWeight: "700", color: appearance.color("#777278","color"), marginTop: 24, marginBottom: 10, textTransform: "uppercase", letterSpacing: 0.8 }}>
          Currency
        </Text>
        <View style={{ flexDirection: "row", gap: 10 }}>
          {["USD", "UGX"].map(cur => (
            <TouchableOpacity
              key={cur}
              onPress={() => setCurrency(cur)}
              style={{
                flex: 1, paddingVertical: 10, borderRadius: 12, alignItems: "center",
                backgroundColor: currency === cur ? ROSE : appearance.color("#FFFFFF","backgroundColor"),
                borderWidth: 1.5,
                borderColor: currency === cur ? ROSE : appearance.color("#EDE7E3","borderColor"),
              }}>
              <Text style={{ fontWeight: "700", fontSize: 14, color: currency === cur ? appearance.color("#29272B","onAccent") : appearance.color("#777278","color") }}>{cur}</Text>
              <Text style={{ fontSize: 10, color: currency === cur ? appearance.color("#FFD6E8","color") : appearance.color("#777278","color"), marginTop: 2 }}>
                {cur === "USD" ? "International" : cur === "UGX" ? "Uganda" : "Kenya"}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Plan selector */}
        <Text style={{ fontSize: 12, fontWeight: "700", color: appearance.color("#777278","color"), marginTop: 20, marginBottom: 10, textTransform: "uppercase", letterSpacing: 0.8 }}>
          Choose Plan
        </Text>

        {/* Monthly card */}
        <TouchableOpacity
          onPress={() => setPlan("monthly")}
          style={{
            borderRadius: 16, padding: 16, marginBottom: 12,
            backgroundColor: plan === "monthly" ? appearance.color("rgba(255,107,53,0.12)","backgroundColor") : appearance.color("#FFFFFF","backgroundColor"),
            borderWidth: 2, borderColor: plan === "monthly" ? ROSE : appearance.color("#EDE7E3","borderColor"),
          }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <View style={{ flex: 1, flexShrink: 1, paddingRight: 8 }}>
              <Text style={{ fontWeight: "700", fontSize: 16, color: appearance.color("#29272B","color") }}>Monthly</Text>
              <Text style={{ fontSize: 13, color: appearance.color("#777278","color"), marginTop: 3, flexShrink: 1 }}>Cancel anytime · Start transforming today</Text>
            </View>
            <View style={{ alignItems: "flex-end", flexShrink: 1 }}>
              <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontWeight: "800", fontSize: 20, color: plan === "monthly" ? ROSE : appearance.color("#29272B","color") }}>
                {formatPrice("monthly", currency)}
              </Text>
              <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 12, color: appearance.color("#777278","color"), textAlign: "right" }}>
                {`/ month${currency === "UGX" ? ` · (${formatPrice("monthly", "USD")})` : ""}`}
              </Text>
            </View>
          </View>
        </TouchableOpacity>

        {/* Annual card */}
        <TouchableOpacity
          onPress={() => setPlan("annual")}
          style={{
            borderRadius: 16, padding: 16, marginBottom: 4,
            backgroundColor: plan === "annual" ? appearance.color("rgba(255,107,53,0.12)","backgroundColor") : appearance.color("#FFFFFF","backgroundColor"),
            borderWidth: 2, borderColor: plan === "annual" ? ROSE : appearance.color("#EDE7E3","borderColor"),
          }}>
          {/* BEST VALUE badge */}
          <View style={{ position: "absolute", top: -1, right: 12 }}>
            <View style={{ backgroundColor: appearance.color("#4CAF50","backgroundColor"), borderRadius: 0, borderBottomLeftRadius: 8, borderBottomRightRadius: 8, paddingHorizontal: 10, paddingVertical: 4 }}>
              <Text style={{ color: appearance.color("#29272B","color"), fontSize: 10, fontWeight: "800", letterSpacing: 0.5 }}>BEST VALUE</Text>
            </View>
          </View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <View style={{ flex: 1, flexShrink: 1, paddingRight: 8 }}>
              <Text style={{ fontWeight: "700", fontSize: 16, color: appearance.color("#29272B","color") }}>Annual</Text>
              <Text style={{ fontSize: 13, color: appearance.color("#777278","color"), marginTop: 3, flexShrink: 1 }}>Best results · Save on annual billing · Coach TinaBarks' top pick 👑</Text>
            </View>
            <View style={{ alignItems: "flex-end", flexShrink: 1 }}>
              <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontWeight: "800", fontSize: 20, color: plan === "annual" ? ROSE : appearance.color("#29272B","color") }}>
                {formatPrice("annual", currency)}
              </Text>
              <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 12, color: appearance.color("#777278","color"), textAlign: "right" }}>
                {`/ year${currency === "UGX" ? ` · (${formatPrice("annual", "USD")})` : ""}`}
              </Text>
            </View>
          </View>
        </TouchableOpacity>

        {/* Error / status messages */}
        {!!error && (
          <View style={{ backgroundColor: appearance.color("rgba(239,68,68,0.12)","backgroundColor"), borderRadius: 12, padding: 14, marginTop: 16, borderWidth: 1, borderColor: appearance.color("rgba(239,68,68,0.3)","borderColor") }}>
            <Text style={{ color: appearance.color("#F87171","color"), fontSize: 14, fontWeight: "600" }}>{error}</Text>
          </View>
        )}
        {!!successMsg && (
          <View style={{ backgroundColor: appearance.color("rgba(16,185,129,0.12)","backgroundColor"), borderRadius: 12, padding: 14, marginTop: 16, borderWidth: 1, borderColor: appearance.color("rgba(16,185,129,0.3)","borderColor") }}>
            <Text style={{ color: appearance.color("#34D399","color"), fontSize: 14, fontWeight: "700" }}>{successMsg}</Text>
          </View>
        )}
        {!!pendingMsg && !successMsg && (
          <View style={{ backgroundColor: appearance.color("rgba(245,158,11,0.12)","backgroundColor"), borderRadius: 12, padding: 14, marginTop: 16, borderWidth: 1, borderColor: appearance.color("rgba(245,158,11,0.3)","borderColor") }}>
            <Text style={{ color: appearance.color("#FCD34D","color"), fontSize: 14, fontWeight: "600" }}>{pendingMsg}</Text>
          </View>
        )}

        {/* Primary subscribe button */}
        <TouchableOpacity
          onPress={handleSubscribe}
          disabled={loading}
          style={{
            marginTop: 24, borderRadius: 14, padding: 18,
            backgroundColor: loading ? appearance.color("#FECDD3","backgroundColor") : ROSE,
            alignItems: "center",
            shadowColor: ROSE, shadowOpacity: 0.4, shadowRadius: 12, shadowOffset: { width: 0, height: 5 },
            elevation: 5,
          }}>
          {loading
            ? <ActivityIndicator color={appearance.color("#29272B","color")} />
            : <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "800", fontSize: 17 }}>
                Subscribe Now — {formatPrice(plan, currency)}
              </Text>
          }
        </TouchableOpacity>

        {/* Check status button */}
        {!!pendingMsg && !successMsg && (
          <TouchableOpacity
            onPress={checkSubscriptionStatus}
            disabled={checkingStatus}
            style={{
              marginTop: 12, borderRadius: 14, padding: 16,
              backgroundColor: appearance.color("#FFFFFF","backgroundColor"), alignItems: "center",
              borderWidth: 1.5, borderColor: appearance.color("#EDE7E3","borderColor"),
            }}>
            {checkingStatus
              ? <ActivityIndicator color={ROSE} />
              : <Text style={{ color: appearance.color("#777278","color"), fontWeight: "700", fontSize: 15 }}>Check Payment Status</Text>
            }
          </TouchableOpacity>
        )}

        {/* Free trial CTA — three states */}
        {isOnTrial ? (
          // Already on trial → offer to go back to app
          <TouchableOpacity
            onPress={onBack}
            style={{ marginTop: 16, alignItems: "center", paddingVertical: 12 }}>
            <Text style={{ fontSize: 14, color: appearance.colors.accentText, fontWeight: "700" }}>← Continue your free trial</Text>
          </TouchableOpacity>
        ) : !expiredTrial ? (
          // Never started trial → offer to start it
          <TouchableOpacity
            onPress={handleFreeTrial}
            disabled={trialLoading}
            style={{ marginTop: 16, alignItems: "center", paddingVertical: 12 }}>
            {trialLoading
              ? <ActivityIndicator color={ROSE} size="small" />
              : <Text style={{ fontSize: 14, color: appearance.color("#777278","color"), fontWeight: "600" }}>
                  Not ready? → <Text style={{ color: appearance.colors.accentText, fontWeight: "700" }}>Start 7-Day Free Trial</Text>
                </Text>
            }
          </TouchableOpacity>
        ) : null /* expired trial → hide completely */}

        <Text style={{ textAlign: "center", color: appearance.color("#777278","color"), fontSize: 12, marginTop: 8, marginBottom: 28, lineHeight: 18 }}>
          Secure payment. Cancel anytime.
        </Text>

        {/* Bottom links */}
        <View style={{
          borderTopWidth: 1, borderTopColor: appearance.color("#EDE7E3","borderTopColor"),
          paddingTop: 20, gap: 14, alignItems: "center",
        }}>
          <TouchableOpacity onPress={handleContactSupport} hitSlop={{ top: 8, bottom: 8, left: 16, right: 16 }}>
            <Text style={{ fontSize: 13, color: appearance.color("#777278","color"), fontWeight: "500" }}>Contact Support</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={handleDeleteAccount}
            disabled={deletingAccount}
            hitSlop={{ top: 8, bottom: 8, left: 16, right: 16 }}>
            {deletingAccount
              ? <ActivityIndicator color={appearance.color("#DC2626","color")} size="small" />
              : <Text style={{ fontSize: 13, color: appearance.color("#F87171","color"), fontWeight: "500" }}>Delete My Account</Text>
            }
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => Alert.alert("Privacy Policy", "Available at support@wegofit.app or inside the app after subscribing.")}
            hitSlop={{ top: 8, bottom: 8, left: 16, right: 16 }}>
            <Text style={{ fontSize: 12, color: appearance.color("#777278","color"), fontWeight: "400" }}>Privacy Policy</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

// ─── SUBSCRIPTION GATE ────────────────────────────────────────────────────────
// subStatus values: "loading" | "active" | "trial" | "expired_trial" | "none"
export function useSubscriptionStatus(userId, email) {
  const [subStatus,   setSubStatus]   = useState("loading");
  const [trialDays,   setTrialDays]   = useState(0);   // days elapsed in trial
  const [trialStats,  setTrialStats]  = useState(null); // { meals, workouts, sleepDays }

  const check = useCallback(async (override) => {
    if (!userId) { setSubStatus("none"); return; }

    // 1. VIP — always full access
    if (isVIPAccount(email)) { setSubStatus("active"); return; }

    // 2. Active Supabase subscription
    try {
      const { data } = await supabase
        .from("subscriptions")
        .select("status, plan, next_billing_date")
        .eq("user_id", userId)
        .eq("status", "active")
        .in("plan", ["monthly", "annual"])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (isActivePaidSubscription(data)) { setSubStatus("active"); return; }
    } catch (_e) {}

    // 3. Trial check
    const elapsed = await getTrialDaysElapsed(userId);
    if (elapsed !== null) {
      setTrialDays(elapsed);
      // Day-5 reminder (show once per day using a flag)
      if (elapsed === 5) {
        const remKey = `gf_trial_rem5_${userId}`;
        const shown  = await AsyncStorage.getItem(remKey).catch(() => null);
        if (!shown) {
          await AsyncStorage.setItem(remKey, "1").catch(() => {});
          Alert.alert("WeGoFit Trial", "Your WeGoFit trial ends in 2 days! 🔥 Keep your progress going");
        }
      }
      // Day-7 reminder
      if (elapsed === 7) {
        const remKey = `gf_trial_rem7_${userId}`;
        const shown  = await AsyncStorage.getItem(remKey).catch(() => null);
        if (!shown) {
          await AsyncStorage.setItem(remKey, "1").catch(() => {});
          Alert.alert("WeGoFit Trial", "Your WeGoFit trial ends today! Subscribe now to keep your data");
        }
      }
      if (elapsed >= 0 && elapsed < 7) {
        await AsyncStorage.setItem(trialStatusKey(userId), "active").catch(() => {});
        setSubStatus(override === "trial" ? "trial" : "trial");
        return;
      }
      // Trial expired
      await AsyncStorage.setItem(trialStatusKey(userId), "expired").catch(() => {});
      // Gather activity summary
      try {
        const keys = await AsyncStorage.getAllKeys();
        const logKeys = keys.filter(k => k.startsWith(`gf_log_${userId}_`));
        let meals = 0;
        for (const k of logKeys) {
          const raw = await AsyncStorage.getItem(k);
          if (raw) {
            try {
              const log = JSON.parse(raw);
              const entries = [
                ...(log.meals?.breakfast || []), ...(log.meals?.lunch || []),
                ...(log.meals?.dinner || []), ...(log.meals?.snacks || []),
              ];
              meals += entries.length;
            } catch (_e) {}
          }
        }
        const wRaw = await AsyncStorage.getItem(`gf_workouts_${userId}`).catch(() => null);
        const workouts = wRaw ? (JSON.parse(wRaw) || []).length : 0;
        const sRaw = await AsyncStorage.getItem(`gf_sleep_history_${userId}`).catch(() => null);
        const sleepDays = sRaw ? (JSON.parse(sRaw) || []).length : 0;
        setTrialStats({ meals, workouts, sleepDays });
      } catch (_e) { setTrialStats({ meals: 0, workouts: 0, sleepDays: 0 }); }
      setSubStatus("expired_trial");
      return;
    }

    // 4. No trial, no sub
    setSubStatus("none");
  }, [userId, email]);

  useEffect(() => {
    check().catch(() => {});
    const interval = setInterval(() => check().catch(() => {}), 60000);
    const listener = AppState.addEventListener("change", state => {
      if (state === "active") check().catch(() => {});
    });
    return () => { clearInterval(interval); listener.remove(); };
  }, [check]);

  const activate = useCallback((mode) => {
    if (mode === "trial") {
      setTrialDays(0);
      setSubStatus("trial");
    } else {
      setSubStatus("active");
    }
  }, []);

  return { subStatus, trialDays, trialStats, activate, recheck: check };
}
