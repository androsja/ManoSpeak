# Android Data Safety Inventory

This document is the engineering source for VOZUAL's Google Play Data safety answers. The product owner must compare it with the exact Play Console form and the final release artifact before publishing.

## Release behavior

- Account creation is optional and user-initiated.
- Core speech recognition and avatar playback operate locally after required language/sign resources are installed.
- The release includes Google Analytics for Firebase and Firebase Crashlytics configured strictly without Advertising ID (`AD_ID` removed via `AndroidManifest.xml`), ad personalization, or advertising/social tracking. Analytics events and Crashlytics breadcrumbs/non-fatal reports collect only privacy-safe feature/screen telemetry (`App interactions`, `Crash logs`, `Diagnostics`) without audio, transcripts, recognized sign glosses/names, camera frames, emails, or account UIDs. Preview-play events may include the access stage and remaining daily count, never the sign identity or content. Speech startup telemetry contains only an outcome and a coarse duration bucket.
- Data is encrypted in transit. Firebase Authentication and Cloud Firestore also encrypt stored customer data.
- VOZUAL does not sell personal data or share it for advertising.

## Proposed Play declarations

| Play data type | Collected | Shared | Required | Purpose / source |
| --- | --- | --- | --- | --- |
| Name | Optional | No | No | Google/Apple sign-in and account display. |
| Email address | Optional | No | No | Authentication, support and account recovery/deletion. |
| User IDs | Optional for account; Firebase installation ID for Remote Config | No | Account ID optional | Authentication, security, profile access and remote configuration. |
| Photos | Optional | No | No | Identity provider may attach a profile-photo URL to the Firebase Auth record; VOZUAL does not upload camera images. |
| Purchase history | Yes for users who buy or restore VOZUAL Plus | Review Google Play/Firebase service-provider treatment against current Play definitions | Optional; only Plus billing and restore flows | The app sends a Google Play purchase token to the backend for verification. The server stores the token with product, base plan, subscription state, expiry and account linkage. VOZUAL does not collect payment-card details; Google Play processes the payment. |
| App interactions | Yes (anonymous product/screen breadcrumbs, network catalogue/config/account requests, and Firebase Messaging interaction events where automatically collected by the bundled SDK) | Review service-provider treatment for Firebase | Existing SDK collection is automatic; notification enrollment is user-controlled | Analytics includes aggregate sign-preview plays, access stage and remaining daily count. VOZUAL does not add push title/body, sign IDs, recognized text, emails or account UIDs to custom notification analytics. |
| Device or other IDs | Yes | Review Firebase service-provider treatment against current Play definitions | Existing Remote Config, Analytics and Crashlytics use is present; notification use is opt-in | Firebase Installation ID, FCM registration token for sign updates, and Crashlytics Installation UUID support configuration delivery, optional push delivery, non-advertising analytics and crash diagnostics. Android `AD_ID` permission is explicitly removed. |
| Crash logs | Yes | No | Yes when Crashlytics is bundled | Fatal and non-fatal JS/native stack traces plus sanitized technical breadcrumbs (`CrashlyticsService`), excluding user IDs, emails, audio, transcripts and recognized sign glosses/names. |
| Diagnostics / device metadata | Yes | No | Yes when Firebase is used | Firebase user agent, OS/device/app/SDK version, crash state/memory metadata and temporary security/abuse signals. |

The following are **not collected off device by VOZUAL**: microphone audio, recognized speech text, camera frames, face/body/hand landmarks, local sign-preview count ledger, contacts, precise location, health data, messages, files, payment card data and browsing history.

For signed-in users, the app sends daily active-listening seconds and the device
time zone to the `accountAccess` function. Firestore stores them under `usage` and
`access`, linked to the account, to enforce the free daily limit; account deletion
removes them. Declare this as account-linked App interactions for app
functionality. Signed-out usage stays on the device.

Google Play's definition of “collected” includes data transmitted from the device even when a service processes it transiently. Therefore the Console answers must not treat the local-first translation path as proof that all SDK behavior is offline.

App Check runs at every launch, not only after notification opt-in. Google Play
Integrity (Android) and App Attest/DeviceCheck (iOS) process app and device
integrity signals for security and abuse prevention. Review the device
identifier and diagnostics answers, and their security purpose, for the first
release that contains this behavior.

## Notification-specific owner review

