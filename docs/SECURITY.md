# Security and Privacy — VOZUAL

## 1. Local-first translation boundary

VOZUAL's core speech-to-LSC playback path is local-first. After the user has installed the required on-device Spanish speech pack and downloaded the selected sign-language package, speech recognition, transcript matching, motion playback and camera landmark processing do not require VOZUAL servers.

On supported Android devices, contextual sign selection may use Gemini Nano through ML Kit Prompt API and Android AICore. The recognized transcript and the matching candidates from the installed sign library are sent to the on-device model only; VOZUAL does not send them to a cloud inference service. When AICore is unavailable, still downloading, or inference fails, playback falls back to the existing on-device alias matcher. AICore may download its managed model after the user starts voice input; this downloads model data, not speech or transcripts.

- Microphone audio and recognized phrases are processed in memory and are not uploaded or retained by VOZUAL.
- Camera frames and extracted landmarks are processed in volatile memory and are not written to storage or sent to Firebase.
- Local usage meters record account-scoped listening duration and sign-preview play counts in the app's private document directory. They do not contain audio, transcripts or sign content.
- Core translation must continue when optional Firebase services are unavailable.

## 2. Optional network boundary

The app has deliberate network features and must not claim to be entirely network-free:

| Service | Data and purpose |
| --- | --- |
| Google or Apple identity | Optional sign-in and identity confirmation for account deletion. |
| Firebase Authentication | User ID and provider account fields needed to persist an optional account. |
| Cloud Firestore | Account profile and published sign-language catalogue/resources. Authenticated Firestore requests include the Firebase user ID. |
| Firebase Remote Config | A Firebase installation ID used to deliver non-secret rollout configuration. |
| Firebase Cloud Messaging and Cloud Functions | When the user opts in and grants OS permission, Firebase Installation ID, FCM registration token, selected sign-language IDs, delivery frequency/schedule/time zone, quiet hours, consent state, and public sign-release event metadata support per-installation sign-update notifications. |
| Google Play Billing and the purchase-verification function | Play purchase tokens, product/base-plan identifiers, subscription state and expiry, and an obfuscated VOZUAL account hash. Google processes payment details; VOZUAL never receives card numbers. |
| Firebase Hosting | Public privacy and account-deletion pages; the hosting provider processes request IP addresses for delivery and abuse prevention. |

The app uses Google Analytics for Firebase and Firebase Crashlytics solely for privacy-safe feature/screen breadcrumbs (`AnalyticsService`) and fatal/non-fatal diagnostics (`CrashlyticsService`) with Advertising ID (`AD_ID`), IDFA, ad personalization, and ad storage disabled, and still excludes advertising SDKs and cross-app tracking. Analytics may include aggregate sign-preview play events, the access stage and the remaining daily count, without sign identity or content. Analytics and Crashlytics parameters/attributes must never contain audio, transcripts, recognized sign glosses/names, camera frames/landmarks, emails, UIDs, or raw receipts; Remote Config must never contain secrets, paid entitlements, raw receipts, audio, transcripts or per-user balances. Speech telemetry may record only outcome enums and coarse duration buckets.

Notification consent is separate from account sign-in and from the Android
listening-service notification permission. The app requests notification
permission after the user enables sign updates. After consent and permission,
the app sends the installation ID, current FCM token, and validated
preferences to `setNotificationSubscription`; it retains the token locally to
prove token rotation and to remove its subscription later. The server stores
that record under `notificationInstallations/{installationId}`, with no
Firebase Authentication UID. Firestore clients cannot read or modify the
subscription or delivery-attempt records. Public inbox events contain only
published release metadata and stable sign IDs. Push title/body contain a
distinct-sign count and may preview up to three public published sign names;
they exclude recognized phrases, account data, installation IDs, and tokens.
App code does not add notification payloads to
custom Analytics or Crashlytics parameters. Firebase SDKs may record generic
notification interaction events automatically on supported platforms; account
for the installed SDK behavior in store disclosures and do not add content or
personal identifiers to those events.

App Check starts at app launch, before the first Firebase request, using Play
Integrity on Android and App Attest with DeviceCheck fallback on iOS. A startup
failure is reported as a non-fatal error and does not block the app. Do not
enforce App Check for Firestore or Authentication until the Firebase metrics
show that nearly all traffic is verified: releases up to 3.0.6 normally send no
token and would lose sign downloads and account access.

