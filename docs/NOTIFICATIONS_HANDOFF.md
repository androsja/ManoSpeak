# VOZUAL notification delivery handoff

The implementation covers opt-in `new_signs` notifications, grouped release
events, per-installation delivery preferences, Firebase Cloud Messaging (FCM),
and an in-app inbox. Production Firestore rules/indexes, TTL policies, the five
notification functions, and the 15-minute digest scheduler are deployed in
`vozual-lsc-prod`. Source and rollout evidence are tracked in
[DWP plan PLAN_001_notification_delivery_system](../.dwp/plans/PLAN_001_notification_delivery_system/README.md).
Android/iOS device delivery and store privacy disclosures remain to be
validated. This feature does not provide an admin user console or manual
broadcast campaigns.

## User behavior

- Notification consent defaults to off. Settings offers immediate, daily,
  weekly, and off for the `new_signs` type. The user can select a delivery time,
  weekday, IANA time zone, quiet-hour interval, and sign-language catalogue.
- The default is weekly, Wednesday at 18:00 in the installation time zone,
  with quiet hours disabled. Times are offered in 15-minute increments.
- The app offers quiet hours only for immediate delivery. Saving a daily or
  weekly schedule turns them off and keeps the chosen interval for later.
  Schedules saved by earlier builds keep their quiet hours until saved again.
- Immediate mode sends for each qualifying release. Daily and weekly modes
  group distinct new sign IDs across releases in that window. Empty windows
  produce no message. Quiet hours defer immediate or scheduled delivery until
  the configured end time. Delivery runs on a 15-minute Cloud Scheduler tick.
- The inbox remains available when push consent is off or OS permission is
  denied. Opening an event can navigate to the sign library; downloading signs
  remains a user action. Foreground receipt refreshes inbox state without
  showing a second alert.
- The first active release seeds known IDs without a historical notification.
  Later pointer activations create one immutable event only for IDs first
  appearing in that release. Corrections, phrase-only releases, removals,
  rollback reactivations, duplicate triggers, and a first seed do not create
  news.

## Data and storage contract

| Data | Location | Purpose and lifecycle |
| --- | --- | --- |
| Firebase Installation ID (`installationId`) and FCM registration token | App-private `vozual-notification-state-v1.json`; server-only `notificationInstallations/{installationId}` | Identify one app installation as the push destination and prove continuity during token rotation. No VOZUAL account is required. The app sends/updates the server subscription only after opt-in and permission approval. |
| Preferences | Local state file and server subscription | `consented`, `frequencyByType`, `timeZone`, `deliveryTime`, `weeklyDay`, `quietHours`, and `languageIds`. Turning consent off or selecting `off` deletes the server subscription and clears the locally stored registered token. A denied OS permission resets consent and removes an existing server subscription. |
| Release tracking state | Server-only `notificationReleaseState/{languageId}` | Previously seen stable sign IDs, last release ID, and update timestamp. Used to avoid historical, duplicate, and rollback notifications. |
| Published event | Public read-only `notificationEvents/{eventId}` | Versioned event metadata: event/type/schema IDs, language and release IDs, new sign IDs, creation timestamp, and published state. The inbox queries events for selected languages. It is not tied to a person or account. |
| Delivery attempt | Server-only `notificationDeliveryAttempts/{deliveryId}` | Delivery/window IDs, installation ID, event IDs, distinct sign count, language, frequency, scheduled time, status, attempt count, and operational timestamps. Source writes a fixed `expireAt` 30 days after the attempt is first created; the production TTL policy is active and deletion is asynchronous. FCM payload contains the type, delivery ID, language ID, sign count, and up to three published sign glosses. |
| Callable abuse counter | Server-only `notificationRequestLimits/{sha256(installationId)}` | Counts valid App Check-protected subscription updates/removals in a one-hour window. The limit is 30 calls per installation per hour. Source writes `expireAt` 24 hours after the window starts; the production TTL policy is active. The hashed document ID does not store the raw installation ID. |
| Inbox and read state | App-private `vozual-notification-inbox-v1.json` | Up to the newest 100 validated public events and local read event IDs. Read state is not synchronized to Firebase. |

Push title and body use published glosses from the active JSON release. A
single-sign notice names that sign; grouped notices preview up to three names
and state how many more are included. Invalid or missing glosses fall back to
count-based Spanish copy. The FCM data payload carries the same bounded name
preview and count. Notifications contain public sign names, not transcripts,
account IDs, installation IDs, or FCM tokens. The current inbox supports one
type, `new_signs`; additional types must be added to
the versioned type registry, payload validation, copy, eligibility and
destination rules before use. Preferences and delivery are not remotely
configurable from an admin console.

The Android manifest and iOS `Info.plist` disable native FCM auto-init by
default. After in-app consent and OS permission, the client enables auto-init,
obtains the token, and creates the VOZUAL server subscription. Opt-out disables
FCM auto-init, removes the server subscription, and attempts to delete the
native FCM token. Other Firebase products still use an installation ID for
their documented configuration, analytics, or diagnostics purposes;
notification opt-in does not disable those services.

### Retention and cleanup

- Opt-out deletes the server subscription after the client proves the current
  FCM token and passes App Check. It disables native FCM auto-init, attempts
  to delete the native FCM token, and clears the locally stored token after
  server removal succeeds. FCM `registration-token-not-registered` and
  `invalid-registration-token` errors also remove the server subscription.
- A token refresh updates the existing installation record after the client
  supplies its previous token. Reinstalling or uninstalling does not guarantee
  an immediate server deletion; an old token is removed when FCM later reports
  it invalid.
- Active `notificationInstallations` records remain until explicit opt-out or
  FCM reports an invalid token. They are installation-scoped, not tied to an
  Authentication account, and do not currently expire solely because an app is
  inactive. Do not describe account deletion as removing an installation
  subscription.
- `notificationDeliveryAttempts` carry 30-day expiry timestamps and
  `notificationRequestLimits` carry 24-hour expiry timestamps. Production TTL
  policies are active for both collections; deletion is asynchronous and
  records can remain for a period after `expireAt`. Public `notificationEvents`
  and `notificationReleaseState` follow their own release lifecycle and do not
  use these TTL policies.
- The local inbox cache is capped at 100 events. App-private state is not
  uploaded as read history. Clearing app data or uninstalling removes local
  files according to the platform's app-data behavior.

## Delivery and reliability

`setNotificationSubscription` and `removeNotificationSubscription` are
callables with `enforceAppCheck: true`. Their server handlers validate the
installation ID, token, consent and preference schema. Firestore rules deny
client access to installation and delivery records; published notification
events are readable but cannot be written by clients.

Immediate messages are sent by `deliverNewSignNotifications`. Daily/weekly
digests and transient retries run through `dispatchNotificationDigests` every
15 minutes. Retries occur after 15 minutes and stop after eight attempts.
Deterministic delivery IDs and server claims suppress duplicate work. Invalid
tokens are removed. FCM acceptance is not proof that a person saw a message;
an FCM accept followed by a function retry can still result in visible
best-effort delivery rather than an exactly-once guarantee. Publishing a sign
release does not depend on notification success.

The push channel is separate from Android's listening-service notification.
Android uses `vozual_updates`; iOS delivery requires APNs through FCM. A
notification tap is validated before routing to the inbox. Unknown or
malformed payloads take the safe unsupported inbox path.

## Production backend status and next stages

