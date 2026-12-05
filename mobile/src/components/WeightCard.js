import React, { useContext, useState } from "react";
import { View, Text, TouchableOpacity, TextInput, Modal, Alert, KeyboardAvoidingView, Platform } from "react-native";
import { Ctx } from "../contexts/AppContext";
import { useAppearance } from "../contexts/AppearanceContext";
import { ROSE } from "../lib/constants";
import { LineChart } from "./LineChart";
import { useUnits } from "../utils/units";
import { weightSummary, parseWeight, toUnit, unitLabel } from "../utils/weight";

const ddmm = date => date ? `${String(date).slice(8, 10)}/${String(date).slice(5, 7)}` : "--/--";

export function WeightCard() {
  const appearance = useAppearance();
  const { profile, weights, logWeight } = useContext(Ctx);
  const [units] = useUnits();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [saving, setSaving] = useState(false);
  const summary = weightSummary(profile, weights);
  const unit = unitLabel(units);

  const card = appearance.color("#FFFFFF", "backgroundColor");
  const border = appearance.color("#EDE7E3", "borderColor");
  const text = appearance.color("#29272B", "color");
  const muted = appearance.color("#777278", "color");
  const show = kg => kg ? `${toUnit(kg, units)} ${unit}` : "—";
  const changeText = summary.change === 0 ? `0 ${unit}` : `${summary.change < 0 ? "↓" : "↑"} ${toUnit(Math.abs(summary.change), units)} ${unit}`;

  async function save() {
    const kg = parseWeight(input, units);
    if (kg === null) { Alert.alert("Check the number", `Enter your weight in ${unit}.`); return; }
    setSaving(true);
    try {
      await logWeight(kg);
      setOpen(false);
      setInput("");
    } catch (error) {
      Alert.alert("Weight not saved", error.message);
    }
    setSaving(false);
  }

  const column = (label, value) => (
    <View style={{ flex: 1, alignItems: "center" }}>
      <Text style={{ color: muted, fontSize: 11, textAlign: "center" }}>{label}</Text>
      <Text style={{ color: text, fontSize: 17, fontWeight: "800", marginTop: 4 }}>{value}</Text>
    </View>
  );

  return (
    <View style={{ backgroundColor: card, borderRadius: 18, borderWidth: 1, borderColor: border, padding: 16, marginBottom: 16 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
        <Text style={{ color: text, fontSize: 18, fontWeight: "800" }}>Weight</Text>
        <Text style={{ fontSize: 26 }}>⚖️</Text>
      </View>
      <View style={{ flexDirection: "row", marginBottom: 12 }}>
        {column("Start", show(summary.start))}
        {column(`Current (${ddmm(summary.currentDate)})`, show(summary.current))}
        {column("Change", changeText)}
      </View>
      <Text style={{ color: muted, fontSize: 13, textAlign: "center", marginBottom: 12 }}>
        Log your weight once per week to watch your progress
      </Text>
      <TouchableOpacity onPress={() => setOpen(true)} style={{ backgroundColor: ROSE, borderRadius: 12, paddingVertical: 13, alignItems: "center" }}>
        <Text style={{ color: appearance.color("#29272B", "onAccent"), fontWeight: "800", fontSize: 15 }}>Log my weight</Text>
      </TouchableOpacity>

      {!!summary.target && (
        <View style={{ marginTop: 16 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 6 }}>
            <Text style={{ color: muted, fontSize: 12 }}>Progress to target {show(summary.target)}</Text>
            <Text style={{ color: text, fontSize: 12, fontWeight: "700" }}>{Math.round(summary.progress * 100)}%</Text>
          </View>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: border, overflow: "hidden" }}>
            <View style={{ height: 8, width: `${summary.progress * 100}%`, backgroundColor: "#4CAF50" }} />
          </View>
        </View>
      )}
      <View style={{ marginTop: 16 }}>
        <LineChart unit={` ${unit}`} target={summary.target ? toUnit(summary.target, units) : undefined}
          points={summary.logs.map(w => ({ label: ddmm(w.date), value: toUnit(Number(w.weight_kg), units) }))} />
      </View>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "center", padding: 24 }}>
          <View style={{ backgroundColor: card, borderRadius: 18, padding: 20 }}>
            <Text style={{ color: text, fontSize: 17, fontWeight: "800", marginBottom: 12 }}>Today's weight ({unit})</Text>
            <TextInput value={input} onChangeText={setInput} keyboardType="decimal-pad" autoFocus
              placeholder={summary.current ? String(toUnit(summary.current, units)) : "0.0"} placeholderTextColor={muted}
              style={{ borderWidth: 1, borderColor: border, borderRadius: 12, padding: 14, fontSize: 22, color: text, textAlign: "center" }} />
            <TouchableOpacity onPress={save} disabled={saving} style={{ backgroundColor: ROSE, borderRadius: 12, paddingVertical: 14, alignItems: "center", marginTop: 14 }}>
              <Text style={{ color: appearance.color("#29272B", "onAccent"), fontWeight: "800" }}>{saving ? "Saving..." : "Save"}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setOpen(false)} style={{ alignItems: "center", paddingTop: 14 }}>
              <Text style={{ color: muted, fontWeight: "700" }}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}
