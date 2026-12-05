// Coach data screens: summary, members, member detail, chat and payments.
import React, { useCallback, useContext, useEffect, useRef, useState } from "react";
import { View, Text, ScrollView, TouchableOpacity, TextInput, FlatList, Alert, ActivityIndicator, KeyboardAvoidingView, Platform, RefreshControl } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "@react-navigation/native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { useAppearance } from "../contexts/AppearanceContext";
import { AuthCtx } from "../contexts/AuthContext";
import { ROSE, ROSE_DIM } from "../lib/constants";
import { CoachAvatar, KpiCard } from "../components/coach";
import { LineChart } from "../components/LineChart";
import { fetchMembers, fetchMemberDetail, fetchPayments, fetchSummary, fetchThread, sendCoachMessage } from "../services/coachData";
import { awardCoachBadge } from "../services/coachAwards";
import { MEMBER_FILTERS, searchMembers, daysSince, formatRevenue } from "../utils/coachFilters";
import { useBackHandler } from "../utils/useBackHandler";

const STATUS_LABEL = { paid: "PAID", trial: "TRIAL", expired: "EXPIRED", comped: "COMPED", none: "FREE" };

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
    onAccent: appearance.color("#29272B", "onAccent"),
  };
}

// Loads on every focus and on pull-to-refresh, and keeps the real error visible.
function useRemote(load) {
  const [state, setState] = useState({ data: null, error: "", busy: true });
  const reload = useCallback(async () => {
    setState(previous => ({ ...previous, busy: true, error: "" }));
    try { const data = await load(); setState({ data, error: "", busy: false }); }
    catch (error) { setState(previous => ({ ...previous, error: error.message, busy: false })); }
  }, [load]);
  useFocusEffect(useCallback(() => { reload(); }, [reload]));
  return { ...state, reload };
}

function Screen({ title, onBack, remote, children }) {
  const p = usePalette();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.bg }}>
      <View style={{ flexDirection: "row", alignItems: "center", padding: 16, backgroundColor: p.card, borderBottomWidth: 1, borderBottomColor: p.border }}>
        {onBack && (
          <TouchableOpacity onPress={onBack} accessibilityLabel="Back" hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} style={{ marginRight: 12 }}>
            <Text style={{ color: p.accent, fontSize: 16, fontWeight: "700" }}>← Back</Text>
          </TouchableOpacity>
        )}
        <Text style={{ color: p.text, fontWeight: "800", fontSize: 20, flex: 1 }}>{title}</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        refreshControl={remote ? <RefreshControl refreshing={remote.busy} onRefresh={remote.reload} /> : undefined}>
        {!!remote?.error && (
          <TouchableOpacity onPress={remote.reload} style={{ backgroundColor: p.card, borderRadius: 12, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: ROSE_DIM }}>
            <Text style={{ color: p.text, fontSize: 13 }}>{remote.error}</Text>
            <Text style={{ color: p.accent, fontWeight: "700", marginTop: 4 }}>Tap to retry</Text>
          </TouchableOpacity>
        )}
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

function Panel({ title, children }) {
  const p = usePalette();
  return (
    <View style={{ backgroundColor: p.card, borderRadius: 16, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: p.border }}>
      {!!title && <Text style={{ color: p.text, fontWeight: "700", fontSize: 15, marginBottom: 10 }}>{title}</Text>}
      {children}
    </View>
  );
}

function Chip({ label, selected, onPress }) {
  const p = usePalette();
  return (
    <TouchableOpacity onPress={onPress} style={{ paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20, marginRight: 8,
      backgroundColor: selected ? ROSE : p.soft, borderWidth: 1, borderColor: selected ? ROSE : p.border }}>
      <Text style={{ color: selected ? p.onAccent : p.muted, fontWeight: "600", fontSize: 13, textTransform: "capitalize" }}>{label}</Text>
    </TouchableOpacity>
  );
}

function StatusBadge({ status }) {
  const p = usePalette();
  return (
    <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20, backgroundColor: p.soft }}>
      <Text style={{ color: status === "paid" ? p.appearance.color("#256B28", "color") : p.accent, fontSize: 10, fontWeight: "800" }}>
        {STATUS_LABEL[status] || "FREE"}
      </Text>
    </View>
  );
}