Verified on 2026-12-25 in `vozual-lsc-prod`:

- The registered Firebase apps are Android and iOS `com.androsja.vozual`.
  Android Play Integrity and iOS App Attest/DeviceCheck App Check provider
  configurations exist. Both subscription callables enforce App Check; a
  negative request without a token returned `UNAUTHENTICATED` and created no
  records.
- Firestore rules match the repository ruleset. Both notification-event
  composite indexes are `READY`. TTL is `ACTIVE` on
  `notificationDeliveryAttempts.expireAt` (30 days) and
  `notificationRequestLimits.expireAt` (24 hours).
- `observeSignJsonRelease`, `setNotificationSubscription`,
  `removeNotificationSubscription`, `deliverNewSignNotifications`, and
  `dispatchNotificationDigests` are active in `us-central1`, using the
  dedicated `vozual-notification-runtime` service account. Its project roles
  are limited to the required Firestore data operations and FCM send permission,
  plus the Eventarc receiver role for Firestore-trigger delivery. Cloud Run
  Invoker is granted only on the two Eventarc target services.
- `firebase-schedule-dispatchNotificationDigests-us-central1` is enabled every
  15 minutes. During rollout, the production sign pointer moved to
  `lsc-co-json-v112` (66 signs, 76 phrases). Codex did not publish the release.
  Once Eventarc delivery was authorized, the observer created exactly one
  public `new_signs` event for `NOSOTROS-DOS`. This was a real pointer
  activation, not a synthetic event. No production push was sent.
- The observer state records 66 known sign IDs. `notificationInstallations`,
  `notificationDeliveryAttempts`, and `notificationRequestLimits` remain empty,
  so there is no registered destination and no FCM delivery attempt.
- The first Eventarc attempts returned 403 while receiver/invoker IAM was
  incomplete. The dedicated service account now has Eventarc Event Receiver
  and per-service Cloud Run Invoker on both trigger targets. One retry returned
  403 about a minute after the final binding; the next observer delivery
  returned 204 and created the single-sign event. The unauthenticated callable
  check returned the expected 401. Log review did not expose or detect
  token-like values or email addresses.

This confirms the production backend is ready to observe real sign releases,
but it does not prove a release-signed app can register an installation or a
person can receive a push. Remaining rollout work:

1. **Android internal Play test:** the owner-provided tester link opened on the
   connected Pixel 10a and Play displayed `Vozual (versión Beta interna)`.
   Play installed version 3.0.0/code 32 from `com.android.vending`; first
   launch displayed Colombia's catalogue with 66 signs. No notification
   permission dialog appeared, `POST_NOTIFICATIONS` remains denied, and no
   production installation was registered. Release App Check, explicit opt-in,
   token persistence, opt-out, and delivery remain untested. Continue after
   owner approval to opt in and grant Android permission. A controlled push
   test needs a new approved sign release after registration; the existing
   `NOSOTROS-DOS` event predates the subscription and will not be resent.
2. **iOS device/TestFlight test:** confirm APNs credentials for the registered
   production Firebase iOS app, then test release App Check, consent, token
   registration, foreground/background/cold-start delivery, and opt-out on an
   owner-controlled device.
3. **Privacy and operations:** update the live privacy policy and owner-managed
   Play Console/App Store Connect declarations against the final SDK behavior;
   review production function logs and delivery monitoring without exposing
   tokens or installation IDs. See [Android Data safety](./ANDROID_DATA_SAFETY.md).

Use the DWP evidence for current production state and exact verification
results. Local test success is separate from store-installed device evidence.

## Store disclosure checklist

`docs/ANDROID_DATA_SAFETY.md` is an engineering worksheet, not a submitted
Play declaration. Before a store release, review every bundled Firebase SDK
and the final artifact. Google Play classifies identifiers such as Firebase
Installation ID as “Device or other IDs”; its disclosure form includes
collection by libraries/SDKs and has separate purposes for app functionality
and developer communications. Verify whether Firebase is acting as a service
provider for the final transfer before choosing the shared answer. The FCM
token is optional for the notification feature, although the same Play data
type is already used by other Firebase features in this app.

For App Store Connect, review the current Firebase Apple-platform collection
guide and the release's actual SDK behavior. Account for the installation/FCM
and APNs identifiers, user opt-in, and any SDK-recorded notification
interaction event. VOZUAL does not add notification title/body, sign IDs,
glosses, account identifiers, tokens, or installation IDs to custom Analytics
or Crashlytics events. Do not mark this feature as tracking or advertising.
The owner must submit both store forms; code changes do not update them.

## Local validation evidence

The implementation was validated locally with:

```bash
npm --prefix functions run check
npm --prefix mobile test -- --runInBand
npm --prefix mobile run typecheck
npm --prefix mobile run lint
```

The functions check includes unit tests and Firestore Emulator rules tests. The
mobile Jest suite includes notification delivery-client, inbox, preference,
permission, routing, offline, and localization coverage. These gates do not
validate Firebase Console setup, APNs credentials, production App Check,
production deployment, or receipt of a real push on a store-installed build.

| Test type | Coverage |
| --- | --- |
| Backend unit | Safe name extraction from active published manifests; single-sign copy; bounded grouped previews; missing-name fallback; public FCM data shape. |
| Backend service | Immediate, daily and weekly delivery; digest aggregation and deduplication; active-release filtering; quiet hours; retries and invalid-token removal. |
| Firestore Emulator | Public published-event reads and server-only installation/delivery records. |
| Mobile Jest | Consent and OS permission; App Check; token rotation and opt-out; acceptance of the enriched payload while preserving validated tap routing. |

### Security adversarial coverage added

The notification tests also exercise these abuse and race cases:

1. A first registration cannot claim a different previous FCM token.
2. Concurrent first registrations cannot replace the token that wins the
   installation claim.
3. A stale token cannot remove a subscription after token rotation races with
   opt-out.
4. Caller-supplied schema, timestamps, installation IDs, tokens, and admin
   fields are discarded; registration without consent creates no record.
5. Short, oversized, whitespace/control-character tokens and excessive
   language lists are rejected before persistence.
6. Unpublished, wrong-type, duplicate-sign, or unsafe-language events cannot
   trigger FCM delivery.
7. Push data excludes the recipient token, installation ID, and release event
   ID.
8. The Firestore adapter checks token continuity inside transactions for
   registration, rotation, and removal.
9. Clients cannot list, create, or delete installation and delivery records.
10. Event collection reads require the public-event predicates; unfiltered
    collection queries and drafts are denied.
11. Valid subscription updates/removals are limited to 30 per installation per
    hour; rate-limit keys hash the installation ID and expire after 24 hours.
12. Delivery attempts keep a fixed 30-day expiry across retries and terminal
    updates; quiet-hour deferred records also receive an expiry.

These checks validate application behavior and Firestore rules in local tests.
The production backend, IAM, App Check configuration, indexes, TTL, and
scheduler were separately verified as described above. Local tests still do
not prove release-build attestation, APNs/Play delivery, or store declarations.
App Check and the per-installation callable limit reduce abuse but do not
replace project-level monitoring and response.

### Controlled physical-device staging matrix

Run each relevant case on an Android release-signed staging build and an iOS
staging/TestFlight build, using only owner-controlled test devices and test
installations. Record app version, OS, Firebase project alias, expected result,
and observed result; never include full FCM tokens in screenshots or logs.

