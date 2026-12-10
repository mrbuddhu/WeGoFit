# Manual steps for 1.0.7

Everything here needs a person with dashboard or account access. Do the sections in order.

Supabase project: `yswkyjfsxsbmshliphet` (the one `mobile/eas.json` points to).

## Status on 5 December 2026

Done on the live project:

- Database files `202612050001` to `...0009` applied.
- All seven functions deployed; `pesapal-credentials` deleted.
- Public `brand` bucket created with `logo.png`.
- Coach role assigned to the client's coach account.
- Tested with temporary accounts (then deleted): sign-up, trial, food search, logging, Squad, leaderboard, coach access, account deletion.

Still to do (needs a project Owner or Administrator unless noted):

- Add credit to the OpenAI account. AI coach and AI food estimates fail without it.
- Section 3: redirect URLs, SMTP and email templates.
- Section 2: owner test accounts (the coach is already set).
- PesaPal is on **live** keys. To test in the sandbox, set the three secrets in section 1, then set the live values back.
- Optional secret `SUPPORT_EMAIL` (default `support@wegofit.app`).

## 0. Before anything

1. **Rotate every key that was shared in chat**: GitHub token, PesaPal consumer key and secret, OpenAI key, Supabase service-role key, Resend key. Use only the new values below.
2. The GitHub repository is public. Make it private before pushing this branch.
3. Back up the database (Dashboard → Database → Backups, or `supabase db dump`).
4. If you can, rehearse section 1 on a separate staging project first.

## 1. Database and functions (deploy before releasing the app)

Older app builds cannot write subscriptions after this.

1. Run the files in `supabase/migrations/` whose names start with `202612`, in order (`...0001` to `...0009`), in Dashboard → SQL Editor. Do **not** replay the older migration files on the live project.
   `...0008_squad.sql` replaces every access rule on the Squad posts table. If you added your own rules there, note them first.
2. Set the function secrets (Dashboard → Edge Functions → Secrets):

   | Secret | Value |
   |---|---|
   | `OPENAI_API_KEY` | New OpenAI key |
   | `PESAPAL_CONSUMER_KEY` | New PesaPal key |
   | `PESAPAL_CONSUMER_SECRET` | New PesaPal secret |
   | `PESAPAL_BASE_URL` | Sandbox only: `https://cybqa.pesapal.com/pesapalv3`. Remove for live |
   | `RESEND_API_KEY` | New Resend key, sending access only |
   | `RESEND_FROM_EMAIL` | e.g. `WeGoFit <no-reply@wegofit.app>` |
   | `SUPPORT_EMAIL` | Inbox that should receive support messages |

   The sandbox needs sandbox keys. Live keys do not work there.
3. Deploy the functions (settings come from `supabase/config.toml`):

   ```
   supabase link --project-ref yswkyjfsxsbmshliphet
   supabase functions deploy ai-coach delete-account pesapal-order pesapal-ipn send-receipt-email support-email send-push
   ```
4. **Delete the old `pesapal-credentials` function** from the project: `supabase functions delete pesapal-credentials`.
5. Check that `pesapal-ipn` has "Verify JWT" **off** and all others have it **on**.

## 2. Roles

1. Make sure the coach (`gofit.fitnessapp@gmail.com`) and each owner test account has signed up.
2. Open `supabase/seed_roles.sql`, replace `<OWNER_TEST_EMAILS>` with the real addresses (quoted, comma separated), and run it in the SQL Editor.
3. The last query lists the privileged accounts. Check nothing else is there.
4. The coach now signs in with their normal Supabase password. Use "Forgot password" if needed.

## 3. Authentication settings

1. Authentication → URL Configuration → Redirect URLs: add `wegofit://reset-password` and `wegofit://sign-in`.
2. Authentication → SMTP Settings → enable custom SMTP:

   | Field | Value |
   |---|---|
   | Host | `smtp.resend.com` |
   | Port | `465` |
   | Username | `resend` |
   | Password | the Resend API key |
   | Sender email | an address on the verified domain, e.g. `no-reply@wegofit.app` |
   | Sender name | `WeGoFit` |
3. In Resend → Domains, confirm the sending domain shows "Verified".
4. Storage → create a **public** bucket named `brand` and upload `mobile/assets/Enhanced_Logo.png` as `logo.png`. The email templates load it from there.
5. Authentication → Email Templates: paste `supabase/templates/confirm-signup.html` into "Confirm signup" and `supabase/templates/reset-password.html` into "Reset password".

## 4. Push notifications (Firebase)

Without this the app works, but coach messages do not arrive as notifications.

1. In the Firebase console create a project and add an Android app with package `app.wegofit.mobile`.
2. Download `google-services.json`.
3. For EAS builds, add it as a file environment variable (repeat for `production`):

   ```
   eas env:create --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --environment preview --visibility secret
   ```
   Each build profile in `eas.json` must use the matching environment (add `"environment": "preview"` or `"production"` if the build log does not show the variable). For local builds, put the file at `mobile/google-services.json` and do not commit it.
