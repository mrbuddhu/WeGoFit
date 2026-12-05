import { useAppearance } from "../contexts/AppearanceContext";
import { searchFoods } from "../services/foodSearch";
import { normalizeFoodNutrition } from "../utils/foodNutrition";
import React, { useState, useEffect, useContext } from "react";
import { View, Text, TextInput, TouchableOpacity, ScrollView, Modal, KeyboardAvoidingView, Keyboard, TouchableWithoutFeedback, Platform, Alert } from "react-native";
import Svg, { Circle } from "react-native-svg";
import AsyncStorage from "@react-native-async-storage/async-storage";
import S from "../lib/styles";
import { ROSE, C, SH } from "../lib/constants";
import { Ctx, useTheme } from "../contexts/AppContext";
import { calcTargets, todayKey } from "../utils/calculations";
import { supabase, SUPABASE_URL, SUPABASE_ANON_KEY } from "../lib/supabase";
import { FOODS, COUNTRY_FLAGS } from "../data/foods";

function Card({ children, style }) {
  const appearance = useAppearance();
  const { theme } = useTheme();
  return (
    <View style={[appearance.styles.card, { backgroundColor: theme.card, borderColor: theme.border }, style]}>
      {children}
    </View>
  );
}

function PrimaryBtn({ label, onPress, disabled, style }) {
  const appearance = useAppearance();
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled} activeOpacity={0.8} style={[appearance.styles.primaryBtn, disabled && { opacity: 0.4 }, style]}>
      <Text style={appearance.styles.primaryBtnTxt}>{label}</Text>
    </TouchableOpacity>
  );
}

function SecondaryBtn({ label, onPress, style }) {
  const appearance = useAppearance();
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.8} style={[appearance.styles.secondaryBtn, style]}>
      <Text style={appearance.styles.secondaryBtnTxt}>{label}</Text>
    </TouchableOpacity>
  );
}

function Row({ children, style }) {
  return <View style={[{ flexDirection: "row", alignItems: "center" }, style]}>{children}</View>;
}

function Spacer({ h = 12 }) { return <View style={{ height: h }} />; }

function CalRing({ eaten, goal, size = 160 }) {
  const appearance = useAppearance();
  const r      = (size - 16) / 2;
  const circ   = 2 * Math.PI * r;
  const pct    = Math.min(eaten / Math.max(goal, 1), 1);
  const dash   = pct * circ;
  const remaining = Math.max(goal - eaten, 0);
  return (
    <View style={{ alignItems: "center", justifyContent: "center", width: size, height: size }}>
      <Svg width={size} height={size} style={{ position: "absolute" }}>
        <Circle cx={size/2} cy={size/2} r={r} stroke={appearance.color("#EDE7E3","color")} strokeWidth={8} fill="none" />
        <Circle cx={size/2} cy={size/2} r={r} stroke={ROSE} strokeWidth={8} fill="none"
          strokeDasharray={`${dash} ${circ}`} strokeLinecap="round"
          transform={`rotate(-90 ${size/2} ${size/2})`} />
      </Svg>
      <Text style={{ fontSize: 18 }}>🔥</Text>
      <Text style={{ color: appearance.color("#29272B","color"), fontSize: 30, fontWeight: "800", lineHeight: 34 }}>{eaten}</Text>
      <Text style={{ color: appearance.color("#777278","color"), fontSize: 11 }}>kcal eaten</Text>
      <Text style={{ color: appearance.colors.accentText, fontSize: 12, fontWeight: "700", marginTop: 2 }}>
        {remaining > 0 ? `${remaining} remaining` : "Goal reached!"}
      </Text>
    </View>
  );
}

function MacroBar({ label, eaten, goal, color, icon }) {
  const appearance = useAppearance();
  const pct = Math.min(eaten / Math.max(goal, 1), 1);
  const pctInt = Math.round(pct * 100);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 14 }}>
      <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: appearance.color("#FFF0E8","backgroundColor"), alignItems: "center", justifyContent: "center", marginRight: 12 }}>
        <Text style={{ fontSize: 16 }}>{icon || "●"}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Row style={{ justifyContent: "space-between", marginBottom: 5 }}>
          <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "700", fontSize: 14 }}>{label}</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text style={{ color: appearance.color("#29272B","color"), fontSize: 13 }}>{eaten}g</Text>
            <Text style={{ color: appearance.color("#777278","color"), fontSize: 11 }}>{pctInt}%</Text>
          </View>
        </Row>
        <View style={{ height: 4, backgroundColor: appearance.color("#EDE7E3","backgroundColor"), borderRadius: 2 }}>
          <View style={{ height: 4, borderRadius: 2, width: `${pctInt}%`, backgroundColor: color }} />
        </View>
      </View>
    </View>
  );
}

