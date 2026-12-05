// Contracts inspected from the client's deployed Data API, 15 October 2026.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const number = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const date = value => { if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) throw new Error("Invalid record date."); return value; };
export function profileColumns(profile, userId) {
  const p = profile || {};
  // Never copy subscription, is_vip, roles, points or client-picked ownership.
  const row = { id: userId };
  const fields = { name: "name", age: "age", gender: "gender", height_cm: "height_cm", weight_kg: "weight_kg", goal_weight: "goal_weight_kg", activity: "activity_level", goal: "goal", calories: "dailyCalorieTarget", protein: "proteinTarget", carbs: "carbTarget", fat: "fatTarget" };
  Object.entries(fields).forEach(([column, alias]) => {
    const value = p[alias] ?? p[column];
    if (value !== undefined) row[column] = ["calories","protein","carbs","fat","age"].includes(column) ? Math.round(number(value)) : value;
  });
  if (typeof p.onboarded === "boolean") row.onboarded = p.onboarded;
  return row;
}
export function profileFromRow(row, local = {}) {
  return { ...local, id: row.id, email: row.email, name: row.name, age: row.age, gender: row.gender,
    height_cm: row.height_cm, weight_kg: row.weight_kg, start_weight_kg: row.start_weight_kg ?? local.start_weight_kg, goal_weight_kg: row.goal_weight,
    activity_level: row.activity, goal: row.goal, dailyCalorieTarget: row.calories,
    proteinTarget: row.protein, carbTarget: row.carbs, fatTarget: row.fat,
    onboarded: row.onboarded, member_since: row.member_since };
}
export function prepareExistingValue(key, value, uuid) {
  if (value === null) return null;
  const data = JSON.parse(value);
  const identify = rows => (rows || []).map(item => ({ ...item, id: UUID.test(item.id || "") ? item.id : uuid() }));
  if (key.startsWith("gf_log_")) {
    data.exercise = identify(data.exercise);
    data.meals = Object.fromEntries(Object.entries(data.meals || {}).map(([meal,rows]) => [meal,identify(rows)]));
  } else if (key.startsWith("gf_weights_") || key.startsWith("gf_sleep_history_")) return JSON.stringify(identify(data));
  if (key.startsWith("gofit_mealplan_")) {
    if (!data || Array.isArray(data) || typeof data !== "object") throw new Error("Invalid meal plan.");
    const stamp = data.generatedAt ?? data.generated_at;
    const parsed = stamp ? new Date(stamp) : new Date();
    if (!data.week_start) {
      if (!Number.isFinite(parsed.getTime())) throw new Error("Invalid meal plan date.");
      data.week_start = parsed.toISOString().slice(0,10);
    }
    date(data.week_start);
  }
  return JSON.stringify(data);
}
// Whole minutes completed, so 4:36 does not count as 5. Anything recorded counts as at least 1.
const wholeMinutes = seconds => seconds > 0 ? Math.max(1, Math.floor(seconds / 60)) : 0;
export function snapshotRows(key, raw, userId) {
  if (raw === null) throw new Error("Whole-document deletion is not supported by the existing backend. Delete individual records instead.");
  const value = JSON.parse(raw), result = {};
  const record = (item, extra) => {
    if (!UUID.test(item.id || "")) throw new Error("Record needs a stable UUID before cloud synchronization.");
    return { id: item.id, user_id: userId, ...extra };
  };
  if (key === `gf_profile_${userId}`) return { profiles: [profileColumns(value,userId)] };
  if (key === `gf_onboarded_${userId}`) return { profiles: [{ id:userId,onboarded:value === true }] };
  if (key.startsWith(`gf_log_${userId}_`)) {
    const day = date(key.slice(`gf_log_${userId}_`.length));
    result.food_logs = Object.entries(value.meals || {}).flatMap(([meal,foods]) => foods.map(food => record(food,{date:day,meal,
      food_name:food.name||food.foodName||"",calories:Math.round(number(food.calories??food.cal)),protein:number(food.protein??food.p),carbs:number(food.carbs??food.c),fat:number(food.fat??food.f),quantity:number(food.qty??food.quantity,1),unit:food.unit||food.serving||"serving"})));
    result.exercise_logs = (value.exercise || []).map(ex => record(ex,{date:day,name:ex.name||"Workout",duration_min:wholeMinutes(number(ex.duration_sec,number(ex.durationMin??ex.duration_min)*60)),calories_burned:Math.round(number(ex.caloriesBurned??ex.calories??ex.calories_burned)),distance_km:number(ex.distance_km),avg_speed:number(ex.avg_speed??ex.avgSpeed),max_speed:number(ex.max_speed??ex.maxSpeed),step_count:Math.round(number(ex.stepCount??ex.step_count??ex.steps)),integrity_score:Math.round(number(ex.integrityScore??ex.integrity_score)),verified:false,source:ex.source||"APP"}));
    result.water_logs = [{ user_id:userId,date:day,litres:number(value.water_litres) }];
    return result;
  }
  if (key === `gf_weights_${userId}`) return { weight_logs: value.map(item=>record(item,{date:date(item.date),weight_kg:number(item.weight_kg??item.weight)})) };
  if (key === `gf_sleep_history_${userId}`) return { sleep_logs: value.map(item=>record(item,{date:date(item.date),bed_time:item.bedTime||item.bed_time||"",wake_time:item.wakeTime||item.wake_time||"",duration:number(item.duration),quality:item.quality||"",notes:item.notes||""})) };
  if (key === `gofit_mealplan_${userId}`) {
    const week = date(value.week_start);
    return {meal_plans:[{user_id:userId,week_start:week,plan_data:value}]};
  }
  throw new Error("This local record has no supported cloud table.");
}
export function sameColumns(actual, expected) {
  return !!expected && Object.entries(expected).every(([key,value]) => JSON.stringify(actual?.[key]) === JSON.stringify(value));
}
export function canonicalJson(value) {
  if (Array.isArray(value)) return '['+value.map(canonicalJson).join(',')+']';
  if (value && typeof value === 'object') return '{'+Object.keys(value).filter(k=>value[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+canonicalJson(value[k])).join(',')+'}';
  return JSON.stringify(value);
}
