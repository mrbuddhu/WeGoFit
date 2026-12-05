# WeGoFit — Final delivery repair and acceptance plan

Prepared 15 October 2026 (Asia/Karachi). **Decision: NOT READY FOR HANDOVER.** This is a concrete execution and release-control plan, not a statement that the listed repairs or tests have passed. No engineer can guarantee an application has zero bugs. The enforceable target is: all agreed client requirements accepted on the exact release artifact; no unresolved Critical/High defects; mandatory security, backend, native and lifecycle tests passed; residual lower-severity risks recorded and approved.

## 1. Authoritative baseline and evidence

Working source: `work/`, version 1.0.5, Expo 53.0.27, React Native 0.79.6, Hermes, Android package `app.wegofit.mobile`. Start from commit **519d357** (explicit login image dimensions). Do not overwrite it with build 14/16 source or an old 1.0.2 patch. Pin the full SHA with `git rev-parse HEAD` before implementation.

Build 16: EAS ID `b57a1035-372b-44ef-9f4f-efb48c089734`, uploaded source commit `bad3dcd702782514ea4e37115fa3750faccc2e02`, code 16. Dashboard: https://expo.dev/accounts/tbarks/projects/WeGoFit/builds/b57a1035-372b-44ef-9f4f-efb48c089734. User reports opening the downloaded APK; their two phone images show severely enlarged/cropped login artwork, without the login controls visible. This is **user-reproduced evidence**, not an independent emulator reproduction or a formally verified APK identity. Obtain installed versionCode and APK hash before closing the defect. Build 16 must not be delivered as the final client release.

The later repair at 519d357 changes login artwork from percentage width/aspectRatio to explicit square viewport dimensions and releases its loading overlay on image failure. Existing tests and export pass. **The sizing hypothesis is not yet confirmed by Android visual testing.** If the next compiled screen still fails, inspect measured native Image/container bounds and asset resolution rather than repeating guessed sizing patches.

Fresh review inspected the current reports, recovered October 11 master plan, screen catalogue, auth/theme/workout/reminder/sync code and coach/community controls. Fresh inbox search found four matching Aryabhatta messages, newest October 13; rendered UIDs 225, 226 and 220 were read. Eight October 15 WhatsApp images were inspected earlier and their traceability report re-read. Current phone images supersede claims that the opening screen works. The original Word-review attachment was extracted in earlier work but was not re-extracted in this review; obtaining its full text and inline references remains a baseline task. Historical original archives and audit reports are not all presently independently re-hashed/re-inspected. This plan does not claim every source line, every archive, or live backend has been audited again.

Evidence already available: **128 unique assertions** passed, TypeScript/lint/config checks and Hermes export passed after 519d357; fresh Expo Doctor passed 18/18 before that small source-only repair. TypeScript uses `checkJs=false`, so it is not full JavaScript type verification. Embedded SQL and native/API doubles do not certify the live server or Android sensors. Local HTML/JS returned HTTP 200; cloud-browser localhost access was blocked, so no current visual UI certification exists.

## 2. Requirement precedence and client acceptance register

Precedence: latest explicit client instruction → earlier unsuperseded requirement → verified repairs → historical suggestions. Preserve screen structure, typography, feature identity and approved branding. Light mode is the default; latest WhatsApp instruction requires retaining **both light and dark**. October 13 permits Badges/Rewards on Profile or a dedicated page, superseding the earlier mandatory relocation proposal. Keep Squad as a visible tab, not only a hidden route. Remove Videos entirely, without placeholders. No silent scope reductions.

Statuses: SOURCE = implementation present but acceptance incomplete; OPEN = unfinished; FAILED = observed failure; BLOCKED = external test/access missing. SOURCE is not PASS.

