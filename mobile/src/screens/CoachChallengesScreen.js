import { useAppearance } from "../contexts/AppearanceContext";
import { loadVisibleChallengeParticipants } from "../services/challengeMembership";
import React, { useState, useEffect } from "react"
import { View, Text, ScrollView, TouchableOpacity, Modal, FlatList, Alert, Image, TextInput } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"
import { StatusBar } from "expo-status-bar"
import S from "../lib/styles"
import { ROSE, C, SH, COACH_CREDENTIALS } from "../lib/constants"
import { PRESET_CHALLENGES, CHALLENGE_TYPE_COLORS, MOCK_LEADERBOARD } from "../data/community"
import { Card, Row, Spacer } from "../components/shared"
import { supabase } from "../lib/supabase"

// ─── COACH CHALLENGES SCREEN ──────────────────────────────────────────────────
export function ParticipantsModal({ challenge, onClose }) {
  const appearance = useAppearance();
  const [participants, setParticipants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  useEffect(() => {
    let disposed = false;
    setLoading(true);
    setLoadError(null);
    setParticipants([]);
    loadVisibleChallengeParticipants(challenge.id)
      .then(rows => { if (!disposed) setParticipants(rows); })
      .catch(() => { if (!disposed) setLoadError("Participants could not load. Close and retry when online."); })
      .finally(() => { if (!disposed) setLoading(false); });
    return () => { disposed = true; };
  }, [challenge.id]);

  const count = participants.length;

  return (
    <Modal onRequestClose={onClose} visible animationType="slide" transparent presentationStyle="overFullScreen">
      <View style={{ flex: 1, backgroundColor: appearance.color("rgba(0,0,0,0.6)","backgroundColor"), justifyContent: "flex-end" }}>
        <View style={{ backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderTopLeftRadius: 20, borderTopRightRadius: 20,
          maxHeight: SH * 0.82, paddingBottom: 40 }}>
          {/* drag handle */}
          <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: appearance.color("#EDE7E3","backgroundColor"),
            alignSelf: "center", marginTop: 12, marginBottom: 16 }} />
          {/* header */}
          <View style={{ paddingHorizontal: 20, paddingBottom: 16,
            borderBottomWidth: 1, borderBottomColor: appearance.color("#EDE7E3","borderBottomColor") }}>
            <Text style={{ color: appearance.color("#29272B","color"), fontSize: 18, fontWeight: "800", marginBottom: 4 }}>
              {challenge.emoji} {challenge.title}
            </Text>
            <Text style={{ color: appearance.color("#777278","color"), fontSize: 13 }}>
              {loading || loadError ? "Participants unavailable" : `${count} visible participant${count !== 1 ? "s" : ""}`}
            </Text>
          </View>
          {/* list */}
          {loading ? (
            <View style={{ padding: 40, alignItems: "center" }}>
              <Text style={{ color: appearance.color("#777278","color"), fontSize: 14 }}>Loading participants...</Text>
            </View>
          ) : (
            <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} showsVerticalScrollIndicator={false}>
              {participants.length > 0 ? participants.map((p, i) => (
                <View key={p.id || i} style={{ backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderRadius: 12,
                  padding: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "700", fontSize: 14 }}>{p.name || "Client"}</Text>
                    <Text style={{ color: appearance.color("#777278","color"), fontSize: 12, marginTop: 2 }}>
                      Joined {new Date(p.created_at).toLocaleDateString()}
                    </Text>
                    {p.last_active && (
                      <Text style={{ color: appearance.color("#777278","color"), fontSize: 11, marginTop: 1 }}>
                        Last active: {p.last_active}
                      </Text>
                    )}
                  </View>
                  <View style={{ backgroundColor: appearance.color("rgba(255,107,53,0.15)","backgroundColor"), borderRadius: 20,
                    paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1, borderColor: appearance.color("rgba(255,107,53,0.3)","borderColor") }}>
                    <Text style={{ color: appearance.colors.accentText, fontSize: 11, fontWeight: "700" }}>In Progress</Text>
                  </View>
                </View>
              )) : (
                <View style={{ backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderRadius: 12, padding: 14 }}>
                  <Text style={{ color: appearance.color("#777278","color"), fontSize: 13 }}>
                    {loadError || "No participants are visible to this account."}
                  </Text>
                </View>
              )}
            </ScrollView>
          )}
          <TouchableOpacity onPress={onClose}
            style={{ marginHorizontal: 20, marginTop: 8, backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderRadius: 12,
              paddingVertical: 14, alignItems: "center" }}>
            <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "700", fontSize: 15 }}>Close</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

