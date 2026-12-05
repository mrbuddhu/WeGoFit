import { useAppearance } from "../contexts/AppearanceContext";
import React, { useState, useContext, useRef } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Image,
  Alert,
  KeyboardAvoidingView,
  Platform,
  TouchableWithoutFeedback,
  Keyboard,
  Modal,
  ActivityIndicator,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Rect, Path, Circle } from "react-native-svg";
import S from "../lib/styles";
import { ROSE, ROSE_DIM, C, SH, LOGO_URI } from "../lib/constants";
import { AuthCtx } from "../contexts/AuthContext";
import { Card, PrimaryBtn, Row, Spacer, KeyboardSafeView } from "../components/shared";
import { supabase } from "../lib/supabase";
import AsyncStorage from "@react-native-async-storage/async-storage";

// ─── PASSWORD STRENGTH HELPER ─────────────────────────────────────────────────
function pwStrength(pw) {
  if (!pw || pw.length < 8) return { level: "Weak",   pct: 0.25, color: "#EF4444" };
  if (pw.length < 8)        return { level: "Fair",   pct: 0.50, color: "#F59E0B" };
  if (/\d/.test(pw))        return { level: "Good",   pct: 0.75, color: "#12666E" };
  return                           { level: "Strong", pct: 1.00, color: "#256B28" };
}
export function pwStrengthFull(pw) {
  if (!pw || pw.length < 8)                         return { level: "Weak",   pct: 0.25, color: "#EF4444" };
  if (pw.length < 8)                                return { level: "Fair",   pct: 0.50, color: "#F59E0B" };
  if (pw.length >= 8 && /\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) return { level: "Strong", pct: 1.00, color: "#256B28" };
  if (pw.length >= 8 && /\d/.test(pw))              return { level: "Good",   pct: 0.75, color: "#12666E" };
  return                                                   { level: "Fair",   pct: 0.50, color: "#F59E0B" };
}

// ─── EYE TOGGLE BUTTON ────────────────────────────────────────────────────────
export function EyeBtn({ show, onToggle }) {
  return (
    <TouchableOpacity onPress={onToggle}
      style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: 50,
        alignItems: "center", justifyContent: "center" }}>
      <Text style={{ fontSize: 18 }}>{show ? "🙈" : "👁️"}</Text>
    </TouchableOpacity>
  );
}

