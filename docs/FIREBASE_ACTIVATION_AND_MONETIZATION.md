# Firebase activation and access model

VOZUAL uses Firebase for account activation and remotely controlled rollout. Store billing remains the authority for consumer purchases; Remote Config must never grant a paid entitlement on its own.

## Product responsibilities

| Product | Responsibility |
| --- | --- |
| Firebase Authentication | Google and Apple account identity and persisted sessions. |
| Firebase Remote Config | Global rollout flags, trial duration, daily allowance and UX thresholds. |
| Cloud Firestore | Per-user profile, trial timestamps and daily usage ledger. |
| Cloud Functions | Receipt verification, trusted usage mutations and entitlement updates. |
| App Store / Google Play | Localized prices, subscription purchase and renewal authority. |
| Cloud Storage or CDN | Signed, versioned sign-language data packs. |

## Remote Config contract

The canonical defaults live in `remoteconfig.template.json` and in the mobile fallback service. Keep both representations synchronized.

The owner requires the normal free plan to enforce 600 minutes of active
listening per day. Both `monetization_enabled` and `quota_enforcement_enabled`
default to `true` in the template and mobile fallback. Keep the existing initial
trial and verified Plus exemption. Shorter testing values belong to explicitly
scoped testing conditions. Removing a testing condition must restore the normal
enabled daily limit.

Remote Config may change feature availability and presentation. It must not contain secrets, authoritative balances, raw receipts, audio, transcripts or per-user data. Store prices must come from StoreKit and Google Play Billing rather than a remotely entered string.

`continuous_mode_enabled` and `picture_in_picture_enabled` are shared Android/iOS rollout switches. `continuous_mode_requires_plus` and `pip_requires_plus` define whether those rolled-out features require a verified Plus entitlement. A rollout switch never grants paid access by itself.

`free_daily_minutes` controls the free daily allowance; its repository default
is 600 minutes of active listening per local calendar day, including silence
while listening remains on. Android and iOS read the same Remote Config value,
and user-facing allowance text must use that
loaded value. Current builds do not read `free_monthly_minutes`; that parameter
remains for compatibility with older builds. Signed-in accounts use `YYYY-MM-DD`
period identifiers calculated by `accountAccess` from server time and the first
valid IANA time zone sent by a compatible app version, pinned on the account.
The app refreshes
the canonical period when it resumes and at the server-provided reset time. A
phone clock or later time-zone change cannot create a new account period.
Anonymous usage remains local to the device. Previous monthly usage does not
carry into a new daily balance. Unused daily minutes do not accumulate.

`free_daily_sign_preview_limit` and `trial_daily_sign_preview_limit` control
how many times a user can start or replay a sign from the library each day.
Both default to 30 and are separate Remote Config values so the free and
initial-trial stages can be adjusted independently. The count is stored on the
device under the signed-in account or anonymous device key and resets at local
midnight. A verified Plus entitlement bypasses the counter. This counter is a
client-side product limit, is not synchronized by a server, and may reset after
reinstalling or changing devices.

### Daily usage measurement rule

The free daily allowance is measured from active listening-session time, one
second for each second the listening session is active. Silence and gaps between
signs count while listening remains on. Stop metering immediately when listening
stops; time outside the active session does not consume the allowance. Clear
queued signs when listening stops. Settings must explain that silent listening
counts, that **DETENER ESCUCHA** pauses consumption, and when the balance renews
whenever a daily allowance is active.

Displayed access durations use seconds only at 60 seconds or less. Longer
balances use minutes, hours, and days, showing up to two units for longer spans.
Apply the same formatter to the active trial countdown, remaining daily balance,
consumed time, settings, activation copy, and quota messages. Never display a
multi-minute balance as a raw number of seconds.

`free_trial_days` defaults to 7 and is loaded by the shared Android/iOS Remote
Config client. Account activation, Settings, and the Plus sheet read this value
for their free-account policy copy. The listener calculates trial expiry from
the account's saved trial anchor. During the trial, active listening is
unlimited while the separate daily sign-preview count still applies. After the
trial expires, the free daily listening and preview allowances apply unless the
account has a verified active Plus entitlement.

Picture-in-Picture is currently disabled: `picture_in_picture_enabled = false`
in both Remote Config and mobile fallback defaults. Plus does not override a
disabled rollout switch. The current interface also omits the floating-window
button and its entry handler, including when a cached or older config enables it.