| ID | Client requirement | Current evidence/status | Required acceptance |
|---|---|---|---|
| CR01 | Full supplied login/signup cover photo | FAILED in downloaded APK; source sizing repair awaiting native test | Entire square photo visible without distortion; inputs and Sign In reachable; no permanent image overlay |
| CR02 | Approved light palette and usable dark mode | Light SOURCE; dark OPEN (`getTheme` ignores state) | Persisted Light/Dark selection changes all screens, modals, keyboard-adjacent surfaces and system bars; light default |
| CR03 | Remove all Videos/YouTube | Home shortcut/source references removed | No retained tab, route, button, URL or coming-soon content in production UI/bundle |
| CR04 | Retain Squad | SOURCE: visible NAV_TABS registration restored | Every bottom tab and Home shortcut works; Squad feed/challenges use authorized real records |
| CR05 | Africa primary, Quick Pick and Food Search | SOURCE: default/local catalogue; real API BLOCKED | Correct default, search/portion quantities, persistence, honest failed/missing nutrition states |
| CR06 | Reliable AI calorie/nutrient search | Parser validation/auth present; timeout gap found | Bounded authenticated requests, validated nutrients/portion units, no fabricated zero values or fake success |
| CR07 | Water displayed/logged in litres; Edit Goal works | SOURCE/tests scoped | Goal and increments in L; save/restart/offline/second-device consistency; zero floor |
| CR08 | All training modes, especially Resume and run/walk steps | Model tests only; repeated phone failures | Every advertised option starts/resumes, counts intended metrics and saves exactly once on real device |
| CR09 | Indoor time/calories without GPS | SOURCE tracking contracts | GPS denied/off still permits indoor workout; calorie estimates remain coherent and labelled |
| CR10 | Correct background timer/movement | OPEN: explicit background auto-pause remains | Agreed background session contract, native tracking and physical screen-lock tests; no mixed paused/live metrics |
| CR11 | Declutter Home, show customer photo | SOURCE route/avatar changes | Prioritized daily summary; customer avatar/initial, never coach photo as user identity; accessible photo editing |
| CR12 | Profile logo/avatar spacing and photo upload | Header SOURCE; local photo only | No overlap/crop; picker cancel/error; persistence; private cloud upload across devices |
| CR13 | Pricing stays inside cards; correct trial labels | SOURCE shared prices/flex bounds | USD/UGX and monthly/yearly fit 320–430 dp and large fonts; trial never labelled paid monthly |
| CR14 | Remove duplicate coach identity text; chat keyboard | Duplicate SOURCE; keyboard unverified | One header, composer visible with multiline keyboard and all send/error/offline states |
| CR15 | Password reset without old-password loop; signup escape | SOURCE recovery/back routing | Cold/warm recovery succeeds without forgotten password; expired/reused link errors; existing-email Back/Login usable |
| CR16 | Coach account login and reset emails | Live BLOCKED | Intended coach account authenticates with server-assigned role and receives usable reset links |
| CR17 | Payment UX/store assessment | Checkout redirect observed by user only | Sandbox settlement/IPN, cancellation/error/return, server entitlements, distribution-specific policy decision |
| CR18 | Notifications/reminders | Four schedules SOURCE; delivery unverified | Enable/disable/denial/logout/reboot/timezone; agreed local/remote events delivered on device |
| CR19 | Launcher logo fits | Source assets present; mask test pending | Samsung squircle and circle mask show whole approved mark; correct update icon |
| CR20 | Profile footer credit and browser link | SOURCE footer present | Below Delete Account: `Crafted with ❤️ @SanganakHQ`; opens https://SanganakHQ.com, wraps correctly |
| CR21 | Complete visible coach/client controls | OPEN placeholders/mock rankings | Every retained interactive control has real authorized behavior and error/loading/persistence tests |

## 3. Defect register and delivery consequences

Severity here describes delivery impact; security rows marked unverified must not be called proven live exploits.

| Defect | Severity / classification | Evidence in current source | Delivery consequence / task |
|---|---|---|---|
| D01 opening screen enlarged/cropped | High; user reproduced | Phone images; `SignInScreen.js:357–364`, old build lacks 519d357 | Blocks entry experience; V01 |
| D02 dark selector/palette absent | High; confirmed unfinished | `AppContext.js:16`, many hardcoded light colours, native Light setting | Explicit request unmet; V02 |
| D03 background pauses workouts | High; confirmed | `ExerciseScreen.js:386–396`; foreground pedometer dependency | Contract unmet; W02 |
| D04 actual Resume/steps/GPS accuracy | High; user reported/device-dependent | Screen screenshots plus model-only tests | Must reproduce on exact APK, instrument and fix; W01–03 |
| D05 point/badge ownership/authority | Critical release risk; source unsafe, live authorization unverified | Coach badge callback calls `unlockBadge`/`awardPoints` without selected client ID; local rewards in AppContext/community | Replace with authorized server transaction; S02/C03 |
| D06 privileged keys previously shared | Critical precaution; exposure established in conversation | No private values repeated here | Owner rotation and privilege review before delivery; S01 |
| D07 cloud deployment/security not proved | High; backend-dependent | Two supplied backend SQL files; actual project access denied earlier | Owner-run staging verification and A/B/coach tests; B01–03 |
| D08 unfinished coach actions | High; confirmed | CoachChallenges Create/Edit/End Early; dashboard Change Email/Suspend/Remove and demo reset | Implement agreed retained actions, no fake success; C01–02 |
| D09 mock rankings and unsupported marketing | High/Medium; confirmed source content | `MOCK_LEADERBOARD`; Profile Sarah testimonial and 500+ claim | Real data or remove unsubstantiated content with client decision; C03/V03 |
| D10 food request body timeout | Medium/High reliability; confirmed code gap | `shared.js:247` clears timeout before `res.json()` | Keep timeout through body parsing, bound retry; A01 |
| D11 SMTP/recovery/coaching delivery | High; backend-dependent | Source guards exist, real mail/recovery not certified | Separate delivery from app parsing; S03/C02 |
| D12 subscriptions/payment authority | High; unverified live | Client format logic cannot establish IPN/authenticity/settlement | Sandbox and server truth; P01 |
| D13 avatar only local URI | Medium; cross-device incomplete | Profile local picker/storage, Home avatarUri | Private Storage path/upload queue; B03 |
| D14 reminders/remote push | High if advertised; device/backend-dependent | Four daily reminder contracts; no verified remote push-token delivery | N01–02 |
| D15 dependency findings | High/Moderate; unresolved | Latest saved audit 20 high/15 moderate/0 critical | Reachability/compatible fixes and documented decision; S04 |
| D16 insufficient release evidence | High; confirmed process gap | Build/export passed despite opening-screen defect | Mandatory exact-APK visual and E2E gates; Q01–03 |

