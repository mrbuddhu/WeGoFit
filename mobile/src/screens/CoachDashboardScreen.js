import { CoachOverview, CoachClients, CoachMessages, CoachRevenue } from "./CoachMemberScreens";
import { CoachAvatar } from "../components/coach";
import { useAppearance } from "../contexts/AppearanceContext";
import { Ctx } from "../contexts/AppContext";
import { exportCoachData } from "../services/dataExport";
import { calcBMI, getBMICategory, calcBMR, calcTDEE, calcDailyTarget, getSafeCalorieTarget, getCalorieStatus, getMinimumCalories } from "../utils/calculations";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import * as FileSystem from "expo-file-system";
import { pwStrengthFull, EyeBtn } from "./SignInScreen";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { CoachChallenges } from "./CoachChallengesScreen";
import React, { useState, useContext, useEffect, useCallback, useRef } from "react";
import { View, Text, ScrollView, TouchableOpacity, TextInput, FlatList, Modal, Alert, Image, Linking, ActivityIndicator, StatusBar, KeyboardAvoidingView, Platform, TouchableWithoutFeedback } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import S from "../lib/styles";
import { ROSE, ROSE_DIM, C, SH, SW, COACH_CREDENTIALS, PLAN_PRICE, planMRR, formatPrice } from "../lib/constants";
import { AuthCtx } from "../contexts/AuthContext";
import { Card, PrimaryBtn, SecondaryBtn, Row, Spacer } from "../components/shared";
import { supabase } from "../lib/supabase";
import AsyncStorage from "@react-native-async-storage/async-storage";

// ─── COACH DASHBOARD ──────────────────────────────────────────────────────────

