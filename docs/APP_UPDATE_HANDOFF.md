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

The current Android source candidate is **3.0.1 (versionCode 33)**. It can carry
this update flow if that candidate has not been built and uploaded yet. A binary
that predates this feature cannot display the new prompt; users must first
install a version that contains the updater. Later Android uploads must use a
higher, Play Console-verified version code. Do not describe source code or a
local build as available in Play.

The iOS version check uses the public App Store listing. TestFlight-only builds
do not appear in that lookup response, so iOS availability should be verified
after the corresponding version is public.

## Manual validation

### Android / Google Play

1. Install the older build from Google Play on the Pixel 10a using the tester's
   enrolled Play account. Do not use a locally signed APK for this check.
2. Publish a newer version code to the same track and make it available to that
   tester.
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
covers the non-blocking card and its user action. Native store delivery still
requires the manual track tests above.
