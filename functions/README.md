# Google Play subscription verification

This codebase verifies `com.androsja.vozual` / `vozual_plus`, with the `monthly`
and `annual` auto-renewing base plans. It uses a dedicated runtime identity,
`vozual-play-billing@vozual-lsc-prod.iam.gserviceaccount.com`, without a downloaded
service-account key. Node.js 22 is the deployed runtime.

## Validation

```bash
cd functions
npm ci
npm run check
npm audit --omit=dev
```

Tests cover entitlement state/expiry, account binding, invalid products, pending
payments, acknowledgement failure and retry, and restoration. They do not
replace a license-tester transaction on Google Play.

Six additional transaction tests run against a local Firestore emulator. From
`functions/`, with JDK 21 and the Firebase CLI installed:

```bash
firebase emulators:exec --config ../firebase.billing-tests.json --only firestore --project demo-vozual-billing 'npm run test:integration'
```

The test suite refuses to connect to a non-local Firestore host. Emulator tests
use the demo project; they never write to the production database.

## Deploy prerequisites

1. Firebase Blaze was enabled on November 29, 2026 with the owner-selected
   Cloud Billing account.
2. In Play Console, invite the dedicated runtime identity with access limited
   to VOZUAL and permissions to view financial/order data and manage orders and
   subscriptions. The Publisher API is already enabled in the Firebase project.
3. The runtime identity has `roles/datastore.user`,
   `roles/firebaseauth.viewer`, and `roles/eventarc.eventReceiver`. It has
   `roles/run.invoker` on `playbillingnotifications` for Eventarc delivery.
4. Google Play real-time developer notifications use
   `projects/vozual-lsc-prod/topics/vozual-play-billing`. Google's notification
   service identity has publisher permission on that topic. The Console test
   notification was delivered with HTTP 204 after the Eventarc permission fix.

From the repository root:

```bash
firebase deploy --only functions:billing,hosting --project vozual-lsc-prod
```

The API URL is
`https://us-central1-vozual-lsc-prod.cloudfunctions.net/playBilling`.
Every request must be a JSON POST with a valid Firebase ID token in its Bearer
authorization header. The client cannot select a package, product, Firebase UID
or expiry. Server responses and logs do not expose raw receipts or credentials.

The authenticated `accountAccess` endpoint stores the account trial anchor and
merges the mobile's daily active-listening total monotonically. Deploy it with:

```bash
firebase deploy --only functions:billing:accountAccess --project vozual-lsc-prod
```

Its API URL is
`https://us-central1-vozual-lsc-prod.cloudfunctions.net/accountAccess`.
The endpoint uses Firebase Auth `creationTime` for the trial start and accepts
only a local `YYYY-MM-DD` period plus a listening-seconds total. It never
receives audio or transcript text. This preserves the same account's trial
anchor and today's usage after reinstall; it does not independently enforce a
quota against a modified client.

## Enable checkout only after verification is deployed

The server-only document `billingRollout/googlePlay` contains
`checkoutEnabled: true` for internal purchase testing as of November 29, 2026.
The endpoint rejects unauthenticated requests, and the notification pipeline is
configured. The authenticated status request checks Play catalog access before
checkout. A license-tester monthly transaction succeeded on November 29, 2026;
the app activated Plus after server verification and retained it after restart.
Store delivery of version 13 and the remaining transaction cases are pending.
Restoration remains available when new checkout is disabled.

`playPurchases` contains private token bindings; client Firestore access is
denied by the existing final deny rule. `access/{uid}` is the only client-readable
entitlement. Transactions require an existing account profile and reject tokens
already bound to another UID. Replaced tokens cannot resurrect their prior
entitlement. The profile-deletion trigger removes token bindings. Account
deletion does not cancel Google's subscription.

RTDN verifies the latest Play state instead of trusting notification contents.
An hourly reconciliation handles missed notifications. The app also restores
receipts on startup/foreground, observes access updates and expires access at
the known expiry time. Active, cancelled-but-unexpired and grace subscriptions
retain access; pending, hold, paused and expired subscriptions do not. The
server-owned access record retains Play's verified subscription state, and the
status endpoint re-verifies the latest active receipt when the Plus sheet opens
and marks grace-period renewals as requiring payment action. If Play is
temporarily unavailable, the endpoint keeps the last verified access while
RTDN/hourly reconciliation retries. The Plus sheet uses that signal to explain
that access remains active during grace and link directly to Google Play
subscription management.

## Apple App Store Sandbox billing

The iOS client uses StoreKit 2 and loads localized products
`com.androsja.vozual.plus.monthly` and
`com.androsja.vozual.plus.annual`. `appleBilling` accepts authenticated
StoreKit-signed transaction JWS values and verifies them using Apple's
App Store Server Node library and official Apple Root CA certificates.
`appleBillingNotifications` verifies App Store Server Notifications V2 and
syncs renewals, grace, expiration and revocation. The Firebase UID is bound
through Apple's `appAccountToken`; access is never granted from client data or
Remote Config. Apple and Play purchase records remain separate, while a shared
account access record selects the longest active verified entitlement.

Apple checkout is closed unless the server-only
`billingRollout/appleAppStore` document enables it. Do not enable it until the
iOS products, Firebase Functions deployment, Sandbox notification URL and
owner's physical-device test are ready. Configure the App Store Server
Notifications V2 Sandbox URL to
`https://us-central1-vozual-lsc-prod.cloudfunctions.net/appleBillingNotifications`.
Set the non-secret Functions parameter `APPLE_APP_ID` to the numeric App Store
Connect Apple ID before accepting Production notifications; Sandbox JWS
verification does not require this value. No Apple private API key is needed
for the current signed-JWS verification flow. See
`docs/IOS_APP_STORE_BILLING_HANDOFF.md` for owner setup and test steps.

This repository contains the public Apple Root CA G2 and G3 certificates used
to verify StoreKit JWS chains. Xcode StoreKit configuration transactions are
local-only and intentionally do not pass server verification; use Apple's
Sandbox with App Store Connect products or a TestFlight build for real
store-backed testing. Sandbox/TestFlight success is not payment settlement.

## Internal test sequence

- Enroll the phone's Google account in both internal testing and license
  testing; install the new version from the internal Play Store link.
- Check that prices come from Play and that the purchase sheet explicitly
  presents a test payment instrument before approving a test purchase.
- Test monthly and annual separately; cancel/revoke an existing test
  subscription before testing a fresh purchase of the other plan. Plan changes
  are managed in Google's subscription center in this first checkout version.
- Check approval, decline, cancellation, pending completion, restoration after
  reinstall, account mismatch, renewal, hold and expiration.
- Confirm `access/{uid}` changes only after server verification and that receipt
  delivery retries recover from a temporary network failure.
- Test purchases do not establish bank settlement. Real payment proceeds and
  payout verification are a separate, explicitly chosen operation.

Production Remote Config monetization and quota enforcement remain disabled.
The mobile copy describes seven days without a minute limit for a newly created
account, followed by 60 free minutes per day. `accountAccess` now persists the
Auth creation-time anchor and daily usage, and the mobile calculates the trial
window and enforces the daily quota from those values when both rollout flags
are enabled. The backend does not yet independently reject usage after quota
expiry. The currently published Remote Config has `free_trial_days = 7` and
`free_daily_minutes = 60`; the rollout flags remain off.

Daily allowance minutes mean active listening-session time, including silence
while listening remains on. A future authoritative usage meter must stop as soon
as the listener stops; it must not meter avatar animation time separately.
