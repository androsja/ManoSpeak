# Internal Google Play Billing handoff

## Historical billing bootstrap: 1.6.2 (13)

Package: `com.androsja.vozual`. Billing SDK: **9.1.0**.

- Signed AAB: `mobile/build/releases/vozual-1.6.2-internal-13.aab`.
- Size: 106,841,759 bytes.
- SHA-256: `1bba5cd951c440d5102d967e3346e9407392b1279c2e0d56ce31c9f853de0352`.
- Adjacent files contain the checksum, artifact metadata and release notes.
- The earlier `vozual-1.6.1-internal-12.aab` is retained as the catalog bootstrap;
  do not upload it again for checkout testing.

This historical build queries `vozual_plus` / `monthly` and `annual`, displays localized
Play prices, launches native Play checkout with a server-provided account hash,
restores purchases and sends receipts to the authenticated verification API.
Only server-owned Firestore access records grant Plus. The compact time button
and Settings access section open the purchase sheet on Android. The sheet
includes renewal and cancellation terms. Floating-window controls remain
removed.

The signed release contains the native bridge and verification URL. Simulator
purchase/approval/reset messages and its local entitlement filename are absent.
Unused development export names may remain in the bundle; release guards prevent
any local entitlement grant. This build has no active local purchase simulator.

## Current source and device state: November 29, 2026

The Pixel 10a now has the locally signed access-test APK `1.6.9-access-test`
(version code 20) installed over code 19. It preserves the local account data,
renders the avatar, and shows the formatted access balance. This APK is for
device review only; upload the regular AAB, never this access-test APK.

The regular source and signed release candidate are version 1.6.9 (version code
20). The AAB at `mobile/android/app/build/outputs/bundle/release/app-release.aab`
is 84,466,206 bytes with SHA-256
`980b058fb580185a6271acca61fef0e859adb5e0bed07c88664bf99a28950968`. The
Android release gate passed on November 29, 2026. Afterward the locally generated
avatar runtime assets were added to the bundle; JAR signature verification and
`bundletool validate` both passed. This AAB has not been uploaded to Play.

The candidate uses a shared access-time formatter: balances at 60 seconds or
less show seconds; longer balances show minutes, hours, or days. On the Pixel,
the 3,600-second allowance displayed as `1 h`; after active listening began,
the remaining balance displayed in minutes. Automated tests cover the unit
boundaries, including 60 seconds and 3,600 seconds.

Firebase Remote Config is back to the normal defaults: seven trial days, 60
minutes per day, and global monetization and quota enforcement disabled. The
temporary 2-minute/1-minute condition applied only to the local access-test APK
and has been removed. The local APK continues to enable its own test policy;
these client checks do not establish production server-side quota enforcement.

## Validation evidence

The complete `npm run release:check:android` gate passed on November 29, 2026 UTC:

- 910 mobile tests passed, one skipped, across 103 suites at gate execution.
- Three subsequent purchase-sheet component tests passed separately.
- TypeScript and ESLint passed (66 warnings, no errors).
- Dependency audit policy, published-resource compilation/audit, verifier
  regressions, Android release lint/build/signature and final AAB inspection
  passed: target API 36, non-debug upload signature, two ABIs, 22 ARM64 libraries
  with 16 KB alignment.
- Backend syntax checks and 12 policy/processor tests passed; dependency audit
  reported zero vulnerabilities.
- Six Firestore-emulator integration tests passed, covering binding before
  acknowledgement, concurrent account replay, multiple receipt expiry,
  replacement retirement, stale verification and profile-deletion races.
- `git diff --check` passed.

A license-tester monthly purchase succeeded on the connected Pixel 10a using
an APK generated from the staged version 13 AAB. Google Play showed its test
card and stated that no amount would be charged. Server verification returned
HTTP 200, the app displayed active Plus, and Plus remained visible after an app
restart. The in-app Restore Purchases action also returned active Plus after a
successful server verification. This does not establish a real bank payout.

## Deployment and upload status

The owner manually uploaded version 13 to the active internal-testing track.
Existing gcloud credentials previously failed Play publishing with
`ACCESS_TOKEN_SCOPE_INSUFFICIENT`. The Pixel still received public version 11
from Play after opt-in, so version 13 was installed locally from the same AAB
for the license-tester transaction. Store delivery of version 13 remains to be
verified.

The billing server and updated public privacy/deletion pages were deployed on
November 29, 2026. All four functions are ACTIVE. The unauthenticated purchase
API returned HTTP 401 and the updated privacy page was served. Firebase Blaze
is now active with the owner-selected Cloud Billing account. The checkout
rollout switch was enabled for internal purchase testing after RTDN delivery.
The first authenticated catalog preflight returned HTTP 503 because the API
path contained an extra `monetization/` segment; the corrected backend was
deployed and the next preflight returned HTTP 200.

Prepared infrastructure:

- Runtime identity:
  `vozual-play-billing@vozual-lsc-prod.iam.gserviceaccount.com`.