const activeLabel = date => {
  const days = daysSince(date);
  if (days === null) return "never";
  return days === 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
};

// ── Overview ──────────────────────────────────────────────────────────────────
export function CoachOverview() {
  const p = usePalette();
  const remote = useRemote(fetchSummary);
  const s = remote.data;
  return (
    <Screen title="Overview 👑" remote={remote}>
      {!s ? (remote.busy && <ActivityIndicator color={ROSE} />) : (
        <>
          <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 10 }}>
            <KpiCard value={s.total} label="Total members" />
            <KpiCard value={s.active_week} label="Active this week" />
            <KpiCard value={s.inactive} label="Inactive 7+ days" />
            <KpiCard value={s.paying} label="Paying" />
          </View>
          <View style={{ height: 12 }} />
          <Panel title="Revenue this month">
            <Text style={{ color: p.accent, fontSize: 24, fontWeight: "800" }}>{formatRevenue(s.revenue_month)}</Text>
          </Panel>
        </>
      )}
    </Screen>
  );
}

// ── Chat ──────────────────────────────────────────────────────────────────────
const QUICK = [
  "Great progress this week! Keep it up 💪",
  "Don't forget to log your meals today! 🥗",
  "How are you feeling after yesterday's workout?",
  "Reminder: hit your water goal today! 💧",
];