function WaterWidget() {
  const appearance = useAppearance();
  const { dayLog, addWater, profile, saveProfile } = useContext(Ctx);
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalDraft, setGoalDraft] = useState("");
  const [savingGoal, setSavingGoal] = useState(false);
  const goalSaveRef = React.useRef(false);
  async function saveWaterGoal() {
    if (goalSaveRef.current) return;
    const value = Number(goalDraft.trim().replace(",", "."));
    if (!goalDraft.trim() || !Number.isFinite(value) || value < 0.25 || value > 6 || !Number.isInteger(value * 4)) {
      Alert.alert("Invalid water goal", "Enter 0.25–6 litres in increments of 0.25 litres."); return;
    }
    goalSaveRef.current = true; setSavingGoal(true);
    try {
      await saveProfile({ ...profile, water_goal_litres: value });
      setEditingGoal(false);
    } catch (_error) {
      Alert.alert("Could not save goal", "Your previous goal is unchanged. Please try again.");
    } finally { goalSaveRef.current = false; setSavingGoal(false); }
  }
  const waterGoal = calcTargets(profile).waterGoal;
  const goal = Math.round(waterGoal / 0.25);
  const cups = Math.round((dayLog?.water_litres || 0) / 0.25);
  const pct = Math.min(cups / goal, 1);
  const done = cups >= goal;
  const litres = (dayLog?.water_litres || 0);
  return (
    <Card style={{ marginTop: 12 }}>
      <Modal visible={editingGoal} transparent animationType="fade" onRequestClose={() => { if (!savingGoal) setEditingGoal(false); }}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1, justifyContent: "center", padding: 24, backgroundColor: appearance.color("rgba(0,0,0,0.7)","backgroundColor") }}>
          <Card>
            <Text style={appearance.styles.cardTitle}>Daily water goal (litres)</Text>
            <TextInput value={goalDraft} onChangeText={setGoalDraft} keyboardType="decimal-pad" editable={!savingGoal}
              accessibilityLabel="Daily water goal in litres" style={{ color: appearance.colors.text, backgroundColor: appearance.colors.cardLight, padding: 14, borderRadius: 12, marginVertical: 16 }} />
            <PrimaryBtn label={savingGoal ? "Saving…" : "Save Goal"} onPress={saveWaterGoal} disabled={savingGoal} />
            <SecondaryBtn label="Cancel" onPress={() => { if (!savingGoal) setEditingGoal(false); }} />
          </Card>
        </KeyboardAvoidingView>
      </Modal>
      <Row style={{ justifyContent: "space-between", marginBottom: 12 }}>
        <Text style={appearance.styles.cardTitle}>💧 Water</Text>
        <TouchableOpacity onPress={() => { setGoalDraft(String(waterGoal)); setEditingGoal(true); }}>
          <Text style={{ color: appearance.colors.accentText, fontSize: 13, fontWeight: "600" }}>Edit Goal ›</Text>
        </TouchableOpacity>
      </Row>
      <Row style={{ gap: 14, marginBottom: 14 }}>
        <View style={{ width: 80, height: 80, alignItems: "center", justifyContent: "center" }}>
          <Svg width={80} height={80} style={{ position: "absolute" }}>
            <Circle cx={40} cy={40} r={34} stroke={appearance.color("#EDE7E3","color")} strokeWidth={7} fill="none" />
            <Circle cx={40} cy={40} r={34} stroke={ROSE} strokeWidth={7} fill="none"
              strokeDasharray={`${pct * 2 * Math.PI * 34} ${2 * Math.PI * 34}`}
              strokeLinecap="round" transform="rotate(-90 40 40)" />
          </Svg>
          <Text style={{ color: appearance.color("#29272B","color"), fontSize: 22, fontWeight: "800", lineHeight: 24 }}>{Number(litres.toFixed(2))} L</Text>
          <Text style={{ color: appearance.color("#777278","color"), fontSize: 9, textAlign: "center" }}>of {waterGoal} L</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Row style={{ flexWrap: "wrap", gap: 6 }}>
            {Array.from({ length: goal }).map((_, i) => (
              <TouchableOpacity key={i} onPress={() => addWater(0.25)} activeOpacity={0.7}>
                <Text style={{ fontSize: 20, opacity: i < cups ? 1 : 0.2 }}>💧</Text>
              </TouchableOpacity>
            ))}
          </Row>
          <Text style={{ color: appearance.color("#777278","color"), fontSize: 11, marginTop: 8 }}>
            {done ? "Goal reached! Keep sipping 💪" : "Keep sipping! You've got this."}
          </Text>
        </View>
      </Row>
      <Row style={{ gap: 6 }}>
        {[{ l: "-¼L", v: -0.25 }, { l: "+¼L", v: 0.25 }, { l: "+½L", v: 0.5 }, { l: "+1L", v: 1.0 }].map(b => (
          <TouchableOpacity key={b.l} onPress={() => addWater(b.v)} activeOpacity={0.7}
            style={{ flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: "center",
              backgroundColor: b.v < 0 ? appearance.color("#FFF0E8","backgroundColor") : appearance.color("rgba(255,107,53,0.12)","backgroundColor"),
              borderWidth: 1, borderColor: b.v < 0 ? appearance.color("#EDE7E3","borderColor") : appearance.color("rgba(255,107,53,0.3)","borderColor") }}>
            <Text style={{ color: b.v < 0 ? appearance.color("#777278","color") : ROSE, fontSize: 11, fontWeight: "600" }}>{b.l}</Text>
          </TouchableOpacity>
        ))}
      </Row>
    </Card>
  );
}

