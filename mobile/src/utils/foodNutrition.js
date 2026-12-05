export function normalizeFoodNutrition(value, query) {
  if (!value || typeof value !== "object" || value.error) throw new Error("FOOD_NOT_FOUND");
  const result = { query, foodName: typeof value.foodName === "string" && value.foodName.trim() ? value.foodName.trim() : query,
    servingDescription: typeof value.servingDescription === "string" ? value.servingDescription : "" };
  for (const key of ["calories", "protein", "carbs", "fat", "fiber"]) {
    const raw = value[key];
    if (raw === null || raw === undefined || raw === "" || typeof raw === "boolean") throw new Error("API_ERROR");
    const number = Number(raw);
    if (!Number.isFinite(number) || number < 0 || number > (key === "calories" ? 10000 : 2000)) throw new Error("API_ERROR");
    result[key] = Math.round(number);
  }
  return result;
}
