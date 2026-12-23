# VOZUAL notification design handoff

Implementation handoff. The local implementation is tracked in DWP plan
PLAN_001_notification_delivery_system. Firebase deployment and real-user
delivery remain external release steps.

## Product intent and decisions

Group newly published signs across releases. Avoid a push for every sign or every day. Send nothing when there are no additions. Keep the inbox easy to find without crowding the listening screen. Allow future categories to reuse delivery and preferences.

## Implemented foundation

The notification event contract and Firestore boundary live in
functions/src/notification-contract.js and firestore.rules. Published
`new_signs` events are public read-only metadata. Installation subscriptions
and delivery attempts are server-only documents. The backend exposes App Check
protected `setNotificationSubscription` and `removeNotificationSubscription`
callables for guest installations and starts `dispatchNotificationDigests`
every 15 minutes. `deliverNewSignNotifications` handles immediate mode.

The release pointer trigger now seeds the current catalog silently and
compares later immutable manifests by stable sign ID. Corrections, phrase-only
releases, rollbacks and duplicate pointer events do not add another event.
The publisher remains independent from this retryable notification trigger.

The backend persists each installation's FCM token and preferences in
`notificationInstallations/{installationId}`. A callable update must prove
possession of the installation's current FCM token; token rotation supplies
the previous token for comparison. Clients cannot read or write that document
directly. `notificationDeliveryAttempts/{deliveryId}` is also server-only.
Delivery IDs are deterministic by installation, notification type and event
or local digest window. A worker sends an immediate event once per opted-in
installation, or a distinct-sign daily/weekly digest in the selected IANA time
zone. Digests skip empty windows and omit signs no longer in the active JSON
release. Optional quiet hours defer messages until their end. Transient FCM
failures retry every 15 minutes for at most eight attempts; invalid tokens are
removed. FCM can accept a message just before a function retry, so visible
delivery is best effort and cannot be guaranteed exactly once.

| Decision | Implemented backend defaults |
| --- | --- |
| Frequency | Consent starts off. The settings UI will offer immediate, daily, weekly and off; backend defaults are weekly. |
| Schedule | Wednesday at 18:00 local time by default. Each installation may choose its day, time, time zone and optional quiet hours. |
| Audience | Guests and signed-in users are registered per installation. A person with two opted-in devices may receive one message on each. |
| First scope | `new_signs` is implemented. Announcements, user administration and an admin campaign console remain outside this feature. |

## What counts as new

1. Observe activation at `signJsonReleasePointers/lsc-co`. The [publisher](../mobile/tools/publish-json-motion-release.cjs) writes a complete manifest before uploading and verifying the motion chunks. A manifest marked published can still be inactive.
2. Seed known sign IDs from the active release on rollout, without sending historical news. Compare the previous and next active manifests by language and stable sign ID. Record only first appearances. Exclude corrections, alias or profile edits, phrase-only releases, removals and rollback reactivations. If a manifest is missing, retry without treating the previous library as empty.
3. Store one internal event per qualifying release, keyed by type, language and release ID. Handle duplicate and out-of-order activations. Before delivery, combine distinct additions still in the active catalog and exclude anything before subscription or already covered by a digest. A late addition belongs in the next eligible digest.

The [library service](../mobile/src/services/SignLanguageService.ts) includes local download gaps and edits in `pendingSigns`. The seven-day `NUEVA` label uses publication dates. Neither identifies first publications for a digest.

## Delivery and extensibility