| # | Scenario | Expected result |
| --- | --- | --- |
| 1 | Clean install and upgrade from the existing app | User sees a clear explanation; upgrade keeps working and does not silently opt in. |
| 2 | First opt-in and OS permission | OS prompt appears only after the user enables notifications; an approved prompt creates one installation subscription. |
| 3 | Deny or revoke OS permission | App remains usable, no new push subscription is kept, and the UI reflects the denied state. |
| 4 | Valid App Check on a release build | Attested calls register successfully; no debug token is used. |
| 5 | Invalid/missing App Check | Subscription create/remove calls fail and make no server-side change. |
| 6 | Preference changes and app restart | Frequency, time, weekday, quiet hours, and language choices persist as selected. |
| 7 | FCM token rotation | The current installation updates with the previous token proof; stale-token requests fail. |
| 8 | Opt out / set frequency off | Server subscription and local token state are removed; later release events send nothing to that installation. |
| 9 | Immediate single-sign release | One push arrives with the published sign name and opens the validated inbox destination. |
| 10 | Several signs in one digest window | One grouped push arrives with a bounded name preview and correct count. |
| 11 | Empty daily/weekly window | No push arrives and the next delivery time advances. |
| 12 | Local delivery time and quiet hours | Digest follows the selected local schedule; immediate delivery waits until quiet hours end. |
| 13 | App foreground and background receipt | Foreground does not show a duplicate alert; background delivery displays once. |
| 14 | Tap from background and cold start | Tap opens the inbox, rejects malformed payloads safely, and does not expose private identifiers. |

Do not treat the device matrix as passed until both platforms have recorded
results. The notification test suites can pass locally while release-device
App Check attestation, APNs/Play delivery, or store disclosures remain
unverified.

Physical Android and iOS delivery remains a separate staged test on
store-signed builds. These automated checks do not claim a real-device delivery
result.

### QA environment status — 2026-12-24

- Firebase project `vozual-qa` has Blaze billing enabled and a Firestore
  database in `southamerica-east1`. The five notification functions are
  deployed and active in `us-central1`; Firestore rules and indexes are also
  deployed there.
- The QA project contains a copy of the active public LSC JSON release
  `lsc-co-json-v110` (version 110): 64 signs, 74 phrases, 190 motion chunks,
  and 72 compressed chunks. Only release documents were copied; no user or
  billing records were copied. The release observer seeded its baseline state
  with zero new signs, so the initial copy created no notification event.
  A later controlled QA event for the existing HOLA sign produced one
  successful immediate delivery; it did not change the active release.
- Android QA uses the separate `qa` build type and package
  `com.androsja.vozual.qa`. Its Firebase config is under
  `mobile/android/app/src/qa/`; the existing debug config for
  `test-project-44eb8` is preserved. The QA APK is locally debug-signed and
  depends on Metro; it is not a store candidate. The QA `google-services.json`
  is gitignored and must be regenerated locally with:

  ```bash
  firebase apps:sdkconfig ANDROID 1:798865578531:android:839f5156b76bf5b5b0af96 --project vozual-qa --out mobile/android/app/src/qa/google-services.json
  ```
- On the connected Android device, the QA app loaded the release, downloaded
  and verified all 64 signs, and saved/reloaded weekly preferences. The owner
  enabled push consent and accepted `POST_NOTIFICATIONS`. Firebase App Check
  was enabled for the QA project and the device's debug token was registered
  server-side; the secret is not stored in the repository.
- A controlled HOLA event reached the device while the app was in the
  background. The notification displayed “¡Nueva seña: HOLA!”, the delivery
  attempt completed with `sent`, tapping it opened the inbox, and the item was
  marked read. This proves Android QA delivery for one controlled event, not
  release-triggered publication or the full device matrix. iOS/APNs is not
  configured in this QA project.

### Agent resume checkpoint — 2026-12-25

Use this section to resume the physical QA work without repeating the already
completed setup. The generic 14-case matrix above is the full staging plan;
these statuses describe the evidence recorded so far.

| Area | Current evidence |
| --- | --- |
| Android QA preference save and reload | Passed on the connected Pixel 10a. Consent is enabled and Android notification permission is granted. App Check used the QA app's registered debug token. |
| Android immediate single-sign push | Passed once with HOLA: notification arrived in background, opened the inbox, and was marked read. |
| Automated notification behavior and rules | Passed: 73 backend unit tests, 5 Firestore emulator integration tests, 155 mobile suites (1,169 passed, 1 skipped), typecheck, lint (77 warnings, 0 errors), and `:app:assembleQa`. The latest QA assembly was built with Node 20 and installed as `3.0.0-qa` (versionCode 32). |
| Weekly grouped digest and empty weekly window on a physical Android device | Both passed on the connected Pixel 10a; see the recorded results below. |
| Inbox sign names and clear-all on a physical Android device | Passed after the latest UI change; see the recorded result below. |
| Android opt-out, denied permission, QA foreground receipt and cold-start tap | Passed on the Pixel 10a. QA token rotation and release-attested App Check remain open. |
| iOS/APNs delivery | Not configured or tested in `vozual-qa`. |

### Production Android Play-installed check — 2026-12-25

The owner-authorized production opt-in check used the Pixel 10a with Play-installed
version 3.0.0/code 32 (Android 17/API 37). The Colombia catalogue downloaded 66
signs. At startup, Android did not prompt for notification permission. In
Preferences, weekly delivery was selected for Tuesday at 18:00 in
`America/Bogota`; the owner enabled push consent and accepted the
`POST_NOTIFICATIONS` system prompt. The permission is granted on the device.

Saving preferences failed with the in-app message “No se pudieron guardar las
preferencias. Inténtalo de nuevo.” Logcat showed the release App Check provider
could not fetch a token (`Too many attempts`). A read-only Firestore check of
`vozual-lsc-prod` found zero `notificationInstallations` and zero
`notificationDeliveryAttempts`. No push was sent. Production registration is
blocked until the Play Integrity/App Check failure is diagnosed. Do not retry
rapidly, register a debug token, or disable App Check enforcement.

Read-only configuration checks confirmed the Firebase App Check Play Integrity
config exists with a 3600-second token TTL, the installed Play APK's signing
SHA-256 is registered on the Firebase Android app, and the device-integrity
minimum is `NO_INTEGRITY`. These checks do not identify the failed token
exchange. Check the App Check/Play Integrity metrics or a diagnostic from the
original provider failure before retrying.

The read-only enabled-services list for `vozual-lsc-prod` did not include
`playintegrity.googleapis.com`. This is a lead, not a confirmed cause. Check
Google Play Console → App integrity → Play Integrity API and confirm it is
linked to this same Firebase project before another registration attempt.

The owner later provided a Play Console screenshot showing project VOZUAL
(`542813718733`) linked, with Play Integrity responses enabled for license,
application integrity, and device integrity. Google Cloud now reports
`playintegrity.googleapis.com` enabled. One save retry after linking failed
with `RNFBAppCheck: Too many attempts`. After force-stopping and cold-launching
the same Play-installed code32, Play Integrity returned a token and the
App Check-enforced subscription callable registered the device. Firestore
then had 1 installation and 0 delivery attempts. A read-only Cloud Logging
query returned no `ExchangePlayIntegrityToken` entries. The link plus cold
restart recovered registration; the initial throttling cause is not proven.
No push was sent.

