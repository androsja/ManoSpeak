# VOZUAL notification delivery handoff

The local implementation covers opt-in `new_signs` notifications, grouped
release events, per-installation delivery preferences, Firebase Cloud Messaging
(FCM), and an in-app inbox. Source and local validation are tracked in
[DWP plan PLAN_001_notification_delivery_system](../.dwp/plans/PLAN_001_notification_delivery_system/README.md).
Firebase Console setup, service deployment, store disclosures, and real-device
delivery remain owner release actions. This feature does not provide an admin
user console or manual broadcast campaigns.

## User behavior

- Notification consent defaults to off. Settings offers immediate, daily,
  weekly, and off for the `new_signs` type. The user can select a delivery time,
  weekday, IANA time zone, quiet-hour interval, and sign-language catalogue.
- The default is weekly, Wednesday at 18:00 in the installation time zone,
  with quiet hours disabled. Times are offered in 15-minute increments.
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
| Delivery attempt | Server-only `notificationDeliveryAttempts/{deliveryId}` | Delivery/window IDs, installation ID, event IDs, distinct sign count, language, frequency, scheduled time, status, attempt count, and operational timestamps. FCM payload contains only type, delivery ID, and language ID. |
| Inbox and read state | App-private `vozual-notification-inbox-v1.json` | Up to the newest 100 validated public events and local read event IDs. Read state is not synchronized to Firebase. |

Push title and body are generic Spanish text derived from the distinct sign
count in the qualifying public release events. They do not contain glosses,
sign names, transcripts, account IDs, installation IDs, or FCM tokens. The
current inbox supports one type, `new_signs`; additional types must be added to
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
- There is currently no automatic inactivity expiry or TTL cleanup for
  `notificationInstallations`, `notificationEvents`,
  `notificationReleaseState`, or `notificationDeliveryAttempts`. Event and
  delivery records can therefore persist after delivery. Choose and implement
  a server retention policy before broad rollout. Do not describe account
  deletion as removing installation subscriptions: subscriptions are per
  installation and are not linked to Authentication users.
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

## Owner setup before live delivery

The source contains App Check initialization and enforced callables, but local
code does not prove Console registration, production credentials, deployment,
or live delivery. The owner must complete these steps in the intended Firebase
project:

1. Confirm the project, Android application ID, iOS bundle ID, Firebase app
   registrations, and the Cloud Functions runtime region (`us-central1`).
2. Enable/confirm Firebase Cloud Messaging and its HTTP v1 API. Configure the
   iOS APNs authentication key or supported APNs credentials for the matching
   Firebase iOS app. Keep the key and service-account credentials in the
   provider Console/secret store; never add private keys or tokens to git.
3. Register Android Play Integrity and Apple App Attest with DeviceCheck
   fallback in Firebase App Check. Restrict debug-provider tokens to local
   development. The app uses Play Integrity and App Attest/DeviceCheck in
   non-debug builds. The two subscription callables reject requests without a
   valid App Check token.
4. Confirm Cloud Functions v2, Cloud Scheduler, required APIs, billing, and
   least-privilege runtime service identity are available. Scheduled dispatch
   must be deployed and enabled for daily/weekly preferences and retries.
5. Review [Firestore rules](../firestore.rules) and
   [indexes](../firestore.indexes.json), then deploy the rules, index, and only
   the required functions (`observeSignJsonRelease`,
   `setNotificationSubscription`, `removeNotificationSubscription`,
   `deliverNewSignNotifications`, and `dispatchNotificationDigests`) using
   the approved release procedure. Emulator evidence is not production
   deployment evidence.
6. Validate a controlled test installation on Android and iOS: App Check,
   opt-in/opt-out, token refresh, immediate and digest schedule, quiet hours,
   foreground/background/cold-start taps, denied permission, and invalid token
   cleanup. Confirm APNs and Play Integrity on release-signed builds before
   inviting a pilot. Do not use real users as test recipients.
7. Update the public privacy policy and the owner-maintained Play Console and
   App Store Connect privacy forms against the final SDK/runtime behavior.
   See [Android Data safety](./ANDROID_DATA_SAFETY.md) and the owner checklist
   below.

No project deployment, Console change, App Store/Play submission, or real-user
message send is included in the DWP implementation.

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

## References

- [Firebase Android Data safety disclosure guidance](https://firebase.google.com/docs/android/play-data-disclosure)
- [Google Play Data safety requirements](https://support.google.com/googleplay/android-developer/answer/10787469)
- [Firebase Apple-platform App Store privacy disclosure guidance](https://firebase.google.com/docs/ios/app-store-data-collection)
- [Firebase Cloud Messaging HTTP v1](https://firebase.google.com/docs/cloud-messaging/migrate-v1)