## Proposed Firestore documents

`users/{uid}` contains the account-facing profile:

```json
{
  "email": "person@example.com",
  "displayName": "Person",
  "providers": ["google.com"],
  "country": "CO",
  "selectedSignLanguage": "lsc-co",
  "createdAt": "server timestamp",
  "lastSeenAt": "server timestamp"
}
```

`access/{uid}` is server-owned and contains the immutable trial start copied
from Firebase Authentication's account creation time, plus subscription state:

```json
{
  "plan": "free",
  "trialStartedAt": "timestamp copied from Auth account creation time",
  "usageTimeZone": "America/Bogota, pinned from the first compatible access sync",
  "entitlementExpiresAt": null,
  "entitlementSource": null
}
```

`usage/{uid}/periods/{periodId}` is server-owned and contains:

```json
{
  "periodId": "server-calculated YYYY-MM-DD in the account's pinned time zone",
  "consumedSeconds": 0,
  "updatedAt": "server timestamp"
}
```

The mobile client may read its own access and usage documents. Only trusted
Cloud Functions may change paid entitlements, the trial anchor, or saved usage.
`accountAccess` calculates the current period from server time, ignores a client
period claim that does not match that period, and merges same-period listening
totals using the larger value. Reinstalling the app cannot reset the same
account's balance, and changing the device clock cannot advance its period. The
app still applies the quota locally and reports listening seconds; the endpoint
does not independently measure active sessions or enforce the quota ceiling.

## Privacy boundary

VOZUAL keeps microphone audio, speech transcripts and landmark animation data on device by default. Usage sync sends only the account UID from the verified token, a claimed period identifier, the device's IANA time zone on first access, and the listening-seconds total, never spoken content.

Account deletion is fail-closed and ordered: provider reauthentication, Firestore profile/access/usage deletion with a server-write barrier, local account-scoped usage removal, and finally Firebase Authentication deletion. If cloud deletion cannot be confirmed, the account remains active and the user is directed to the public deletion-request page. Firestore rules allow an owner to delete these account documents without allowing client entitlement creation or updates.

## Current implementation state

- Google and Apple authentication are connected to Firebase Authentication, with persisted sessions and explicit sign-out.
- iOS subscription source now uses StoreKit 2 with server verification of
  Apple-signed transactions and App Store Server Notifications V2. Apple
  checkout remains disabled until the owner completes App Store Connect
  products, paid agreement, tax/banking setup, notification URLs, backend
  deployment and the private rollout switch. See
  [iOS App Store billing handoff](IOS_APP_STORE_BILLING_HANDOFF.md).
- Settings includes direct account deletion plus public privacy and deletion-request links. The activation screen exposes the privacy policy before sign-in.
- The app synchronizes the signed-in user's profile on a best-effort basis. A Firestore outage or missing database never blocks local translation.
- The mobile app keeps a daily, account-scoped usage cache in its private document directory and synchronizes it with `accountAccess` at account startup, every 30 seconds while listening, and when listening stops. It measures active listening-session seconds with a monotonic clock, including silence, and never sends audio or transcript content. Settings explains that **DETENER ESCUCHA** pauses the balance. Signed-in account balances renew at midnight in the time zone pinned by the server.
- `accountAccess` authenticates the Firebase UID, saves the account's immutable Auth creation time as `access/{uid}.trialStartedAt`, pins its usage time zone, and stores a monotonic daily listening total in `usage/{uid}/periods/{periodId}`. It calculates the period from server time and ignores client period IDs that do not match. Reinstalling with the same account therefore reuses the same trial start and restores the canonical day's saved usage. The client uses `free_trial_days` to calculate the seven-day window.
- The client applies the trial and daily quota when both Remote Config rollout flags are enabled. The backend now prevents device-clock changes from advancing a signed-in account's period, but it still trusts reported listening seconds and does not independently enforce the quota ceiling. Server-authoritative trial expiry and session accounting remain future work before treating the policy as fully abuse-resistant.
- Android has a local-only access-policy test build. Its test clock and usage ledger prove the client UI transition, but do not create a trusted account trial or authoritative quota.
- The mobile app reads the signed-in user's server-owned `access/{uid}` document and unlocks Plus only while `plan` is `plus` and `entitlementExpiresAt` is in the future.
- The settings screen shows the free-account policy using `free_trial_days` and `free_daily_minutes`, plus measured minutes when the daily quota is active. It does not enforce a quota while `monetization_enabled` or `quota_enforcement_enabled` is false.
- A compact text button beside Settings, over the avatar, shows today's remaining
  minutes when a free daily quota is active, `PLUS ∞` for Plus, or `GRATIS` for
  the free plan. It adds no separate row or card. Full plan details
  remain in Settings; development free accounts can open the local purchase
  preview directly.