The registered preferences are weekly at 18:00 in `America/Bogota`, consented.
Firestore stores `weeklyDay=3` with `nextDeliveryAt=2026-12-30T23:00:00Z`,
which is Wednesday at 18:00 local. Code32 showed Tuesday for selected index 3
because its weekday labels are one day behind the backend's Sunday-zero
schedule. Do not change the saved day through that stale UI. Current source
formats weekday labels in UTC; on a later candidate, verify Wednesday for the
existing value, then select Tuesday if that remains the owner's preference.

Follow-up code review found that `mobile/index.js` initialized App Check at
every app launch while notifications were enabled, before the user opted in.
That eager call has been removed; the consent- and permission-gated subscription
path initializes App Check when registration is requested. Background FCM
message handling remains registered. Full mobile Jest passed (155 suites,
1,169 passed, 1 skipped), typecheck passed, and lint passed (77 existing
warnings, 0 errors) under Node 20.19.4. The Play-installed code32 does not
include this change. Validate the fix in a later Play candidate after checking
the next unused versionCode.

The Play-installed code32 still places the notification button below the avatar
and displays a generic inbox title for NOSOTROS-DOS. The current source changes
for the header button and sign-name title postdate that AAB. The missing badge
metadata was corrected in immutable release `lsc-co-json-v114`, now active with
67 signs and 77 phrases. NOSOTROS uses the first-release timestamp from v111
(`2026-12-25T14:21:48.436Z`); NOSOTROS-DOS uses v112
(`2026-12-25T14:27:43.976Z`). The publisher verified both fields after
activation. The release observer knows all 67 sign IDs and created no new
notification event for v114, so this metadata correction sent no push. The
badge itself is rendered from release metadata and does not require an app
binary update; reopen or refresh the library on code32 to check it.

For every new sign, `review.publishedAt` in the linguistic catalog is mandatory
before upload. `publish:draft` sets the UTC publication time automatically and
`publish:sign` rejects a new sign without it. The JSON publisher copies it
into the sign manifest, where the library uses it for the seven-day NUEVA
badge. Preserve existing timestamps on later releases. If a published sign is
missing this field, recover its first-release timestamp from immutable release
history before backfilling it.

A Play-delivered 3.0.1/versionCode 33 was installed on the Pixel 10a from the
internal testing link. That build crashes at startup during the Android in-app
update status check (`Cannot convert argument of type LinkedHashMap`), so push
delivery and notification-permission behavior are not validated in that binary.
The bridge now uses `WritableMap`; the next Android candidate is 3.0.2/code 34.
The code 34 QA build launched and opened the notification inbox and preferences,
but this local QA result is not Play delivery evidence. `POST_NOTIFICATIONS` was
already granted on the QA package from prior setup; it remains denied on the
Play-installed code 33 package, and no push was sent during this check. Recheck
the inbox, preferences, push permission, and sign-name tap-through after code 34
is available from Play. A signed local candidate is archived at
`mobile/build/releases/vozual-3.0.2-googleplay-34.aab`; it has not been uploaded.
Keep code 33 retired; any later upload must use a verified unused code above 34.
Never use a debug or temporary validation key for a Play candidate.

#### Completed weekly digest test and cleanup

The Pixel exposed an off-by-one weekday-label bug: `Date.UTC(...)` was formatted
in the device's local time zone, so a server Sunday-zero weekday index could be
shown as the previous day. `NotificationInboxScreen.tsx` now formats the day
labels in UTC, and its focused Jest suite passed 8/8 on Node 20.19.4. On the
Pixel, the saved server value `weeklyDay=3` now appears as Wednesday (`mié`).

To trigger the QA scheduler without waiting a week, the owner-controlled QA
subscription was temporarily changed in the app to Thursday at 19:00 in
`America/Bogota`. Firestore confirmed `frequency=weekly`, `weeklyDay=4`, and
`nextDeliveryAt=2026-12-25T00:00:00.000Z`. The first run correctly sent nothing
because the synthetic events used readable glosses where the release requires
its canonical encoded sign IDs. The test data was corrected to use the active
manifest IDs; no production data or release was changed. Two synthetic public
QA events used three distinct signs already in `lsc-co-json-v110`:

- `qa-weekly-digest-20261224-a`: `hola`, `gracias`
- `qa-weekly-digest-20261224-b`: `gracias`, `por-favor`

The active manifest IDs were used for HOLA, GRACIAS, and POR FAVOR. The event
created trigger skipped them for immediate delivery because the subscription
was weekly. After the first empty window advanced `lastDigestAt`, the two
events were updated with timestamps after that cutoff and the QA-only
`nextDeliveryAt` field was moved just into the past. This let the deployed
scheduled worker test grouping immediately without changing the saved
preference. The Cloud Scheduler job was invoked with:

```bash
gcloud scheduler jobs run firebase-schedule-dispatchNotificationDigests-us-central1 \
  --location=us-central1 --project=vozual-qa
```

This produced one `sent` weekly delivery attempt with `signCount=3`, two event
IDs, and `scheduledFor=2026-12-25T00:03:26.577Z`. The Pixel displayed one
notification: “¡3 nuevas señas en VOZUAL!” with “Incluye GRACIAS, POR FAVOR y
HOLA; ya están en tu biblioteca.” Tapping it opened the inbox; both synthetic
inbox items were marked read. Only the two synthetic event documents were then
deleted; the sent delivery attempt was kept as evidence.

On December 25, 2026, the focused local scheduler regression was rerun with
`node --test --test-name-pattern='daily and weekly modes suppress empty digests and send distinct signs in due digest windows' functions/test/notification-delivery.test.js`.
The selected test passed (1 passed, 24 skipped by the name filter, 0 failed).

The app preference was restored and verified in Firestore: weekly,
`weeklyDay=3` (Wednesday), 18:00, `America/Bogota`, consent still on, with
`nextDeliveryAt=2026-12-30T23:00:00.000Z`. There are no remaining
`qa-weekly-digest-*` event documents. Do not touch production.

#### Completed empty weekly window test

After cleanup, the QA event window contained no eligible events. The internal
QA `nextDeliveryAt` field was moved five seconds into the past and the deployed
scheduler was run once. It processed the subscription, created no additional
delivery attempt, advanced `lastDigestAt`, and left the next normal delivery
at `2026-12-30T23:00:00.000Z`. The Pixel notification shade contained no VOZUAL
push after this run. This physical empty-window case passed; no synthetic
events remain.

#### Inbox names and clear-all validation

Published sign IDs encode the normalized gloss as six-hex-digit Unicode code
points. The inbox decodes that existing ID locally, so it needs no additional
Firebase read and does not depend on the sign being installed on the device.
Cards show up to three names and a `+N more` suffix for larger releases.

The `Borrar todo` action appears only while the inbox has events and asks for
confirmation. Confirming clears the device-local inbox and stores a timestamp
watermark so old remote events do not return on the next refresh. It does not
delete public Firebase events or delivery-attempt records.

On the Pixel 10a, the cards showed `GRACIAS · POR FAVOR` and `HOLA · GRACIAS`.
The owner confirmed the clear action; the inbox displayed its empty state. The
app was force-stopped and reopened, and the empty state persisted with no
event cards or clear button.

#### Listener header layout

Notification access is a 44 dp bell button in the listener header with a
bounded unread badge. The wide notification row was removed from the panel
under the avatar. Playback speed is now a compact current-speed button; it
opens a wrapping, scrollable picker so the five speed choices fit narrow
screens and larger text settings. Selecting a speed continues to save the same
local playback preference. The bell remains behind `NOTIFICATIONS_ENABLED`.