// ─── FORGOT PASSWORD MODAL ────────────────────────────────────────────────────
// 4-step in-app reset: email → security question → new password → success
export function ForgotPasswordModal({ visible, onClose, onResetDone }) {
  const appearance = useAppearance();
  const [step,         setStep]         = useState("email");
  const [fpEmail,      setFpEmail]      = useState("");
  const [fpError,      setFpError]      = useState("");
  const [busy,         setBusy]         = useState(false);
  const [fpFocused,    setFpFocused]    = useState(null);

  function resetAll() {
    setStep("email"); setFpEmail(""); setFpError(""); setBusy(false);
  }

  function close() { onClose(); setTimeout(resetAll, 400); }

  function validateEmailFmt(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim()); }

  async function handleSendResetEmail() {
    setFpError("");
    const trimmed = fpEmail.trim().toLowerCase();
    if (!trimmed) { setFpError("Please enter your email."); return; }
    if (!validateEmailFmt(trimmed)) { setFpError("Invalid email format."); return; }
    setBusy(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(trimmed, {
        redirectTo: "wegofit://reset-password",
      });
      if (error) throw error;
      setBusy(false);
      setStep("success");
    } catch (e) {
      setBusy(false);
      setFpError(e?.message || "Could not send reset email. Please try again or contact support.");
    }
  }

  function StepDots({ current }) {
    const steps = ["email", "success"];
    const idx   = steps.indexOf(current);
    return (
      <View style={{ flexDirection: "row", justifyContent: "center", gap: 6, marginBottom: 20 }}>
        {[0,1].map(i => (
          <View key={i} style={{ width: i === idx ? 20 : 8, height: 8, borderRadius: 4,
            backgroundColor: i <= idx ? ROSE : appearance.color("#E0E0E0","backgroundColor") }} />
        ))}
      </View>
    );
  }

  return (
    <Modal visible={visible} animationType="slide" transparent presentationStyle="overFullScreen">
      <KeyboardAvoidingView style={{ flex: 1, justifyContent: "flex-end" }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <TouchableWithoutFeedback onPress={close} accessible={false}>
          <View style={{ flex: 1, backgroundColor: appearance.color("rgba(0,0,0,0.45)","backgroundColor") }} />
        </TouchableWithoutFeedback>
        <View style={{ backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderTopLeftRadius: 24, borderTopRightRadius: 24,
          paddingHorizontal: 24, paddingBottom: Platform.OS === "ios" ? 44 : 36, paddingTop: 16, maxHeight: "92%" }}>
          {/* Handle bar */}
          <View style={{ width: 40, height: 4, backgroundColor: appearance.color("#EDE7E3","backgroundColor"), borderRadius: 2,
            alignSelf: "center", marginBottom: 16 }} />

          {/* ── STEP 1: EMAIL ── */}
          {step === "email" && (
            <>
              <StepDots current="email" />
              <Text style={{ color: appearance.color("#29272B","color"), fontSize: 20, fontWeight: "800", marginBottom: 6 }}>🔑 Reset Password</Text>
              <Text style={{ color: appearance.color("#777278","color"), fontSize: 14, marginBottom: 8, lineHeight: 20 }}>
                Enter your WeGoFit account email and we'll send you a secure link to reset your password.
              </Text>
              <View style={{ backgroundColor: appearance.color("rgba(16,185,129,0.1)","backgroundColor"), borderRadius: 10, padding: 10, marginBottom: 18,
                borderWidth: 1, borderColor: appearance.color("rgba(16,185,129,0.3)","borderColor") }}>
                <Text style={{ color: appearance.color("#256B28","color"), fontSize: 12, lineHeight: 18 }}>
                  🔒 Secure server-side reset. No passwords stored on your device.
                </Text>
              </View>
              {fpError ? (
                <View style={{ backgroundColor: appearance.color("#FEF2F2","backgroundColor"), borderRadius: 10, padding: 12, marginBottom: 14,
                  borderWidth: 1, borderColor: appearance.color("#FECACA","borderColor") }}>
                  <Text style={{ color: appearance.color("#EF4444","color"), fontSize: 13, lineHeight: 18 }}>{fpError}</Text>
                </View>
              ) : null}
              <Text style={{ color: appearance.color("#777278","color"), fontSize: 13, fontWeight: "600", marginBottom: 6 }}>Email address</Text>
              <TextInput style={[appearance.styles.input, { marginBottom: 20 }, fpFocused === "fpemail" && appearance.styles.inputFocused]}
                placeholder="your@email.com" placeholderTextColor={appearance.color("#777278","color")}
                value={fpEmail} onChangeText={v => { setFpEmail(v); setFpError(""); }}
                keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
                returnKeyType="done" onSubmitEditing={handleSendResetEmail}
                onFocus={() => setFpFocused("fpemail")} onBlur={() => setFpFocused(null)} />
              <TouchableOpacity onPress={handleSendResetEmail} disabled={busy}
                style={{ backgroundColor: ROSE, borderRadius: 14, paddingVertical: 16, alignItems: "center",
                  opacity: busy ? 0.7 : 1, shadowColor: ROSE, shadowRadius: 8, shadowOpacity: 0.25, shadowOffset: { width: 0, height: 3 } }}>
                {busy ? <ActivityIndicator color={appearance.color("#29272B","color")} /> : <Text style={{ color: appearance.color("#29272B","onAccent"), fontWeight: "800", fontSize: 16 }}>Send Reset Email →</Text>}
              </TouchableOpacity>
              <TouchableOpacity onPress={close} style={{ alignItems: "center", marginTop: 16, padding: 8 }}>
                <Text style={{ color: appearance.color("#777278","color"), fontSize: 14 }}>Cancel</Text>
              </TouchableOpacity>
            </>
          )}

          {/* ── STEP 2: SUCCESS / EMAIL SENT ── */}
          {step === "success" && (
            <View style={{ alignItems: "center", paddingVertical: 24 }}>
              <StepDots current="success" />
              <Text style={{ fontSize: 64 }}>📧</Text>
              <Text style={{ color: appearance.color("#29272B","color"), fontSize: 22, fontWeight: "800", marginTop: 20, marginBottom: 10 }}>
                Check Your Email
              </Text>
              <Text style={{ color: appearance.color("#777278","color"), fontSize: 14, textAlign: "center", lineHeight: 22, marginBottom: 8 }}>
                If this address belongs to a WeGoFit account, a secure reset link will be sent to:
              </Text>
              <Text style={{ color: appearance.color("#29272B","color"), fontSize: 15, fontWeight: "700", textAlign: "center", marginBottom: 20 }}>
                {fpEmail}
              </Text>
              <Text style={{ color: appearance.color("#777278","color"), fontSize: 14, textAlign: "center", lineHeight: 22, marginBottom: 32 }}>
                The link may take a few minutes. Check Spam/Junk too. If it never arrives, the WeGoFit support team must enable the email service in Supabase.
              </Text>
              <TouchableOpacity onPress={() => { if (onResetDone) onResetDone(fpEmail); close(); }}
                style={{ backgroundColor: ROSE, borderRadius: 14, paddingVertical: 16, paddingHorizontal: 48,
                  alignItems: "center", shadowColor: ROSE, shadowRadius: 8, shadowOpacity: 0.25, shadowOffset: { width: 0, height: 3 } }}>
                <Text style={{ color: appearance.color("#29272B","onAccent"), fontWeight: "800", fontSize: 16 }}>Back to Login</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// Shown after the user opens a valid wegofit://reset-password link. Keeping this
// as a first-class screen avoids a recovery session being routed to the dashboard.
export function PasswordRecoveryScreen() {
  const appearance = useAppearance();
  const { completePasswordRecovery, leavePasswordRecovery } = useContext(AuthCtx);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  async function handleSave() {
    setError("");
    if (password.length < 8) { setError("Use a password with at least 8 characters."); return; }
    if (password !== confirmPassword) { setError("The passwords do not match."); return; }
    setBusy(true);
    const result = await completePasswordRecovery(password);
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setDone(true);
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: appearance.color("#FFF9F5","backgroundColor") }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 24 }} keyboardShouldPersistTaps="handled">
          <Image source={LOGO_URI} style={{ backgroundColor: appearance.color("#29272B","image"), borderRadius: 12, width: 190, height: 78, resizeMode: "contain", alignSelf: "center", marginBottom: 32 }} />
          {done ? (
            <View style={{ alignItems: "center" }}>
              <Text style={{ fontSize: 56 }}>✅</Text>
              <Text style={{ color: appearance.color("#29272B","color"), fontSize: 24, fontWeight: "800", marginTop: 18 }}>Password updated</Text>
              <Text style={{ color: appearance.color("#777278","color"), textAlign: "center", lineHeight: 21, marginTop: 12, marginBottom: 28 }}>Your password has been changed. Sign in with the new password.</Text>
              <TouchableOpacity onPress={leavePasswordRecovery} style={{ width: "100%", backgroundColor: ROSE, borderRadius: 14, paddingVertical: 16, alignItems: "center" }}>
                <Text style={{ color: appearance.color("#29272B","onAccent"), fontWeight: "800", fontSize: 16 }}>Back to Sign In</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              <Text style={{ color: appearance.color("#29272B","color"), fontSize: 26, fontWeight: "800", marginBottom: 8 }}>Set a new password</Text>
              <Text style={{ color: appearance.color("#777278","color"), fontSize: 14, lineHeight: 21, marginBottom: 24 }}>Choose a new password for your WeGoFit account.</Text>
              {error ? <View style={{ backgroundColor: appearance.color("rgba(239,68,68,0.12)","backgroundColor"), borderRadius: 10, padding: 12, marginBottom: 16 }}><Text style={{ color: appearance.color("#FCA5A5","color") }}>{error}</Text></View> : null}
              <Text style={{ color: appearance.color("#777278","color"), fontSize: 12, fontWeight: "700", marginBottom: 8 }}>NEW PASSWORD</Text>
              <TextInput value={password} onChangeText={setPassword} secureTextEntry={!showPassword} autoCapitalize="none" style={[appearance.styles.input, { marginBottom: 16 }]} placeholder="At least 8 characters" placeholderTextColor={appearance.color("#777278","color")} />
              <Text style={{ color: appearance.color("#777278","color"), fontSize: 12, fontWeight: "700", marginBottom: 8 }}>CONFIRM PASSWORD</Text>
              <TextInput value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry={!showPassword} autoCapitalize="none" style={[appearance.styles.input, { marginBottom: 12 }]} placeholder="Re-enter new password" placeholderTextColor={appearance.color("#777278","color")} />
              <TouchableOpacity onPress={() => setShowPassword(v => !v)} style={{ alignSelf: "flex-end", padding: 6, marginBottom: 20 }}><Text style={{ color: appearance.colors.accentText, fontWeight: "700" }}>{showPassword ? "Hide passwords" : "Show passwords"}</Text></TouchableOpacity>
              <TouchableOpacity onPress={handleSave} disabled={busy} style={{ backgroundColor: ROSE, borderRadius: 14, paddingVertical: 16, alignItems: "center", opacity: busy ? 0.7 : 1 }}>
                {busy ? <ActivityIndicator color={appearance.color("#29272B","color")} /> : <Text style={{ color: appearance.color("#29272B","onAccent"), fontWeight: "800", fontSize: 16 }}>Save New Password</Text>}
              </TouchableOpacity>
              <TouchableOpacity onPress={leavePasswordRecovery} disabled={busy} style={{ alignItems: "center", padding: 16, marginTop: 8 }}><Text style={{ color: appearance.color("#777278","color") }}>Cancel</Text></TouchableOpacity>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// ─── LOGIN SCREEN ─────────────────────────────────────────────────────────────
// ─── AUTH SCREEN SHARED STYLES ───────────────────────────────────────────────
const AUTH = {
  input: {
    backgroundColor: "#EDE7E3",
    borderRadius: 14,
    paddingVertical: 16,
    paddingLeft: 50,
    paddingRight: 16,
    color: "#29272B",
    fontSize: 15,
    borderWidth: 1,
    borderColor: "#EDE7E3",
    minHeight: 56,
  },
  inputFocused: {
    borderColor: ROSE,
    backgroundColor: "rgba(255,107,53,0.08)",
  },
  label: {
    color: "#29272B",
    fontSize: 15,
    fontWeight: "600",
    marginBottom: 8,
  },
  iconBox: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: 50,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1,
  },
};

function AuthIconMail() {
  const appearance = useAppearance();
  return (
    <View style={AUTH.iconBox}>
      <Svg width="18" height="18" viewBox="0 0 24 24" fill="none">
        <Rect x="2" y="4" width="20" height="16" rx="3" stroke={appearance.color("#EDE7E3","color")} strokeWidth="1.8"/>
        <Path d="M2 8l10 7 10-7" stroke={appearance.color("#EDE7E3","color")} strokeWidth="1.8" strokeLinecap="round"/>
      </Svg>
    </View>
  );
}
function AuthIconLock() {
  const appearance = useAppearance();
  return (
    <View style={AUTH.iconBox}>
      <Svg width="18" height="18" viewBox="0 0 24 24" fill="none">
        <Rect x="5" y="11" width="14" height="10" rx="2.5" stroke={appearance.color("#EDE7E3","color")} strokeWidth="1.8"/>
        <Path d="M8 11V7a4 4 0 018 0v4" stroke={appearance.color("#EDE7E3","color")} strokeWidth="1.8" strokeLinecap="round"/>
      </Svg>
    </View>
  );
}
function AuthIconPerson() {
  const appearance = useAppearance();
  return (
    <View style={AUTH.iconBox}>
      <Svg width="18" height="18" viewBox="0 0 24 24" fill="none">
        <Circle cx="12" cy="8" r="4" stroke={appearance.color("#EDE7E3","color")} strokeWidth="1.8"/>
        <Path d="M4 20c0-4 3.6-7 8-7s8 3 8 7" stroke={appearance.color("#EDE7E3","color")} strokeWidth="1.8" strokeLinecap="round"/>
      </Svg>
    </View>
  );
}

// ─── AUTH SCREEN (Sign In only — Create Account redirects to onboarding) ──────
export function AuthScreen({ onCreateAccount }) {
  const appearance = useAppearance();
  const { width: screenWidth } = useWindowDimensions();
  const brandPhotoSize = Math.max(1, screenWidth - 48);
  const { login } = useContext(AuthCtx);

  const [imageLoading, setImageLoading] = useState(true);
  const [siEmail,      setSiEmail]      = useState("");
  const [siPassword,   setSiPassword]   = useState("");
  const [siShowPw,     setSiShowPw]     = useState(false);
  const [siError,      setSiError]      = useState("");
  const [siBusy,       setSiBusy]       = useState(false);
  const [showForgot,   setShowForgot]   = useState(false);
  const [resetNotice,  setResetNotice]  = useState("");
  const [siFocused,    setSiFocused]    = useState(null);
  const siPasswordRef = useRef(null);

  async function handleLogin() {
    Keyboard.dismiss();
    if (!siEmail.trim() || !siPassword) { setSiError("Enter your email and password."); return; }
    setSiBusy(true); setSiError("");
    const result = await login(siEmail, siPassword);
    setSiBusy(false);
    if (!result.ok) setSiError(result.error);
    else {
      try {
        await AsyncStorage.setItem("userLoggedIn", "true");
        await AsyncStorage.setItem("userId", result.userId || "");
      } catch (_e) {}
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: appearance.colors.bg }}>

      <KeyboardAvoidingView
        style={{ flex: 1, zIndex: 10 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 40 : 0}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
          <View style={{ flex: 1, zIndex: 10, backgroundColor: appearance.color("#FFF9F5","backgroundColor") }}>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              scrollEnabled={true}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 20, paddingBottom: 40 }}
            >
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Switch light and dark appearance"
                onPress={() => appearance.toggleDarkMode().catch(error => Alert.alert("Appearance not saved", error.message))}
                style={{ alignSelf: "flex-end", padding: 8, marginBottom: 8 }}>
                <Text style={{ color: appearance.colors.accentText }}>{appearance.isDark ? "☀ Light mode" : "☾ Dark mode"}</Text>
              </TouchableOpacity>
              <Image
                source={require('../../assets/client-brand-photo.png')}
                style={{ width: brandPhotoSize, height: brandPhotoSize, alignSelf: "center", marginBottom: 16 }}
                resizeMode="contain" fadeDuration={0}
                onLoadStart={() => setImageLoading(true)} onLoadEnd={() => setImageLoading(false)}
                onError={() => setImageLoading(false)}
              />
              {(resetNotice || siError) ? (
                <View style={{ marginBottom: 10 }}>
                  {resetNotice ? (
                    <View style={{ backgroundColor: appearance.color("rgba(16,185,129,0.11)","backgroundColor"), borderRadius: 9,
                      padding: 9, borderWidth: 1, borderColor: appearance.color("rgba(16,185,129,0.25)","borderColor"), marginBottom: 6 }}>
                      <Text style={{ color: appearance.color("#6EE7B7","color"), fontSize: 12, lineHeight: 17 }}>{resetNotice}</Text>
                    </View>
                  ) : null}
                  {siError ? (
                    <View style={{ backgroundColor: appearance.color("rgba(239,68,68,0.09)","backgroundColor"), borderRadius: 9,
                      padding: 9, borderWidth: 1, borderColor: appearance.color("rgba(239,68,68,0.25)","borderColor") }}>
                      <Text style={{ color: appearance.color("#FCA5A5","color"), fontSize: 12, lineHeight: 17 }}>{siError}</Text>
                    </View>
                  ) : null}
                </View>
              ) : null}

              <Text style={{ color: appearance.color("#777278","color"), fontSize: 11, fontWeight: "700",
                letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 8, marginTop: 4 }}>Email</Text>
              <View style={{ position: "relative", marginBottom: 12 }}>
                <View style={{ position: "absolute", left: 14, top: 0, bottom: 0,
                  alignItems: "center", justifyContent: "center", zIndex: 1 }}>
                  <Svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                    <Rect x="2" y="4" width="20" height="16" rx="3"
                      stroke={appearance.color("#EDE7E3","color")} strokeWidth="1.6"/>
                    <Path d="M2 8l10 7 10-7"
                      stroke={appearance.color("#EDE7E3","color")} strokeWidth="1.6" strokeLinecap="round"/>
                  </Svg>
                </View>
                <TextInput
                  style={{
                    height: 52, backgroundColor: appearance.color("#EDE7E3","backgroundColor"),
                    borderRadius: 14, borderWidth: siFocused === "email" ? 1.5 : 1,
                    borderColor: siFocused === "email" ? appearance.color("rgba(255,107,53,0.7)","borderColor") : appearance.color("#EDE7E3","borderColor"),
                    paddingLeft: 44, paddingRight: 14, color: appearance.color("#29272B","color"), fontSize: 15,
                  }}
                  placeholder="your@email.com" placeholderTextColor={appearance.color("#777278","color")}
                  value={siEmail} onChangeText={v => { setSiEmail(v); setSiError(""); setResetNotice(""); }}
                  keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
                  returnKeyType="next" onSubmitEditing={() => siPasswordRef.current?.focus()} blurOnSubmit={false}
                  onFocus={() => setSiFocused("email")} onBlur={() => setSiFocused(null)}
                />
              </View>

              <Text style={{ color: appearance.color("#777278","color"), fontSize: 11, fontWeight: "700",
                letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 8, marginTop: 4 }}>Password</Text>
              <View style={{ position: "relative", marginBottom: 0 }}>
                <View style={{ position: "absolute", left: 14, top: 0, bottom: 0,
                  alignItems: "center", justifyContent: "center", zIndex: 1 }}>
                  <Svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                    <Rect x="5" y="11" width="14" height="10" rx="2.5"
                      stroke={appearance.color("#EDE7E3","color")} strokeWidth="1.6"/>
                    <Path d="M8 11V7a4 4 0 018 0v4"
                      stroke={appearance.color("#EDE7E3","color")} strokeWidth="1.6" strokeLinecap="round"/>
                  </Svg>
                </View>
                <TextInput
                  ref={siPasswordRef}
                  style={{
                    height: 52, backgroundColor: appearance.color("#EDE7E3","backgroundColor"),
                    borderRadius: 14, borderWidth: siFocused === "password" ? 1.5 : 1,
                    borderColor: siFocused === "password" ? appearance.color("rgba(255,107,53,0.7)","borderColor") : appearance.color("#EDE7E3","borderColor"),
                    paddingLeft: 44, paddingRight: 50, color: appearance.color("#29272B","color"), fontSize: 15,
                  }}
                  placeholder="Password" placeholderTextColor={appearance.color("#777278","color")}
                  value={siPassword} onChangeText={v => { setSiPassword(v); setSiError(""); }}
                  secureTextEntry={!siShowPw} autoCapitalize="none" autoCorrect={false}
                  returnKeyType="done" onSubmitEditing={handleLogin}
                  onFocus={() => setSiFocused("password")} onBlur={() => setSiFocused(null)}
                />
                <TouchableOpacity onPress={() => setSiShowPw(v => !v)}
                  style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: 48,
                    alignItems: "center", justifyContent: "center", opacity: 0.8 }}>
                  <Svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                    {siShowPw
                      ? <><Path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" stroke={ROSE} strokeWidth="1.6"/><Circle cx="12" cy="12" r="3" stroke={ROSE} strokeWidth="1.6"/></>
                      : <><Path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" stroke={ROSE} strokeWidth="1.6"/><Circle cx="12" cy="12" r="3" stroke={ROSE} strokeWidth="1.6"/><Path d="M3 3l18 18" stroke={ROSE} strokeWidth="1.6" strokeLinecap="round"/></>
                    }
                  </Svg>
                </TouchableOpacity>
              </View>

              <TouchableOpacity onPress={() => setShowForgot(true)}
                style={{ alignSelf: "flex-end", paddingTop: 8, paddingBottom: 20 }}>
                <Text style={{ color: appearance.color("#777278","color"), fontSize: 13, fontWeight: "600" }}>Forgot Password?</Text>
              </TouchableOpacity>

              <TouchableOpacity onPress={handleLogin} disabled={siBusy}
                style={{ height: 54, backgroundColor: ROSE, borderRadius: 14,
                  alignItems: "center", justifyContent: "center",
                  opacity: siBusy ? 0.75 : 1, marginTop: 8, marginBottom: 20,
                  shadowColor: ROSE, shadowRadius: 16, shadowOpacity: 0.45,
                  shadowOffset: { width: 0, height: 6 }, elevation: 8 }}>
                {siBusy
                  ? <ActivityIndicator color={appearance.color("#29272B","color")} />
                  : <Text style={{ color: appearance.color("#29272B","onAccent"), fontWeight: "700", fontSize: 16, letterSpacing: 0.5 }}>Sign In</Text>
                }
              </TouchableOpacity>

              <TouchableOpacity onPress={onCreateAccount} style={{ alignItems: "center", marginTop: 20 }}>
                <Text style={{ fontSize: 14, fontWeight: "600", textAlign: "center" }}>
                  <Text style={{ color: appearance.color("#777278","color") }}>New here?  </Text>
                  <Text style={{ color: appearance.colors.accentText, fontWeight: "600" }}>Create Account ›</Text>
                </Text>
              </TouchableOpacity>

            </ScrollView>
          </View>
        </TouchableWithoutFeedback>

      </KeyboardAvoidingView>

      {/* Loading placeholder */}
      {imageLoading && (
        <View style={{
          position: "absolute", top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: appearance.color("#FFF9F5","backgroundColor"), justifyContent: "center", alignItems: "center", zIndex: 20,
        }}>
          <Image source={LOGO_URI} style={{ backgroundColor: appearance.color("#29272B","image"), borderRadius: 12, width: 180, height: 80, resizeMode: "contain", opacity: 0.9 }} />
          <ActivityIndicator color={appearance.color("#A83208","color")} size="small" style={{ marginTop: 20 }} />
        </View>
      )}

      <ForgotPasswordModal
        visible={showForgot}
        onClose={() => setShowForgot(false)}
        onResetDone={(resetEmail) => {
          setSiEmail(resetEmail || "");
          setSiPassword("");
          setResetNotice("Reset requested. Open the link in your email to change your password.");
        }}
      />

    </SafeAreaView>
  );
}