## 4. Execution sequence and task tickets

One engineer may execute these in order; independent tasks may overlap only after shared contracts are frozen. Estimates are focused engineering days, not elapsed delivery promises. Access, merchant review and physical testing can lengthen time. All tasks start OPEN unless explicitly SOURCE or EVIDENCE recorded. Each significant repair receives a small commit plus test evidence. No production deployment/Play publishing/protected-branch merge is authorized by this plan.

### Phase 0 — baseline and release controls

**R01 (High, 0.5–1 day; first):** inventory archives, attached Word review, all screenshots, previous reports and installed APK metadata; hash files; freeze 519d357 or a demonstrably newer working descendant. Reconstruct file-level original/repaired/patch comparison without blindly restoring older code. Record missing materials. Reconcile stale report statements that candidate16 is unsubmitted. Acceptance: one baseline SHA, asset SHA, APK/build-to-source ledger, CR01–21 with no unexplained omissions. Regression risk: accidental rollback. Tests: clean checkout checksum and old-fix reconciliation.

**R02 (High, 0.5–1 day; R01):** enumerate every screen/control/handler in client AND coach routes. Proposed output `qa/control-inventory.csv`: ID, screen/state, file/handler, expected behavior, auth scope, storage/backend, loading/error, offline/restart/repeated-tap tests, result/evidence. Audit hidden modals, gestures, Delete confirmations and duplicate dashboard workout lists. Do not call this plan's feature-family table a complete control census. Acceptance: every reachable interaction mapped to a test or deliberate client-approved removal.

### Phase 1 — security and authentication

**S01 (Critical, owner action + 0.5 day; R01):** owner rotates exposed secret/service-role credentials; inspect use/audit logs; ensure server functions use replacement secrets. Scan tracked source, git history, upload archive, exported JS/APK strings and report attachments for private credentials. Mobile retains only public project URL/key. Revoke/update sessions where needed. Never log tokens/passwords. Acceptance: signed rotation evidence, no privileged credential in client artifacts; old secrets no longer valid. Risk: provider downtime; coordinate rotation and rollback safely.

**S02 (Critical, 2–4 days; B01):** audit every exposed table/view/RPC/Edge Function and private Storage ownership. Use app_metadata or protected role/coach assignment tables; never user-editable metadata/email for privilege. RLS predicates and column privileges must prevent own-row role, subscription, points, award or progress escalation. Add explicit owner guards, safe search_path and EXECUTE grants to necessary privileged functions. Replace caller-selected foreign user IDs with checked assignment plus authenticated actor. Award points/badges via unique event/session ID transaction and server totals. Acceptance: A/B/coach matrix in section6 passes live staging; repeated awards do not duplicate; foreign target and forged role denied. Risks: legitimate coach access accidentally removed; fixtures test authorized path as well.

**S03 (High, 1–2 days; B01/S02):** files AuthContext, authStorage, supabase client, SignIn/PreAuth/GoFitRoot and native link config. Verify SecureStore migration including large tokens, interrupted migration, password cache removal, session refresh/expiry, logout and account switch. Distinguish confirmed signup, pending confirmation and existing-email results without leaking extra identity. Allow Back/Login from all pre-auth stages. Configure exact recovery/sign-in redirect URLs and SMTP/templates with owner; process cold/warm query/fragment recovery using the selected flow, then clear temporary recovery session. Confirm coach role for the intended account through server provisioning. Acceptance: T03–06, T17 and role tests pass; no forgotten-password requirement or local identity fallback. Risk: stale session restores wrong route/account.

**S04 (High, 1–3 days; R01):** npm audit reachability and versions against the committed lockfile; no `audit fix --force`. Treat build tooling risks explicitly. Unpatched braces/node-forge findings and Metro image-size callable API require vetted compatible patch or isolated SDK-upgrade branch; do not silence advisories or install incompatible majors. Test clean npm ci, diagnostics, export and native build after each resolved change. Acceptance: zero unresolved exploitable Critical/High paths; unresolved tool-only findings have documented evidence, controlled build-input mitigations and explicit release risk decision. Risk: SDK/native incompatibility; retain revertable baseline.

### Phase 2 — database contracts and durable synchronization

**B01 (High, 1 day + access wait; R01):** owner supplies scoped staging access/schema/functions/policy export for **yswkyjfsxsbmshliphet**. Inspect actual migrations before running supplied SQL; compare profiles/logs/workouts/subscriptions/challenges/feed/messages/support tables and functions to client payloads. Verify server deployment locations: Supabase functions versus any Netlify endpoints from actual source/config, not assumption. Acceptance: reviewed contract dictionary, owner/data type/unit/constraints/idempotency and deployed version for each endpoint. Never treat a different accessible Supabase project as this backend.

