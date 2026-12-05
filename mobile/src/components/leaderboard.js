import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, TouchableOpacity, ActivityIndicator } from "react-native";
import { useAppearance } from "../contexts/AppearanceContext";
import { ROSE } from "../lib/constants";
import { loadLeaderboard } from "../services/squad";

const AVATAR_COLORS = ["#A83208", "#4338CA", "#256B28", "#12666E", "#855400", "#6D28D9"];

export function useLeaderboard(period) {
  const [state, setState] = useState({ period, board: null, loading: true, error: null });
  const latest = useRef(0);
  const reload = useCallback(async () => {
    const request = ++latest.current;
    setState(s => ({ period, board: s.period === period ? s.board : null, loading: true, error: null }));
    try {
      const board = await loadLeaderboard(period);
      if (request === latest.current) setState({ period, board, loading: false, error: null });
    } catch (_) {
      if (request === latest.current) setState(s => ({ ...s, loading: false, error: "The leaderboard could not load. Check your connection." }));
    }
  }, [period]);
  useEffect(() => { reload(); return () => { latest.current++; }; }, [reload]);
  return { ...state, reload };
}

export function LeaderboardRow({ member, isMe }) {
  const appearance = useAppearance();
  const initials = member.name.split(" ").map(part => part[0]).join("").slice(0, 2).toUpperCase();
  const color = AVATAR_COLORS[[...member.user_id].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % AVATAR_COLORS.length];
  const medal = { 1: "🥇", 2: "🥈", 3: "🥉" }[member.rank];
  return (
    <View style={{ backgroundColor: appearance.color(isMe ? "#FFF0E8" : "#FFFFFF", "backgroundColor"), borderRadius: 14, padding: 12, marginBottom: 8,
      borderWidth: isMe ? 1.5 : 1, borderColor: isMe ? ROSE : appearance.color("#EDE7E3", "borderColor"), flexDirection: "row", alignItems: "center" }}>
      <Text style={{ color: appearance.color("#777278", "color"), fontWeight: "700", fontSize: medal ? 20 : 14, width: 34 }}>{medal || `#${member.rank}`}</Text>
      <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: color, alignItems: "center", justifyContent: "center", marginRight: 12 }}>
        <Text style={{ color: appearance.color("#FFFFFF", "onAccent"), fontWeight: "800", fontSize: 12 }}>{initials}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: appearance.color("#29272B", "color"), fontWeight: "700", fontSize: 14 }}>{member.name}{isMe ? " (you)" : ""}</Text>
        <Text style={{ color: appearance.color("#777278", "color"), fontSize: 12 }}>🔥 {member.streak}d streak</Text>
      </View>
      <Text style={{ color: appearance.colors.accentText, fontWeight: "800", fontSize: 14 }}>{Number(member.points).toLocaleString()} pts</Text>
    </View>
  );
}

// Loading, error and empty states shared by the member and coach views.
export function LeaderboardList({ state, myId }) {
  const appearance = useAppearance();
  const { board, loading, error, reload } = state;
  const note = { color: appearance.color("#777278", "color"), fontSize: 13, textAlign: "center", paddingVertical: 16 };
  if (!board && loading) return <ActivityIndicator color={ROSE} style={{ paddingVertical: 24 }} />;
  return (
    <View>
      {!!error && (
        <TouchableOpacity onPress={reload}>
          <Text style={note}>{error} Tap to retry.</Text>
        </TouchableOpacity>
      )}
      {board && board.members.length === 0 && <Text style={note}>No points yet in this period. Log a meal, a workout, water or sleep to get started.</Text>}
      {board && board.members.map(member => <LeaderboardRow key={member.user_id} member={member} isMe={member.user_id === myId} />)}
    </View>
  );
}
