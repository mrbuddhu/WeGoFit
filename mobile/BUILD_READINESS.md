# WeGoFit candidate 17 — Android build readiness

Date: 15 October 2026. Verified source commit: `81515aec07025bc39daf47459c3a81748d492aa8`.
App 1.0.5; Android versionCode 17; package `app.wegofit.mobile`.

## Decision

**BUILD READY as an EAS preview test candidate, subject to Expo account/signing access and successful native compilation. NOT RELEASE READY or ready for client handover.**

No candidate 17 APK has been submitted or compiled. Expo CLI reports “Not logged in”. The build-16 APK does not contain these repairs and must not be used as evidence for this candidate. Local Android prebuild is successful, but an Android SDK/platform/NDK compilation environment and emulator are not available here. No physical-device pass is claimed.

## Completed verification

| Check | Result | Evidence and limits |
|---|---|---|
| Automated regression suites | PASS | 162 suite-reported checks across 17 suites, including 20 new existing-table adapter checks; build configuration runs again separately and is counted once |
| TypeScript | PASS | `tsc --noEmit`; checkJs=false, not full JavaScript type certification |
| ESLint | PASS | Configured correctness/hooks rules |
| Expo Doctor | PASS | 18/18 |
| Expo dependency compatibility | PASS | `expo install --check` exit 0 |
| Android Hermes export | PASS | 4.29 MB .hbc bundle; export is not APK compilation |
| Managed Android prebuild | PASS | VersionCode17, package identity, Hermes, allowBackup=false and blocked storage/audio/overlay permissions inspected |
| Existing Supabase column contracts | PASS | Eight zero-row public-key requests returned HTTP200; no user records read or modified; not write/RLS proof |
| Client/config privileged-key scan | PASS | No sb_secret or service_role JWT literal found in App.js, src JavaScript or eas.json |
| Native APK compilation | BLOCKED | Requires Expo authorization/signing or a complete local Android toolchain |
| Compiled UI, real sensors, Android background/lifecycle tests | NOT TESTED | Required before handover |

The earlier checkpoint's “145” total was not independently reconciled. This report uses the current per-suite totals: 142 retained checks plus 20 new adapter checks =162. Do not count repeated executions as new checks.

## Repairs and retained design

- Existing-table synchronization now covers profile measurements/targets/onboarding, food, exercise, water, weight, sleep history and meal plans. AppContext no longer requires missing personal-sync RPCs.
- Durable operations remain on disk until acknowledged. Account checks precede writes; every read/update/delete is owner filtered. Retried inserts use stable primary keys. Water/meal-plan IDs are deterministic across devices.
- Row-level compare-and-set guards reject conflicting updates/deletions. Partial batch failures remain queued; replay recognizes already-applied rows. This is NOT a server transaction across all tables. Initial conflicting profiles require explicit review. Both versions remain in the recovery journal.
- Migration archives old queued operations, normalizes record UUIDs and preserves latest local snapshots. No queue reset or silent loss on network errors.
- Profile writes allowlist measurement/target columns and never submit subscriptions, VIP flags, roles or points. Legacy onboarding RPC/REST writes were removed so they cannot race the durable queue or log misleading success.
- Workout calorie aliases now map correctly to deployed calories_burned and restored dashboard totals. Exact local seconds are preserved when the corresponding cloud row matches.
- Challenge membership now uses existing challenge_progress, with stable join IDs, unchanged existing progress, server acknowledgement and account-scoped cache. Participant queries omit the nonexistent profiles.last_active field.
- Previously committed safe-area login artwork sizing, persisted global light/dark appearance, AI body-reading timeout and selected-client coach-award guards are retained. This turn did not redesign screen layouts or branding.

## Existing backend limits