**B02 (High, 2–3 days; B01/S02):** AppContext/cloudSync/sync and backend contracts. Validate seconds/metres/kg/litres/nutrient fields; stable record and operation UUIDs; write-ahead queue persists before success; bounded retry, auth-expiry stop, poison/conflict recovery, tombstone deletes. Reconcile snapshot storage and relational logs used by coach/reports so no divergent truth. Date rollover/timezone and account isolation; database revision conflicts preserve both intent and recovery evidence. Acceptance: T07–10/T17 and cloud tests pass; 50 offline mixed operations replay once and match remote; no false 'synced' label. Risk: duplicate writes/conflict loss.

**B03 (Medium/High, 1–2 days; B01–02):** Profile/storage/export/deletion. Upload owned avatar to private Storage with validated format/size and retry; save object path/version rather than only local URI; refresh signed URLs; cancel leaves original; cross-device hydration. User and coach exports produce real files with correct scope and CSV formula escaping. Account deletion uses authorized endpoint, revokes applicable sessions, deletes/anonymizes owned records/files according to agreed retention, and handles queued data safely. Acceptance: A cannot fetch B; avatar/export restore on second device; isolated test-account deletion leaves no accessible residue. Never delete real production users in QA.

### Phase 3 — workout engine (highest functional priority)

**W01 (High, 1–2 days; R02):** unify catalogues and explicit capabilities in exercises/tracking/Train/Dashboard. Audit all 22 catalogue exercises plus any separately advertised outdoor running/cycling entries. Missing advertised running cannot be deemed present merely because Running in Place exists. Define canonical workout UUID, type, seconds, metres, step evidence, sensor quality, estimated calories and completion status. Timer is usable independently of GPS. Acceptance: each option maps to one tested contract and instruction set, no silent default classification; physical result for each option listed below. Risk: losing existing mode labels/instructions.

| Modes | Required tracking contract |
|---|---|
| Fast Walking el8, Power Walking el18; advertised outdoor runs | Active timer, independent pedometer and validated GPS; explicit unavailable/degraded sensor state |
| Burpees el1, Mountain Climbers el2, HIIT el3, Jump Rope el4, High Knees el5, Running in Place el7 | Timer/MET estimate without GPS; steps optional, never fake automatic repetitions |
| Bicycle Crunches el6, Squats el9, Glute Bridges el10, Push Ups el11, Lunges el12, Tricep Dips el14, Donkey Kicks el15 | Timer and truthful optional manual reps/sets if advertised; no location requirement |
| Plank el13, Yoga el16, Stretching el17, Foam Rolling el19, Breathing el20, Pilates el21, Sleep Prep el22 | Timer/estimated energy; no GPS or minimum-step completion requirement |
| Any outdoor Cycling entry discovered | Timer/GPS route/speed; steps not required; never confuse Bicycle Crunches with cycling |

**W02 (High, 3–6 days; W01/B02):** move session ownership above screen lifecycle; proposed controller `services/workoutSession.js`, native service adapter and checkpoints. Serialize idle→starting→active↔paused→finishing→finished commands. Permission dialogs must not auto-pause the session; timer/sensors initialize independently. Active duration derives from active segments, not JS tick counts. Save checkpoint atomically and recover interruptions. Prototype an SDK53-compatible native Android foreground service for session sensors/time and background location task, with required service types, visible notification and runtime permissions; verify installed package behavior before integration. Do not use periodic background jobs as continuous tracking. Remove existing AppState/navigation auto-pause only AFTER service proof passes. Force-stop is an interruption, not promised continued recording. Acceptance: T11–16; 20 rapid taps produce one session/subscription; no double timers; pause excludes all paused measurements; app navigation/lock preserves active session under supported OS conditions. Risk: battery/Android service restrictions; dedicated device validation required.

**W03 (High, 2–3 days; W02/S02):** inspect timestamped native step events to explain 'one step' reports and baseline subtraction; test hardware resets and resubscription. GPS: reject stale/invalid/uncertain readings, retain quality/rejection reasons, allow independently evidenced slow movement, prevent pause/reacquisition route jumps and expire stale status. Ensure old fixes cannot mutate finished sessions. Use weight/time/MET estimates consistently without artificial calorie discontinuity; preserve exact seconds in history/challenges, meaningful pace only. Server validates completion/awards, no client 'verified' privilege. Acceptance targets (proposed engineering criteria): 200 manually counted steps within ±10%; reference outdoor 500m within ±10% in good conditions; stationary10min ≤10m accepted movement and no distance award; timer ≤2s error over10min active time. Failure triggers investigation, not altered thresholds to force PASS. Estimated calories are not sensor-measured energy. Risk: over-filtering genuine walking or false awards.

### Phase 4 — client UI and feature completion

**V01 (High, 1 day + device test; R01):** verify 519d357 in compiled login screen. Capture image/container/scroll bounds at 320,360,393,430dp, safe areas and keyboard. Full picture must fit within explicit constraints; bounded max hero height may be needed to expose initial form. Preserve image and form, do not replace with generic branding. Treat pre-auth and onboarding absolute-background images separately and check loading/error overlay. Acceptance T01–02/T04/T19; no crop, no unreachable controls, no blank initial screen. Risk: assuming web layout equals native.