// ── Coach Squad Feed ──────────────────────────────────────────────────────────
export function CoachSquadFeed() {
  const appearance = useAppearance();
  const { session } = useContext(AuthCtx);
  const [feedPosts,   setFeedPosts]   = useState([]);
  const [feedLoading, setFeedLoading] = useState(false);
  const [feedFilter,  setFeedFilter]  = useState("all");
  const [commentPost, setCommentPost] = useState(null);
  const [comments,    setComments]    = useState({});
  const [commentInput,setCommentInput]= useState("");
  const [activitySummary, setActivitySummary] = useState({ postsToday: 0, milestonesToday: 0 });

  const currentUserId = session?.userId || null;

  function mapDbPost(row) {
    const type = row.post_type || row.type || "thought";
    const TYPE_EMOJIS = { thought:"💬", workout:"🏃", meal:"🍽️", challenge:"🏆", water:"💧" };
    return {
      id:           row.id,
      userId:       row.user_id,
      userName:     row.user_name || "Member",
      userInitials: row.user_initials || "?",
      isCoach:      row.is_coach || false,
      isPinned:     row.is_pinned || false,
      type,
      emoji:        row.emoji || TYPE_EMOJIS[type] || "✨",
      content:      row.content || "",
      stats:        row.workout_data || null,
      likes:        row.likes || 0,
      likedBy:      row.liked_by || [],
      comments:     row.comments || 0,
      postedAt:     row.created_at,
    };
  }

  async function fetchFeed() {
    setFeedLoading(true);
    const { data, error } = await supabase
      .from("squad_feed")
      .select("*")
      .order("created_at", { ascending: false });
    if (!error && data) {
      const posts = data.map(mapDbPost);
      setFeedPosts(posts);
      const today = new Date().toISOString().split("T")[0];
      const todayPosts = posts.filter(p => p.postedAt && p.postedAt.startsWith(today));
      setActivitySummary({
        postsToday: todayPosts.length,
        milestonesToday: todayPosts.filter(p => p.type === "challenge" || p.type === "streak").length,
      });
    }
    setFeedLoading(false);
  }

  useEffect(() => {
    fetchFeed();
    const channel = supabase
      .channel("coach_squad_feed_rt")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "squad_feed" }, () => fetchFeed())
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "squad_feed" }, () => fetchFeed())
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "squad_feed" }, () => fetchFeed())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, []);

  async function toggleLike(post) {
    const uid = currentUserId;
    if (!uid) return;
    const alreadyLiked = (post.likedBy || []).includes(uid);
    const newLikedBy = alreadyLiked ? post.likedBy.filter(id => id !== uid) : [...(post.likedBy || []), uid];
    const newLikes = newLikedBy.length;
    setFeedPosts(prev => prev.map(p => p.id === post.id ? { ...p, likes: newLikes, likedBy: newLikedBy } : p));
    try {
      await supabase.from("squad_feed").update({ likes: newLikes, liked_by: newLikedBy }).eq("id", post.id);
    } catch (_) {}
  }

  async function pinPost(postId, pinned) {
    setFeedPosts(prev => prev.map(p => p.id === postId ? { ...p, isPinned: !pinned } : p));
    try { await supabase.from("squad_feed").update({ is_pinned: !pinned }).eq("id", postId); } catch (_) {}
  }

  async function deletePost(postId) {
    setFeedPosts(prev => prev.filter(p => p.id !== postId));
    try { await supabase.from("squad_feed").update({ content: "[deleted]", emoji: "🗑️" }).eq("id", postId); } catch (_) {}
  }

  async function loadComments(postId) {
    try {
      const { data } = await supabase.from("squad_comments").select("*").eq("post_id", postId).order("created_at");
      if (data) setComments(prev => ({ ...prev, [postId]: data }));
    } catch (_) {}
  }

  async function submitComment(postId) {
    const text = commentInput.trim();
    if (!text) return;
    setCommentInput("");
    const newComment = { id: Date.now().toString(), post_id: postId, user_name: "Coach TinaBarks", user_initials: "CT", is_coach: true, content: text, created_at: new Date().toISOString() };
    setComments(prev => ({ ...prev, [postId]: [...(prev[postId] || []), newComment] }));
    setFeedPosts(prev => prev.map(p => p.id === postId ? { ...p, comments: (p.comments || 0) + 1 } : p));
    try {
      await supabase.from("squad_comments").insert({ post_id: postId, user_id: currentUserId, user_name: "Coach TinaBarks", user_initials: "CT", is_coach: true, content: text });
      await supabase.from("squad_feed").update({ comments: (feedPosts.find(p => p.id === postId)?.comments || 0) + 1 }).eq("id", postId);
    } catch (_) {}
  }

  const FILTERS = [
    { key: "all",        label: "All" },
    { key: "workout",    label: "Workouts" },
    { key: "meal",       label: "Meals" },
    { key: "challenge",  label: "Challenges" },
    { key: "streak",     label: "Milestones" },
  ];

  const filtered = feedFilter === "all" ? feedPosts
    : feedFilter === "streak" ? feedPosts.filter(p => p.type === "challenge" || p.type === "streak")
    : feedPosts.filter(p => p.type === feedFilter);

  function CoachFeedCard({ post }) {
    const isLiked = (post.likedBy || []).includes(currentUserId);
    return (
      <View style={{ backgroundColor: post.isPinned ? appearance.color("rgba(255,107,53,0.08)","backgroundColor") : appearance.color("#FFFFFF","backgroundColor"),
        borderRadius: 16, marginBottom: 12, padding: 16,
        borderWidth: 1, borderColor: post.isPinned ? appearance.color("rgba(255,107,53,0.35)","borderColor") : appearance.color("#EDE7E3","borderColor") }}>
        {post.isPinned && (
          <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 8 }}>
            <Text style={{ color: appearance.colors.accentText, fontSize: 11, fontWeight: "700", marginLeft: 4 }}>📌 PINNED</Text>
          </View>
        )}
        <View style={{ flexDirection: "row", alignItems: "flex-start", marginBottom: 10 }}>
          <View style={{ width: 40, height: 40, borderRadius: 20,
            backgroundColor: post.isCoach ? ROSE : appearance.color("#FFF0E8","backgroundColor"),
            alignItems: "center", justifyContent: "center", marginRight: 10 }}>
            <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "800", fontSize: 14 }}>{post.userInitials}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
              <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "700", fontSize: 14 }}>{post.userName}</Text>
              {post.isCoach && (
                <View style={{ backgroundColor: ROSE, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 }}>
                  <Text style={{ color: appearance.color("#29272B","color"), fontSize: 10, fontWeight: "800" }}>HEAD COACH</Text>
                </View>
              )}
            </View>
            <Text style={{ color: appearance.color("#777278","color"), fontSize: 11, marginTop: 1 }}>
              {post.postedAt ? new Date(post.postedAt).toLocaleString() : ""}
            </Text>
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <TouchableOpacity onPress={() => pinPost(post.id, post.isPinned)}
              style={{ backgroundColor: appearance.color("#EDE7E3","backgroundColor"), borderRadius: 8, padding: 6 }}>
              <Text style={{ fontSize: 14 }}>{post.isPinned ? "📌" : "📍"}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => deletePost(post.id)}
              style={{ backgroundColor: appearance.color("rgba(239,68,68,0.15)","backgroundColor"), borderRadius: 8, padding: 6 }}>
              <Text style={{ fontSize: 14 }}>🗑️</Text>
            </TouchableOpacity>
          </View>
        </View>
        <Text style={{ color: appearance.color("#777278","color"), fontSize: 14, lineHeight: 20, marginBottom: 10 }}>
          {post.emoji} {post.content}
        </Text>
        {post.stats && (
          <View style={{ backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderRadius: 10, padding: 10, marginBottom: 10,
            flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            {post.stats.distance && <Text style={{ color: appearance.colors.accentText, fontSize: 12, fontWeight: "700" }}>📍 {post.stats.distance}</Text>}
            {post.stats.duration && <Text style={{ color: appearance.color("#777278","color"), fontSize: 12 }}>⏱ {post.stats.duration}</Text>}
            {post.stats.calories && <Text style={{ color: appearance.color("#777278","color"), fontSize: 12 }}>🔥 {post.stats.calories} cal</Text>}
          </View>
        )}
        <View style={{ flexDirection: "row", gap: 16, borderTopWidth: 1, borderTopColor: appearance.color("#EDE7E3","borderTopColor"), paddingTop: 10 }}>
          <TouchableOpacity onPress={() => toggleLike(post)} style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <Text style={{ fontSize: 16 }}>{isLiked ? "❤️" : "🤍"}</Text>
            <Text style={{ color: isLiked ? ROSE : appearance.color("#777278","color"), fontSize: 13, fontWeight: "600" }}>{post.likes}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => { setCommentPost(post); loadComments(post.id); }}
            style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <Text style={{ fontSize: 16 }}>💬</Text>
            <Text style={{ color: appearance.color("#777278","color"), fontSize: 13, fontWeight: "600" }}>{post.comments || 0}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: appearance.color("#0D1B2A","backgroundColor") }}>
      <SafeAreaView edges={["top"]} style={{ backgroundColor: appearance.color("#FFFFFF","backgroundColor") }}>
        <View style={{ padding: 16, paddingBottom: 12 }}>
          <Text style={{ color: appearance.color("#29272B","color"), fontSize: 20, fontWeight: "800" }}>Squad Feed</Text>
          <Text style={{ color: appearance.color("#777278","color"), fontSize: 13, marginTop: 2 }}>Full coach visibility — all member activity</Text>
        </View>
      </SafeAreaView>

      {/* Activity summary */}
      <View style={{ flexDirection: "row", gap: 10, paddingHorizontal: 16, paddingVertical: 10,
        backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderBottomWidth: 1, borderBottomColor: appearance.color("#EDE7E3","borderBottomColor") }}>
        <View style={{ flex: 1, backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderRadius: 12, padding: 12, alignItems: "center",
          borderTopWidth: 2, borderTopColor: ROSE }}>
          <Text style={{ color: appearance.colors.accentText, fontSize: 22, fontWeight: "800" }}>{activitySummary.postsToday}</Text>
          <Text style={{ color: appearance.color("#777278","color"), fontSize: 11, marginTop: 2 }}>posts today</Text>
        </View>
        <View style={{ flex: 1, backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderRadius: 12, padding: 12, alignItems: "center",
          borderTopWidth: 2, borderTopColor: appearance.color("#4CAF50","borderTopColor") }}>
          <Text style={{ color: appearance.color("#256B28","color"), fontSize: 22, fontWeight: "800" }}>{activitySummary.milestonesToday}</Text>
          <Text style={{ color: appearance.color("#777278","color"), fontSize: 11, marginTop: 2 }}>milestones reached</Text>
        </View>
        <View style={{ flex: 1, backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderRadius: 12, padding: 12, alignItems: "center",
          borderTopWidth: 2, borderTopColor: appearance.color("#20A9B5","borderTopColor") }}>
          <Text style={{ color: appearance.color("#12666E","color"), fontSize: 22, fontWeight: "800" }}>{feedPosts.length}</Text>
          <Text style={{ color: appearance.color("#777278","color"), fontSize: 11, marginTop: 2 }}>total posts</Text>
        </View>
      </View>

      {/* Filter pills */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false}
        style={{ backgroundColor: appearance.color("#FFFFFF","backgroundColor") }}
        contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 10, gap: 8, flexDirection: "row" }}>
        {FILTERS.map(f => (
          <TouchableOpacity key={f.key} onPress={() => setFeedFilter(f.key)}
            style={{ paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20,
              backgroundColor: feedFilter === f.key ? ROSE : appearance.color("#FFF0E8","backgroundColor"),
              borderWidth: 1, borderColor: feedFilter === f.key ? ROSE : appearance.color("#EDE7E3","borderColor") }}>
            <Text style={{ color: feedFilter === f.key ? appearance.color("#29272B","onAccent") : appearance.color("#777278","color"), fontSize: 13, fontWeight: "600" }}>{f.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Feed */}
      {feedLoading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color={ROSE} size="large" />
          <Text style={{ color: appearance.color("#777278","color"), marginTop: 12, fontSize: 14 }}>Loading squad activity...</Text>
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={item => item.id}
          renderItem={({ item }) => <CoachFeedCard post={item} />}
          contentContainerStyle={{ padding: 16, paddingBottom: 100 }}
          ListEmptyComponent={
            <View style={{ alignItems: "center", paddingTop: 60 }}>
              <Text style={{ fontSize: 40, marginBottom: 12 }}>👥</Text>
              <Text style={{ color: appearance.color("#777278","color"), fontSize: 15 }}>No posts yet in the Squad feed</Text>
            </View>
          }
          showsVerticalScrollIndicator={false}
        />
      )}

      {/* Comments Modal */}
      <Modal visible={!!commentPost} transparent animationType="slide" onRequestClose={() => setCommentPost(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
          <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => setCommentPost(null)} />
          <View style={{ backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderTopLeftRadius: 24, borderTopRightRadius: 24,
            maxHeight: "75%", borderTopWidth: 1, borderColor: appearance.color("#EDE7E3","borderColor") }}>
            <View style={{ alignItems: "center", paddingTop: 12, paddingBottom: 8 }}>
              <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: appearance.color("#EDE7E3","backgroundColor") }} />
            </View>
            <Text style={{ color: appearance.color("#29272B","color"), fontSize: 16, fontWeight: "700", paddingHorizontal: 20, paddingBottom: 12 }}>
              Comments on {commentPost?.userName}'s post
            </Text>
            <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 8 }}>
              {(comments[commentPost?.id] || []).length === 0 ? (
                <Text style={{ color: appearance.color("#777278","color"), fontSize: 14, textAlign: "center", paddingVertical: 20 }}>No comments yet</Text>
              ) : (
                (comments[commentPost?.id] || []).map(c => (
                  <View key={c.id} style={{ flexDirection: "row", marginBottom: 12 }}>
                    <View style={{ width: 32, height: 32, borderRadius: 16,
                      backgroundColor: c.is_coach ? ROSE : appearance.color("#FFF0E8","backgroundColor"),
                      alignItems: "center", justifyContent: "center", marginRight: 10 }}>
                      <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "700", fontSize: 12 }}>{c.user_initials || "?"}</Text>
                    </View>
                    <View style={{ flex: 1, backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderRadius: 12, padding: 10 }}>
                      <Text style={{ color: c.is_coach ? ROSE : appearance.color("#29272B","color"), fontSize: 12, fontWeight: "700", marginBottom: 3 }}>{c.user_name}</Text>
                      <Text style={{ color: appearance.color("#777278","color"), fontSize: 13, lineHeight: 18 }}>{c.content}</Text>
                    </View>
                  </View>
                ))
              )}
            </ScrollView>
            <View style={{ flexDirection: "row", padding: 12, gap: 10, borderTopWidth: 1, borderTopColor: appearance.color("#EDE7E3","borderTopColor") }}>
              <TextInput
                style={{ flex: 1, backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10,
                  color: appearance.color("#29272B","color"), fontSize: 14, borderWidth: 1, borderColor: appearance.color("#EDE7E3","borderColor") }}
                placeholder="Reply as Coach TinaBarks..." placeholderTextColor={appearance.color("#777278","color")}
                value={commentInput} onChangeText={setCommentInput}
                returnKeyType="send" onSubmitEditing={() => submitComment(commentPost?.id)} />
              <TouchableOpacity onPress={() => submitComment(commentPost?.id)}
                style={{ backgroundColor: ROSE, borderRadius: 12, paddingHorizontal: 16, justifyContent: "center" }}>
                <Text style={{ color: appearance.color("#29272B","onAccent"), fontWeight: "700", fontSize: 14 }}>Send</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

