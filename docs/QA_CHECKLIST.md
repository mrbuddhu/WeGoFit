# QA checklist, WeGoFit 1.0.7

Use a real Android phone with the preview APK, after sections 1 to 4 of `MANUAL_STEPS.md`. Note the phone model and Android version. Mark each line Pass or Fail.

## Sign-up, login, theme

- [ ] Fresh install opens in dark mode, whatever the phone's setting
- [ ] "Hi there" screen: photo on top, text below, nothing overlapping, in both themes
- [ ] Sign-up → onboarding → Home. Create Account has a back arrow and "Already have an account? Log in"
- [ ] Confirm-signup email (if enabled) has the logo and orange button
- [ ] Log out, log in again
- [ ] Sun/moon toggle works on Login, Home and Profile; the choice survives closing the app
- [ ] In both themes, check every screen for unreadable text: onboarding, login, sign-up, Home, Nutrition, Train (all top tabs), Coach, Profile, paywall, settings pages
- [ ] Light mode: logo has no dark box. Login photo is full width and not cut off
- [ ] Home coach banners and the free-trial banner are easy to read
- [ ] Bottom bar has no Squad tab; Squad opens from Train and from the Home shortcut
- [ ] App icon is not cropped; splash has no light bars

## Back button

- [ ] On every screen and pop-up, Android back goes back or closes; it never traps you or exits unexpectedly

## Access and account

- [ ] Expired trial shows the paywall; Log Out and back arrow work (set `trials.started_at` 8 days back to test)
- [ ] Reinstalling does not restart the trial
- [ ] Delete account → cannot log in → can sign up again with the same email
- [ ] Forgot password shows the "check your Spam/Junk folder" message
- [ ] Reset email link opens "Set new password" in the app; the new password works
- [ ] Coach login opens the coach dashboard
- [ ] Owner test login never sees the paywall

## Coach dashboard

- [ ] Summary numbers match the database
- [ ] Search and each filter (All, Active, Inactive 7+ days, Trial, Paid, Expired)
- [ ] Member detail: weight chart, 7 and 30 days of calories and workouts, open chat
- [ ] Payments list
- [ ] A member account cannot reach any of this

## Notifications and support

- [ ] Notification permission is requested once
- [ ] Turn reminders on, swipe the app away, wait for the next reminder time
- [ ] Reminders off stops them; the setting survives a restart
- [ ] Coach sends a message with the member's app closed → notification → tap opens Coach
- [ ] Contact Support shows success and the email arrives
- [ ] With no network, Contact Support shows an error and offers the email app

## Workouts

- [ ] 3-2-1 countdown with vibration
- [ ] Indoor/Outdoor choice appears
- [ ] Outdoor run: explanation screen, then permissions. Lock the screen for 5 minutes and walk. Time, distance, route and steps continue; ongoing notification is visible
- [ ] No auto-pause and no "paused in background" banner
- [ ] Leave the workout screen: "Workout in progress" pill appears and returns you
- [ ] Idle test: standing still for 5 minutes adds very few active calories
- [ ] Deny location: "GPS unavailable" with "Enable location". With permission and good signal it does not appear
- [ ] Saved workout appears in the diary with the right time and calories

## Every workout mode

For each: start, move for 5 minutes, pause 1 minute, resume, finish, save, and find it in the diary.

- [ ] Walking outdoor, screen locked
- [ ] Walking indoor, phone in pocket
- [ ] Running outdoor, screen locked
- [ ] Running indoor, phone on you
- [ ] Cycling outdoor, screen locked
- [ ] Cycling indoor (time and calories, no score)
- [ ] A step exercise (Burpees or High Knees), phone in pocket
- [ ] The same with "Physical activity" permission refused: calories still counted
- [ ] A strength exercise (Squats) and a recovery one (Yoga)
- [ ] Outdoor run through a spot with poor signal: distance carries on afterwards
- [ ] Swipe the app away during a workout, reopen: it is still there

## Weight, food, sync

- [ ] Log weight (kg and lbs): chart, change and current weight update
- [ ] Food search shows nothing before typing
- [ ] "fried egg" returns results
- [ ] A nonsense word shows the empty message; "Get AI estimate" returns a labelled estimate
- [ ] New account: after onboarding, Profile "Last synced" shows a time within a minute, not "Never synced"
- [ ] Log food, water, sleep, a workout and a weight; they appear in the database and on a second phone
- [ ] Add food offline, reconnect: it syncs

## Squad

- [ ] Post as member A; member B sees it with the right "x minutes ago"
- [ ] B likes and unlikes it; the count is right after reopening the app
- [ ] B comments; the count goes up and A sees the comment
- [ ] A edits and deletes their own post; B has no menu on it
- [ ] Coach pins a post: it moves to the top for members. Coach removes a post
- [ ] Coach comments show the COACH label; member comments never do
- [ ] Leaderboard shows real members; log a meal and tap Refresh: points go up by 10
- [ ] Home "Rank This Week" matches the leaderboard
- [ ] With no network, a like or comment shows an error and is not shown as saved

## Payments

- [ ] Run the PesaPal sandbox test plan in `MANUAL_STEPS.md` section 5
- [ ] Receipt email arrives

## Footer

- [ ] "Crafted with ❤️ @SanganakHQ" (bottom of Profile) opens sanganakhq.com