function NudgeBanner({ message, onDismiss }) {
  const appearance = useAppearance();
  return (
    <View style={{ backgroundColor: appearance.color("#FFFBEB","backgroundColor"), borderLeftWidth: 4, borderLeftColor: appearance.color("#F59E0B","borderLeftColor"), margin: 16, padding: 12, borderRadius: 12, flexDirection: "row", alignItems: "center" }}>
      <Text style={{ flex: 1, color: appearance.color("#92400E","color"), fontSize: 13, fontWeight: "600" }}>{message}</Text>
      <TouchableOpacity onPress={onDismiss}><Text style={{ color: appearance.color("#F59E0B","color"), fontSize: 18 }}>✕</Text></TouchableOpacity>
    </View>
  );
}

function KeyboardSafeView({ children, style, centerContent = true }) {
  return (
    <KeyboardAvoidingView style={[{ flex: 1 }, style]} behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 20}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: centerContent ? "center" : "flex-start" }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} bounces={false}>
        <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
          <View>{children}</View>
        </TouchableWithoutFeedback>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function ModalSheet({ visible, onClose, children }) {
  const appearance = useAppearance();
  return (
    <Modal onRequestClose={onClose} visible={visible} animationType="slide" transparent presentationStyle="overFullScreen">
      <KeyboardAvoidingView style={{ flex: 1, justifyContent: "flex-end" }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <TouchableWithoutFeedback onPress={onClose} accessible={false}>
          <View style={{ flex: 1, backgroundColor: appearance.color("rgba(0,0,0,0.45)","backgroundColor") }} />
        </TouchableWithoutFeedback>
        <View style={{ backgroundColor: appearance.color("#FFFFFF","backgroundColor"), borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 24, paddingBottom: Platform.OS === "ios" ? 44 : 36, paddingTop: 16, maxHeight: "92%" }}>
          <View style={{ width: 40, height: 4, backgroundColor: appearance.color("#EDE7E3","backgroundColor"), borderRadius: 2, alignSelf: "center", marginBottom: 16 }} />
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 8 }}>
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const GLOBAL_QUICK_PICKS = ["Rice porridge","2 chapatis with eggs","Bowl of matoke","Spaghetti bolognese","Caesar salad","Chicken biryani","Fruit smoothie","Peanut butter sandwich"];

function AddFoodModal({ visible, meal, onClose, initialTab, navigation }) {
  const appearance = useAppearance();
  const { addFood, isOnline } = useContext(Ctx);
  const [tab,       setTab]       = useState(initialTab || "african");
  const [afSearch,  setAfSearch]  = useState("");
  const [afCountry, setAfCountry] = useState("All");
  const [query,     setQuery]     = useState("");
  const [loading,   setLoading]   = useState(false);
  const [nutrition, setNutrition] = useState(null);
  const [error,     setError]     = useState(null);
  const [errorType, setErrorType] = useState(null);
  const [matches,   setMatches]   = useState({ query: "", foods: [] });

  // Search the catalog as the user types.
  useEffect(() => {
    const q = query.trim();
    setNutrition(null); setError(null);
    if (!visible || q.length < 2) { setMatches({ query: "", foods: [] }); return undefined; }
    let current = true;
    const timer = setTimeout(() => {
      searchFoods(q).then(foods => { if (current) setMatches({ query: q, foods }); })
        .catch(() => { if (current) setMatches({ query: q, foods: [] }); });
    }, 300);
    return () => { current = false; clearTimeout(timer); };
  }, [query, visible]);

  useEffect(() => {
    if (visible) {
      setTab(initialTab || "african");
      setAfSearch(""); setAfCountry("All");
      setQuery(""); setNutrition(null); setError(null); setErrorType(null);
    }
  }, [visible, initialTab]);

  async function fetchNutrition(foodQuery) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error("UNAUTHENTICATED");
      const accessToken = session.access_token;
      const res = await fetch(SUPABASE_URL + "/functions/v1/ai-coach", {
        method: "POST", signal: controller.signal,
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${accessToken}`, "Apikey": SUPABASE_ANON_KEY },
        body: JSON.stringify({ mode: "nutrition", foodQuery }),
      });
      if (res.status === 401) throw new Error("INVALID_KEY");
      if (res.status === 429) throw new Error("QUOTA_EXCEEDED");
      if (!res.ok) throw new Error("API_ERROR");
      const parsed = await res.json();
      return normalizeFoodNutrition(parsed, foodQuery);
    } catch (err) {
      clearTimeout(timeout);
      if (err.name === "AbortError") throw new Error("TIMEOUT");
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }

  const ERROR_MESSAGES = {
    NO_KEY: "The AI service is not configured. Please contact support or use the food lists.",
    INVALID_KEY: "Your AI session could not be authorized. Sign in again or contact support.",
    UNAUTHENTICATED: "Sign in again before using an AI estimate.",
    QUOTA_EXCEEDED: "Daily AI limit reached. Try again tomorrow or use the African / Global food lists.",
    TIMEOUT: "Request timed out. Check your internet connection and try again.",
    FOOD_NOT_FOUND: "Couldn't identify that food. Try being more specific e.g. '1 cup rice porridge with milk' or 'ugali 150g'",
    API_ERROR: "AI service unavailable. Try again in a moment or use African / Global food lists.",
    PARSE_ERROR: "Something went wrong. Please try again.",
  };

  async function analyze(q) {
    if (!q.trim()) return;
    setLoading(true); setError(null); setNutrition(null); setErrorType(null);
    try {
      const result = await fetchNutrition(q);
      setNutrition(result);
    } catch (e) {
      const type = ERROR_MESSAGES[e.message] ? e.message : "API_ERROR";
      setErrorType(type);
      setError(ERROR_MESSAGES[type] || ERROR_MESSAGES.API_ERROR);
    }
    setLoading(false);
  }

  function handleAddNutrition() {
    if (!nutrition) return;
    addFood(meal, {
      name: `${nutrition.foodName} (AI estimate)`, serving: nutrition.servingDescription || query,
      cal: Math.round(nutrition.calories), p: Math.round(nutrition.protein),
      c: Math.round(nutrition.carbs), f: Math.round(nutrition.fat),
    });
    setQuery(""); setNutrition(null); setError(null); onClose();
  }

  function handleAddGlobalFood(food) {
    addFood(meal, { name: food.name, serving: food.serving, cal: food.cal, p: food.p, c: food.c, f: food.f });
    onClose();
  }

  function handleAddAfricanFood(food) {
    addFood(meal, { name: food.name, serving: food.serving, cal: food.cal, p: food.p, c: food.c, f: food.f });
    onClose();
  }

  const mealLabel = { breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner", snacks: "Snacks" }[meal] || meal;
  const AFRICAN_FOODS = FOODS.filter(f => f.region === "african");
  const GLOBAL_FOODS  = FOODS.filter(f => f.region === "global");
  const COUNTRIES = ["All", "Uganda", "Kenya", "Tanzania", "Rwanda"];
  const filteredAfrican = AFRICAN_FOODS.filter(f => {
    const matchCountry = afCountry === "All" || f.country === afCountry;
    const matchSearch  = !afSearch.trim() || f.name.toLowerCase().includes(afSearch.trim().toLowerCase());
    return matchCountry && matchSearch;
  });

  return (
    <Modal visible={visible} animationType="slide" transparent presentationStyle="overFullScreen" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
          <View style={appearance.styles.overlay}>
            <View style={[appearance.styles.sheet, { maxHeight: SH * 0.88 }]}>
              <Row style={{ justifyContent: "space-between", marginBottom: 12 }}>
                <Text style={appearance.styles.heading}>Add to {mealLabel}</Text>
                <TouchableOpacity onPress={() => { setQuery(""); setNutrition(null); setError(null); onClose(); }}>
                  <Text style={{ color: appearance.colors.grey, fontSize: 22 }}>✕</Text>
                </TouchableOpacity>
              </Row>

              <Row style={{ marginBottom: 12, backgroundColor: appearance.colors.cardLight, borderRadius: 10, padding: 3 }}>
                {[["african","🌍 African"],["global","🌐 Global"],["ai","🔎 Food Search"]].map(([id, lbl]) => (
                  <TouchableOpacity key={id} onPress={() => setTab(id)} style={{
                    flex: 1, paddingVertical: 7, borderRadius: 8, alignItems: "center",
                    backgroundColor: tab === id ? appearance.colors.card : "transparent",
                  }}>
                    <Text style={{ color: tab === id ? appearance.colors.green : appearance.colors.grey, fontWeight: "700", fontSize: 11.5 }}>{lbl}</Text>
                  </TouchableOpacity>
                ))}
              </Row>

              {tab === "african" && (
                <>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }} contentContainerStyle={{ gap: 6, paddingRight: 16 }}>
                    {COUNTRIES.map(c => (
                      <TouchableOpacity key={c} onPress={() => setAfCountry(c)} style={{
                        paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16,
                        backgroundColor: afCountry === c ? ROSE : appearance.color("#FFF0E8","backgroundColor"),
                      }}>
                        <Text style={{ color: afCountry === c ? appearance.color("#29272B","onAccent") : appearance.color("#777278","color"), fontWeight: "600", fontSize: 12 }}>
                          {c === "All" ? "🌍 All" : `${COUNTRY_FLAGS[c] || ""} ${c}`}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                  <TextInput style={[appearance.styles.input, { marginBottom: 10 }]} placeholder="Search African foods..." placeholderTextColor={appearance.color("#777278","color")} value={afSearch} onChangeText={setAfSearch} />
                  <ScrollView style={{ maxHeight: 300 }} showsVerticalScrollIndicator={false}>
                    {filteredAfrican.map(food => (
                      <TouchableOpacity key={food.id} onPress={() => handleAddAfricanFood(food)} style={{
                        flexDirection: "row", alignItems: "center", padding: 12, marginBottom: 6,
                        backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderRadius: 12,
                      }}>
                        <Text style={{ fontSize: 24, marginRight: 12 }}>{food.emoji || "🍽️"}</Text>
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "600", fontSize: 14 }}>{food.name}</Text>
                          <Text style={{ color: appearance.color("#777278","color"), fontSize: 12 }}>{food.serving} · {food.cal} kcal</Text>
                        </View>
                        <Text style={{ color: appearance.colors.accentText, fontSize: 20 }}>+</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </>
              )}

              {tab === "global" && (
                <>
                  <ScrollView style={{ maxHeight: 400 }} showsVerticalScrollIndicator={false}>
                    {GLOBAL_FOODS.map(food => (
                      <TouchableOpacity key={food.id} onPress={() => handleAddGlobalFood(food)} style={{
                        flexDirection: "row", alignItems: "center", padding: 12, marginBottom: 6,
                        backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderRadius: 12,
                      }}>
                        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: appearance.color("rgba(255,107,53,0.1)","backgroundColor"), alignItems: "center", justifyContent: "center", marginRight: 12 }}>
                          <Text style={{ fontSize: 18 }}>🍽️</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "600", fontSize: 14 }}>{food.name}</Text>
                          <Text style={{ color: appearance.color("#777278","color"), fontSize: 12 }}>{food.serving} · {food.cal} kcal · P{food.p} C{food.c} F{food.f}</Text>
                        </View>
                        <Text style={{ color: appearance.colors.accentText, fontSize: 20 }}>+</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </>
              )}

              {tab === "ai" && (
                <>
                  <TextInput style={[appearance.styles.input, { marginBottom: 10 }]} placeholder="Search any food..." placeholderTextColor={appearance.color("#777278","color")}
                    value={query} onChangeText={setQuery} autoCorrect={false} returnKeyType="search" />
                  <ScrollView style={{ maxHeight: 340 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                    {matches.foods.map(food => (
                      <TouchableOpacity key={food.id} onPress={() => handleAddGlobalFood(food)} style={{
                        flexDirection: "row", alignItems: "center", padding: 12, marginBottom: 6,
                        backgroundColor: appearance.color("#FFF0E8","backgroundColor"), borderRadius: 12,
                      }}>
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "600", fontSize: 14 }}>{food.name}</Text>
                          <Text style={{ color: appearance.color("#777278","color"), fontSize: 12 }}>{food.serving} · {food.cal} kcal · P{food.p} C{food.c} F{food.f}</Text>
                        </View>
                        <Text style={{ color: appearance.colors.accentText, fontSize: 20 }}>+</Text>
                      </TouchableOpacity>
                    ))}
                    {!!matches.query && matches.foods.length === 0 && (
                      <Text style={{ color: appearance.color("#777278","color"), fontSize: 13, textAlign: "center", paddingVertical: 10 }}>
                        We couldn't find '{matches.query}'. Try another spelling, or get an estimate below.
                      </Text>
                    )}
                    {!!matches.query && !nutrition && (
                      <TouchableOpacity onPress={() => analyze(query)} disabled={loading} style={{ borderWidth: 1.5, borderColor: ROSE, borderRadius: 12, paddingVertical: 12, alignItems: "center", marginTop: 6 }}>
                        <Text style={{ color: appearance.colors.accentText, fontWeight: "700", fontSize: 14 }}>{loading ? "Estimating..." : "🤖 Get AI estimate"}</Text>
                      </TouchableOpacity>
                    )}
                    {nutrition && (
                      <Card style={{ marginTop: 12 }}>
                        <Text style={{ color: appearance.colors.accentText, fontWeight: "800", fontSize: 11, marginBottom: 4 }}>AI ESTIMATE</Text>
                        <Text style={{ color: appearance.color("#29272B","color"), fontWeight: "700", fontSize: 15, marginBottom: 8 }}>{nutrition.foodName}</Text>
                        {nutrition.servingDescription ? <Text style={{ color: appearance.color("#777278","color"), fontSize: 12, marginBottom: 8 }}>{nutrition.servingDescription}</Text> : null}
                        <Row style={{ gap: 16 }}>
                          <Text style={{ color: appearance.colors.accentText, fontWeight: "700" }}>{nutrition.calories} kcal</Text>
                          <Text style={{ color: appearance.color("#29272B","color") }}>P {nutrition.protein}g</Text>
                          <Text style={{ color: appearance.color("#29272B","color") }}>C {nutrition.carbs}g</Text>
                          <Text style={{ color: appearance.color("#29272B","color") }}>F {nutrition.fat}g</Text>
                        </Row>
                        <PrimaryBtn label="Add to meal" onPress={handleAddNutrition} style={{ marginTop: 12 }} />
                      </Card>
                    )}
                    {error && (
                      <View style={{ marginTop: 12, padding: 14, backgroundColor: appearance.color("rgba(239,68,68,0.1)","backgroundColor"), borderRadius: 12 }}>
                        <Text style={{ color: appearance.color("#EF4444","color"), fontSize: 13, textAlign: "center" }}>{error}</Text>
                      </View>
                    )}
                  </ScrollView>
                </>
              )}
            </View>
          </View>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export {
  Card, PrimaryBtn, SecondaryBtn, Row, Spacer, CalRing, MacroBar, WaterWidget,
  NudgeBanner, KeyboardSafeView, ModalSheet, AddFoodModal,
};
