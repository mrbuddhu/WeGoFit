import React from "react";
import { View, Text } from "react-native";
import { useAppearance } from "../contexts/AppearanceContext";
import { ROSE, ROSE_DIM } from "../lib/constants";

export function CoachAvatar({ name, size = 40 }) {
  const appearance = useAppearance();
  const initials = name ? name.slice(0, 2).toUpperCase() : "??";
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2,
      backgroundColor: appearance.color("#FFF5F0","backgroundColor"), alignItems: "center", justifyContent: "center",
      borderWidth: 1.5, borderColor: ROSE_DIM }}>
      <Text style={{ color: appearance.colors.accentText, fontWeight: "800", fontSize: size * 0.35 }}>{initials}</Text>
    </View>
  );
}

export function PlanBadge({ plan }) {
  const appearance = useAppearance();
  const map = {
    annual:  { bg: appearance.color("#FEF3C7","backgroundColor"), text: appearance.color("#D97706","color"), label: "ANNUAL"  },
    monthly: { bg: appearance.color("#FFF5F0","backgroundColor"), text: ROSE,      label: "PREMIUM" },
    free:    { bg: appearance.color("#F3F4F6","backgroundColor"), text: appearance.color("#888888","color"), label: "FREE"    },
  };
  const s = map[plan] || map.free;
  return (
    <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20, backgroundColor: s.bg }}>
      <Text style={{ color: s.text, fontSize: 10, fontWeight: "800" }}>{s.label}</Text>
    </View>
  );
}

export function KpiCard({ value, label, color }) {
  const appearance = useAppearance();
  return (
    <View style={{ minWidth: 90, backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderRadius: 14, padding: 14,
      borderTopWidth: 3, borderTopColor: color || ROSE,
      borderWidth: 1, borderColor: appearance.color("#EDE7E3","borderColor"),
      shadowColor: appearance.color("#000","shadowColor"), shadowOpacity: 0.05, shadowRadius: 8, shadowOffset: { width: 0, height: 2 },
      elevation: 2, marginRight: 10, alignItems: "center" }}>
      <Text style={{ color: color || ROSE, fontSize: 24, fontWeight: "800" }}>{value}</Text>
      <Text style={{ color: appearance.color("#777278","color"), fontSize: 11, marginTop: 2, textAlign: "center" }}>{label}</Text>
    </View>
  );
}