// ── Coach Settings ────────────────────────────────────────────────────────────
export function CoachSettings() {
  const appearance = useAppearance();
  const { logout, session } = useContext(AuthCtx);
  const [notifClient,  setNotifClient]  = useState(true);
  const [dailySummary, setDailySummary] = useState(true);
  const [inactiveAlert,setInactiveAlert]= useState(true);
  const [paymentNotif, setPaymentNotif] = useState(true);
  const [showCoachPw,  setShowCoachPw]  = useState(false);
  const [newSignup,    setNewSignup]    = useState(true);
  const exportBusy = useRef(false);

  async function handleExportClients() {
    if (exportBusy.current) return;
    exportBusy.current = true;
    try { await exportCoachData(); }
    catch (error) { Alert.alert("Client export not available", error.message); }
    finally { exportBusy.current = false; }
  }

  function Toggle({ value, onToggle }) {
    return (
      <TouchableOpacity onPress={onToggle}
        style={{ width: 46, height: 26, borderRadius: 13,
          backgroundColor: value ? ROSE : appearance.color("#EDE7E3","backgroundColor"), justifyContent: "center", paddingHorizontal: 2 }}>
        <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: appearance.color("#FFF","backgroundColor"),
          alignSelf: value ? "flex-end" : "flex-start" }} />
      </TouchableOpacity>
    );
  }

  function SettingRow({ label, value, onToggle, onPress }) {
    return (
      <TouchableOpacity onPress={onPress || undefined}
        style={{ flexDirection: "row", alignItems: "center", paddingVertical: 14,
          borderBottomWidth: 1, borderBottomColor: appearance.color("#EDE7E3","borderBottomColor") }}>
        <Text style={{ flex: 1, color: appearance.color("#29272B","color"), fontSize: 15 }}>{label}</Text>
        {onToggle
          ? <Toggle value={value} onToggle={onToggle} />
          : <Text style={{ color: appearance.color("#777278","color"), fontSize: 18 }}>›</Text>
        }
      </TouchableOpacity>
    );
  }

  function Section({ title, children }) {
    return (
      <View style={{ backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderRadius: 16, padding: 16, marginBottom: 16,
        borderWidth: 1, borderColor: appearance.color("#EDE7E3","borderColor") }}>
        <Text style={{ color: appearance.color("#777278","color"), fontSize: 12, fontWeight: "700", textTransform: "uppercase",
          letterSpacing: 1, marginBottom: 4 }}>{title}</Text>
        {children}
      </View>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: appearance.color("#FFF9F5","backgroundColor") }}>
      <StatusBar barStyle={appearance.isDark ? "light-content" : "dark-content"} backgroundColor="transparent" translucent={true} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <Text style={{ color: appearance.color("#29272B","color"), fontSize: 22, fontWeight: "800", marginBottom: 16 }}>Settings</Text>

        {/* Profile */}
        <View style={{ backgroundColor: appearance.color("rgba(255,107,53,0.08)","backgroundColor"), borderRadius: 16, padding: 20, marginBottom: 16,
          borderWidth: 1, borderColor: ROSE_DIM, alignItems: "center" }}>
          <CoachAvatar name="TinaBarks" size={64} />
          <Text style={{ color: appearance.color("#29272B","color"), fontSize: 20, fontWeight: "800", marginTop: 10 }}>TinaBarks</Text>
          <Text style={{ color: appearance.color("#777278","color"), fontSize: 13, marginTop: 2 }}>{session?.email}</Text>
          <View style={{ backgroundColor: appearance.color("rgba(245,158,11,0.15)","backgroundColor"), borderRadius: 20, paddingHorizontal: 12, paddingVertical: 4,
            marginTop: 8, borderWidth: 1, borderColor: appearance.color("#F59E0B40","borderColor") }}>
            <Text style={{ color: appearance.color("#F59E0B","color"), fontSize: 12, fontWeight: "700" }}>👑 Head Coach & Admin</Text>
          </View>
          <TouchableOpacity style={{ marginTop: 12, borderWidth: 1, borderColor: ROSE_DIM,
            borderRadius: 10, paddingHorizontal: 20, paddingVertical: 8 }}>
            <Text style={{ color: appearance.colors.accentText, fontWeight: "700", fontSize: 14 }}>Edit Profile</Text>
          </TouchableOpacity>
        </View>

        <Section title="Appearance">
          <SettingRow label="Dark mode" value={appearance.isDark}
            onToggle={() => appearance.toggleDarkMode().catch(error => Alert.alert("Appearance not saved", error.message))} />
        </Section>
        <Section title="Notifications">
          <SettingRow label="🔔 Client activity"        value={notifClient}   onToggle={() => setNotifClient(v=>!v)}   />
          <SettingRow label="📧 Daily summary email"    value={dailySummary}  onToggle={() => setDailySummary(v=>!v)}  />
          <SettingRow label="⚠️ Inactive client alerts" value={inactiveAlert} onToggle={() => setInactiveAlert(v=>!v)} />
          <SettingRow label="💳 Payment notifications"  value={paymentNotif}  onToggle={() => setPaymentNotif(v=>!v)}  />
          <SettingRow label="🌙 New signup alerts"      value={newSignup}     onToggle={() => setNewSignup(v=>!v)}      />
        </Section>

        <Section title="Business Info">
          {[
            { l: "App Name",         v: "WeGoFit"                       },
            { l: "Coach",            v: "TinaBarks"                     },
            { l: "Email",            v: session?.email },
            { l: "Monthly Price",    v: `${formatPrice("monthly", "USD")} / month`                   },
            { l: "Annual Price",     v: `${formatPrice("annual", "USD")} / year`          },
            { l: "Free Trial",       v: "7 days"                        },
          ].map(r => (
            <Row key={r.l} style={{ justifyContent: "space-between", paddingVertical: 8,
              borderBottomWidth: 1, borderBottomColor: appearance.color("#EDE7E3","borderBottomColor") }}>
              <Text style={{ color: appearance.color("#777278","color"), fontSize: 13 }}>{r.l}</Text>
              <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "600", fontSize: 13 }}>{r.v}</Text>
            </Row>
          ))}
        </Section>

        <Section title="Security">
          <SettingRow label="Change Password" onPress={() => setShowCoachPw(true)} />
          <SettingRow label="Change Email"    onPress={() => Alert.alert("Change Email", "Feature coming soon.")}    />
          <Row style={{ paddingVertical: 8, justifyContent: "space-between" }}>
            <Text style={{ color: appearance.color("#777278","color"), fontSize: 13 }}>Last login</Text>
            <Text style={{ color: appearance.color("#29272B","color"), fontSize: 13 }}>{new Date().toLocaleString()}</Text>
          </Row>
        </Section>

        <Section title="Danger Zone">
          <TouchableOpacity onPress={handleExportClients}
            style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: appearance.color("#EDE7E3","borderBottomColor") }}>
            <Text style={{ color: appearance.color("#777278","color"), fontSize: 15 }}>Export All Client Data</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => Alert.alert("Demo reset unavailable", "An isolated demo-data store is not configured. No real client data has been changed.")}
            style={{ paddingVertical: 12 }}>
            <Text style={{ color: appearance.color("#EF4444","color"), fontSize: 15 }}>Reset All Demo Data</Text>
          </TouchableOpacity>
        </Section>

        <TouchableOpacity onPress={() => Alert.alert("Sign Out", "Sign out of coach dashboard?",
          [{ text: "Cancel" }, { text: "Sign Out", style: "destructive", onPress: logout }])}
          style={{ backgroundColor: appearance.color("rgba(239,68,68,0.1)","backgroundColor"), borderRadius: 14, padding: 16, alignItems: "center",
            borderWidth: 1, borderColor: appearance.color("rgba(239,68,68,0.3)","borderColor"), marginBottom: 16 }}>
          <Text style={{ color: appearance.color("#EF4444","color"), fontWeight: "800", fontSize: 15 }}>Sign Out</Text>
        </TouchableOpacity>

        <Text style={{ color: appearance.color("#777278","color"), fontSize: 12, textAlign: "center", marginBottom: 4 }}>
          WeGoFit Coach Dashboard v1.0.0
        </Text>
        <Text style={{ color: appearance.color("#777278","color"), fontSize: 11, textAlign: "center" }}>© 2026 WeGoFit · TinaBarks</Text>
      </ScrollView>
      <CoachChangePwModal visible={showCoachPw} onClose={() => setShowCoachPw(false)} />
    </SafeAreaView>
  );
}

