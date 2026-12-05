// One ranked search over every catalogued food. The server does the fuzzy match;
// offline, the foods bundled with the app are searched instead.
import { supabase } from "../lib/supabase";
import { FOODS } from "../data/foods";
import { searchLocalFoods } from "../utils/foodMatch";

export async function searchFoods(query) {
  const q = query.trim();
  if (!q) return [];
  const { data, error } = await supabase.rpc("search_foods", { p_query: q, p_limit: 30 });
  if (error) return searchLocalFoods(FOODS, q);
  return (data || []).map(row => ({
    id: `db-${row.id}`, name: row.name, serving: row.serving,
    cal: Math.round(Number(row.kcal)), p: Math.round(Number(row.protein)), c: Math.round(Number(row.carbs)), f: Math.round(Number(row.fat)),
  }));
}
