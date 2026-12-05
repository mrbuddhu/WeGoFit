# Client screenshots and email reconciliation — 15 October 2026

All eight supplied images were opened and visually inspected. Messages overlap substantially; eight images are not eight independent defects. The images contain older $20/month and $192/year labels and no visible build number, so they cannot establish the condition of the current candidate.

Baseline for this review: source commit **1e29d7a376aa8cdd271b0efe7c0ad3cab28cf3ae**, candidate version 1.0.5 / Android code 16. Source repairs were executed. Historical note superseded: candidate 16 was submitted as build b57a1035-372b-44ef-9f4f-efb48c089734. The user subsequently reproduced a severely cropped login screen in the downloaded app. Later sizing repair 519d357 has not been native-visually verified or rebuilt. See FINAL_DELIVERY_PLAN.md. Build 14 finished successfully; build 15 was canceled before final requirement reconciliation. No final/client-ready release is certified.

## Screenshot traceability

| Image | Request / observation | Source assessment and action | Verification status |
|---|---|---|---|
| Screenshot_20261015-023817.jpg | Full cover photo; retain dark mode; notifications failing; running/activity inputs hard to find | Duplicates 023815. Login photo moved into scroll flow above inputs. Dark mode is a new request beyond the prior light-palette email. Activity catalog exists, but visibility and sensor operation require native review. | Cover source repaired; dark incomplete; device behavior unverified |
| Screenshot_20261015-023815.jpg | Same full-picture/light-and-dark/reminder/activity requests | Full-square contained login photo no longer sits behind the form. Existing dark state does not change the palette because getTheme ignores it. Do not expose an ineffective switch or call this finished. | Source repair / open feature requirement |
| Screenshot_20261015-023812.jpg | Repeated crop example and reference to overlapping profile/photo option | Same photo/header defects; deduplicated. | Same statuses as rows above/below |
| Screenshot_20261015-023810.jpg | Profile logo/avatar overlap; add picture option | Reserve header space for logo before avatar. Profile already uses ImagePicker/local durable photo copies; physical picking and cross-device cloud photo availability are not verified. | Header source repaired; photo runtime/cloud tests pending |
| Screenshot_20261015-023807.jpg | Profile subscription overflow plus avatar overlap | Bound price columns with flex/minWidth/maxWidth/shrink and fit numeric price text. Shared checkout prices replaced stale values earlier. Server merchant amounts still unverified. | Source repaired; narrow-screen/font-scale visual tests pending |
| Screenshot_20261015-023803.jpg | Repeated coach name/role header | Removed repeated coach identity inside WelcomeMessageBubble; keep the actual screen header. Greeting and message content retained. | Source repaired; compiled visual test pending |
| Screenshot_20261015-023801.jpg | Home should display customer photo with photo-setting access | Home now displays profile.avatarUri, otherwise customer initial; photo opens Profile. Replaces misleading coach photo used for customer avatar. | Source repaired; native picker persistence tests pending |
| IMG-20261015-WA0000.jpg | Full-size example of overflowing annual/monthly profile cards | Same pricing defect, not a separate issue. | Source bounds repaired; visual evidence pending |

## Consolidated email requirements

Latest matching messages in business inbox remain 13 October 2026, UIDs 225/226; no newer matching message found in the search. Their rendered text was read again. No email was sent.

| Requirement | Current state |
|---|---|
| Remove Videos/YouTube and placeholders | Home shortcut removed; stale AI suggestion changed to training options; stale legal reference removed. No source YouTube/video route identified in review. |
| Retain Squad tab | Squad restored to NAV_TABS and visible navigator registration, using existing icon and styling. Home Squad shortcut correctly routes to Squad. |
| Africa primary food list / Quick Pick / Food Search | African default found in AddFoodModal; existing local lists retained. AI nutrition parser now rejects missing, negative, nonfinite and implausible values, accepts valid zero calories, and requires signed-in requests. Real provider nutritional accuracy/quota remains unverified. |
| Water in litres | WaterWidget displays litres and saves water_goal_litres; cup counts are internal quarter-litre visualization, not primary labels. Existing behavioral goal tests pass. |
| Workouts remain paused; step tracking; indoor without GPS | Resume/race/timing/model tests pass; indoor requirements do not demand GPS. Continuous background tracking remains deliberately unimplemented, and real steps/GPS need phone tests. Do not mark completed solely from model passes. |
| Provided login/signup artwork | Provided asset retained. Login crop/overlay source repaired; signup welcome/measurement screens need visual confirmation. |
| Approved light palette | Present in constants, screens and native configuration. Full visual consistency has not passed. |
| Keep dark mode as well | Newly identified from supplied chat images. Existing theme function always returns light colors; hardcoded screen styles require a full themed-style audit and both-theme regression. OPEN; not silently treated as met. |
| Declutter Home | Current daily-stat layout retained; removed unnecessary Videos shortcut and corrected related navigation. Approval of final layout requires visual review. |
| Coach keyboard overlay | Android adjustResize and KeyboardAvoidingView exist; keyboard-on-device verification pending. |
| Reset password without current-password loop | Recovery form and guards have source tests; real email/deep-link completion remains unverified. |
| Coach login and reset emails | Server app_metadata role gate exists; live coach account assignment, SMTP and delivery require authorized backend access. |
| Payment redirects and store compliance | Pesapal candidate integration retained; sandbox settlement and store payment-policy assessment remain open. No real charge performed. |
| Notifications | Eight local reminder contract tests pass; actual Android delivery and remote push configuration not certified. Broad 'few things' complaint lacks event-specific logs. |
| Branding/icon and logo overlap | Profile overlap and duplicate paywall hero logo repaired in source; adaptive icon and typography need current APK screenshots on devices. |

## Evidence and limits

- **128 unique automated assertions passed:** previous 109 + eight build-config + five client-route + six nutrition-validation assertions.
- TypeScript syntax/config and selected ESLint/Rules of Hooks checks pass. checkJs=false does not provide full JavaScript type safety.
- Fresh Android Hermes export succeeds: 4.19 MB bundle.
- Local server serves HTML and JS with HTTP 200. Browser access to localhost returned ERR_BLOCKED_BY_CLIENT; no workaround bypassed that restriction. This is not visual/runtime certification.
- No screenshot of the repaired candidate has been fabricated. The uploaded screenshots are user evidence, not evidence of our new implementation.
- Current Supabase deployment, payment settlement, SMTP, Firebase/remote delivery and physical sensors remain unavailable/unverified.

## Gate before a final build

The next APK may be generated as a **test candidate** after this source review. It must not be called final or ready for handover until dark-mode scope is fulfilled, incomplete features are resolved, and all native/backend/visual release gates pass. In particular, model tests do not certify pedometer accuracy, screen-lock tracking or notification delivery.