**V02 (High, 2–4 days; V01):** introduce shared semantic Light/Dark tokens/provider above auth/client/coach. Keep exact approved light palette. Restore coherent dark surfaces/text using original approved dark identity; keep orange/green/teal accents with accessible contrast. Migrate constants/styles and each screen/modal/chart/disabled/error state to theme tokens; do not blindly replace every hex, invert photos, or monkeypatch React Native components. Persist selection; default Light; expose functional selector in existing Settings area, consistent with requested feature. Configure native automatic appearance and synchronized status/navigation bars. Acceptance: T18–19 across complete route inventory, restart persistence, no light surfaces leaking into dark sheets. Risk: hardcoded colours and non-themed coach/auth provider scope.

**V03 (Medium/High, 1–2 days; V02):** Home hierarchy and own avatar; profile header, USD/UGX cards, wheel-versus-parent touch handling, Signup→Login, keyboard-visible coach composer, icon masks, footer credit. Retain repaired routes and duplicate-header removal. Remove unsupported testimonials/member counts or use substantiated client-approved copy; don't fabricate replacement claims. Acceptance: T02/04/19–22; UI snapshots in both themes at normal/large fonts; touch targets/readability; no unrelated redesign.

**F01 (High, 1–2 days; B02/V02):** complete nutrition/manual entry/Quick Pick, portion math/macros, meal planner schema and save/edit/delete; water goal and increments; sleep time boundaries/overnight duration; weights/goals/dashboard/progress totals and dates. Cross-account and restart/offline behavior for every saved feature. Acceptance: T07–10/T23–25. Risk: unit conversion and timezone duplicates.

### Phase 5 — coach, community and rewards

**C01 (High, 2–3 days; S02/B02):** implement challenge Create/Edit/End Early via authorized backend, stable metric/unit/lifecycle constraints and repeated-tap/idempotency guards. Replace preset participant totals and mock leaderboard with authorized records. Joining must not reset progress; editing cannot corrupt current participants; end timestamp determines eligibility. Server computes totals/awards. Acceptance: T26–27 and two-client concurrent tests. Risk: local/cloud disagreement and repeat rewards.

**C02 (High, 2–4 days; S02/B02/N02):** implement assigned-client details/messages/motivation/support/settings/email change/export/suspend/remove. Distinguish removal of coach assignment from permanent deletion; do not guess destructive semantics. Server handles privilege checks, audit and retention; email change via Auth confirmed workflow. Delivered status only after accepted/persisted message, receipt separate. Production demo reset must target an explicitly isolated demo environment; never clear real data. Acceptance: T28–29 and R02 census. Risk: destructive action scope; no production QA writes.

**C03 (Critical/High, 1–2 days; S02/C01):** coach badge request includes selected target UUID, actor and idempotency event; transaction verifies assignment and awards correct account exactly once. Remove client-granted authoritative points/badges/rankings. Server-backed feed/likes unique per user/post; comments, edit/delete and challenges use auth ownership and concurrency-safe counts. Hide no unfinished required feature to create appearance of success. Acceptance: T26/28/30 and privilege matrix. Risk: changing reward rules must retain already-earned legitimate history.

### Phase 6 — AI, payments and notifications

**A01 (High, 1–2 days; S02/B01):** shared nutrition/AI coach/meal-plan request helper retains cancellation timeout until body read and validation finish; bounded payload/response sizes; auth, 401 refresh policy, 429 retry-after, quota, timeout, malformed output and disposal handling. Backend rate limits/usage limits/provider secrets; validate nutrient/portion output and distinguish estimated from sourced data. Conversation history belongs to user; template fallbacks must be labelled instead of portrayed as real AI or guaranteed human follow-up. Acceptance: T23/T28/T31 including headers200/body stalls, incomplete JSON and offline resend exactly once. Risk: silent templates/fabricated nutrition.

**P01 (High, 2–3 days + merchant access; S02/B01):** inspect Pesapal order/credential/IPN deployed source; server chooses product/currency/amount, checks provider transaction status on notification/return, validates ownership and idempotent activation. Never activate from client success URL alone. Trial eligibility/expiry server-owned; trial never monthly; annual upgrade and existing paid entitlement preserved. Handle pending/failure/cancel/refund and reconnect. Sandbox only for QA. Confirm intended direct APK versus Play/store sale before policy/billing design; no blanket compliance assurance. Acceptance T32–33, forgery tests, sandbox receipt+DB ledger+entitlement evidence. Risk: accidentally real merchant charges or wiping paid status.

**N01 (High, 1 day + device wait; S03):** verify existing local reminder manager four daily schedules08:00/12:30/18:00/21:00. List event-specific client complaints; determine whether water/sleep/workout/coach reminders are required beyond those four. Channel-before-permission Android13+, enabled state only after schedulespersist; no duplicates after toggles; logout/account-switch cancellation; reboot/timezone tests. A temporary one-minute QA reminder proves delivery, then is removed from release. Acceptance T34, real timestamped receipt—not just schedule IDs. OS delays and battery restrictions must be measured/documented, not promised exact-to-second.

**N02 (High if remote events advertised, 1–2 days; C02/S02):** Firebase package-matching configuration, Expo project token registration and token ownership; backend authenticated send with rate controls; receipt/error handling and logout cleanup. Notification taps route to permitted records without exposing foreign data. Keep merchant/FCM credentials server-side. Acceptance T35 remote coach message received while locked/backgrounded and token revoked on logout. Risk: wrong Firebase project or stale account tokens.