Automated coverage checks the compact picker interaction, selected speed,
preference persistence, and that notification access lives in the header.
On December 24, the Pixel 10a was updated to the QA build and opened the
listener screen. The compact picker opened, changed to 3×, and was restored to
2×; the bell opened the inbox. The device was left on the listener screen.
Large system text and iOS layout still need visual checks.

#### Remaining physical QA order

1. On Android QA, turn consent off and confirm the server subscription is
   removed and later test events produce no delivery. Re-enable only through
   the user's explicit opt-in flow.
2. Revoke Android notification permission in system settings; confirm the app
   stays usable and does not retain an active push subscription. Restore the
   permission only if needed for later approved QA.
3. Check Android foreground receipt, background receipt, and a tap after a
   force-stop/cold start. The existing background receipt and tap passed.
4. Record token rotation and release-attested App Check separately; the
   current debug-signed QA app does not prove Play Integrity behavior.
5. Configure the QA iOS Firebase app with APNs credentials, then repeat the
   opt-in, digest, permission, foreground/background, cold-start, and opt-out
   cases on an owner-controlled iPhone.

The worktree contains unrelated owner changes. Do not clean, restore, or
commit them. Notification files are mixed with those edits; review the scoped
diff before any commit.

## Owner-only direct FCM smoke test

On December 25, 2026, the owner authorized one manual push to the sole
registered, consented installation in `vozual-lsc-prod`. The connected Pixel
10a was running VOZUAL 3.0.0 (version code 32), with Android notification
permission granted. FCM HTTP v1 accepted the direct token-targeted message,
and Android recorded it on channel `vozual_updates` with title
`¡Nueva seña: NOSOTROS-DOS!`. The owner confirmed that the push arrived on
the Pixel.

This was a single-device display smoke test. It did not create a
`notificationEvents` document or a `notificationDeliveryAttempts` record, and
it does not validate scheduled digest dispatch, multi-device delivery,
foreground receipt, or iOS/APNs. The existing weekly preference was not
changed.

## Android 3.0.3/code 35 — Play delivery and device smoke test (2026-12-25)

The push-consent control now appears directly below the notification-preferences
intro. It is a prominent **ACTIVAR NOTIFICACIONES** action. Tapping it saves the
explicit opt-in and immediately asks Android for permission; the screen no
longer requires scrolling to the bottom and tapping **GUARDAR PREFERENCIAS** to
reach the system prompt. The bottom save action still saves schedule, frequency,
weekday and quiet-hours edits. When frequency is set to off, activation is
disabled and the card explains that a frequency must be selected first. Push
remains user-controlled, and the inbox remains usable without permission.

Android **3.0.3/versionCode 35** was built from committed source `aa32fac`.
Artifact:
`mobile/build/releases/vozual-3.0.3-googleplay-35.aab` (87,630,619 bytes;
SHA-256 `ce0ec3f3aa965b7dd1741faaaa0180a15cb5d2c2e69cba5a1004e8da70ca8021`).
It passed the release verifier: package `com.androsja.vozual`, API 36, signed
with the non-debug upload certificate, ARM64 and ARMv7 only, and 26 ARM64
libraries aligned to 16 KB. `bundletool` confirmed versionName `3.0.3` and
versionCode `35`. The owner shared the internal-test link. On the Pixel 10a,
Google Play showed **Vozual (versión Beta interna)** and **Actualizar** with code
34 installed. After tapping it, package manager reported code 35/version 3.0.3
with installer `com.android.vending`. This confirms delivery to the enrolled
tester on that internal track; it does not establish a public production
rollout or a Play Console production status.

Validation on the committed candidate: notification screen tests passed (9/9);
full Jest passed (152 suites, 1,161 passed, 1 skipped); TypeScript passed;
ESLint passed with 77 warnings and no errors; dependency audit passed; compiled
sign-resource checks passed (62 resources, 0 structural errors); Android
Gradle `verifyReleaseUnitTestConfiguration`, `lintRelease` and `bundleRelease`
passed. On code 35 from Play, the Pixel opened the app and the notification
preferences screen showed the top-positioned **DESACTIVAR NOTIFICACIONES**
action, confirming the updated control is visible with existing consent. The
system permission was already granted, so a first-consent permission prompt was
not exercised. The Android delivery matrix remains open. No push was sent while
producing the candidate; the separate single-device smoke test below was run
after the owner requested reception QA.

### Push reception after Play update

The Pixel was on the home screen when one direct FCM HTTP v1 message was sent
to exactly one consented registration associated with this device. FCM accepted
the message, and Android's notification manager recorded the title
`VOZUAL · prueba de recepción` and body
`Confirmación de push en el Pixel 10a · 25 dic 2026.` on channel
`vozual_updates`. This confirms background system-notification reception on the
Pixel. The test used a direct token-targeted message: it did not create a sign
publication event or delivery-attempt record and does not validate scheduled
weekly dispatch, foreground handling, notification-tap routing, other devices,
or iOS/APNs.

After the Play update and app launch, the same consented registration remained
present: `America/Bogota`, weekly frequency, and an FCM token. Its `lastSeenAt`
advanced to `2026-12-25T21:25:20.345Z`; the notification preferences UI still
showed consent enabled. No preference was changed during this check.

### Android QA permission, token and tap results — 2026-12-25

The separate `com.androsja.vozual.qa` package uses Firebase project
`vozual-qa` and was version 3.0.2-qa/code 34. With QA consent disabled and the
Android permission reset for that package, launching VOZUAL showed no system
dialog. Tapping the top-positioned **ACTIVAR NOTIFICACIONES** action displayed
Android's permission prompt. **Permitir** restored a consented weekly QA
registration with an FCM token. In a second cycle, **No permitir** left the app
usable, kept `POST_NOTIFICATIONS` denied and left zero QA installation records.
The QA permission and weekly opt-in were restored afterward.

A direct FCM message to the one consented QA token was accepted and appeared on
Android. After terminating the QA process, a second message with the supported
`new_signs` payload was accepted; tapping it relaunched QA and opened the inbox.
These are QA-package results, not Play-signed production evidence.

With QA in the foreground, one additional direct `new_signs` FCM message was
accepted. Android logcat recorded `RNFirebaseMsgReceiver: broadcast received
for message`; QA remained the top resumed activity and no new system
notification was posted, which matches the foreground path's inbox-refresh
behavior. This was package `com.androsja.vozual.qa`/code 34 and does not prove
foreground delivery on the Play-installed code 35 binary.

The Android production notification service regression file passed 25/25 tests.
The focused mobile suites for `NotificationService`, `NotificationInboxService`,
`NotificationInboxScreen`, `AppUpdateService` and `AppUpdateCard` passed 28/28.
The `NotificationService` suite was rerun with Node 20.19.4 during the token
review and passed 6/6, including the existing token-refresh and opt-out cases.
These unit tests cover client calls and state changes; they cannot validate
that FCM accepts a token obtained on the physical device.

### Production token re-registration issue

The owner-provided Firebase Console screenshot confirms project
`vozual-lsc-prod`, project number `542813718733`, Android package
`com.androsja.vozual`, and app ID
`1:542813718733:android:c60dd5edc7031fbef60184`. The package and app ID match
the production `google-services.json` and the embedded resources in the
3.0.3/code 35 AAB. A project/app mismatch in that candidate is therefore
unlikely.

