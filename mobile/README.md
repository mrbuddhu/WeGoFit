# WeGoFit mobile setup

Configured for the existing Expo account `tbarks` and project `WeGoFit`.
Project ID: `9f230f51-cb8a-4490-9262-42e33b5448cf`.

## Run on your computer

Open a terminal inside `WeGoFIT/mobile`, then run:

```sh
npm ci
npx eas-cli@24.11.0 login
npm run build:android:preview
```

Use the existing Android signing credentials in Expo when prompted. Do not replace an existing signing key for an already published app. The preview build produces an installable Android APK; open the resulting Expo build link on your phone to install it.

For local development:

```sh
npm start
```

This project remains on Expo SDK 53. Use an SDK-compatible Expo Go installation or the Android preview APK. Device testing is still required for sign-in, permissions, notifications, workout tracking, printing, sharing and backend operations.

## iOS and store release

An iOS device build needs the client's Apple Developer membership, registered test devices and signing credentials. A simulator build can use the development profile. Production iOS submission placeholders in eas.json must be filled with the client's Apple ID, App Store Connect app ID and team ID before submission. Play Store publishing needs the client's Play Console account and submission credentials.

## Configuration

The supplied Supabase public URL and anon key remain configured for builds in eas.json and local development in .env. Never add service-role, payment or AI server secrets to the mobile client. Access control must be enforced by the Supabase backend.

## Completed repairs

- Linked the existing Expo project and account.
- Aligned React and native dependency versions with SDK 53.
- Added missing React Navigation native peer dependency.
- Fixed duplicate export, missing imports and undefined nutrition subbar.
- Restored missing coach/sign-in images and normalized PNG filename casing.
- Corrected bundled logo source.
- Replaced pseudo-random auth crypto fallback with Expo secure randomness.
- Removed unused keyboard library and project-local EAS CLI.
- Added ignore rules for local environment/signing files and generated output.

## Verification and remaining work

Android and iOS JavaScript/Hermes exports pass. Cloud native builds and physical-device end-to-end tests have not been completed. Browser account sign-in succeeded, but the remote browser could not complete the EAS CLI localhost authentication callback. No new build or store submission was created.