Users can turn sign notifications off in Settings. The client calls the
App Check-protected removal function, which deletes the server installation
subscription, disables native FCM auto-init, attempts to delete the native
FCM token, and clears the locally stored registered token after server removal
succeeds. Valid subscription update/removal requests are limited to 30 per
installation in a rolling one-hour window. A server-only rate-limit document
uses a SHA-256 installation key and receives a 24-hour `expireAt` timestamp;
production cleanup requires the Firestore TTL policy. App Check and this
per-installation limit reduce abuse but do not prevent a distributed attacker
from creating many valid app installations. Invalid FCM tokens are
removed after FCM reports them invalid. Active subscriptions do not expire just
because an installation is inactive; uninstall cannot promise immediate server
deletion. Account deletion does not automatically remove this per-installation
subscription; the user should turn notifications off first. Delivery-attempt
records receive a fixed 30-day `expireAt` timestamp in source. Production
cleanup requires enabling and verifying the Firestore TTL policy; deletion is
asynchronous, so expired records can remain temporarily after `expireAt`.
Public release events and release tracking state do not use these TTL settings.
Native FCM auto-init is
disabled in the Android manifest and iOS `Info.plist`; the client enables it
only after in-app consent and OS permission, and disables it on opt-out. It
attempts to delete the native FCM token on opt-out. Other Firebase products
still use an installation ID for their separate configuration, analytics, and
diagnostics purposes.

## 3. Optional account data

Account creation is optional for free use while `activation_required` remains false. A signed-in profile can contain the Firebase user ID, email, display name, identity providers, country, selected sign language, profile timestamps and the provider's photo URL in Firebase Authentication. Google Play purchases require a signed-in VOZUAL account. Server-owned `access/{uid}` records contain verified entitlement state and expiry. Server-only `playPurchases/{sha256Token}` records retain purchase tokens and account bindings for restoration and renewal validation while the account exists. Client Firestore rules deny access to these receipts and the server checkout rollout switch. Authoritative server usage tracking remains separate and is not implemented by purchase verification.

Firestore rules allow users to read their own account records but not grant themselves access or entitlements. Users may delete their own profile, access and usage records only as part of the deletion flow. Public sign resources are read-only and must satisfy publication state checks.

## 4. Account deletion

The in-app deletion path is **Settings → Account → Delete account and data**. It performs the following ordered operation:

1. Reauthenticate with the linked identity provider.
2. Read usage periods from the Firestore server.
3. Delete the user's profile, access, usage and usage-period documents.
4. Wait until Firestore confirms pending writes.
5. Delete account-scoped usage from private local storage.
6. Revoke the provider grant where supported and delete the Firebase Authentication user.

The server profile-deletion trigger also removes Play receipt bindings. Purchase
transactions require the profile to exist, preventing in-flight verification
from recreating deleted access. Deleting a VOZUAL account does not cancel a
Google Play subscription: the app links to Google's subscription center, and
the deletion notice must make this explicit.

Notification subscriptions are installation-scoped, not account-scoped, and
are not removed by account deletion. A user who wants to stop push delivery
should disable it in Settings before deleting their account. The current
notification backend removes subscriptions on explicit opt-out or when FCM
reports an invalid token; it does not yet expire inactive installation records
automatically.

If server deletion cannot be confirmed, Authentication remains active and the UI provides the external request route. The public routes are:

- Privacy policy: `https://vozual-lsc-prod.web.app/privacidad`
- Account deletion: `https://vozual-lsc-prod.web.app/eliminar-cuenta`

Support must verify ownership without requesting passwords, one-time codes or access tokens. Any manually processed request must remove Authentication and associated Firestore data, then confirm completion. Legal or fraud-related retention must be disclosed to the requester.

## 5. On-device model and asset security

- Packaged model and motion assets must be integrity-checked before production use.
- Runtime-downloaded sign resources are accepted only when their declared SHA-256, size, publication and compilation metadata validate.
- Temporary downloads and catalogue state updates must be transactional.
- Model code must not load executable content from arbitrary external locations.

## 6. Engineering requirements

- Keep analytics and crash reporting strictly limited to the allowlisted non-PII breadcrumbs and non-fatal error areas documented in `AnalyticsService.ts`, `CrashlyticsService.ts`, `hosting/privacidad.html`, `docs/ANDROID_DATA_SAFETY.md`, and `docs/SECURITY.md`; do not add advertising SDKs, cross-app tracking, or new telemetry fields without updating the data inventory, privacy policy, and store disclosures.
- Never log audio, transcripts, identity tokens, account identifiers or private deletion-request content.
- Keep signing keys, service accounts and passwords outside git. OAuth client IDs and Firebase mobile configuration identify the project but do not authorize administrative access; they still belong only in the platform configuration locations.
- Request microphone, camera and notification permissions only at the user action that needs them. Do not request storage or contact access.
- Keep sign-update notifications opt-in per installation. Do not place notification title/body, sign IDs, recognized phrases, identifiers, or tokens in custom Analytics or Crashlytics events. Review automatic Firebase Messaging notification-interaction collection when changing SDK versions or completing store declarations.
- Reconcile the privacy policy and Google Play Data safety form whenever Firebase or another SDK changes.