### Phase 7 — QA, performance and release

**Q01 (High, 1–2 days; above contracts):** retain128 scoped tests; add behavior/component tests using a compatible pinned renderer/React Native Testing Library and critical controller/network/security tests. Add native E2E tests in supported emulator/CI using permission/keyboard/background actions. Source-regex assertions alone are not new behavior coverage. Restore known wrong layout as negative fixture to prove tests detect it. Acceptance: failing-before/passing-after evidence for D01–04/D05/D10; all retained interactions have test IDs. Tests with doubles remain labelled.

**Q02 (High, 2–3 days + testing access; repaired candidate):** install exact signed APK on SamsungA71 Android13 and an Android14/15 device/emulator; test second screen size plus fontscale1.0/1.3/1.5, offline/slow network, both themes, notificationdenial, GPSdisabled, restart/update/freshinstall. Emulator route injection tests calculations only; physical steps/GPS/lock tests required. Full visual/control census, crash logs, warm/cold launch and repeated navigation; performance baselines for low-end phone, network duplication, leaked subscriptions and30min workout battery. Proposed budgets: interactive cold start≤5s, ordinary navigation≤500ms, zero unbounded memory/subscription growth across20 route/sessioncycles; measure device conditions, revise legitimately before acceptance, never invent numbers. Acceptance section7 gates.

**Q03 (High, 0.5–1 day; all mandatory QA):** sourcefreeze, signing/version/permissions review, preview releasecompile, exact artifact regression and handover packaging. Any change after freeze invalidates impacted evidence; rebuild/retest those flows. AppStore/iOS compatibility review is not iOS certification. Acceptance: final artifact SHA/version/certificate/source match; documented changelog, QA report, rollback/migration notes and credentials delivered by secure owner channels, not report.

Estimated total scope: roughly **four to eight engineer-weeks** if all retained unfinished backend/native features need implementation, plus access/testing time. This is provisional; R02/B01 can narrow it. It is not a claim that one more EAS build will deliver the product.

## 5. Safe Supabase authorization test matrix

Use isolated staging accounts A and B (ordinary users), coach C assigned only to A, unassigned coach D if available, and no-session anon. Use real JWTs obtained through normal Auth, never a service key as the client. Create fixture records with unique run IDs; clean up only those fixtures. Inspect deployed policies, views, constraints and grants before testing. Do not grant global access to make a failed test pass.

| Actor / operation | Expected result and required evidence |
|---|---|
| A CRUD own diary/workout/profile and avatar | Allowed valid fields; saved row/object carries A ownership |
| A select/update/delete B or inject B UUID | Denied or no visible row; B data unchanged, response plus independent read |
| A update own role/entitlement/points/badges/progress | Denied even though row ownership is A; server-only fields unchanged |
| A invoke coach actions/account-delete B | Denied; no audit success or changed B account |
| C read assigned A; read B/unassigned clients | Only assigned rows permitted; never unrestricted list/export |
| C award badge A twice concurrently | One badge/one ledger increment; correct target, actor and event |
| C award B or spoof actor/assignment | Denied, B and coach totals unchanged |
| Anon and expired/revoked ordinary session | Sensitive APIs/Storage denied; no privileged definer escape |
| Payment return with forged amount/product/user/status | Rejected; no active subscription without provider-backed settlement |
| Concurrent join/like/workout-finish/retry | Stable unique row/event, no reset of earned progress or doubled counts |
| Deleted/suspended session performs sensitive operation | Policy/session enforcement matches documented revocation guarantees |

Owner can run read-only catalog inspection: exposed tables/RLS flags via pg_class/pg_namespace; policies via pg_policies; grants via information_schema table/column privileges; functions via pg_proc/pg_get_functiondef and ACLs; views via pg_views and security_invoker metadata; constraints via pg_constraint. Export deployed Edge Function source/config and Storage policies as well. A schema dump alone is not functional authorization evidence.

## 6. Test and acceptance matrix

All tests below are **NOT TESTED on the final artifact** unless a future evidence row explicitly says otherwise. Automated model passes may be attached as supporting evidence only. Each record includes commit, APK hash/code, device/OS, theme, timestamps, account fixture IDs, steps, screenshots/logs, expected/actual, PASS/FAIL/BLOCKED and responsible ticket. A blocked mandatory test means NO-GO.

