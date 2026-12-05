import { useAppearance } from "../contexts/AppearanceContext";
import React, { useState, useContext } from "react";
import { View, Text, ScrollView, TouchableOpacity, Modal, TouchableWithoutFeedback } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ctx } from "../contexts/AppContext";
import { C, ROSE } from "../lib/constants";
import { BADGES, MILESTONE_LEVELS, RARITY_CONFIG } from "../data/community";

export function RewardsScreen({ trainSubBar }) {
  const appearance = useAppearance();
  const { unlockedBadges, userPoints } = useContext(Ctx);
  const [badge, setBadge] = useState(null);
  return <SafeAreaView style={{ flex: 1, backgroundColor: appearance.colors.bg }}>
    {trainSubBar}
    <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
      <Text style={{ color: appearance.colors.textSub, marginHorizontal: 16, marginTop: 8 }}>Rewards shown here are saved on this device. Server verification and synchronization are not yet available.</Text>
        {/* ── BADGE GRID ── */}
        <View style={{ marginTop: 20, marginBottom: 4 }}>
          {/* Milestone header */}
          {(() => {
            const pts = userPoints || 0;
            const milestone = MILESTONE_LEVELS.slice().reverse().find(m => pts >= m.min) || MILESTONE_LEVELS[0];
            const nextMilestone = MILESTONE_LEVELS.find(m => m.min > pts);
            const progressPct = nextMilestone
              ? Math.min(((pts - milestone.min) / (nextMilestone.min - milestone.min)) * 100, 100)
              : 100;
            return (
              <View style={{ marginHorizontal: 16, marginBottom: 12, backgroundColor: appearance.color("#FFFFFF","backgroundColor"),
                borderRadius: 16, padding: 16, borderWidth: 0.5, borderColor: appearance.color("#EDE7E3","borderColor") }}>

                {/* Title row */}
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                  <Text style={{ color: appearance.color("#29272B","color"), fontSize: 17, fontWeight: "800", letterSpacing: 0.3 }}>Badges & Rewards 🏅</Text>
                  <View style={{ backgroundColor: ROSE + "25", borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1, borderColor: ROSE + "60" }}>
                    <Text style={{ color: appearance.colors.accentText, fontSize: 12, fontWeight: "800" }}>
                      {unlockedBadges.length}/{BADGES.length}
                    </Text>
                  </View>
                </View>

                {/* Current milestone pill */}
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 12,
                  backgroundColor: milestone.color + "18", borderRadius: 12, padding: 10,
                  borderWidth: 1, borderColor: milestone.color + "40" }}>
                  <Text style={{ fontSize: 26 }}>{milestone.emoji}</Text>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 2 }}>
                      <Text style={{ color: milestone.color, fontSize: 14, fontWeight: "800" }}>{milestone.level}</Text>
                      <Text style={{ color: appearance.color("#777278","color"), fontSize: 11 }}>·</Text>
                      <Text style={{ color: appearance.color("#777278","color"), fontSize: 11 }}>{milestone.tagline}</Text>
                    </View>
                    <Text style={{ color: appearance.color("#777278","color"), fontSize: 10 }} numberOfLines={1}>{milestone.perk}</Text>
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text style={{ color: milestone.color, fontSize: 20, fontWeight: "800" }}>{pts}</Text>
                    <Text style={{ color: appearance.color("#777278","color"), fontSize: 9 }}>pts</Text>
                  </View>
                </View>

                {/* Progress toward next milestone */}
                {nextMilestone ? (
                  <>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 5 }}>
                      <Text style={{ color: appearance.color("#777278","color"), fontSize: 10 }}>
                        {"Next: "}
                        <Text style={{ color: nextMilestone.color, fontWeight: "700" }}>{nextMilestone.emoji} {nextMilestone.level}</Text>
                      </Text>
                      <Text style={{ color: appearance.color("#777278","color"), fontSize: 10 }}>
                        <Text style={{ color: appearance.color("#777278","color"), fontWeight: "700" }}>{nextMilestone.min - pts}</Text>{" pts to go"}
                      </Text>
                    </View>
                    <View style={{ height: 6, backgroundColor: appearance.color("#EDE7E3","backgroundColor"), borderRadius: 3, overflow: "hidden" }}>
                      <View style={{ height: "100%", width: `${progressPct}%`,
                        backgroundColor: milestone.color, borderRadius: 3 }} />
                    </View>
                  </>
                ) : (
                  <>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 5 }}>
                      <Text style={{ color: appearance.color("#FFD700","color"), fontSize: 10, fontWeight: "700" }}>Max level reached! 🎉</Text>
                      <Text style={{ color: appearance.color("#777278","color"), fontSize: 10 }}>{pts}/1170 pts</Text>
                    </View>
                    <View style={{ height: 6, backgroundColor: appearance.color("#EDE7E3","backgroundColor"), borderRadius: 3, overflow: "hidden" }}>
                      <View style={{ height: "100%", width: "100%",
                        backgroundColor: appearance.color("#FFD700","backgroundColor"), borderRadius: 3 }} />
                    </View>
                  </>
                )}
              </View>
            );
          })()}

          {/* Badge grouped display */}
          {(() => {
            const BADGE_GROUPS = [
              { key: "starter",   label: "🚀 Getting Started" },
              { key: "nutrition", label: "🥗 Nutrition"        },
              { key: "hydration", label: "💧 Hydration"        },
              { key: "fitness",   label: "🏃 Fitness"          },
              { key: "streak",    label: "🔥 Consistency"      },
              { key: "weight",    label: "⚖️ Weight Loss"      },
              { key: "legend",    label: "👑 Elite"            },
            ];
            return (
              <View style={{ marginHorizontal: 16, backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderRadius: 20, padding: 16,
                borderWidth: 0.5, borderColor: appearance.color("#EDE7E3","borderColor") }}>
                {BADGE_GROUPS.map((group, gi) => {
                  const groupBadges = BADGES.filter(b => b.category === group.key);
                  const rows = [];
                  for (let i = 0; i < groupBadges.length; i += 3) rows.push(groupBadges.slice(i, i + 3));
                  return (
                    <View key={group.key} style={{ marginBottom: gi < BADGE_GROUPS.length - 1 ? 24 : 0 }}>
                      {/* Category header */}
                      <Text style={{ color: appearance.color("#29272B","color"), fontSize: 13, fontWeight: "800", letterSpacing: 0.5,
                        marginBottom: 10, paddingBottom: 8,
                        borderBottomWidth: 1, borderBottomColor: appearance.color("#EDE7E3","borderBottomColor") }}>
                        {group.label}
                      </Text>
                      {rows.map((row, ri) => (
                        <View key={ri} style={{ flexDirection: "row", gap: 10, marginBottom: ri < rows.length - 1 ? 10 : 0 }}>
                          {row.map(b => {
                            const unlocked = unlockedBadges.includes(b.id);
                            const rarity = RARITY_CONFIG[b.rarity] || RARITY_CONFIG.common;
                            return (
                              <TouchableOpacity key={b.id} onPress={() => setBadge(b)}
                                activeOpacity={0.85}
                                style={{ flex: 1, alignItems: "center", minHeight: 140,
                                  backgroundColor: unlocked ? rarity.cardBg : appearance.color("#FFFFFF","backgroundColor"),
                                  borderRadius: 16, padding: 12,
                                  borderWidth: 1, borderColor: unlocked ? rarity.border : appearance.color("#EDE7E3","borderColor"),
                                  opacity: unlocked ? 1 : 0.6,
                                  ...(unlocked ? {
                                    shadowColor: rarity.color,
                                    shadowRadius: rarity.glowRadius,
                                    shadowOpacity: 0.4,
                                    shadowOffset: { width: 0, height: 0 }
                                  } : {}) }}>

                                {/* Icon area */}
                                <View style={{ width: 56, height: 56, borderRadius: 14,
                                  backgroundColor: unlocked ? rarity.iconBg : appearance.color("#222233","backgroundColor"),
                                  alignItems: "center", justifyContent: "center",
                                  marginBottom: 8,
                                  borderWidth: unlocked ? 1 : 0,
                                  borderColor: unlocked ? rarity.border : "transparent" }}>
                                  {unlocked ? (
                                    <Text style={{ fontSize: 28 }}>{b.icon}</Text>
                                  ) : (
                                    <>
                                      <Text style={{ fontSize: 22, opacity: 0.15 }}>{b.icon}</Text>
                                      <View style={{ position: "absolute" }}>
                                        <Text style={{ fontSize: 22, color: appearance.color("#444","color") }}>🔒</Text>
                                      </View>
                                    </>
                                  )}
                                </View>

                                {!unlocked && (
                                  <Text style={{ color: appearance.color("#555","color"), fontSize: 8, fontWeight: "800",
                                    letterSpacing: 1.2, marginBottom: 4 }}>LOCKED</Text>
                                )}

                                {/* Badge name */}
                                <Text style={{ color: unlocked ? appearance.color("#29272B","onAccent") : appearance.color("#777278","color"), fontSize: 10, fontWeight: "700",
                                  textAlign: "center", lineHeight: 13, marginBottom: 4 }}
                                  numberOfLines={2}>
                                  {b.name}
                                </Text>

                                {/* Rarity label */}
                                <Text style={{ color: unlocked ? rarity.rarityColor : appearance.color("#444","color"), fontSize: 8, fontWeight: "800",
                                  letterSpacing: 0.8 }}>
                                  {rarity.label}
                                </Text>

                                {/* Unlocked dot indicator */}
                                {unlocked && (
                                  <View style={{ position: "absolute", top: 8, right: 8,
                                    width: 8, height: 8, borderRadius: 4,
                                    backgroundColor: rarity.color,
                                    shadowColor: rarity.color, shadowRadius: 4, shadowOpacity: 0.8 }} />
                                )}
                              </TouchableOpacity>
                            );
                          })}
                          {row.length < 3 && Array(3 - row.length).fill(0).map((_, i) => (
                            <View key={i} style={{ flex: 1 }} />
                          ))}
                        </View>
                      ))}
                    </View>
                  );
                })}
              </View>
            );
          })()}
        </View>

        {/* Badge detail modal */}
        {badge && (
          <Modal onRequestClose={() => setBadge(null)} visible={!!badge} transparent animationType="fade">
            <TouchableWithoutFeedback onPress={() => setBadge(null)}>
              <View style={{ flex: 1, backgroundColor: appearance.color("rgba(0,0,0,0.85)","backgroundColor"), alignItems: "center", justifyContent: "center", padding: 32 }}>
                <TouchableWithoutFeedback>
                  {(() => {
                    const unlocked = unlockedBadges.includes(badge.id);
                    const rarity = RARITY_CONFIG[badge.rarity] || RARITY_CONFIG.common;
                    return (
                      <View style={{ backgroundColor: rarity.cardBg, borderRadius: 24, padding: 28,
                        alignItems: "center", width: "100%",
                        borderWidth: 1.5, borderColor: rarity.border,
                        shadowColor: rarity.color, shadowRadius: 24, shadowOpacity: 0.5, shadowOffset: { width: 0, height: 0 } }}>
                        <View style={{ width: 96, height: 96, borderRadius: 24, backgroundColor: rarity.iconBg,
                          alignItems: "center", justifyContent: "center", marginBottom: 16,
                          borderWidth: 2, borderColor: rarity.border }}>
                          <Text style={{ fontSize: 48, opacity: unlocked ? 1 : 0.3 }}>{badge.icon}</Text>
                        </View>
                        <Text style={{ color: appearance.color("#29272B","color"), fontSize: 20, fontWeight: "800", textAlign: "center", marginBottom: 8 }}>{badge.name}</Text>
                        <View style={{ backgroundColor: rarity.color + "30", borderRadius: 20, paddingHorizontal: 14, paddingVertical: 5, marginBottom: 14,
                          borderWidth: 1, borderColor: rarity.color + "60" }}>
                          <Text style={{ color: rarity.rarityColor, fontSize: 11, fontWeight: "800", letterSpacing: 1 }}>{rarity.label} · {badge.points} pts</Text>
                        </View>
                        <Text style={{ color: appearance.color("#AAA","color"), fontSize: 13, textAlign: "center", lineHeight: 20, marginBottom: 10 }}>{badge.desc}</Text>
                        {!unlocked && (
                          <View style={{ backgroundColor: appearance.color("#1A1A1A","backgroundColor"), borderRadius: 10, padding: 10, marginBottom: 8, width: "100%" }}>
                            <Text style={{ color: appearance.color("#777278","color"), fontSize: 11, textAlign: "center" }}>How to earn: {badge.how}</Text>
                          </View>
                        )}
                        {unlocked && (
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 }}>
                            <Text style={{ color: appearance.color("#256B28","color"), fontSize: 14, fontWeight: "800" }}>✓ Earned!</Text>
                          </View>
                        )}
                        <TouchableOpacity onPress={() => setBadge(null)}
                          style={{ marginTop: 16, backgroundColor: ROSE, borderRadius: 14,
                            paddingHorizontal: 36, paddingVertical: 12 }}>
                          <Text style={{ color: appearance.color("#29272B","onAccent"), fontWeight: "800", fontSize: 14 }}>Close</Text>
                        </TouchableOpacity>
                      </View>
                    );
                  })()}
                </TouchableWithoutFeedback>
              </View>
            </TouchableWithoutFeedback>
          </Modal>
        )}

    </ScrollView>
  </SafeAreaView>;
}