- Register each type with a versioned payload, eligibility rule, grouping key, allowed frequencies, localized copy, expiry and permitted app destination. Share the scheduler, preference checks, inbox and Firebase Cloud Messaging (FCM) sender. Older apps should safely ignore unsupported actions. Restrict future announcement creation and audience selection to authorized server operations.
- Start with one scheduled worker for due subscriptions in bounded batches. Track a cutoff for each digest. Claim a unique delivery per subscription, category and window before sending. Prevent overlapping runs, clock changes and retries from creating a second digest. Recheck consent, pause status and quiet hours at dispatch. Skip stale reminders after an outage or pause. Define a combined push limit before enabling additional categories.
- Persist the inbox item independently of push delivery. Retry transient failures within the delivery window, remove invalid tokens and handle token rotation. FCM acceptance is not proof of receipt. Reuse the digest ID to suppress duplicates where possible. Keep only aggregate operational counts for eligible, skipped, accepted and failed deliveries.
- Keep subscription writes tied to their installation or owner. Prevent clients from listing tokens, modifying other subscriptions or sending campaigns. Define expiration and cleanup for inactive devices, logout, account changes and deletion. Exclude tokens and personal content from logs. Review [privacy and store requirements](../AGENTS.md#10-telemetry-crashlytics-and-store-disclosure-rules) when introducing the SDK.

### Firebase setup before deployment

1. Enable the Firebase Cloud Messaging API and configure APNs credentials for
   the iOS app. Confirm the iOS target has Push Notifications and Background
   Modes → Remote notifications enabled. Android 13 and later must request
   `POST_NOTIFICATIONS` only after the user opts in.
2. Register Android with Play Integrity and iOS with App Attest (with
   DeviceCheck fallback where required) in Firebase App Check. Keep debug
   provider tokens restricted to local development. The callable functions
   enforce App Check and will reject requests until a valid provider is
   configured.
3. Initialize the native App Check provider before Firebase is configured in
   each app. The mobile app now uses `@react-native-firebase/app-check`,
   `functions`, `installations` and `messaging` at 26.4.0. Android release
   builds use Play Integrity; iOS uses App Attest with DeviceCheck fallback;
   local development uses the App Check debug provider. Restrict registered
   debug tokens to development projects. The app requests notification
   permission only after the user enables new-sign notifications in settings.
   It stores the current FCM token locally and passes the previous token when
   rotating it so the callable can verify control of the installation record.
4. Deploy `firestore.rules` and `firestore.indexes.json`, then deploy Functions
   including `setNotificationSubscription`, `removeNotificationSubscription`,
   `deliverNewSignNotifications` and `dispatchNotificationDigests`. The
   scheduled function uses Cloud Scheduler; first deployment can enable its
   billing/API prerequisites.
5. Verify using the Firebase Emulator and controlled test installations before
   any broad rollout. A deployment or real-user send is not part of this DWP.

## Mobile experience

- [ListenerScreen](../mobile/src/components/ListenerScreen.tsx) already has a download card. Try one small unread indicator on the existing library entry and a dedicated inbox inside the library. Keep download actions visible. Avoid a second banner. Put category controls under Settings → Preferences. Check small screens, large text and screen reader labels.
- Show grouped entries with date, distinct sign count, read state and a library action. Keep read, dismissed and installed states independent. Leave the inbox available with push off. Include empty, offline and already installed states.
- The Android listening service already uses notification permission and the `vozual_voice_listening` channel for its stop control. Use separate consent and a separate channel for news. Plan FCM integration for both platforms and APNs setup for iOS.
- Route taps through [App.tsx](../mobile/App.tsx). Wait for initial setup and avoid interrupting active listening. Refresh availability on open, handle stale destinations and keep downloads user initiated. In the foreground, update the inbox without an extra alert.

## First implementation checkpoint

The mobile messaging client, consent gate, App Check initialization and
foreground/background/cold-start routing are implemented in
`mobile/src/services/NotificationService.ts`. The notification channel is
separate from the Android listening-service control. iOS has remote-notification
background mode and APNs/App Attest entitlements. These local settings do not
prove Firebase App Check provider registration, an uploaded APNs key, or push
delivery on a physical device; those remain external setup and release checks.

Start with the release comparison and a dry run against sample manifests. Three releases adding two signs, correcting one and adding three more should yield one weekly digest with five distinct signs. Replaying those triggers, publishing only phrases, or starting from an existing catalog should produce zero additional pushes.

Before broad delivery, exercise opt-out just before dispatch, a time zone change, a withdrawn sign, a token refresh and taps from a closed app on Android and iOS. Use a restricted pilot audience and verify the pause switch. Keep publishing independent of notification failures.