- exercise_logs has duration_min, not duration_sec. Fresh-device restoration has whole-minute precision. Exact second restoration requires a reviewed backend change.
- Profile water-goal preferences, avatar URI and other columns absent from deployed profiles remain device-local. The adapter does not claim they are remotely persisted. Chat/points/badges are outside this personal snapshot transport.
- Whole-document deletion through the transport is unsupported and remains an explicit queued error; individual food/exercise/weight/sleep records reconcile by stable IDs. Account deletion still requires the unavailable delete_user server contract.
- Duplicate dated water/meal-plan rows fail for review rather than being destructively merged.
- A full pull is bounded to 10,000 rows per table; exceeding it fails without discarding records. Large-history performance and multi-device stress need further tests.
- Table presence and HTTP200 do not establish live RLS, write policies, coach assignments or backend server-side authorization. Test A/B users and assigned coach in staging.
- Missing coach export/award and account-deletion contracts remain missing. Personal sync adaptation does not implement those privileged operations.

## Required configuration

Public client configuration already exists in EAS profiles:

```text
EXPO_PUBLIC_SUPABASE_URL=https://yswkyjfsxsbmshliphet.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<the configured public project key>
```

Use `.env.example` for local setup. Never put service_role/sb_secret, AI provider, Pesapal merchant or email secrets in the mobile bundle or EXPO_PUBLIC variables. The exposed privileged keys need owner rotation. SMTP/reset redirects, AI service secrets, Pesapal sandbox/IPN settings and remote-push Firebase configuration require backend/platform verification; they are not necessary merely for a local-reminder APK to compile.

## Reproducible APK build

Use Node22.14.0. Run from the source root:

```bash
npm ci
npm run verify:build
npx expo install --check
npx expo-doctor
npm run export:android
npx eas-cli@24.11.0 login --device
npx eas-cli@24.11.0 whoami
npx eas-cli@24.11.0 build --platform android --profile preview
```

The preview profile uses internal distribution and android.buildType=apk. It produces an installable APK; production intentionally produces an AAB. EAS project `9f230f51-cb8a-4490-9262-42e33b5448cf`, account `tbarks`, slug `WeGoFit`. Reuse the existing signing credentials; do not replace the keystore. Check the highest distributed Android code before submission; 17 exceeds known distributed code16. Record EAS build ID, source SHA, APK SHA256 and signing certificate after compilation. No Play publication is authorized.

Generated android/ios directories, local environments, keys, dependency folders and bundles are excluded from the source upload. EAS managed prebuild regenerates native files from app.json. A locally generated template/debug signing certificate is not suitable for updating the existing distributed APK.

## Mandatory release gates still open

1. Install the newly compiled exact APK and verify login artwork, safe areas, theme toggle, onboarding wheels, pricing, keyboards, navigation and all screen states. Current source changes have not passed compiled visual testing.
2. Verify real Start/Pause/Resume/Finish, repeated taps, stationary GPS drift, known-route distance and steps on an Android14/15 device. The current engine deliberately pauses in background/navigation; continuous screen-lock/background tracking is unfinished.
3. Perform live isolated personal sync create/edit/delete/offline/restart/replay/conflict tests with normal user tokens; verify A/B data isolation and coach role/assignment protection. Doubles and embedded SQL tests do not certify deployed policies.
4. Complete account deletion, missing coach actions/export/award, community reward authority and remaining mock/placeholder reconciliation before claiming the entire app is functional.
5. Test password-reset email delivery/deep link/session restoration, sandbox payment settlement/IPN idempotency/trial-vs-paid entitlements, AI endpoints and real notification delivery.
6. Reconcile dependency security advisories. Previous npm audit had 0 critical,20 high,15 moderate; this task did not run audit fix --force or claim those findings resolved. Upgrade compatibility and controlled build inputs remain release work.
7. Obtain client acceptance of supported tracking behavior and remaining scope. Prepare signed artifact, installation instructions, changelog and rollback before handover.

Raw logs and sanitized API metadata accompany this source package. No production schema changes or production data writes were made during these checks.