The source implementation stores a Firebase Installation ID and FCM token on
the server only for an opted-in installation. The token, selected sign
language, delivery frequency, local time/time zone, optional quiet hours and
consent state are used to send grouped new-sign updates. Users can opt out in
Settings; the app removes the server subscription. Invalid tokens are removed
when FCM reports them invalid. Account deletion does not remove an
installation subscription. Inactive installations currently have no automatic
TTL cleanup, so do not claim one in the Console or public policy.

The Android manifest and iOS `Info.plist` disable native FCM auto-init by
default. The client enables it only after in-app consent and OS permission and
disables it on opt-out, when it also attempts to delete the native FCM token.
Other Firebase products still use an installation ID, so the overall
device-identifier data type is not optional based only on the notification
setting.

Before updating Play Console, the owner should:

1. Review the final release artifact and the current disclosure for each
   Firebase SDK. Firebase's Android guide identifies an FCM token as collected
   data; Play classifies Firebase Installation ID under “Device or other IDs.”
2. Include the notification purpose as app functionality and/or developer
   communications according to the actual user-facing behavior. The FCM
   enrollment is optional, but the same data type is already used by bundled
   Firebase features; answer the overall “required” question for all active
   releases rather than assuming the notification flow alone decides it.
3. Check whether Firebase is acting as a service provider for the project
   before selecting “Shared.” Play excludes service-provider transfers from
   sharing when the provider processes data on the developer's behalf. Do not
   assume the answer without checking the applicable Firebase terms and
   current Console definitions.
4. Review whether the bundled Firebase Messaging/Analytics SDK automatically
   records notification interactions. Include any such `App interactions`
   collection while keeping notification text, sign IDs, tokens and account
   identifiers out of custom event parameters.

For App Store Connect, separately compare the final iOS artifact with
[Firebase's Apple-platform disclosure guide](https://firebase.google.com/docs/ios/app-store-data-collection).
That guide states Firebase Messaging records the APNs token and associates it
with an app installation ID, and can automatically log notification
interactions through Google Analytics when Analytics is present. Review the
appropriate App Privacy identifier and app-interaction data types, purpose,
linkage and tracking answers for this release. Notification collection is
opt-in; VOZUAL does not use it for advertising or cross-app tracking. The
owner must submit App Store Connect declarations separately; this worksheet
does not change either store console. The current iOS App Check provider uses
App Attest with DeviceCheck fallback; Firebase's guide also describes
DeviceCheck tokens and App Attest attestation/assertion objects as
usage-dependent collection. Review their identifier/security purpose against
the final provider path and artifact before submitting App Privacy.

## Account deletion answers

- **Does the app support account creation?** Yes, optionally through Google on Android and Google/Apple on iOS.
- **In-app deletion path:** Settings → Account → Delete account and data.
- **External deletion URL:** `https://vozual-lsc-prod.web.app/eliminar-cuenta`
- **Privacy policy URL:** `https://vozual-lsc-prod.web.app/privacidad`
- **Deleted active data:** Firebase Authentication identity; Firestore user profile, access document, usage root and usage periods; account-scoped local usage.
- **Possible retained data:** Firebase backup copies during its documented deletion window and narrowly required security/legal records. The public policy discloses this boundary.

## Verification before Console submission

1. Deploy the public Hosting pages and Firestore rules; open both URLs without authentication.
2. Delete a dedicated test account in the release build and verify Authentication plus every listed Firestore path is absent.
3. Submit an external deletion request and complete the documented support procedure.
4. Capture release traffic during launch, activation, catalogue update, translation and deletion; update this inventory for any additional endpoint or SDK behavior.
5. Review the current Firebase Android disclosure page after every SDK update.
6. Complete Play's form using the final artifact, not this worksheet alone.

## Authoritative references

- [Google Play account deletion requirements](https://support.google.com/googleplay/android-developer/answer/13327111)
- [Google Play User Data policy](https://support.google.com/googleplay/android-developer/answer/10144311)
- [Firebase Android data disclosure guidance](https://firebase.google.com/docs/android/play-data-disclosure)
- [Firebase Apple-platform data disclosure guidance](https://firebase.google.com/docs/ios/app-store-data-collection)
- [Google Play Data safety definitions and form](https://support.google.com/googleplay/android-developer/answer/10787469)
- [Firebase privacy and data-retention information](https://firebase.google.com/support/privacy/)
- [Firebase user deletion and recent-sign-in requirement](https://firebase.google.com/docs/auth/android/manage-users)
