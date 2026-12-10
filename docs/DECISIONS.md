# Decisions for 1.0.7

Where the brief was open or something had to be chosen, this is what was done.

## Baseline

- The work starts from the client's source for **build 17**. Build 18 was built on EAS but its source was not available. Anything changed only in build 18 is not here, so the whole app needs retesting.
- `WeGoFit_Remaining_Work.md` was never provided. The release brief alone was followed.
- The app stays in plain JavaScript. The web app and the old root `App.js` were not changed.

## Accounts, access and payments

- Premium access is decided by the server (`get_entitlement`). The old `is_vip` and client-side subscription flags no longer unlock anything.
- Trials are stored on the server. A trial already started on a phone is carried over once.
- After the migrations run, **older installed builds can no longer write subscriptions**. Deploy the database and functions first, then release the app.
- Coaches are identified by `profiles.role`, not by email.
- Coach avatars show initials, because there is no avatar column.

## Prices (H1)

- Prices stay fixed at UGX 38,000 monthly and UGX 300,000 annual. They live in the `plan_prices` table, which the payment function reads.
- A live Bank of Uganda exchange rate could be added later to derive the other currency. It was not built.

## Google Play billing risk (H3)

Google Play's payments policy generally requires **Google Play Billing** for digital goods and subscriptions used inside the app. WeGoFit sells premium access through PesaPal. This may cause rejection or later removal. Check the current policy for your countries before submitting.

| Option | What it means |
|---|---|
| 1. Add Google Play Billing | Most likely to pass review. Google takes a fee. Mobile Money support depends on what Play offers in each country |
| 2. Enrol in an alternative or user-choice billing programme | Keeps PesaPal next to Play Billing where Google offers the programme. Availability and conditions must be checked |
| 3. Sell only outside the app | The Android app removes prices, buy buttons and links to payment. Members subscribe on the web |
| 4. Argue an exemption | Only if the product is mainly live one-to-one coaching by a person. An AI coach and app features are unlikely to qualify |

None of these is implemented.

## Workouts

- The calories saved to the diary are **active** calories. Total calories (including resting) are stored and shown separately.
- Strength and recovery workouts use the exercise's standard intensity (MET) value, because there is no sensor to measure them.
- Running and Cycling were added to the exercise list so GPS can be used for them.
- Background location permission is requested because the brief asks for it. A foreground service can record without it. **Dropping the permission would make Play review much easier** and is worth considering.
- Android only counts steps while the app process is alive; steps cannot be backfilled afterwards.
- A workout left with the app closed for more than 30 minutes is paused.
- A half-finished workout saved by an older version is not carried over.
- GPS readings may be up to 1.5 times an activity's average speed limit. A workout is only rejected as a vehicle after a full minute of too-fast movement, or an average above 1.5 times the limit.
- After lost signal, distance restarts from the new position. The stretch without signal is not counted.
- Indoors, if the step sensor is refused or missing, calories use the exercise's standard value. With a working sensor, a phone left on a table records almost no active calories.
- Strength, recovery and stationary cycling show no integrity score, because the phone cannot check them.

## Food search

- The AI estimate runs only when the member taps the button, and the result is labelled "AI estimate".
- The quick-pick chips were removed from the search tab, so nothing shows before the member types.
- "Estimate a custom serving" under Africa Quick Pick opens Food Search, where the member types the food and amount and asks for an AI estimate.

## Squad

- The invented leaderboard names and totals were removed. The leaderboard is calculated on the server from what members log.
- Points per day: 10 per meal (up to 4), 50 per workout of 5 minutes or more (up to 2), 20 for 2 L of water, 15 for sleep, 25 for a post, and 100 for every 7 days in a row. Weeks start on Monday, in East Africa time.
- **Members type these records in themselves, so the leaderboard can be gamed. Check entries by hand before giving a prize.**
- Squad points are separate from the badge points on Home and Rewards.
- Other members see a first name, last initial, points and streak. Coach, admin and owner test accounts are not ranked.
- "Challenges Done" was replaced by "Workouts Logged", because challenge completion is not tracked.
- Removing a post (member or coach) now deletes it and its comments.
- The new access rules replace whatever rules the live Squad table has.

## AI

- Meal plan day totals are calculated from the meals, not taken from the AI. A day may differ from the member's calorie target by up to 10%.
- If OpenAI refuses a request (no credit, bad key, outage), members see "unavailable". The reason is written to the function log.
- There is no per-member daily limit on AI requests. Set a monthly budget in OpenAI.

## Look and assets

- Dark mode is the default. A member who already chose light mode keeps it.
- `assets/logo-light.png` is a **placeholder** made from the current logo. Replace it with the client's file, same name.
- `assets/login-cover.jpg` is a **placeholder** copy of the current photo. Replace it with the client's file, same name.
- The Home coach banners use a deeper orange (`#B93A0B`) with white text. White on the brand orange `#FF5A1F` is only about 3:1 and fails WCAG AA.
- The splash screen keeps its dark artwork in both themes (Android draws it before the app knows the theme). Only its surrounding colour changed.
- The adaptive icon artwork was already inside the 66% safe zone. Its background now matches the icon. Check it on a real launcher.
- The Squad tab was removed in its own commit (`fix(G9)`), so it is easy to revert.

## Left as found

- Coach notification toggles, "Change Email" and "Reset All Demo Data" are still placeholders.
- Challenge progress does not advance by itself, and the coach cannot create, edit or end challenges yet.
- Badge points (Home, Rewards) are still counted on the phone only.
- The in-app Terms and Privacy text was corrected where it was factually wrong (prices, renewal, data storage, background location). It needs the client's approval.

## After the first device test

- Saved workout minutes are rounded down (at least 1), so 4:36 does not earn the 5-minute Squad points.
- Indoors with no step sensor there is no integrity score and no challenge points, the same as other exercises the phone cannot check.
- The Profile streak is the Squad leaderboard streak; it shows 0 when offline.

## Client review (December 2026)
- USD only, at the client's request. Old UGX subscription records are left as they are and still display their currency.
- The server refuses non-USD orders. The UGX rows in `plan_prices` are kept, so no database change is needed.
- The website had its own older prices ($20 / $192); they now match the app.
- iOS is built for the Simulator only, because no Apple Developer credentials are set up.
- Prices and orders are in US$; the customer may pay in their own money. If PesaPal reports the payment in UGX, KES, TZS or RWF, it is accepted when it is at least a conservative equivalent of the US$ price. Other reported currencies are logged and need a manual check.
