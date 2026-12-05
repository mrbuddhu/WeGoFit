function getMonday(date) {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  return localDate(d);
}

function isCurrentWeek(weekStart) {
  return weekStart === getMonday(new Date());
}

function lastNDays(n) {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (n - 1 - i));
    return localDate(d);
  });
}

function timeAgo(isoStr) {
  const diff = Date.now() - new Date(isoStr).getTime();
  const mins  = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days  = Math.floor(diff / 86400000);
  if (mins < 60)  return `${mins}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days === 1) return "Yesterday";
  return `${days}d ago`;
}

function localDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}

// AI replies often add up wrongly, so day totals are taken from the meals themselves.
function totalMealPlan(plan) {
  for (const day of Array.isArray(plan?.days) ? plan.days : []) {
    const meals = Object.values(day?.meals || {});
    for (const [total, key] of [["totalCalories","calories"],["totalProtein","protein"],["totalCarbs","carbs"],["totalFat","fat"]]) {
      if (day) day[total] = meals.reduce((sum, meal) => sum + meal?.[key], 0);
    }
  }
  return plan;
}

function validateMealPlan(plan, targetCalories) {
  const days = ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
  if (!Number.isFinite(targetCalories) || targetCalories <= 0 || !Array.isArray(plan?.days) || plan.days.length !== 7) throw new Error("PARSE_ERROR");
  if (plan.coachMessage !== undefined && typeof plan.coachMessage !== "string") throw new Error("PARSE_ERROR");
  plan.days.forEach((day, index) => {
    if (!day || day.day !== days[index]) throw new Error("PARSE_ERROR");
    if (day.coachTip !== undefined && typeof day.coachTip !== "string") throw new Error("PARSE_ERROR");
    for (const key of ["totalCalories","totalProtein","totalCarbs","totalFat"]) {
      if (!Number.isFinite(day[key]) || day[key] < 0) throw new Error("PARSE_ERROR");
    }
    let calories = 0, protein = 0, carbs = 0, fat = 0;
    for (const name of ["breakfast","lunch","dinner","snack"]) {
      const meal = day.meals?.[name];
      if (!meal || typeof meal.name !== "string" || !meal.name.trim() || !Array.isArray(meal.ingredients) ||
          !meal.ingredients.length || !meal.ingredients.every(item => typeof item === "string" && item.trim())) throw new Error("PARSE_ERROR");
      for (const key of ["description","prepTime","nutritionistNote"]) {
        if (meal[key] !== undefined && typeof meal[key] !== "string") throw new Error("PARSE_ERROR");
      }
      for (const key of ["calories","protein","carbs","fat"]) {
        if (!Number.isFinite(meal[key]) || meal[key] < 0) throw new Error("PARSE_ERROR");
      }
      calories += meal.calories;
      protein += meal.protein; carbs += meal.carbs; fat += meal.fat;
      const energy = meal.protein * 4 + meal.carbs * 4 + meal.fat * 9;
      if (Math.abs(energy - meal.calories) > Math.max(80, meal.calories * 0.25)) throw new Error("PARSE_ERROR");
    }
    if (Math.abs(calories - day.totalCalories) > 50 || Math.abs(day.totalCalories-targetCalories) > targetCalories * 0.1) throw new Error("PARSE_ERROR");
    if (Math.abs(protein-day.totalProtein)>5 || Math.abs(carbs-day.totalCarbs)>5 || Math.abs(fat-day.totalFat)>5) throw new Error("PARSE_ERROR");
  });
  return plan;
}

export { getMonday, isCurrentWeek, lastNDays, timeAgo, localDate, totalMealPlan, validateMealPlan };