| Test / owner / severity | Preconditions and exact steps | Expected result / failure criterion / evidence |
|---|---|---|
| T01 V01 High | Fresh install; cold launch at320/360/393/430dp; wait10s | Full image fits; login controls reachable; no stuck overlay. Any crop/block FAIL; screenshot and native bounds |
| T02 V01/V03 High | Scroll login, focus email/password, rotate supported window/fontscale; image-load error fixture | Inputs/buttons reachable above keyboard; failed image does not block. Screen recording |
| T03 S03 High | New testemail signup; confirm; restart; login/logout; expired token | Correct pending/session state, no local fakeidentity; Auth/DB logs |
| T04 S03/V03 High | Existingemail signup through all steps; AndroidBack and Login action | Reach login without forceclosing; draft safe; video |
| T05 S03 High | Reset for ordinary and coach account; open link with app killed then running | Newpassword form, no oldpassword; login succeeds; redacted mail/link logs |
| T06 S03 High | Expired/reused/malformed recovery, cancel, revokedsession | Honest error/retry; no bypass or dashboard leakage |
| T07 B02/F01 High | Create/edit/delete all diarytypes online; restart and login seconddevice | Exact normalizedvalues/IDs/deletes cloudpersist, screenshots+rowdiff |
| T08 B02 High | Offline50 mixedwrites; restart; reconnect/retrytwice | Queue survives; exactlyonce resulting rows; no false synced |
| T09 B02 High | Server500/401/conflict/journalwritefailure/bodytimeout | Bounded retry/auth recovery; pendingintent retained; no fake success |
| T10 B02/F01 High | Log around midnight; change timezone; conflicting edits from2devices | Agreed datebucket/revisionrules; no lost/doubled logs |
| T11 W01/W02 High | Everycatalog option Start/Pause/Resume/Finish/Save/Discard | Correctmetrics andsingleUUID save; zero sensorrequirement forindoor;22mode checklist |
| T12 W02 High |20rapid Start/Resume/Finish taps; navigateaway/back; callbacksarrivelate | One session/timer/sensor set, no latewrite; eventlog |
| T13 W03 High | Phone stationary10min; GPSenabled indoors/outdoors | ≤10m accepted drift/noaward; stalefix unavailable; metrics+raw/rejectedfix logs |
| T14 W03 High | Walk200countedsteps and measured500m route; pause2min/resume | Within proposed±10%; no pausegapdistance; timeractiveonly |
| T15 W02 High |10minactiveworkout, lockscreen/background5min, return | Active duration≤2s error; intended sensorupdates survive; foregroundnotificationvisible |
| T16 W02 High | Processkill duringactive; relaunch; OSforce-stop separately | Restorecheckpoint/interruptedstatus; no fabricated unseenmovement; safeFinish |
| T17 S03/B02 High | LoginA, offlinependingwrites, logout, loginB, reconnect | NoA data/messages/notifications injected intoB; queue ownership preserved |
| T18 V02 High | ToggleLight/Dark onclient+coach+auth; restart | Allsurfaces/systembars reflectselection; defaultLight; imagesnotinverted |
| T19 V02/V03 High | EveryR02screen/modal in2themes/fontscales/2sizes | No clipping/overlap/hiddencontrols; readable contrast/taptargets; screenshots |
| T20 V03 High | USD/UGX monthly/annual; active trial/paid/expired | Fullpricewithinbounds; trialnotmonthly; no misleadingentitlement |
| T21 V03/B03 Medium | Pick/cancel/replacephoto; restart/reinstall/seconddevice | Ownphoto persistsprivately; otheraccountcannotread |
| T22 V03 Medium | Samsung/circlelauncher; footerlink; allbottomtabs+Home shortcuts | Wholemark; Squadvisible; noVideos; browserlinkcorrect |
| T23 A01/F01 High | QuickPickAfrican defaults, manualportion, AIvalid/malformed/missing/stalledbody | Correctunits/nutrients; no inventedzeros; timeoutsettlesUI |
| T24 F01 Medium | Watergoalvalid/invalid; increments/decrements/restart/offline | Litresconsistent, nonnegative, cloudmatches |
| T25 F01 Medium | Sleepovernight/daylightsaving/invalidduration; weights/goals/progress | Correcttimeunits/validation; no bogus statistics |
| T26 C01/C03 High | A/Bjoinchallenge; concurrentprogresslikeupdates; edit/end asC | Authorizedrealcounts/lifecycle, noreset/duplicateawards |
| T27 C01 High | CoachCreate/Edit/EndEarly; ordinaryuserattempt | Authorizedpersistedchanges; othersdenied; drafts survivefailure |
| T28 C02/C03 High | CmessagesA/awardsA; repeat; attemptB | Correcttarget; persistedmessage/awardonce; no false delivery |
| T29 C02/B03 High | Support/export/emailchange/suspend/remove isolatedfixture | Defined authorizedbehavior; exportreal; destructive scopeconfirmed |
| T30 S02 Critical | Run complete A/B/C/anon privilege matrix | Everyunauthorizedoperation denied; independentDBverification |
| T31 A01 High | AI401/429/500/offline/bodyhang, switchaccounts/unmount | Boundedcancel/retry; noforeignhistory or fakecoachreply |
| T32 P01 High | Pesapalsandbox success/pending/fail/cancel/browserreturn | Onlyverifiedsettlement activates; receipt+DBmatch; no realcharge |
| T33 P01 Critical | Forgedreturn, amounttamper, repeatedIPN, expiredtrial/paidupgrade | Noescalation; exactlyonce; legitimatepaidentitlementpreserved |
| T34 N01 High | Permissiondeny/grant; QA1minreminder; enabletwice/off/logout/reboot/timezone | Realreceipt, no duplicates/disableddelivery/accountleak; schedule+timestamps |
| T35 N02 High | Servercoachmessage whilelocked; taptarget; logout/tokenrevoke | Realremote delivery; correctauthroute; revokedtokenremoved |
| T36 Q02 High |20route/sessioncycles and30minworkout; slow/offline network | No crash/leak/unboundedrequests; timing/memory/batterymeasurements |
| T37 Q03 High | UpdateprevioussignedAPK preservingdata; cleaninstallcurrent | Certcompatibility, migrationcorrect, saveddata/entitlementsretained |

