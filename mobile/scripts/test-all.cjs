const { spawnSync } = require("node:child_process");
const path = require("node:path");
const suites = ["release", "interaction-repair", "workout-metrics", "reminders", "cloud-sync", "storage", "export", "cloud-contract", "challenge-membership", "pricing", "build-config", "client-routes", "food-nutrition", "appearance", "nutrition-request", "coach-awards", "existing-tables", "database", "payments", "coach-filters", "calories", "workout-modes", "ai-features", "weight", "food-search", "ui-theme"];
for (const suite of suites) {
  const result = spawnSync(process.execPath, [path.join(__dirname, "../tests/" + suite + "-check.cjs")], { stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status || 1);
}
