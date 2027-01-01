# VOZUAL in-app update handoff

## Behavior

- Android checks Google Play's in-app update API and offers a **flexible** update.
  The person accepts the Play confirmation, keeps using VOZUAL during download,
  and chooses to install after the download completes. No update is forced.
- If Google Play refuses or fails to start the in-app flow, the Android action
  opens VOZUAL's Play listing instead of doing nothing.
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

**3.0.3 (versionCode 35)** from commit `aa32fac` has since been delivered to the
Pixel 10a through the owner's internal Play test link. Its release-signed AAB is
`mobile/build/releases/vozual-3.0.3-googleplay-35.aab` (SHA-256
`ce0ec3f3aa965b7dd1741faaaa0180a15cb5d2c2e69cba5a1004e8da70ca8021`). It moves
push activation to a clear action near the top of notification preferences.
Play on the enrolled Pixel showed the internal beta listing and **Actualizar**
while code 34 was installed. Tapping it installed code 35/version 3.0.3 with
`com.android.vending` as installer. This confirms delivery to that tester, not
public production availability or the status of a production rollout.

The current Android and iOS sources declare **3.0.4**, build/code **36**. The
owner reports that both candidates were uploaded on 2026-12-27. This handoff
does not yet include an Android 3.0.4 Play-delivery check or artifact hash. The
iOS TestFlight 3.0.4 (36) device run is recorded in
[`pruebas/ios/TEST_PLAN.md`](../pruebas/ios/TEST_PLAN.md).

The Pixel's in-app update card was not tested: the owner updated from the Play
listing before the card flow was exercised. Code 34 has since been replaced by
code 35 on the only connected Android device.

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

### Pixel 10a result — 2026-12-25

- Play-delivered code 34/version 3.0.2 was installed before the test.
- Play showed **Actualizar** for the enrolled internal beta. The update was
  applied in place; package manager then reported code 35/version 3.0.3 and
  installer `com.android.vending`.
- VOZUAL launched after updating. The notification preferences retained the
  enabled state and weekly frequency. Firestore still had the same consented
  installation record with its FCM token and `America/Bogota` timezone; its
  `lastSeenAt` advanced after the new version launched.
- Android permission was already granted before this update, so this run did
  not exercise the first-install notification permission prompt.
- This is a valid Play update/data-preservation check from 3.0.2/code 34. It is
  not the requested migration from 2.1.2/code 31, which predates enabled push.
  The earlier Task 9 Play run did exercise code 31 to code 32, but it does not
  prove a direct code 31 to code 35 update. The code 31 AAB is absent from the
  current workspace. The only connected Pixel has one Android user and is now
  on code 35; do not uninstall or downgrade it to stage the old baseline
  without the owner's approval because that would remove local app data. Use a
  second device carrying the Play-delivered code 31 build or another isolated
  signed environment for that test.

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