Source review found the expected token lifecycle: opt-out removes the server
subscription, calls FCM `deleteToken()`, and clears the locally stored token;
opt-in calls `getToken()` and registers that value, while token-refresh events
queue a new registration. The source now validates a newly supplied or rotated
token with Firebase Admin Messaging in dry-run mode before the callable stores
it. A dry run asks FCM to validate the token without delivering a message. If
FCM returns an unregistered-token error, the Android client deletes that token,
requests a new one, and retries registration exactly once. Other validation
failures do not trigger token rotation and are not persisted as successful
registration.

These changes are local source only. They are not in the Play-delivered
3.0.3/code 35 binary and have not been deployed to `vozual-lsc-prod`. They do
not prove why the code35 token became unregistered. Automated tests cover
server preflight, rejection without persistence, one successful client refresh
retry, and the single-retry limit. Do not send another production push until a
later Play-installed candidate uses the server-side preflight and an owner-only
delivery check succeeds. Never log or share raw FCM tokens.

After QA permission checks, the production Play app's weekly opt-in and granted
OS permission were restored. Its App Check-enforced registration call succeeded
on code 35 (`lastSeenAt=2026-12-25T22:00:49.313Z`). A direct FCM send to the
newly registered Pixel token returned HTTP 404 `NOT_FOUND`, FCM error
`UNREGISTERED`, twice; neither attempt was delivered. A direct FCM message to
the QA token was accepted. The earlier code 35 production background push had
been accepted before the production opt-out/re-opt-in cycle. Keep the
production delivery matrix open until the production token can be refreshed
and a targeted FCM send succeeds. Do not send to the older unverified
production registration.

### Remaining Android checks

- Re-test production token registration after the local server and mobile
  changes have passed review, been deployed to the intended environment, and
  are present in a Play-installed candidate. The code35 installation remains
  consented weekly in `America/Bogota`, with `POST_NOTIFICATIONS` granted; its
  newly registered token was rejected by FCM.
- Test foreground delivery on Play-installed code 35. QA code 34 foreground
  receipt passed; the production binary remains untested in foreground.
- Exercise the code 31/no-notifications to code 35 upgrade. A prior Play run
  upgraded code 31 to code 32, and the current run upgraded code 34 to code 35;
  the exact old-to-current path was not run. The code 31 AAB is absent from this
  workspace, and the Pixel now has only code 35 installed. Do not uninstall or
  downgrade it without the owner's approval because local app data would be
  erased. Prefer a second device with code 31 or an isolated signed setup.
- The physical in-app update card flow was not exercised before the Pixel was
  updated from Play; its service and component tests passed locally.
- Configure QA iOS APNs and use an owner-controlled iPhone for iOS tests.

### 2026-12-25 — FCM token preflight source fix

- The subscription callable now performs an FCM dry-run for a new or rotated
  token before persisting it. An FCM invalid-registration-token result is
  returned as a stable failed-precondition error; other FCM validation failures
  return an unavailable error. The dry-run does not deliver a message.
- Android handles the specific invalid-token result by deleting the local FCM
  token, requesting another token, and retrying registration once. It does not
  loop, log token contents, or mark local registration active before the server
  accepts the replacement.
- Functions checks passed: 76 unit tests and 5 Firestore Emulator rule tests.
  Mobile Jest passed 158 suites (1,179 passed, 1 skipped); typecheck passed;
  lint reported 0 errors and 77 existing warnings. Focused token tests passed
  27/27 in Functions and 8/8 in mobile.
- The mobile retry is included in the local 3.0.4/code36 AAB documented below.
  The `setNotificationSubscription` server preflight was deployed later; see
  the production promotion readiness record below. The fix does not establish
  the cause of the earlier code35 `UNREGISTERED` response.

### Android 3.0.4/code 36 candidate — 2026-12-25

- Commits: `888fe64` (FCM token preflight/retry source and handoff) and
  `9a2dfdb` (version name/code). Built from the clean committed worktree; the
  QA-only working-tree changes were excluded.
- Artifact: `mobile/build/releases/vozual-3.0.4-googleplay-36.aab`,
  87,631,325 bytes, SHA-256
  `290832ed7a5e3c85688742df2a612494544e07b674e1490628e7ec5c236218a5`.
- The official Android release gate passed with Node 24: 152 Jest suites,
  1,163 passed and 1 skipped; typecheck; lint; dependency and avatar-resource
  audits; Gradle release tests/lint/bundle; signed AAB verification for API
  36, two ABIs and 16 KB ARM64 alignment. The bundle manifest confirms
  package `com.androsja.vozual`, version `3.0.4` and code `36`; production
  Firebase project configuration is `vozual-lsc-prod`.
- The owner-provided Play Console screenshot showed the internal track active
  with version 35 (3.0.3), available to internal testers, published December
  25 at 16:08. The owner later reported uploading code36. Play installed
  version 3.0.4/code36 on the Pixel 10a and the device launched it. Other
  tracks were not shown, so global versionCode uniqueness remains to be
  confirmed in App Bundle Explorer. The production Functions were not
  deployed as part of this Android push check.

### Android 3.0.4/code 36 — Pixel 10a delivery and tap — 2026-12-25

- After launching the Play-installed code36 app, its consented Pixel
  registration was current. Exactly one direct FCM HTTP v1 message was sent
  to that registration; no other registration was targeted and the request was
  not retried.
- FCM accepted the send. Android's notification manager showed
  `VOZUAL · prueba de recepción` / `Push de prueba enviada al Pixel 10a.` on
  channel `vozual_updates` while VOZUAL was in the background.
- Tapping that system notification relaunched/resumed `com.androsja.vozual` and
  opened the VOZUAL **Notificaciones** inbox. The screen showed three unread
  sign notices: `ADULTO`, `SEPTIEMBRE`, and `NOSOTROS-DOS`.
- This validates direct Android background delivery and tap-to-inbox routing
  on the Play-installed code36 build. The diagnostic message was sent directly
  to the token; it did not create a sign-release event or a delivery-attempt
  record. It does not validate sign-publication observation, digest grouping,
  scheduled delivery, foreground delivery, or iOS/APNs.
- The server-side FCM token preflight change described above remains
  undeployed. This successful delivery proves the current Pixel registration
  accepted one FCM message; it does not validate that pending Functions change.

### Production read-only rollout check — 2026-12-25

- `observeSignJsonRelease`, `deliverNewSignNotifications`,
  `dispatchNotificationDigests`, `setNotificationSubscription`, and
  `removeNotificationSubscription` were ACTIVE in `us-central1`. The Cloud
  Scheduler digest job was ENABLED every 15 minutes in UTC.
- Firestore contained two notification installation records with consent and
  an FCM token; both had `lastSeenAt` within the preceding seven days. The
  aggregate check did not identify which physical device owns the second
  record. A no-delivery FCM validation of the older token returned `NOT_FOUND`;
  the newer Pixel token remains the only confirmed valid registration. If a
  production digest runs before stale-record cleanup, FCM may reject the older
  token, but that record is not a confirmed deliverable device.
- The deployed `setNotificationSubscription` update time precedes commit
  `888fe64`, which introduced the FCM token preflight. The preflight source is
  therefore still undeployed. No production function or scheduler was changed
  during this audit. The older-token check used `validate_only`; no additional
  message was sent.

