import { reminderManager } from "../services/reminders";
import React, { useState, useEffect, useCallback, useContext, createContext } from "react";
import { Linking, Alert } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase, SUPABASE_URL, SUPABASE_ANON_KEY } from "../lib/supabase";
import { COACH_CREDENTIALS } from "../lib/constants";
import { getAuthErrorMessage } from "../services/sync";

const AuthCtx = createContext(null);

// Supabase recovery links can use either a query string (PKCE) or URL fragment
// (implicit flow). React Native does not hand either one to Supabase automatically,
// so extract them before creating the recovery session.
function recoveryParams(url) {
  const params = {};
  for (const part of String(url || "").split(/[?#]/).slice(1)) {
    for (const item of part.split("&")) {
      const separator = item.indexOf("=");
      const rawKey = separator < 0 ? item : item.slice(0, separator);
      const rawValue = separator < 0 ? "" : item.slice(separator + 1);
      try {
        if (rawKey) params[decodeURIComponent(rawKey)] = decodeURIComponent(rawValue.replace(/\+/g, " "));
      } catch (_invalidEncoding) { throw new Error("Invalid password recovery link. Request a new link."); }
    }
  }
  return params;
}

function AuthProvider({ children }) {
  const [session,     setSession]     = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [clients,     setClients]     = useState([]);
  const [passwordRecovery, setPasswordRecovery] = useState(false);

  useEffect(() => {
    async function restoreSession() {
      try {
        // Remove passwords persisted by older signup builds without deleting history.
        const profileKeys = (await AsyncStorage.getAllKeys()).filter(key =>
          key.startsWith("gofit_profile_") || key.startsWith("gf_profile"));
        for (const [key, raw] of await AsyncStorage.multiGet(profileKeys)) {
          try {
            const cachedProfile = raw ? JSON.parse(raw) : null;
            if (cachedProfile && Object.prototype.hasOwnProperty.call(cachedProfile, "password")) {
              const { password: _discardedPassword, ...safeProfile } = cachedProfile;
              await AsyncStorage.setItem(key, JSON.stringify(safeProfile));
            }
          } catch (_invalidCache) {}
        }
        const stored = await AsyncStorage.getItem("gofit_clients");
        if (stored) {
          const parsed = JSON.parse(stored);
          const all = [];
          parsed.forEach(c => { if (!all.find(x => x.id === c.id)) all.push(c); });
          setClients(all);
        }

        const { data: { session: cloudSession } } = await supabase.auth.getSession();

        if (cloudSession?.user) {
          const userId    = cloudSession.user.id;
          const userEmail = cloudSession.user.email;
          const isCoach   = ["coach", "admin"].includes(cloudSession.user.app_metadata?.role);

          if (isCoach) {
            const s = { userId, userType: "coach", name: COACH_CREDENTIALS.name, email: COACH_CREDENTIALS.email, loginTime: new Date().toISOString() };
            await AsyncStorage.setItem("gofit_session", JSON.stringify(s));
            setSession(s);
            setAuthLoading(false);
            return;
          }

          const { data: profile } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
          const name = profile?.name || userEmail.split("@")[0];
          if (profile?.onboarded) {
            await AsyncStorage.setItem(`gf_onboarded_${userId}`, "true");
            await AsyncStorage.setItem("onboardingComplete", "true");
          }
          const s = { userId, userType: "client", name, email: userEmail, loginTime: new Date().toISOString() };
          await AsyncStorage.setItem("gofit_session", JSON.stringify(s));
          setSession(s);
          setAuthLoading(false);
          return;
        }

        await AsyncStorage.removeItem("gofit_session");
      } catch (_e) {}
      setAuthLoading(false);
    }

    let isMounted = true;

    async function handleRecoveryLink(url) {
      if (!url || !/^wegofit:\/\/reset-password\/?(?:[?#]|$)/i.test(String(url))) return false;
      try {
        const params = recoveryParams(url);
        if (params.code) {
          const { error } = await supabase.auth.exchangeCodeForSession(params.code);
          if (error) throw error;
        } else if (params.access_token && params.refresh_token) {
          const { error } = await supabase.auth.setSession({
            access_token: params.access_token,
            refresh_token: params.refresh_token,
          });
          if (error) throw error;
        } else {
          return false;
        }
        if (isMounted) setPasswordRecovery(true);
        return true;
      } catch (error) {
        console.log("[password-recovery] invalid link:", error?.message || "unknown_error");
        return false;
      }
    }

    async function initialiseAuth() {
      // Process a cold-start password recovery link before reading the stored session.
      const initialUrl = await Linking.getInitialURL().catch(() => null);
      try { await handleRecoveryLink(initialUrl); await restoreSession(); }
      finally { if (isMounted) setAuthLoading(false); }
    }

    initialiseAuth();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, _session) => {
      if (event === "PASSWORD_RECOVERY") setPasswordRecovery(true);
      if (event === "SIGNED_OUT") setSession(null);
      if (["SIGNED_IN", "TOKEN_REFRESHED", "USER_UPDATED"].includes(event)) {
        // Supabase callbacks must return before issuing further auth queries.
        setTimeout(() => { if (isMounted) restoreSession(); }, 0);
      }
    });
    const linkingSubscription = Linking.addEventListener("url", ({ url }) => { handleRecoveryLink(url); });

    return () => { isMounted = false; subscription.unsubscribe(); linkingSubscription.remove(); };
  }, []);

  async function login(email, password) {
    const trimEmail = email.trim().toLowerCase();

    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email: trimEmail, password });
      if (error) throw error;

      const userId    = data.user?.id;
      const userEmail = data.user?.email;


      const { data: profile } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
      const name = profile?.name || userEmail.split("@")[0];

      if (profile?.onboarded) {
        await AsyncStorage.setItem(`gf_onboarded_${userId}`, "true");
        await AsyncStorage.setItem("onboardingComplete", "true");
      }

      const type = ["coach", "admin"].includes(data.user?.app_metadata?.role) ? "coach" : "client";
      const s = { userId, userType: type, name, email: userEmail, loginTime: new Date().toISOString() };
      await AsyncStorage.setItem("gofit_session", JSON.stringify(s));
      await AsyncStorage.setItem("userLoggedIn", "true");
      await AsyncStorage.setItem("userId", userId);
      if (profile) await AsyncStorage.multiSet([[`gofit_profile_${userId}`, JSON.stringify(profile)], [`gf_profile_${userId}`, JSON.stringify(profile)]]);
      setSession(s);
      return { ok: true, type, userId };
    } catch (supabaseError) {
      console.log("[login] failed:", supabaseError?.code || "request_failed");
      return { ok: false, error: getAuthErrorMessage(supabaseError) };
    }
  }

  async function signUp(data) {
    const trimEmail = data.email.trim().toLowerCase();

    try {
      if (!data.password || data.password.length < 8) throw new Error("Use a password with at least 8 characters.");
      const { data: authData, error } = await supabase.auth.signUp({ email: trimEmail, password: data.password, options: { emailRedirectTo: "wegofit://sign-in", data: { name: data.name || "" } } });
      console.log("[signUp] RAW authData.user:", authData?.user?.id ?? "null");
      console.log("[signUp] RAW authData.session:", authData?.session ? "PRESENT" : "NULL");
      if (error) {
        console.log("[signUp] STEP 1 FAILED — auth.signUp error:", error.message);
        throw error;
      }

      const userId    = authData.user?.id;
      const userEmail = trimEmail;
      if (!userId) throw new Error("Signup failed — no user id returned");

      if (!authData.session) {
        return { ok: false, error: "Account created. Please confirm your email, then sign in." };
      }
      const accessToken = authData.session.access_token;
      console.log("[signUp] STEP 1 OK — userId:", userId);

      const profilePayload = {
        id:           userId,
        email:        userEmail,
        name:         data.name || "",
        subscription: "free",
        onboarded:    false,
        member_since: new Date().toISOString(),
        created_at:   new Date().toISOString(),
      };

      let profileSaved = false;

      if (accessToken) {
        try {
          const res = await fetch(SUPABASE_URL + "/rest/v1/profiles", {
            method: "POST",
            headers: {
              "Content-Type":  "application/json",
              "apikey":        SUPABASE_ANON_KEY,
              "Authorization": "Bearer " + accessToken,
              "Prefer":        "resolution=merge-duplicates",
            },
            body: JSON.stringify(profilePayload),
          });
          const text = await res.text();
          console.log("[signUp] profile setup status:", res.status);
          if (res.ok || res.status === 201 || res.status === 200) profileSaved = true;
        } catch (e) {
          console.log("[signUp] STEP 2 EXCEPTION:", e.message);
        }
      }

      if (!profileSaved) {
        const { data: existing, error: lookupError } = await supabase.from("profiles").select("id").eq("id", userId).maybeSingle();
        if (lookupError || !existing) {
          await supabase.auth.signOut();
          throw new Error("Account created, but profile setup failed. Please sign in again or contact support.");
        }
      }

      const { password: _signupPassword, ...safeProfileData } = data;
      await AsyncStorage.setItem("gofit_profile_" + userId, JSON.stringify({
        id:    userId,
        email: userEmail,
        ...safeProfileData,
        subscription: "free",
      }));

      const newClient = {
        id: userId, type: "client", name: data.name, email: trimEmail,
        plan: "free",
        goal: "Improve Fitness", calories: 0, target: 2000, sleep: 0, streak: 0,
        weight: 0, goalWeight: 0, age: 0, gender: "other", height: 0,
        memberSince: new Date().toISOString().split("T")[0], lastActive: "just now", activity_level: "sedentary",
      };
      const updated = [...clients, newClient];
      setClients(updated);
      const registered = updated.filter(c => !c.id.startsWith("mock_"));
      await AsyncStorage.setItem("gofit_clients", JSON.stringify(registered));

      const s = { userId, userType: "client", name: data.name, email: trimEmail, loginTime: new Date().toISOString() };
      await AsyncStorage.setItem("gofit_session", JSON.stringify(s));
      setSession(s);
      return { ok: true, type: "client", clientId: userId };
    } catch (supabaseError) {
      console.log("[signUp] CAUGHT ERROR:", supabaseError?.message);
      return { ok: false, error: getAuthErrorMessage(supabaseError) };
    }
  }

  async function logout() {
    try { if (session?.userId) await reminderManager.disable(session.userId); }
    catch (_e) { Alert.alert("Reminder cleanup incomplete", "Sign-out will continue. Turn off WeGoFit notifications in phone settings if reminders continue. The app will retry cleanup before enabling another account's reminders."); }
    try { await supabase.auth.signOut(); } catch (_e) {}
    try {
      await AsyncStorage.multiRemove(["gofit_session", "userLoggedIn", "userId", "onboardingComplete", "gofit_pending_onboarding"]);
    } catch (_e) {}
    setSession(null);
  }

  async function updateClientPassword(email, newPassword) {
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e?.message || "Failed to update password." };
    }
  }

  async function completePasswordRecovery(newPassword) {
    if (!newPassword || newPassword.length < 8) {
      return { ok: false, error: "Use a password with at least 8 characters." };
    }
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error?.message || "Could not update your password. Request a new reset link and try again." };
    }
  }

  async function leavePasswordRecovery() {
    // A password-reset link grants a temporary authenticated session. Do not leave
    // it active if the user cancels or has completed their password change.
    await logout();
    setPasswordRecovery(false);
  }

  async function saveCoachNote(clientId, note) {
    await AsyncStorage.setItem(`gofit_coachnotes_${clientId}`, note);
  }
  const loadCoachNote = useCallback(async (clientId) => {
    const n = await AsyncStorage.getItem(`gofit_coachnotes_${clientId}`);
    return n || "";
  }, []);

  return (
    <AuthCtx.Provider value={{ session, authLoading, clients, passwordRecovery, login, signUp, logout, updateClientPassword, completePasswordRecovery, leavePasswordRecovery, saveCoachNote, loadCoachNote }}>
      {children}
    </AuthCtx.Provider>
  );
}

export { AuthCtx, AuthProvider };