- Runtime IAM: Datastore User, Firebase Authentication Viewer and Eventarc
  Event Receiver. The Eventarc trigger identity also has Cloud Run Invoker on
  `playbillingnotifications`. No downloaded service-account key was created.
- Android Publisher API enabled.
- Pub/Sub topic: `projects/vozual-lsc-prod/topics/vozual-play-billing`.
- Google Play's developer-notification identity has Pub/Sub Publisher on it.
- Server-only `billingRollout/googlePlay.checkoutEnabled` was enabled on
  November 29, 2026 for internal purchase testing. The authenticated status
  request still checks Play catalog access before checkout.

The Console RTDN test was delivered to `playbillingnotifications` with HTTP 204
after its invocation permission was corrected. A Console test notification does
not verify purchase or settlement.

Remaining purchase testing:

1. Verify Play Store delivery of version 13 to the opted-in tester.
2. Test rejection, pending payments, restoration after reinstall or on another
   device, account mismatch, renewals and expiration with license-test
   instruments.
3. Confirm real payment settlement separately before any production rollout.

Checkout fails before Google payment if the verification endpoint is unavailable,
checkout is disabled, the signed-in profile is absent or the runtime cannot read
the Play catalog. Restoration stays enabled when new checkout is closed.
The test transaction was successful; no real charge or bank settlement is
claimed. The owner showed the active version 13 track in Play Console, but it
was not independently inspected through the currently available API credentials.
The app-owned Plus sheet currently leaves excess blank space when Plus is
active. Its ScrollView has been changed to shrink to content for the next build;
the installed version 13 still contains the earlier layout.

See `functions/README.md` for deployment details and the test procedure.

## Follow-up on November 29, 2026

The connected Pixel 10a initially ran app version **1.6.3 (version code 14)**. The older
staged AAB at `mobile/build/releases/vozual-1.6.3-internal-14.aab` has SHA-256
`aa3963d70bb394eb498c965fc93e289acd0f69ec122dc03feb3b65df7fb38b47`; it
predates the Settings and payment-recovery changes and must not be used for
those changes.

The connected Pixel 10a has Play-delivered version **1.6.5 (version code 16)**.
The latest device review found it signed out. Its Account tab said “Sin cuenta
activada”; the Plus tab showed “Ver VOZUAL Plus” without explaining the account
requirement, and its fixed-height panel left a large empty area. A VOZUAL account
is required to activate or restore Plus because server verification binds the
Play purchase to that account. Free use remains available without an account.

The current source is version **1.6.6 (version code 17)**. It makes that account
requirement clear, routes signed-out users through account activation and then
opens the plan choices, and sizes Settings to the selected tab. Its full
`npm run release:check:android` gate passed on November 29. The signed AAB is
`mobile/android/app/build/outputs/bundle/release/app-release.aab`, 107,041,197
bytes, SHA-256
`a5f59e6fbde028d41e7e27db2ddd57a8bf578de27ac63acdb28ae7f937e73986`. The
verifier confirmed API 36, two ABIs and 22 ARM64 libraries aligned to 16 KB.
Nothing was uploaded. The owner uploads the candidate to internal testing; the
device must then receive it from Play before testing this UI on the Pixel.

Opening VOZUAL Plus on that device showed **Plus active**, **current plan: annual**,
and an offered switch to the monthly plan at the localized Play price **COP
$10,000 per month**. Google Play's subscription-management page identified
`Prueba: Vozual`, listed the VOZUAL Plus subscription, showed the test payment
instrument **“Tarjeta de prueba, siempre se aprueba”**, and displayed the next
test renewal as **COP $99,000 every 30 minutes**. The 30-minute cadence is the
Play sandbox renewal acceleration; it is not the real annual billing period or
real payment cadence.

The app's **Restore Purchases** action then displayed **“Compra verificada.
VOZUAL Plus está activo.”** The annual subscription is therefore present in the
Play license-test account, visible to the app and successfully restored and
verified. The original annual checkout confirmation screen was not captured,
so the initial checkout journey itself remains undocumented.

Both real Play plan changes were exercised on version 1.6.3 using the test
instrument, with the confirmation dialog explicitly stating that no amount
would be charged:

- **Annual → monthly:** Play offered COP $10,000/month (accelerated in the test
  dialog to $10,000 every 5 minutes); after confirmation, VOZUAL showed
  **“Cambio de plan verificado con Google Play”** and **Plan mensual**. Play's
  subscription page then showed the monthly test subscription and its next
  accelerated renewal.
- **Monthly → annual:** VOZUAL offered COP $99,000/year; Play's test dialog
  showed the accelerated $99,000/30-minute renewal cadence. After confirmation,
  VOZUAL showed **“Cambio de plan verificado con Google Play”** and **Plan anual**.
  Play's subscription page confirmed the annual test subscription remained
  active. Restoring purchases again displayed **“Compra verificada. VOZUAL Plus
  está activo.”**