## 7. Build and handover gates

Gate0: R01/R02 complete, requirements frozen, no missing client item treated as passed. Gate1: code/backend tasks and critical behavior tests pass; remaining external dependencies resolved or explicitly accepted as changed scope. Gate2: compiled diagnostic candidate passes native UI first-launch, login, keyboard and both-theme smoke before wider QA. Gate3: complete T01–37 and control inventory pass in staging/device environments; all Critical/High defects closed. Gate4: release source freeze, clean build and exact-artifact regression. Gate5: client acceptance, secure handover, rollback package. Until Gate5: NOT READY FOR HANDOVER.

Do not call a diagnostic APK final. Use a dedicated development-client profile when implementing native services (current development profile sets developmentClient:false, so it is not presently that tooling). Keep preview as release-mode installable APK. Reuse existing remote signing certificate and package ID. Next code must exceed EVERY distributed/store code; verify it, do not assume17 unused. Keep1.0.5 or bump according to approved release identity, with package/app agreement.

Commands from frozen source, Node22.14.0:

```bash
npm ci
npm run verify:build
npx expo install --check
npx expo-doctor
npm run export:android
npx expo config --type public
npx eas-cli@24.11.0 whoami
npx eas-cli@24.11.0 build --platform android --profile preview --non-interactive --no-wait
npx eas-cli@24.11.0 build:view <returned-build-id> --json
```

Inspect config output privately; public keys are public but do not dump other configuration/credentials into reports. Clean prebuild in a disposable clone validates generated Manifest/permissions/plugins; platform folders are excluded from managed EAS upload. Add/remove native permissions ONLY to match implemented capabilities. APK contains no test credentials/debugoverlays/demo mode or unproven backgroundclaims. Hermes tests include release minification. Preview remains android.buildType=apk; production is AAB and is not the handover APK. No OTA capability currently; changing native modules requires a rebuild. Pin vetted CLI and dependencies after compatibility testing rather than updating during release.

After compilation: obtain artifact; SHA256; package/version; signing certificate SHA256; permissions; submitted commit; build logs. Install EXACT artifact, never test one APK then deliver a different rebuild. Any rebuild has a new hash and needs targeted regression plus mandatory smoke. EAS compilation can finish while backend tests are blocked: that is BUILD READY, not RELEASE READY.

Handover bundle: final APK/link/hash, matching source/lockfile/commit, build/environment instructions without secrets, CRacceptance matrix, complete control inventory, QA evidence, changelog, schema/EdgeFunction deployed versions, owner credential/signingcustody, dataretention/privacy notes, support/rollbackinstructions. Use backwardcompatible migrations and backup verified before authorizedproduction rollout; oldbinaryrollback cannot safely undo destructiveDBchanges. Storepolicy/DataSafety review and AABsubmission are separate authorized steps.

## 8. External dependencies and practical testing route

Current environment can edit/run source checks and submit EAS; it lacks a usable connected Android emulator/phone and authorized client Supabase project. Cloud-browser localhost is blocked. Appetize earlier exposed only limited olderAPK screens and did not certify current candidate. Try a supported emulator/CI/Appetize upload with exact newartifact for UI; if unavailable, user runs guided phone checklist and shares redacted video/bugreports. PhysicalGPS/steps cannot be certified by simulatedroutes or sourcecode.

Required access/evidence: client owner staging schema/RLS/EdgeFunctions/SMTP and scoped auth; twoordinaryaccounts and assignedcoach; merchant sandbox/config/IPNlogs; Firebase/projectsendcredentials if remotepushrequired; A71physicaltesting and Android14/15device; exact distributiontarget and destructivecoachactionsemantics; substantiatedmarketingcopy; native background prototype. Publicanonkey is not sufficient to inspect or administer backend. Do not ask user to pasteprivilegedkeysinto chat orembedthem.

Official references reviewed: Expo pedometer docs explicitly state background updates are not delivered (also stated in installed SDK53 package source); Expo Location background support requires actual native configuration/task support; Supabase native email links require configured redirect/OS routing and session handling; Expo internal distribution uses installable APKs. Requested v53 docs URLs currently redirected to latest docs, so use installed SDK53 source and compatibility checks for exact APIs; do not install the latestrecommended nativeversion blindly.

- https://docs.expo.dev/versions/latest/sdk/pedometer/
- https://docs.expo.dev/versions/latest/sdk/location/
- https://supabase.com/docs/guides/auth/native-mobile-deep-linking
- https://docs.expo.dev/build-reference/apk/

**Immediate execution order:** R01/R02 → V01 native repro/repair proof → V02 both themes; in parallel where safe B01/S01 → S02/B02; then W01–03, retainedfeatures/coach, AI/payment/reminders; diagnosticAPK fullQA; finalfreezebuild andexactAPKregression. No replacementfinalAPKsubmission is performed by this planning document. The next concrete milestone is a visually verified login/both-theme candidate, not another unchecked client delivery.
