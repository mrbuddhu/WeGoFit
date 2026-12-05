const words = text => String(text).toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(" ").filter(Boolean).map(w => w.replace(/s$/, ""));

// Every word typed must appear; names that start with the query come first.
export function searchLocalFoods(foods, query, limit = 30) {
  const wanted = words(query);
  if (!wanted.length) return [];
  const start = wanted[0];
  return foods
    .filter(food => { const name = words(food.name).join(" "); return wanted.every(w => name.includes(w)); })
    .sort((a, b) => Number(!words(a.name).join(" ").startsWith(start)) - Number(!words(b.name).join(" ").startsWith(start)) || a.name.length - b.name.length)
    .slice(0, limit);
}
