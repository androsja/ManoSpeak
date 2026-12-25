# VOZUAL in-app update handoff

## Behavior

- Android checks Google Play's in-app update API and offers a **flexible** update.
  The person accepts the Play confirmation, keeps using VOZUAL during download,
  and chooses to install after the download completes. No update is forced.
- iOS checks Apple's public App Store lookup result against the installed bundle
  version. When a newer public version exists, the action opens VOZUAL's App
  Store product page.
- The app checks quietly at launch, when returning to the foreground, and when
  Settings opens. An available update adds a small dot to the existing Settings
  control and a compact card under the Settings tabs. No startup alert blocks
  the avatar.
- A failed store lookup does not block app use or show an error. An error is
  shown only after the person chooses the update action and the store cannot be
  opened.

## Release boundary

Android **3.0.1 (versionCode 33)** was delivered to the Pixel 10a through the
internal Play test link and crashed during startup when the update check resolved
a Kotlin `LinkedHashMap` through the React Native bridge. The bridge fix now
returns React Native `WritableMap` values. The owner reports that **3.0.2/code
34** was uploaded to internal testing; code 34 was confirmed installed from Play
on the Pixel 10a and launched successfully.

The next candidate is **3.0.3 (versionCode 35)** from commit `aa32fac`. Its
release-signed AAB is
`mobile/build/releases/vozual-3.0.3-googleplay-35.aab` (SHA-256
`ce0ec3f3aa965b7dd1741faaaa0180a15cb5d2c2e69cba5a1004e8da70ca8021`). It has
not been uploaded. The candidate moves push activation to a clear action near
the top of notification preferences. Confirm the current Play track in Console
before uploading or describing code 35 as available.

The app-update card itself can be tested after code 35 becomes available to the
tester while code 34 remains installed.

The iOS version check uses the public App Store listing. TestFlight-only builds
do not appear in that lookup response, so iOS availability should be verified
after the corresponding version is public.

## Manual validation

### Android / Google Play

1. Confirm **3.0.2/code 34** is installed from the internal Play track on the
   Pixel 10a using the enrolled tester account. It has launched successfully.
2. After the owner uploads **3.0.3/code 35** to the same track, leave code 34
   installed to exercise the in-app update prompt. Install code 35 from Play to
   validate the new notification-preferences action and its first-use dialog.
3. Open VOZUAL and confirm there is no modal or forced update. The Settings gear
   should show a small dot; Settings should show the update card.
4. Tap **Actualizar** and accept the Google Play flexible update dialog.
5. Continue using the avatar during download. Open Settings again and confirm
   the card indicates that the update is downloading; after completion, confirm
   it offers installation and restarts only after the person taps the action.
6. Reopen VOZUAL and confirm the new version is installed and the update card
   disappears.

For in-app update testing, Google Play requires a lower installed version code,
the same application ID and signing key as the available build, and a Play
account that has installed the app before. A debug-signed local build does not
prove Play update delivery.

See Google's [in-app update guide](https://developer.android.com/guide/playcore/in-app-updates)
and [test instructions](https://developer.android.com/guide/playcore/in-app-updates/test)
for the complete Play availability and signing requirements.

### iOS / App Store

1. Install a publicly available VOZUAL version that is older than the new public
   App Store version.
2. Confirm the Settings dot and update card appear without an alert at launch.
3. Tap **Actualizar** and confirm the App Store opens VOZUAL's listing.
4. Install the update from the App Store, reopen VOZUAL, and confirm the card
   disappears.

## Automated coverage

`AppUpdateService.test.ts` covers numeric version comparison, Android Play
adapter calls, and the iOS App Store lookup decision. `AppUpdateCard.test.tsx`
covers the non-blocking card and its user action. The Android release
configuration test guards against passing raw Kotlin maps through the React
Native update bridge. Native store delivery still requires the manual track
tests above.
