const fs = require("node:fs"), vm = require("node:vm"), assert = require("node:assert/strict"), path = require("node:path");
const source = fs.readFileSync(path.join(__dirname, "../src/lib/constants.js"), "utf8")
  .replace(/^import .*;\s*$/gm, "").replace(/export \{[\s\S]*?\};/g, "");
const api = vm.runInNewContext(source + ";({planMRR,formatPrice})", { Dimensions: { get: () => ({ width: 400, height: 800 }) }, process: { env: {} }, require: () => 1 });
assert.equal(api.planMRR([{ plan: "monthly" }]), 9.99);
assert.equal(api.planMRR([{ subscription: "monthly" }]), 9.99);
assert.equal(api.planMRR([{ plan: "annual" }]), 79.99 / 12);
assert.equal(api.planMRR([{ plan: "trial" }, { plan: "free" }]), 0);
assert.equal(api.formatPrice("annual", "USD"), "$79.99");
console.log("5 pricing/revenue assertions passed; server prices not certified.");