- `firestore.rules` permits account owners to read their access and usage records but reserves all updates for trusted backend code. These rules must be deployed only after a Firestore location is selected.

The local usage cache is not a billing ledger and must never unlock or revoke a paid entitlement. Google Play and Apple purchase verification remain the source of Plus entitlements.

Before production quota enforcement can resist client tampering, the trusted
backend must evaluate trial expiry and independently account for active
listening sessions and enforce the translation block at zero. The canonical
server day boundary now resists clock changes, while the server still trusts the
app's reported listening seconds.

## Local access-policy test build

To verify the client-side transition without changing production Remote Config,
build and install the dedicated Android test variant locally:

```bash
cd mobile/android
./gradlew assembleRelease -PvozualAccessPolicyTestBuild=true
```

The current local APK reports version name `1.6.9-access-test`. Its test build
uses a two-minute account timer and a one-minute daily allowance as fallbacks,
but active Remote Config values override those numbers. The currently published
configuration supplies 60 daily minutes, so this local build presently shows
`60 min` after the trial. To verify the one-minute case again, scope
`free_daily_minutes = 1` to the access-test app version and remove the condition
after the test. A signed-in account's test timer starts the first time that
account is seen by this build. The daily allowance counts every second that
listening is active, including silence; it stops immediately when the user taps
**DETENER ESCUCHA**. At zero, VOZUAL stops listening and playback and blocks
another listening session. Settings explains the rule and has a reset control
that clears only this test account's local timer and usage.

This local build does not modify Firebase values and must not be uploaded to a
store. The test validates client behavior only; trusted server-side trial and
quota enforcement remains necessary before production rollout.

## Purchase testing without real charges

Development builds include a local VOZUAL Plus simulator for reviewing the complete paywall UX before store products are available. It is visibly labelled **test environment**, supports approved, rejected, cancelled, restored and reset states, and stores the simulated entitlement only in the app's private document directory. It is compiled behind `__DEV__`; it cannot unlock Plus in a release build and is not a substitute for receipt validation.

Release builds neither load nor grant local simulator entitlements. Explicit
`__DEV__` guards also remove simulation handlers and their messages from the
production JavaScript. Existing simulator files from a developer installation
cannot activate production Plus.

See [local simulator validation](VOZUAL_PLUS_SANDBOX_VALIDATION.md) for the physical-device scenarios tested and the remaining limitations.

Production-like testing must use the stores' official sandboxes rather than invented credit-card numbers:

- **Android:** create the subscription products in Google Play Console, add the tester as a license tester and install the app through an internal or closed test track. Google Play then offers test payment methods that never create a real charge.
- **iOS:** the source includes StoreKit 2 and Apple-signed backend verification.
  Configure the products and server notifications in App Store Connect, deploy
  the backend, and use a Sandbox Apple Account on a device or a TestFlight build
  for store-backed testing. StoreKit configuration files remain local-only
  transaction simulations and do not validate App Store services.

The product identifiers, entitlement names and billing periods must match across both stores. Localized price strings shown in release builds must always come from Google Play Billing or StoreKit. Firebase Remote Config controls rollout and feature gates, but it must not supply a price or declare that a user has paid.

## Safe rollout

1. Keep the normal 600-minute policy enabled with `monetization_enabled` and `quota_enforcement_enabled`. Account activation remains optional through `activation_required`.
2. Test Google and Apple activation on physical devices.
3. Select the Firestore location, create the database and deploy `firestore.rules`.
4. Validate store receipts and daily usage accounting.
5. Enable activation for internal testers, then for a small percentage of production users.
6. Deploy and verify the public privacy/deletion site and the owner-delete Firestore rules.
7. Use the separate server-side store checkout switches to control purchase availability while validating restoration and account deletion.