4. Firebase → Project settings → Service accounts → Generate new private key.
5. Run `eas credentials` → Android → production → Google Service Account → "Manage your Google Service Account Key for Push Notifications (FCM V1)" and upload that key. Delete the local copy afterwards.

## 5. PesaPal test plan

Use sandbox keys and `PESAPAL_BASE_URL` first. PesaPal publishes demo sandbox keys at https://developer.pesapal.com/api3-demo-keys.txt (use the Ugandan merchant).

Checked on 5 December 2026 from a developer machine, with the database simulated: starting all four plan and currency orders, and an unpaid notification leaving premium locked. Activation was checked with a simulated "Completed" answer. Still to do: everything below on the deployed project, with a real sandbox payment.

| # | Do | Expect |
|---|---|---|
| 1 | Sign in as a member without a subscription, choose Monthly | PesaPal page shows US$9.99 (also check which mobile money options appear) |
| 2 | Check `subscriptions` in the dashboard | One row, `pending`, with a `GOFIT-` reference |
| 3 | Pay with a PesaPal test method, return to the app, tap "Check Payment Status" | Row is `active` with `paid_at` and `next_billing_date`; premium unlocks |
| 4 | Check the member's inbox | Receipt email arrives |
| 5 | Open the notification URL again (function logs show it) | Dates do not move |
| 6 | Run `select public.has_premium('<member id>');` | `true` |
| 7 | Start another payment while active | Refused as already active |
| 8 | Repeat 1 to 3 with Annual | US$79.99; access lasts one year |
| 9 | Cancel on the PesaPal page | Premium stays locked |

Then switch to live keys, remove `PESAPAL_BASE_URL`, make one real payment and refund it.

## 6. Build

The project belongs to the Expo account `tbarks`. Sign in with an account that has access to it, so the app is signed with the same key as earlier builds (otherwise it cannot update an installed copy).

```
cd mobile
npm ci
npm test && npm run typecheck && npm run lint && npx expo-doctor
eas login
eas build --platform android --profile preview      # APK for testing
eas build --platform android --profile production   # AAB for Play
```

- Version is 1.0.7. `versionCode` is 19. The production profile has `autoIncrement` on, so the store build will use the next number; commit the changed `app.json`.
- After installing the preview APK, work through `docs/QA_CHECKLIST.md`.

## 7. Play Store preparation

1. **Target API level.** Expo SDK 53 targets Android API 35. Google raises the minimum each August; API 36 is expected to be required now. Check the requirement in Play Console before submitting. If it applies, an Expo SDK upgrade and a full retest are needed first.
2. **Billing policy.** Read H3 in `docs/DECISIONS.md` before submitting.
3. **Data safety form.** Declare, as collected, encrypted in transit and deletable:

   | Data | Why |
   |---|---|
   | Name, email, user ID | Account |
   | Approximate and precise location, including in the background | Outdoor workout tracking |
   | Health and fitness (weight, food, water, sleep, workouts, steps) | App features |
   | Messages (coach chat, support) | Coaching and support |
   | Photos (profile picture) | Profile |
   | Purchase history | Subscription |
   | Device push token | Notifications |

   Declare sharing with processors as the form requires: OpenAI (coach and food estimates), PesaPal (payment), Resend (email), Expo/Firebase (notifications). Food search text and coach messages sent to the AI leave your servers.
4. **Background location declaration.** App content → Location permissions. Purpose: "Keeps recording distance, route and pace of an outdoor workout that the user started, while the screen is locked." Record a short video showing: choosing an outdoor workout, the in-app explanation screen, the permission prompt, starting, locking the screen, the ongoing notification, and unlocking to see the route continued. Upload it as unlisted and paste the link. Also complete the foreground service (location) declaration.
5. **Account deletion URL.** Play needs a web page. `public/delete-account.html` was added; deploy the website and use `https://<your domain>/delete-account.html`. Confirm the support address on it is real.
6. **Privacy policy URL.** Publish the policy on the website and enter its address. Use the updated in-app text, once approved.
7. **Closed test.** A new personal developer account must run a closed test with at least 12 testers opted in for 14 continuous days before applying for production access.
8. Health apps declaration, content rating, and a test login for Google's reviewers (give it the `owner_test` role).

## Open questions for the client

1. The in-app **Terms** now show US$9.99 / 79.99 only, and say plans do not renew automatically. Please approve the wording.
2. The in-app **Privacy Policy** was updated for cloud sync, service providers and background location. Please have it reviewed, and publish the same text on the web.
3. Which email addresses should be owner test accounts?
4. Please send the light-mode logo and the revised cover photo.
5. Is `support@wegofit.app` a monitored inbox?
6. Google Play billing: which option from H3?
7. Can you share the build 18 source, or confirm what changed in it?

## USD only and iPhone builds
1. Done 11 December 2026: `pesapal-order` (US$ orders only) and `pesapal-ipn` (accepts local-currency confirmation) are deployed.
2. Make one real US$ payment on a Ugandan number and confirm MTN and Airtel Mobile Money are offered. This is not yet confirmed.
3. An iPhone (not Simulator) build needs an Apple Developer account. Run `eas build -p ios --profile preview` once and sign in when asked.
4. The website changes must be published to wegofit.app by whoever hosts it.
