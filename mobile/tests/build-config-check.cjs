const fs = require("node:fs"), path = require("node:path"), assert = require("node:assert/strict");
const root = path.resolve(__dirname, "..");
const app = require("../app.json").expo, eas = require("../eas.json"), pkg = require("../package.json");
let count = 0;
function check(name, fn) { fn(); count++; console.log("PASS " + name); }
check("preview produces an APK with internal distribution", () => { assert.equal(eas.build.preview.android.buildType, "apk"); assert.equal(eas.build.preview.distribution, "internal"); });
check("package and app version agree and update code advances", () => { assert.equal(app.version, pkg.version); assert.equal(app.android.package, "app.wegofit.mobile"); assert.ok(app.android.versionCode > 16); });
check("all configured branding assets exist and are PNG files", () => { for (const asset of [app.icon, app.splash.image, app.android.adaptiveIcon.foregroundImage]) { const bytes = fs.readFileSync(path.resolve(root, asset)); assert.equal(bytes.subarray(1, 4).toString(), "PNG"); } });
check("Android backups and unnecessary permissions are disabled", () => { assert.equal(app.android.allowBackup, false); for (const name of ["RECORD_AUDIO", "SYSTEM_ALERT_WINDOW", "WRITE_EXTERNAL_STORAGE"]) assert.ok(app.android.blockedPermissions.includes("android.permission." + name)); });
check("password recovery scheme and keyboard resize configured", () => { assert.equal(app.scheme, "wegofit"); assert.equal(app.android.softwareKeyboardLayoutMode, "resize"); });
check("EAS public credential belongs to expected project and has no privileged role", () => { for (const profile of Object.values(eas.build)) { const env = profile.env; assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, "https://yswkyjfsxsbmshliphet.supabase.co"); const jwt = JSON.parse(Buffer.from(env.EXPO_PUBLIC_SUPABASE_ANON_KEY.split(".")[1], "base64url").toString()); assert.equal(jwt.role, "anon"); assert.equal(jwt.ref, "yswkyjfsxsbmshliphet"); assert.ok(Number(jwt.exp) > Date.now() / 1000); assert.ok(Number(profile.node.split(".")[0]) >= 22); } });
check("managed native folders excluded from cloud upload", () => { assert.ok(fs.readFileSync(path.join(root, ".easignore"), "utf8").includes("/android/")); });
check("appearance support is installed", () => { assert.ok(pkg.dependencies["expo-system-ui"]); });
console.log(count + " Android configuration checks passed; native compilation/device behavior not certified.");