These checks validate both plan-change directions, Play replacement checkout,
server verification, and annual restore in the license-test account. The annual
test subscription listed its next renewal for **2:03 a.m. GMT-5 on November 29,
2026**; the rejected renewal and recovery are recorded below.

The scheduled annual renewal was then tested with the license tester's
**“Tarjeta de prueba, siempre se rechaza”** instrument. At 2:04 a.m. Play showed
**“Pago rechazado”** and **“Pago pendiente: COP $99,000”**; the annual plan asked
the tester to update the payment method. Reopening the VOZUAL billing sheet
performed a fresh server status request and continued to show Plus active on
the annual plan, consistent with access during a Play grace period. The app
itself did not show the payment-retry warning; Play showed it in subscription
management.

## Payment-recovery notice fix (source validation)

The missing in-app warning is now addressed in the repository source. The
verified Play subscription state is retained on the server-owned access record;
the status response flags `SUBSCRIPTION_STATE_IN_GRACE_PERIOD`, and the Plus
sheet explains that access remains active during grace and links to Google
Play's subscription-management page to update payment. Copy is localized in
English and Spanish. Opening the sheet also asks the server to reverify the
latest active receipt, so this works for an already-in-grace subscription and
does not depend on waiting for the next RTDN/hourly reconciliation.

Validation passed: 24 focused mobile tests, mobile typecheck, 13 Functions unit
tests, and 7 Firestore-emulator integration tests. The local-source change has
not been deployed to Cloud Functions or delivered in a Play build, so the
currently installed app still has the old behavior. Device verification must
follow deployment and Play delivery; the local upload-key APK cannot replace
the Play-installed app because its signing certificate differs.

Version 16 was delivered by Google Play to the connected Pixel 10a (installer
`com.android.vending`). Its Settings tabs had no scroll view, but on-device
review found that the signed-out Plus panel omitted the account requirement and
occupied nearly the full screen with empty space. Version 17 corrects those two
issues and preserves the visible Plus, Preferences and Account tabs. The
version 17 release gate passed; its AAB details are recorded above. The owner
has not uploaded version 17 yet.

The tester then restored **“Tarjeta de prueba, siempre se aprueba”**. Play
removed the rejection warning and scheduled the next accelerated annual renewal
for **2:33 a.m.**; reopening VOZUAL again showed verified active annual Plus.
No real charge occurred. This covers rejected renewal, retained access during
the retry window, and payment-method recovery. Grace-period end/account hold
remain untested; subscription cancellation and expiry were validated later in
this handoff.

Automated coverage was extended for a successful monthly checkout and for the
annual-subscriber screen offering a monthly plan switch. The two focused billing
test files passed: **18 tests across 2 suites**. The initial added monthly test
expectation incorrectly included `currentPlan` in the checkout result; the
service intentionally returns only `active` and `pending`, and the corrected
test asserts that contract. Validation used Node 24 because the Homebrew Node 25
binary on this machine fails to load its linked `libsimdjson.29.dylib`.

Remaining real-store work: upload and verify the version 20 AAB, then test the
signed-out Plus-to-account-to-plan flow, restore after reinstall or on another
device, pending payment for a new purchase, account mismatch, and grace-period
end/account hold. The Play Console retention message and any associated offer
are also not configured or tested. Add them to the monthly and annual
subscriptions, then verify the cancellation flow for an eligible and an
ineligible license tester. If a tester accepts an offer, verify Plus remains
active and the renewal uses the displayed offer terms; the backend currently
re-verifies subscription notifications generically, but this offer path has not
been sandbox-tested. Cancellation and subscription expiration are recorded
below. Recheck which VOZUAL account is signed in before restoring: the Play
subscription remains with the Google test account, while server verification
requires a VOZUAL account. The original annual checkout flow was not captured,
but the active annual Play test subscription, both plan changes, restore,
rejected renewal and recovery are verified from earlier device runs.

## Subscription cancellation and expiry on November 29, 2026

The annual license-test subscription later reached its Play expiry at **2:14
p.m. GMT-5**. After force-stopping and reopening VOZUAL, the account showed
Free, and **Restore Purchases** reported that no active subscription was found.

A new monthly license-test purchase then confirmed the active-period behavior.
Google Play showed its test payment instrument and **COP $10,000 every 5
minutes**, with no charge. The tester canceled renewal at **2:18 p.m.**; Play
listed **2:22 p.m.** as the expiry. VOZUAL continued to show Plus at 2:20 and
2:21:45, then automatically removed the entitlement by **2:22:42** while the
app stayed open. This confirms cancellation stops renewal while Plus remains
available through the paid test period, and expiry removes it without an app
restart.

At expiry the sheet still displayed its previous “Compra verificada. VOZUAL
Plus está activo.” success message. The source now clears that message when the
verified entitlement becomes inactive. A locally signed release APK,
`1.6.8-access-test` (version code 19), was rebuilt and installed on the Pixel;
the expired purchase stayed Free and Restore Purchases again found no active
subscription. This local APK was not uploaded to Play. No real payment was
made, and no active license-test purchase remained after the run.