### Android 3.0.4/code 36 — Redmi Note 8 Pro upgrade and registration — 2026-12-25 (America/Bogota)

- The Redmi accepted the internal-test invitation. Play first installed the
  public 2.1.2/code 31 build, then showed the internal beta listing and
  updated the existing installation to 3.0.4/code 36. `dumpsys package`
  confirmed code 36; the app launched with the 69-sign catalogue and its
  notification inbox. The app was not uninstalled between versions.
- The device runs Android API 30, where `POST_NOTIFICATIONS` is not a runtime
  permission. The in-app push consent is still required.
- The Redmi's in-app notification setting was enabled with weekly frequency.
  The screen then displayed “No se pudieron guardar las preferencias. Inténtalo
  de nuevo.” A subsequent explicit save attempt showed the same error. Firestore
  remained at two older consented token records; the newest `lastSeenAt` was
  about 61 minutes old, so no Redmi registration was created. No push was sent
  to the Redmi.
- No `setNotificationSubscription` Cloud Run request appeared during the five
  minutes after the save attempt, and device logcat had no App Check/Functions
  detail. Root cause is not isolated. Keep Redmi push reception pending; do not
  treat its local “disable notifications” button state as server registration.

### Android 3.0.4/code 36 — Pixel preference save comparison — 2026-12-25 (America/Bogota)

- On the Play-installed Pixel 10a, the existing production notification
  preferences were saved again without changing their values. The app showed
  “Preferencias guardadas.” The production `setNotificationSubscription`
  logs recorded callable request verification at `2026-12-26T02:56:13Z`.
- No push was sent during this save check. This confirms the Pixel could pass
  the production callable path at that time; it does not validate automatic
  sign-release delivery or the Redmi's registration.
- The failed Redmi save attempt at approximately `2026-12-26T02:49Z` has no
  matching production callable log. A later cold launch reproduced the
  underlying failure in logcat: Play Integrity returned HTTP 403 `App
  attestation failed`; App Check then returned `Too many attempts` on the next
  request. The first rejection is the primary failure; the rate-limit message
  followed it. No registration or push resulted. Do not retry rapidly.
- Read-only device details: Android 11/API 30, package `com.androsja.vozual`
  version 3.0.4/code 36 installed by `com.android.vending`, Play Store
  `55.1.15-29`, Google Play Services `26.49.34`, `ro.build.tags=release-keys`,
  and verified boot state `green`. These facts do not reveal the Play Integrity
  verdict or Play Protect certification, so the App Check cause remains open.
- The owner checked Play Protect and reported `Not certified`. On the Play
  Store certification repair screen, the Redmi showed “No se corrigió el
  problema de certificación. Se produjo un error. Vuelve a intentarlo más
  tarde.” Logcat around that repair attempt shows repeated Play Store
  `ExpressIntegrityException` failures with `io.grpc.StatusRuntimeException:
  UNKNOWN` and failed token-provider warmups. This is a generic repair-service
  failure, not a device-specific explanation. No more repair or App Check
  attempts were made afterward; the device remains uncertified.
- The release UI still displays only the generic save error and preserves its
  local opt-in appearance after remote registration fails. Exact client error
  correlation and a truthful failed-registration state remain open.
- Current read-only device snapshot: only the Pixel 10a is connected to ADB.
  Its Play-installed production package is 3.0.4/code 36 and
  `POST_NOTIFICATIONS` is granted. The separate QA package is also installed.
  The Redmi is not connected, so this session ran no further Redmi checks.
  A later foreground test was also received on the Pixel; no synthetic sign
  event or catalogue change was created.
- When querying Cloud Functions from this workspace, pass
  `--project=vozual-lsc-prod`; the local default `gcloud` project is
  `test-project-44eb8` and its logs are not production evidence.

### Android production promotion readiness — code 36 — 2026-12-25

- The owner reports that 3.0.4/code 36 was uploaded to the internal track;
  Play installed it on the Pixel 10a. The existing release AAB is
  `mobile/build/releases/vozual-3.0.4-googleplay-36.aab`, SHA-256
  `290832ed7a5e3c85688742df2a612494544e07b674e1490628e7ec5c236218a5`.
  Its release gate passed. Play Console production status and global
  versionCode uniqueness still require Console confirmation; no Play Console
  session is connected here.
- Production package checks passed on the Pixel: preference registration
  succeeded; a direct background FCM push arrived and tapping it opened the
  notification inbox; a later direct foreground FCM push was received while
  the inbox was open. Android notification permission is granted. Neither
  direct test created a sign-release event.
- The `setNotificationSubscription` preflight from commit `888fe64` is now
  deployed to `vozual-lsc-prod` in `us-central1`. The active Firebase
  Functions hash is `02d30b38b220115fafd3f3c5f467f0d7cff63a89`. Deployment
  predeploy passed 76 Functions tests and 5 Firestore Emulator rule tests.
  After deployment, the Pixel saved preferences successfully; Cloud Logging
  recorded `Callable request verification passed` at
  `2026-12-26T04:37:46Z`. A non-delivering FCM `validate_only` check of the
  freshly active Pixel token returned HTTP 200. This verifies the deployed
  FCM preflight against the current token; live token-rotation recovery remains
  untested because the token did not change.
- One direct foreground FCM test returned HTTP 200 and Android logcat recorded
  `RNFirebaseMsgReceiver: broadcast received for message` at
  `2026-12-26T04:51:35Z`. The Pixel stayed in the inbox with four unread items;
  no system notification appeared and no sign/event was written to production.
- Store disclosures remain an owner-side release check: review the FCM token,
  Firebase Installation ID and notification-purpose answers against
  `docs/ANDROID_DATA_SAFETY.md`, and confirm the updated privacy policy is
  deployed. This workspace has no Play Console evidence for those changes.
- Remaining DWP production-device evidence: production token recovery with an
  actually rotated token; a safe
  automatic sign-release observation (use QA for a synthetic event, or wait
  for a genuine production sign); and the exact old-install/first-consent
  cases that have not been exercised on the Pixel with code36. QA evidence is
  separate and cannot replace Play-installed production evidence.
- Do not remove or republish a production sign to manufacture a test event.
  The candidate is suitable for internal-track testing and can be promoted as
  the same binary without rebuilding once the owner confirms Play Console
  state and chooses to proceed. The DWP device acceptance criterion remains
  open until the listed evidence is completed or explicitly accepted as a
  release limitation.

### iOS/APNs production audit — 2026-12-26

- The local Xcode app target and the registered production Firebase iOS app
  both use bundle ID `com.androsja.vozual`. A read-only `firebase apps:list`
  against `vozual-lsc-prod`, followed by the iOS SDK-config bundle-ID check,
  confirmed the Firebase registration. This does not verify App Store Connect
  availability or APNs credentials.
- `AppDelegate.mm` initializes Firebase and the RNFirebase App Check module.
  The Firebase delegate proxy has not been disabled, so RNFirebase's default
  APNs registration/swizzling remains in place. The `Info.plist` keeps FCM
  auto-init false and includes `remote-notification`; the explicit system
  permission request remains in the in-app notification preference action.
  Foreground messages refresh the inbox without presenting a second alert;
  background and cold-start taps use the validated inbox request path. These
  conclusions are source review, not physical APNs delivery evidence.