export function CoachChallenges() {
  const appearance = useAppearance();
  const [showCreate,      setShowCreate]      = useState(false);
  const [title,           setTitle]           = useState("");
  const [desc,            setDesc]            = useState("");
  const [duration,        setDuration]        = useState("7");
  const [prize,           setPrize]           = useState("");
  const [viewChallenge,   setViewChallenge]   = useState(null);

  async function handleCreate() {
    if (!title.trim()) return;
    Alert.alert("Challenge not created", "Challenge management is not connected to a verified coach backend yet. Your draft remains here; no challenge was published.");
  }

  return (
    <SafeAreaView style={appearance.styles.screen}>
      <StatusBar style={appearance.isDark ? "light" : "dark"} backgroundColor="transparent" translucent={true} />
      {viewChallenge && (
        <ParticipantsModal challenge={viewChallenge} onClose={() => setViewChallenge(null)} />
      )}
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 60 }} showsVerticalScrollIndicator={false}>
        <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "800", fontSize: 22, marginBottom: 4 }}>🏆 Challenge Manager</Text>
        <Text style={{ color: appearance.color("#777278","color"), fontSize: 13, marginBottom: 20 }}>Create and manage community challenges</Text>

        {/* Active challenges */}
        <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "700", fontSize: 16, marginBottom: 12 }}>Active Challenges</Text>
        {PRESET_CHALLENGES.map(ch => (
          <View key={ch.id} style={{ backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderRadius: 14, padding: 14, marginBottom: 10,
            borderLeftWidth: 3, borderLeftColor: ROSE,
            borderWidth: 1, borderColor: appearance.color("#EDE7E3","borderColor") }}>
            <Row style={{ justifyContent: "space-between", marginBottom: 6 }}>
              <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "700", fontSize: 14 }}>{ch.emoji} {ch.title}</Text>
              <View style={{ backgroundColor: appearance.color("rgba(34,197,94,0.15)","backgroundColor"), borderRadius: 20,
                paddingHorizontal: 10, paddingVertical: 3 }}>
                <Text style={{ color: appearance.color("#256B28","color"), fontSize: 11, fontWeight: "700" }}>ACTIVE</Text>
              </View>
            </Row>
            <Row style={{ gap: 16 }}>
              <Text style={{ color: appearance.color("#777278","color"), fontSize: 12 }}>👥 {ch.participants} joined</Text>
              <Text style={{ color: appearance.color("#777278","color"), fontSize: 12 }}>⏰ {ch.durationDays}d duration</Text>
            </Row>
            <Row style={{ gap: 8, marginTop: 10 }}>
              <TouchableOpacity onPress={() => Alert.alert("Edit", "Edit functionality coming soon.")}
                style={{ backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 }}>
                <Text style={{ color: appearance.color("#777278","color"), fontSize: 12, fontWeight: "600" }}>Edit</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => Alert.alert("End Early", "End Early functionality coming soon.")}
                style={{ backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 }}>
                <Text style={{ color: appearance.color("#777278","color"), fontSize: 12, fontWeight: "600" }}>End Early</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setViewChallenge(ch)}
                style={{ backgroundColor: ROSE, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 }}>
                <Text style={{ color: appearance.color("#29272B","onAccent"), fontSize: 12, fontWeight: "700" }}>View Participants</Text>
              </TouchableOpacity>
            </Row>
          </View>
        ))}

        {/* Create challenge */}
        <TouchableOpacity onPress={() => setShowCreate(v => !v)}
          style={{ backgroundColor: ROSE, borderRadius: 14, paddingVertical: 14, alignItems: "center", marginTop: 8, marginBottom: 16 }}>
          <Text style={{ color: appearance.color("#29272B","onAccent"), fontWeight: "800", fontSize: 15 }}>+ Create New Challenge</Text>
        </TouchableOpacity>

        {showCreate && (
          <View style={{ backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderRadius: 16, padding: 16,
            borderWidth: 1, borderColor: appearance.color("#EDE7E3","borderColor") }}>
            <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "700", fontSize: 16, marginBottom: 14 }}>New Challenge</Text>
            {[
              { l:"Challenge Title", v:title,    sv:setTitle,    ph:"e.g. 7-Day Step Challenge", kb:"default"  },
              { l:"Description",     v:desc,     sv:setDesc,     ph:"What do participants need to do?", kb:"default" },
              { l:"Duration (days)", v:duration, sv:setDuration, ph:"7",                           kb:"numeric"  },
              { l:"Prize / Reward",  v:prize,    sv:setPrize,    ph:"e.g. Free month subscription", kb:"default" },
            ].map(f => (
              <View key={f.l} style={{ marginBottom: 14 }}>
                <Text style={{ color: appearance.color("#777278","color"), fontSize: 13, fontWeight: "600", marginBottom: 6 }}>{f.l}</Text>
                <TextInput style={appearance.styles.input} placeholder={f.ph} placeholderTextColor={appearance.color("#777278","color")}
                  value={f.v} onChangeText={f.sv} keyboardType={f.kb}
                  multiline={f.l === "Description"} />
              </View>
            ))}
            <TouchableOpacity onPress={handleCreate}
              style={{ backgroundColor: ROSE, borderRadius: 12, paddingVertical: 12, alignItems: "center" }}>
              <Text style={{ color: appearance.color("#29272B","onAccent"), fontWeight: "800", fontSize: 15 }}>Create Challenge 🏆</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Leaderboard view */}
        <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "700", fontSize: 16, marginTop: 20, marginBottom: 12 }}>Client Leaderboard</Text>
        {MOCK_LEADERBOARD.map(u => (
          <View key={u.rank} style={{ backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderRadius: 12, padding: 12, marginBottom: 8,
            flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: appearance.color("#EDE7E3","borderColor") }}>
            <Text style={{ color: appearance.color("#777278","color"), fontWeight: "700", width: 24, fontSize: 14 }}>#{u.rank}</Text>
            <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: u.color,
              alignItems: "center", justifyContent: "center", marginRight: 10 }}>
              <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "800", fontSize: 12 }}>{u.initials}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "700", fontSize: 13 }}>{u.name}</Text>
              <Text style={{ color: appearance.color("#777278","color"), fontSize: 11 }}>🔥 {u.streak}d streak</Text>
            </View>
            <View>
              <Text style={{ color: appearance.colors.accentText, fontWeight: "800", fontSize: 14 }}>{u.points.toLocaleString()}</Text>
              <TouchableOpacity onPress={() => Alert.alert("Message not sent", "Coach message delivery is not connected to a verified backend yet. No message was sent.")}
                style={{ backgroundColor: appearance.color("rgba(255,107,53,0.08)","backgroundColor"), borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, marginTop: 4 }}>
                <Text style={{ color: appearance.colors.accentText, fontSize: 10, fontWeight: "600" }}>Send Motivation</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