export function CoachChat({ member, onBack }) {
  const p = usePalette();
  const listRef = useRef(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  useBackHandler(onBack);

  const load = useCallback(async () => {
    try { setMessages(await fetchThread(member.id)); setError(""); }
    catch (e) { setError(e.message); }
  }, [member.id]);
  useEffect(() => {
    load();
    const interval = setInterval(load, 15000);
    return () => clearInterval(interval);
  }, [load]);

  async function send() {
    const text = input.trim();
    if (!text || sending) return;
    setSending(true);
    try { await sendCoachMessage(member.id, text); setInput(""); await load(); }
    catch (e) { Alert.alert("Message not sent", e.message); }
    setSending(false);
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.bg }}>
      <View style={{ flexDirection: "row", alignItems: "center", padding: 16, backgroundColor: p.card, borderBottomWidth: 1, borderBottomColor: p.border }}>
        <TouchableOpacity onPress={onBack} accessibilityLabel="Back" style={{ marginRight: 12 }}>
          <Text style={{ color: p.accent, fontSize: 16, fontWeight: "700" }}>← Back</Text>
        </TouchableOpacity>
        <CoachAvatar name={member.name || member.email} size={34} />
        <Text style={{ color: p.text, fontWeight: "700", fontSize: 15, marginLeft: 8 }}>{member.name || member.email}</Text>
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        {!!error && <Text style={{ color: p.accent, padding: 12 }}>{error}</Text>}
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={m => m.id}
          contentContainerStyle={{ padding: 14, gap: 8 }}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
          ListEmptyComponent={<Text style={{ color: p.muted, textAlign: "center", marginTop: 30 }}>No messages yet.</Text>}
          renderItem={({ item }) => {
            const mine = item.sender === "coach";
            return (
              <View style={{ alignItems: mine ? "flex-end" : "flex-start" }}>
                <View style={{ backgroundColor: mine ? ROSE : p.soft, borderRadius: 16, padding: 12, maxWidth: "80%" }}>
                  <Text style={{ color: mine ? p.onAccent : p.text, fontSize: 14 }}>{item.text}</Text>
                  <Text style={{ color: mine ? p.onAccent : p.muted, fontSize: 10, marginTop: 4 }}>
                    {item.is_ai ? "AI reply · " : ""}{new Date(item.created_at).toLocaleString()}
                  </Text>
                </View>
              </View>
            );
          }}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, paddingHorizontal: 10, paddingVertical: 6 }}>
          {QUICK.map(text => (
            <TouchableOpacity key={text} onPress={() => setInput(text)} style={{ backgroundColor: p.soft, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7, marginRight: 8 }}>
              <Text style={{ color: p.muted, fontSize: 12 }}>{text}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
        <View style={{ flexDirection: "row", padding: 10, gap: 8 }}>
          <TextInput value={input} onChangeText={setInput} placeholder="Message..." placeholderTextColor={p.muted} multiline maxLength={2000}
            style={{ flex: 1, backgroundColor: p.card, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, color: p.text, borderWidth: 1, borderColor: p.border }} />
          <TouchableOpacity onPress={send} disabled={sending || !input.trim()}
            style={{ backgroundColor: ROSE, borderRadius: 14, paddingHorizontal: 18, justifyContent: "center", opacity: sending || !input.trim() ? 0.6 : 1 }}>
            <Text style={{ color: p.onAccent, fontWeight: "700" }}>Send</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// ── Member detail ─────────────────────────────────────────────────────────────
export function MemberDetail({ member, onBack }) {
  const p = usePalette();
  const { saveCoachNote, loadCoachNote } = useContext(AuthCtx);
  const [days, setDays] = useState(7);
  const [chat, setChat] = useState(false);
  const [note, setNote] = useState("");
  const [noteSaved, setNoteSaved] = useState(false);
  const [awarding, setAwarding] = useState(false);
  const load = useCallback(() => fetchMemberDetail(member.id, days), [member.id, days]);
  const remote = useRemote(load);
  useBackHandler(onBack, !chat);
  useEffect(() => { loadCoachNote(member.id).then(setNote).catch(() => {}); }, [member.id, loadCoachNote]);

  if (chat) return <CoachChat member={member} onBack={() => setChat(false)} />;

  const detail = remote.data || { weights: [], workouts: [], intake: [] };
  const burned = detail.workouts.reduce((sum, w) => sum + (w.calories || 0), 0);
  const eaten = detail.intake.reduce((sum, d) => sum + (d.calories || 0), 0);

  async function award() {
    setAwarding(true);
    try {
      const result = await awardCoachBadge(member.id);
      Alert.alert("Coach's Choice", result.status === "awarded" ? "Badge awarded." : "This member already has the badge.");
    } catch (e) { Alert.alert("Badge not awarded", e.message); }
    setAwarding(false);
  }

  const line = (label, value, key = label) => (
    <View key={key} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 }}>
      <Text style={{ color: p.muted, fontSize: 13 }}>{label}</Text>
      <Text style={{ color: p.text, fontSize: 13, fontWeight: "600" }}>{value}</Text>
    </View>
  );

  return (
    <Screen title="Member" onBack={onBack} remote={remote}>
      <Panel>
        <View style={{ alignItems: "center" }}>
          <CoachAvatar name={member.name || member.email} size={64} />
          <Text style={{ color: p.text, fontSize: 20, fontWeight: "800", marginTop: 10 }}>{member.name || "Member"}</Text>
          <Text style={{ color: p.muted, fontSize: 13, marginBottom: 8 }}>{member.email}</Text>
          <StatusBadge status={member.subscription_status} />
          <TouchableOpacity onPress={() => setChat(true)} style={{ backgroundColor: ROSE, borderRadius: 10, paddingHorizontal: 20, paddingVertical: 10, marginTop: 14 }}>
            <Text style={{ color: p.onAccent, fontWeight: "700" }}>💬 Open chat</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={award} disabled={awarding} style={{ padding: 10 }}>
            <Text style={{ color: p.accent, fontWeight: "700", fontSize: 13 }}>🏅 Award Coach's Choice badge</Text>
          </TouchableOpacity>
        </View>
        {line("Goal", member.goal || "—")}
        {line("Current weight", member.current_weight ? `${member.current_weight} kg` : "—")}
        {line("Target weight", member.goal_weight ? `${member.goal_weight} kg` : "—")}
        {line("Streak", `${member.streak || 0} days`)}
        {line("Last active", activeLabel(member.last_active))}
        {line("Plan", member.plan || "—")}
      </Panel>

      <Panel title="Weight history">
        <LineChart unit=" kg" target={member.goal_weight > 0 ? Number(member.goal_weight) : undefined}
          points={detail.weights.map(w => ({ label: String(w.date).slice(5), value: Number(w.weight_kg) }))} />
      </Panel>

      <View style={{ flexDirection: "row", marginBottom: 12 }}>
        {[7, 30].map(n => <Chip key={n} label={`Last ${n} days`} selected={days === n} onPress={() => setDays(n)} />)}
      </View>
      <Panel title="Calories eaten">
        {line("Total", `${eaten.toLocaleString()} kcal`)}
        <LineChart points={detail.intake.map(d => ({ label: String(d.date).slice(5), value: Number(d.calories) }))} />
      </Panel>
      <Panel title={`Workouts (${detail.workouts.length})`}>
        {line("Calories burned", `${burned.toLocaleString()} kcal`)}
        {detail.workouts.slice(0, 20).map((w, i) => line(`${String(w.date).slice(5)} · ${w.name}`, `${w.duration_min || 0} min · ${w.calories || 0} kcal`, `workout-${i}`))}
        {detail.workouts.length === 0 && <Text style={{ color: p.muted, fontSize: 13 }}>No workouts in this period.</Text>}
      </Panel>

      <Panel title="Private note (saved on this phone)">
        <TextInput value={note} onChangeText={value => { setNote(value); setNoteSaved(false); }} multiline placeholder="Notes about this member..." placeholderTextColor={p.muted}
          style={{ minHeight: 80, color: p.text, backgroundColor: p.soft, borderRadius: 10, padding: 12, textAlignVertical: "top" }} />
        <TouchableOpacity onPress={() => saveCoachNote(member.id, note).then(() => setNoteSaved(true))} style={{ paddingTop: 10 }}>
          <Text style={{ color: p.accent, fontWeight: "700" }}>{noteSaved ? "Saved ✓" : "Save note"}</Text>
        </TouchableOpacity>
      </Panel>
    </Screen>
  );
}

// ── Members ───────────────────────────────────────────────────────────────────
function MemberRow({ member, onPress }) {
  const p = usePalette();
  return (
    <TouchableOpacity onPress={onPress} style={{ flexDirection: "row", backgroundColor: p.card, borderRadius: 16, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: p.border }}>
      <CoachAvatar name={member.name || member.email} size={44} />
      <View style={{ flex: 1, marginLeft: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ color: p.text, fontWeight: "700", fontSize: 15, flexShrink: 1 }}>{member.name || member.email}</Text>
          <StatusBadge status={member.subscription_status} />
        </View>
        <Text style={{ color: p.muted, fontSize: 12, marginTop: 2 }}>
          {member.goal || "No goal set"} · {member.current_weight || "—"} → {member.goal_weight || "—"} kg
        </Text>
        <Text style={{ color: p.muted, fontSize: 12 }}>🔥 {member.streak || 0} days · Active {activeLabel(member.last_active)}</Text>
      </View>
    </TouchableOpacity>
  );
}

export function CoachClients() {
  const p = usePalette();
  const remote = useRemote(fetchMembers);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState(null);

  if (selected) return <MemberDetail member={selected} onBack={() => setSelected(null)} />;
  const members = searchMembers(remote.data || [], search, filter);

  return (
    <Screen title="Members" remote={remote}>
      <TextInput value={search} onChangeText={setSearch} placeholder="Search by name or email..." placeholderTextColor={p.muted}
        style={{ backgroundColor: p.card, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, color: p.text, borderWidth: 1, borderColor: p.border, marginBottom: 10 }} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
        {MEMBER_FILTERS.map(f => <Chip key={f} label={f} selected={filter === f} onPress={() => setFilter(f)} />)}
      </ScrollView>
      {members.map(member => <MemberRow key={member.id} member={member} onPress={() => setSelected(member)} />)}
      {!remote.busy && members.length === 0 && <Text style={{ color: p.muted, textAlign: "center", paddingVertical: 30 }}>No members found.</Text>}
    </Screen>
  );
}

// ── Messages ──────────────────────────────────────────────────────────────────
export function CoachMessages() {
  const p = usePalette();
  const remote = useRemote(fetchMembers);
  const [selected, setSelected] = useState(null);
  const [broadcast, setBroadcast] = useState("");
  const [sending, setSending] = useState(false);

  if (selected) return <CoachChat member={selected} onBack={() => setSelected(null)} />;
  const members = remote.data || [];

  function confirmBroadcast() {
    const text = broadcast.trim();
    if (!text || sending || !members.length) return;
    Alert.alert("Broadcast message", `Send to all ${members.length} members?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Send", onPress: async () => {
        setSending(true);
        let sent = 0, failure = "";
        for (const member of members) {
          try { await sendCoachMessage(member.id, text); sent += 1; }
          catch (e) { failure = e.message; }
        }
        setSending(false);
        if (!failure) setBroadcast("");
        Alert.alert("Broadcast", failure ? `Sent to ${sent} of ${members.length}. ${failure}` : `Sent to ${sent} members.`);
      } },
    ]);
  }

  return (
    <Screen title="Messages" remote={remote}>
      <Panel title="Broadcast to everyone">
        <TextInput value={broadcast} onChangeText={setBroadcast} multiline maxLength={2000} placeholder="Message all members..." placeholderTextColor={p.muted}
          style={{ backgroundColor: p.soft, borderRadius: 10, padding: 12, color: p.text, minHeight: 60, textAlignVertical: "top" }} />
        <TouchableOpacity onPress={confirmBroadcast} disabled={sending} style={{ paddingTop: 10 }}>
          <Text style={{ color: p.accent, fontWeight: "700" }}>{sending ? "Sending..." : "Send to all"}</Text>
        </TouchableOpacity>
      </Panel>
      {members.map(member => <MemberRow key={member.id} member={member} onPress={() => setSelected(member)} />)}
    </Screen>
  );
}

// ── Payments ──────────────────────────────────────────────────────────────────
const escapeHtml = value => String(value ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const paymentDate = row => new Date(row.paid_at || row.created_at).toLocaleDateString();

export function CoachRevenue() {
  const p = usePalette();
  const load = useCallback(async () => {
    const [payments, summary] = await Promise.all([fetchPayments(), fetchSummary()]);
    return { payments, summary };
  }, []);
  const remote = useRemote(load);
  const payments = remote.data?.payments || [];

  async function exportPdf() {
    try {
      const rows = payments.map(r => `<tr><td>${[r.name || r.email, r.plan, r.status, `${r.currency || ""} ${r.amount ?? ""}`, paymentDate(r)].map(escapeHtml).join("</td><td>")}</td></tr>`).join("");
      const { uri } = await Print.printToFileAsync({ html: `<html><body style="font-family:Arial;padding:32px"><h1 style="color:#FF5A1F">WeGoFit Payments</h1><p>Generated ${new Date().toDateString()}</p><p>Revenue this month: ${escapeHtml(formatRevenue(remote.data?.summary?.revenue_month))}</p><table border="1" cellpadding="6" style="border-collapse:collapse;width:100%"><tr><th>Member</th><th>Plan</th><th>Status</th><th>Amount</th><th>Date</th></tr>${rows}</table></body></html>` });
      await Sharing.shareAsync(uri, { UTI: ".pdf", mimeType: "application/pdf" });
    } catch (e) { Alert.alert("Export failed", e.message); }
  }

  return (
    <Screen title="Payments" remote={remote}>
      <Panel title="Revenue this month">
        <Text style={{ color: p.accent, fontSize: 22, fontWeight: "800" }}>{formatRevenue(remote.data?.summary?.revenue_month)}</Text>
      </Panel>
      {payments.map((row, i) => (
        <Panel key={`${row.user_id}-${row.created_at}-${i}`}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ color: p.text, fontWeight: "700", flex: 1 }}>{row.name || row.email || "Member"}</Text>
            <Text style={{ color: p.text, fontWeight: "700" }}>{row.currency} {Number(row.amount || 0).toLocaleString()}</Text>
          </View>
          <Text style={{ color: p.muted, fontSize: 12, marginTop: 4 }}>{row.plan || "—"} · {row.status || "—"} · {paymentDate(row)}</Text>
        </Panel>
      ))}
      {!remote.busy && payments.length === 0 && <Text style={{ color: p.muted, textAlign: "center", marginBottom: 16 }}>No payments yet.</Text>}
      {payments.length > 0 && (
        <TouchableOpacity onPress={exportPdf} style={{ backgroundColor: p.card, borderRadius: 14, padding: 14, alignItems: "center", borderWidth: 1, borderColor: p.border }}>
          <Text style={{ color: p.muted, fontWeight: "700" }}>📥 Export payments report</Text>
        </TouchableOpacity>
      )}
    </Screen>
  );
}