- The target now explicitly declares Push Notifications and Background Modes
  in Xcode `SystemCapabilities`. The entitlement input still says
  `aps-environment=development`; Xcode derives the effective APNs environment
  from the provisioning profile, and TestFlight/distribution must be verified
  as production on the signed artifact. No signed distribution artifact was
  created in this session.
- `NotificationService.ts` requests iOS notification permission only after a
  consented preference save. Denial resets consent; an observed revocation on
  foreground causes subscription removal, FCM auto-init disablement and local
  token cleanup. Token rotation submits the prior token for replacement. Jest
  covers these branches, but no iPhone has yet exercised them in this session.
- Existing 2026-12-25 production evidence says App Attest and DeviceCheck App
  Check configuration resources existed with 3600-second TTLs. This session
  did not verify the current provider association in Firebase Console. The
  installed Firebase CLI has no App Check listing command and the installed
  gcloud CLI has no `firebase appcheck` group. The callable source keeps App
  Check enforcement enabled; the prior production negative request returned
  401 without creating notification records.
- Firebase's current Apple disclosure guide says Messaging records the APNs
  token with the Firebase installation ID and may log notification
  interactions through Analytics. It also lists DeviceCheck and App Attest
  proof objects as provider-dependent App Check data. Owner review is recorded
  in `docs/ANDROID_DATA_SAFETY.md`; App Store Connect submission has not been
  confirmed.
- Notification Service, inbox service and inbox screen Jest passed 25/25;
  mobile typecheck passed; ESLint passed with 77 warnings and 0 errors. The
  iOS Simulator Debug build passed using the CocoaPods workspace on the
  available iPad simulator. The simulator build has no APNs device token and
  does not validate APNs sandbox or production.
- Current owner-provided App Store Connect/TestFlight evidence is unavailable
  in this session. No signed TestFlight build, physical iPhone notification
  evidence, token rotation, or owner-authorized direct production push is
  recorded. Keep the iOS integrity and device matrix open.

#### Firebase Console APNs credential check — 2026-12-26

- Owner-provided Firebase Project Settings → Cloud Messaging screenshots show
  the FCM HTTP v1 API enabled and the selected Apple app registered as
  `com.androsja.vozual`.
- The APNs authentication-key table reports no development key and no
  production key. The APNs certificate table also reports no development or
  production certificates. APNs credentials are confirmed absent in Firebase
  for both environments, so iOS production notification delivery is blocked.
- Owner action: use an APNs private key from the Apple Developer team that
  owns `com.androsja.vozual`; upload it in Firebase for the matching iOS app
  with its Key ID and Apple Team ID. Keep the `.p8` file in owner-managed
  secure storage; do not send it in chat or add it to the repository. After
  upload, provide a redacted Firebase status screenshot showing a production
  authentication key is present. App Check provider association and
  TestFlight/device evidence remain separate open checks.

#### Apple Developer APNs key evidence — 2026-12-26

- An owner-provided Apple Developer Keys screenshot shows an existing APNs
  key configured as **Team Scoped (All topics)** for **Sandbox & Production**.
  This is the appropriate key scope for the VOZUAL bundle if it belongs to the
  same Apple Developer team.
- The screenshot does not show the private `.p8` file or establish that the
  key's team matches VOZUAL. The earlier Firebase screenshot still shows no
  APNs key uploaded there. If the owner has the `.p8` securely and confirms
  the matching team, upload this existing key to Firebase's production row;
  Firebase's development row can also use it for sandbox testing. If the
  private file is no longer available, create a new APNs key if Apple's
  per-environment key limit permits it; keep the existing key until the new
  credential has been uploaded and verified.
- Owner reports creating a Production, Topic Specific key for
  `com.androsja.vozual` and storing its `.p8` in an encrypted APFS disk image.
  The key ID, team ID, and key contents are not recorded here. Firebase's
  Production upload remains pending.
- A subsequent owner-provided Firebase Console screenshot shows the
  production APNs authentication-key row populated for the selected VOZUAL
  iOS app. The Development row remains empty, which is sufficient for the
  current TestFlight/production path. The visible key identifier is omitted.
  Firebase now confirms stored production credential configuration; actual
  device delivery and the iOS App Check provider association remain untested.

#### iOS App Check registration state — 2026-12-26

- An owner-provided Firebase Console **App Check → Apps** screenshot shows
  VOZUAL iOS as **not registered** (no provider shown; Register action
  available). Existing registered Android apps use Play Integrity; that does
  not register the iOS app.
- Source review of `mobile/src/services/NotificationService.ts` confirms the
  production Apple provider is `appAttestWithDeviceCheckFallback`: App Attest
  on iOS 14 and later, with DeviceCheck fallback on older supported iOS.
  Firebase registration should use App Attest for this production client.
- The provider registration is a production Firebase configuration change.
  The screenshot documents the current blocker; no registration or enforcement
  setting was changed. Callable enforcement remains enabled in source.
- The owner authorized and completed App Check registration. A later
  owner-provided Firebase screenshot shows VOZUAL iOS **Registered** with
  **App Attest**. This confirms provider association in Firebase. It does not
  prove a signed iOS build can obtain a valid token or that APNs delivers to a
  device; those checks remain open. No API enforcement setting was changed.
- The committed iOS target is version **3.0.0 (35)**. The latest owner
  TestFlight screenshot shows **2.1.0 (34)** as “Ready to Submit”; it is not
  evidence that the current candidate has been uploaded or delivered to a
  tester. No signed 3.0.0 (35) archive or owner-iPhone matrix result is
  available yet.

#### App Store Connect app-list evidence — 2026-12-26

- The owner-provided App Store Connect Apps screenshot shows **Vozual**, iOS
  **2.1.0**, with status **Ready for Distribution**. This confirms the app
  listing and that displayed version's status in App Store Connect.
- The screenshot does not show the build number, TestFlight build status, or
  whether version 2.1.0 contains the current notification changes. A signed
  notification-enabled candidate and its TestFlight/device evidence remain
  unconfirmed.

#### TestFlight build-list evidence — 2026-12-26

- A subsequent owner-provided screenshot of TestFlight → iOS shows version
  **2.1.0**, build **34**, with status **Ready to Submit** (Spanish UI:
  “Lista para enviar”). This confirms the build is listed in App Store
  Connect, but the screenshot does not show tester availability or installs.
- The screenshot alone does not establish that build 34 contains the current
  notification changes, that it has been installed on an owner iPhone, or
  that APNs production delivery works. Keep signed-build review and the device
  matrix open.

## References

- [Firebase Android Data safety disclosure guidance](https://firebase.google.com/docs/android/play-data-disclosure)
- [Google Play Data safety requirements](https://support.google.com/googleplay/android-developer/answer/10787469)
- [Firebase Apple-platform App Store privacy disclosure guidance](https://firebase.google.com/docs/ios/app-store-data-collection)
- [Firebase Cloud Messaging HTTP v1](https://firebase.google.com/docs/cloud-messaging/migrate-v1)
- [Firebase Cloud Messaging for Apple platforms](https://firebase.google.com/docs/cloud-messaging/ios/get-started)
- [Create an Apple Developer private key](https://developer.apple.com/help/account/keys/create-a-private-key)
- [React Native Firebase Messaging usage and iOS APNs registration](https://rnfirebase.io/messaging/usage)
- [Apple APS environment entitlement](https://developer.apple.com/documentation/bundleresources/entitlements/aps-environment)