// ─── COACH CHANGE PASSWORD MODAL ──────────────────────────────────────────────
export function CoachChangePwModal({ visible, onClose }) {
  const appearance = useAppearance();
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

  const str    = pwStrengthFull(newPw);
  const match  = newPw && confPw && newPw === confPw;

  function reset() { setCurPw(""); setNewPw(""); setConfPw(""); setError(""); setDone(false); }

  async function handleUpdate() {
    setError("");
    if (!curPw) { setError("Enter your current password."); return; }
    if (!newPw || newPw.length < 8) { setError("New password must be at least 8 characters."); return; }
    if (!match) { setError("New passwords do not match."); return; }
    setBusy(true);
    try {
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: session?.email,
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
      setError(e?.message || "Failed to update password. Please try again.");
    }
  }

  const coachNewPwRef  = useRef(null);
  const coachConfPwRef = useRef(null);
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
                <Text style={{ color: appearance.color("#777278","color"), fontSize: 14, marginTop: 8, textAlign: "center" }}>Your coach password has been changed.</Text>
              </View>
            ) : (
              <>
                <Text style={{ color: appearance.color("#29272B","color"), fontSize: 20, fontWeight: "800", marginBottom: 20 }}>🔒 Change Coach Password</Text>
                {error ? (
                  <View style={{ backgroundColor: appearance.color("rgba(239,68,68,0.1)","backgroundColor"), borderRadius: 10, padding: 12, marginBottom: 14,
                    borderWidth: 1, borderColor: appearance.color("rgba(239,68,68,0.3)","borderColor") }}>
                    <Text style={{ color: appearance.color("#EF4444","color"), fontSize: 13 }}>{error}</Text>
                  </View>
                ) : null}

                <Text style={{ color: appearance.color("#777278","color"), fontSize: 13, fontWeight: "600", marginBottom: 6 }}>Current Password</Text>
                <View style={{ position: "relative", justifyContent: "center", marginBottom: 14 }}>
                  <TextInput style={[appearance.styles.input, { paddingRight: 50 }, focused === "cur" && appearance.styles.inputFocused]}
                    placeholder="Current password" placeholderTextColor={appearance.color("#777278","color")}
                    value={curPw} onChangeText={v => { setCurPw(v); setError(""); }}
                    secureTextEntry={!showCur} autoCapitalize="none" autoCorrect={false}
                    returnKeyType="next" onSubmitEditing={() => coachNewPwRef.current?.focus()} blurOnSubmit={false}
                    onFocus={() => setFocused("cur")} onBlur={() => setFocused(null)} />
                  <EyeBtn show={showCur} onToggle={() => setShowCur(v => !v)} />
                </View>

                <Text style={{ color: appearance.color("#777278","color"), fontSize: 13, fontWeight: "600", marginBottom: 6 }}>New Password</Text>
                <View style={{ position: "relative", justifyContent: "center", marginBottom: 8 }}>
                  <TextInput ref={coachNewPwRef} style={[appearance.styles.input, { paddingRight: 50 }, focused === "new" && appearance.styles.inputFocused]}
                    placeholder="New password" placeholderTextColor={appearance.color("#777278","color")}
                    value={newPw} onChangeText={setNewPw}
                    secureTextEntry={!showNew} autoCapitalize="none" autoCorrect={false}
                    returnKeyType="next" onSubmitEditing={() => coachConfPwRef.current?.focus()} blurOnSubmit={false}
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
                  <TextInput ref={coachConfPwRef} style={[appearance.styles.input, { paddingRight: 50 }, focused === "conf" && appearance.styles.inputFocused]}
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

// ── Coach Tab Navigator ───────────────────────────────────────────────────────
const CoachTab = createBottomTabNavigator();

export function CoachDashboard() {
  const appearance = useAppearance();
  return (
    <CoachTab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarStyle: { backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderTopColor: appearance.color("#EDE7E3","borderTopColor"), height: 62, paddingBottom: 8 },
        tabBarActiveTintColor:   ROSE,
        tabBarInactiveTintColor: appearance.colors.textSub,
        tabBarLabelStyle: { fontSize: 10, fontWeight: "600" },
      }}
    >
      <CoachTab.Screen name="COverview"    component={CoachOverview}    options={{ tabBarLabel: "Overview",   tabBarIcon: ({ color }) => <Text style={{ fontSize: 20, color }}>📊</Text> }} />
      <CoachTab.Screen name="CClients"     component={CoachClients}     options={{ tabBarLabel: "Members",    tabBarIcon: ({ color }) => <Text style={{ fontSize: 20, color }}>👥</Text> }} />
      <CoachTab.Screen name="CSquadFeed"   component={CoachSquadFeed}   options={{ tabBarLabel: "Squad",      tabBarIcon: ({ color }) => <Text style={{ fontSize: 20, color }}>🏅</Text> }} />
      <CoachTab.Screen name="CChallenges"  component={CoachChallenges}  options={{ tabBarLabel: "Challenges", tabBarIcon: ({ color }) => <Text style={{ fontSize: 20, color }}>🏆</Text> }} />
      <CoachTab.Screen name="CMessages"    component={CoachMessages}    options={{ tabBarLabel: "Messages",   tabBarIcon: ({ color }) => <Text style={{ fontSize: 20, color }}>💬</Text> }} />
      <CoachTab.Screen name="CRevenue"     component={CoachRevenue}     options={{ tabBarLabel: "Payments",    tabBarIcon: ({ color }) => <Text style={{ fontSize: 20, color }}>💰</Text> }} />
      <CoachTab.Screen name="CSettings"    component={CoachSettings}    options={{ tabBarLabel: "Settings",   tabBarIcon: ({ color }) => <Text style={{ fontSize: 20, color }}>⚙️</Text> }} />
    </CoachTab.Navigator>
  );
}
