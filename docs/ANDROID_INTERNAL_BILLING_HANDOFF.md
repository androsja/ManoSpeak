# Internal Google Play Billing handoff

## Active internal release: December 2, 2026 — 1.6.12 (23)

The owner requested an updated binary for Google Play internal testing. The
signed candidate includes the illustrated account/access guide and enabled
normal-policy fallback defaults. It retains the seven-day initial account
trial and 60-minute daily free allowance. `ACCESS_POLICY_TEST_BUILD` is false;
short-duration Remote Config testing has not been configured by this build.

- Upload artifact: `mobile/build/releases/vozual-1.6.12-internal-23.aab`.
- Size: 107,067,059 bytes.
- SHA-256: `fcaa92787cac001b9ffccffec1c3446f1a754003773f689164b03bafcfb37b66`.
- The adjacent JSON, app-source hashes, checksum, Spanish release notes and
  validation report identify the candidate. The generated original is at
  `mobile/android/app/build/outputs/bundle/release/app-release.aab`.
- The complete Android release gate passed on December 2 at 06:13:02 UTC:
  1,007 tests passed, one skipped, across 117 suites; TypeScript, ESLint
  (77 warnings, no errors), sign-resource checks, verifier regression tests,
  Android release lint/build, and final bundle inspection passed. The signed
  non-debug AAB targets API 36, contains ARM64 and ARMv7, and all 22 inspected
  ARM64 libraries satisfy 16 KB alignment.
- The dependency review pinned patched build tools and removed all prior
  high-severity exceptions. The production dependency report has zero high
  or critical findings and two moderate findings. The persistent Metro patch
  adapts its image-file call to image-size 2's buffer API. See
  `ANDROID_RELEASE_BUILD.md` for versions and upstream references.

The owner uploaded and launched the AAB. A December 2 Play Console screenshot
shows the channel active, latest version `23 (1.6.12)`, and available to internal
testers, with displayed publication time `2 dic 1:17`. The Mi 9T later received
this version through Google Play; the second test identity's checkout and
expiry results are recorded below. The later reinstall/restore run is also
recorded below; it unexpectedly installed code 22 rather than code 23. The Play
delivery issue was resolved at 10:39 a.m. GMT-5 on December 2 by accepting the
internal-track invitation and refreshing the Play Store cache; the Mi 9T now
has Play-delivered 1.6.12 (23). See the delivery recovery section below. The Play
signed-out Plus-to-account flow passed later on December 2. The retention offer
and its test-only server path are configured, and the billing service account
now has app-level **Manage store presence** permission. A fresh license-test
purchase, made more than 15 minutes after the last explicit offer activation
and after confirming Play Store cache was cleared, still failed targeting with
HTTP 400. The standard cancellation path showed no retention discount. The test
subscription was canceled and expired without charge; the temporary targeting
switch is off and checkout remains enabled. See the retention-offer section
for the remaining Play API blocker. The owner chose to defer further retention
offer attempts until later; keep the test-targeting switch off in the meantime.
Building this candidate did not change Remote Config or start purchases.

## Internal-track delivery recovery and quota cleanup: December 2, 2026

Resuming the interrupted tester session confirmed that the Mi 9T still had
Play-delivered 1.6.11 (22). The owner-provided internal-test link initially
showed **Accept invite** for the existing second tester account. Accepting it
changed the page to **You're a tester for Vozual**. After clearing only Play
Store's cache and reopening the listing, Play showed **Vozual (internal Beta)**
and **Update**. The update completed without uninstalling VOZUAL or clearing
its data. Android package inspection confirmed `versionName=1.6.12`,
`versionCode=23`, installer `com.android.vending`, and last update
`2026-12-02 10:39:49` GMT-5 (`15:39:49Z`). This resolves current delivery;
the earlier clean reinstall/active-restore evidence remains code 22.

On code 23, launch rendered the avatar, Settings opened the illustrated time
guide and returned successfully, and the Plus sheet loaded COP 10,000 monthly
and COP 99,000 annual prices. **Restore Purchases** reported no active
subscription, consistent with the earlier canceled and expired test purchase.
No new checkout or payment was started. The installed library was empty after
the earlier reinstall, so listening and motion playback were not retested.

A fresh Remote Config read found version 20's isolated condition
`VOZUAL internal 1.6.12 quota verification`: zero trial days and one daily
minute for Android 1.6.12/build 23 only. Normal defaults remained enabled,
seven trial days and 60 daily minutes. Following the original test-cleanup
commitment, the condition and its parameter overrides were removed with
validation and an ETag-conditional update. Version **21**, verified at
`2026-12-02T15:42:20Z`, has no conditions and retains both enforcement flags
true, seven trial days, and 60 daily minutes. A read-only billing check also
confirmed checkout enabled and retention test targeting disabled.

The device still displayed its cached 60-second policy during this run.
Release clients fetch at most once per hour; verify the restored policy after
an eligible fetch and relaunch. Do not treat the cached display as evidence
that version 21 changed normal limits. Listening was left inactive, with no
active subscription. Evidence and before/after configuration snapshots are in
ignored `tmp/android-play-resume-2026-12-02/`.

## Second Play tester: December 2, 2026 — monthly checkout and expiry

The Xiaomi Mi 9T (Android 10) reported package `com.androsja.vozual`, version
`1.6.12` (code 23), installed by `com.android.vending`. Google Play's account
chooser showed `androsjapps@gmail.com`; that account was selected for VOZUAL.
The Plus screen displayed the temporary 60-second daily allowance and localized
monthly/annual prices. Restore Purchases first reported that no active
subscription was available.

- **Monthly checkout:** Google Play displayed the monthly test subscription at
  COP 10,000 every five minutes, the always-approve test card, and its explicit
  no-charge test notice. The sandbox checkout completed. VOZUAL showed
  “Compra verificada. VOZUAL Plus está activo” and the monthly plan. This
  confirms this account's Play test checkout and server-verified entitlement.
- **Cancellation:** the subscription was canceled in Google Play immediately
  after checkout. Play marked it canceled, stated there would be no charge, and
  kept access until **2:01 a.m. GMT-5 on December 2**. VOZUAL continued to show
  Plus during that period.
- **Expiry:** after 2:01 a.m., VOZUAL was force-stopped and reopened. Its
  listener resumed automatically; it was stopped as soon as observed. The
  refreshed home screen showed `0 s` and stated that the day's 60 seconds of
  listening had been used. Plus was no longer shown, confirming entitlement
  removal after the canceled test period. The free allowance had been exhausted
  during the post-expiry interval, so the listener was left stopped.

No real charge was made. During this checkout/expiry run, no Firebase Remote
Config, Play base-plan pricing, or retention settings were changed. This run did not test
restoration after reinstall; that was completed later on December 2 below.
Account mismatch and grace-period/account-hold recovery were validated in prior
runs. The Play retention offer was configured afterward, as recorded below.
Pending payment is not applicable to these auto-renewing plans unless a prepaid
product is introduced.

## Second Play tester: December 2, 2026 — restore after reinstall and expiry

To test restoration while the canceled monthly license-test purchase was still
active, a fresh monthly sandbox purchase was canceled with access scheduled to
end at **2:18 a.m. GMT-5**. Google Play identified it as a test subscription and
stated that there would be no charge. The app was uninstalled and reinstalled
from its Google Play listing. The store unexpectedly delivered version
**1.6.11 (code 22)**, although the active internal release above is code 23.
The account `androsjapps@gmail.com` was already present on Android; selecting it
in VOZUAL restored the app session and did not add another Google account.

- **Restore before expiry:** after signing into the same VOZUAL account, the
  Plus screen showed the monthly plan as active. Tapping **RESTAURAR COMPRAS**
  displayed “Compra verificada. VOZUAL Plus está activo.” This confirms restore
  after Play reinstall for this tester while the purchase remained active.
- **Restore after expiry:** at **2:19 a.m.**, after the 2:18 expiry, tapping
  **RESTAURAR COMPRAS** displayed “No encontramos una suscripción activa para
  restaurar.” The Plus purchase screen remained available. No new purchase was
  started.
- Setup skipped the optional sign download. The app was left on the Plus screen
  with listening stopped. Screenshots are in ignored
  `tmp/android-resume/reinstall-restore-confirmed.png` and
  `tmp/android-resume/androsjapps-restore-expired.png`.

No real payment occurred. This completes the restore-after-reinstall case for
`androsjapps`; account mismatch is already covered by the November 30 Pixel
run. Resolve why the Play listing installed code 22 despite the code 23
internal release before treating this reinstall as version 23 coverage.

### Second Play tester: December 2, 2026 — annual checkout, plan switches, and cancellation

On the same Play-delivered `1.6.11` (code 22) Xiaomi Mi 9T signed in as
`androsjapps@gmail.com` (account UID `iR1HzED7ErdluYGE61jOEJFwEUR2`), Play Store
resolved `market://details?id=com.androsja.vozual` as **Vozual (Beta)** (`code 22`)
rather than `1.6.12` (code 23). The following Play license-tester checks ran on
that Play-delivered build with no real charge:

- **Empty restore & declined new annual purchase:** **RESTAURAR COMPRAS** initially
  reported “No encontramos una suscripción activa para restaurar.” Selecting
  `Plan anual` with Play's **“Tarjeta de prueba, siempre se rechaza”** test card
  returned `Declined by always denied test instrument` in Play and “Google Play
  no completó la operación. Inténtalo de nuevo o restaura una compra existente.”
  in VOZUAL, leaving Plus inactive.
- **Approved annual checkout:** Switching back to **“Tarjeta de prueba, siempre
  se aprueba”** displayed COP $99,000/30 min with Play's no-charge test notice.
  After confirmation, VOZUAL showed `PLUS ∞`, `Suscripción actual: Plan anual`,
  and “Compra verificada. VOZUAL Plus está activo.” Firestore recorded
  `access.plan = "plus"`, `basePlanId = "annual"`, `testPurchase = true`, and
  an active `playPurchases` record (`7dfd97df18`).
- **Plan switches (annual → monthly → annual) and restore:** Switching to
  `Plan mensual` displayed COP $10,000/5 min (first charge scheduled at the end
  of the active 30-minute annual test period), updated VOZUAL to
  `Suscripción actual: Plan mensual` and “Cambio de plan verificado con Google
  Play.”, and superseded `7dfd97df18` with monthly token `59b6ab3578`. Switching
  back to `Plan anual` displayed COP $99,000/30 min, superseded `59b6ab3578`
  with annual token `a4266ca520`, and **RESTAURAR COMPRAS** confirmed active
  annual Plus.
- **Cancellation, retention check, and restart persistence:** Opening
  **GESTIONAR SUSCRIPCIÓN** and canceling with reason `Costo` showed only Google
  Play's standard **“Pausa tu suscripción”** card (confirming no custom Play
  Console retention offer is configured). Play scheduled cancellation for
  **8:35 a.m. GMT-5 on December 2** (`2026-12-02T13:35:13.530Z`). RTDN fired
  (`playbillingnotifications` HTTP `204`), updating `a4266ca520` to
  `SUBSCRIPTION_STATE_CANCELED` (`active: true`). Force-stopping and relaunching
  VOZUAL kept `PLUS ∞` and Settings **VOZUAL Plus está activo** with listening
  stopped while the canceled period remained unexpired.
- **Automated backend/mobile checks:** `functions` passed `npm run check` (25
  unit tests) and `npm run test:integration` against the local Firestore
  emulator (12 tests); `mobile` passed `npm test -- --runInBand` (118 suites,
  1,015 passed, 1 skipped), `typecheck`, and `lint` (0 errors, 77 existing
  warnings).

## Signed-out Plus flow: December 2, 2026

On the Play-delivered 1.6.11 (code 22) Mi 9T, VOZUAL was signed out from
**Cuenta y privacidad** and the Plus screen was opened. The signed-out screen
explained that a VOZUAL account is required to buy or restore Plus, that signing
in does not subscribe, and displayed **INICIAR SESIÓN O CREAR CUENTA**. Tapping
it opened the account activation page, which explained that Google Play would
show the price and ask for confirmation after account activation.

**CONTINUAR CON GOOGLE** showed the existing `androsjapps@gmail.com` account
and a separate **Agregar otra cuenta** option. The existing account was
selected; no account was added. VOZUAL returned to the monthly and annual plan
choices with their prices and cancellation/renewal terms. No purchase was
started. The evidence screenshot is in ignored
`tmp/android-resume/signed-in-plus-plans.png`; listening remained stopped.

## Per-user Play retention offer: December 2, 2026

The owner created and activated offer `qa-retention-monthly-50-1` under
`vozual_plus` / `monthly`. The Play Console screenshot shows it is available in
Colombia and targets subscribers trying to cancel. The offer phase is a 50%
discount for two monthly billing periods; at the current COP 10,000 monthly
base-plan price, the displayed sandbox offer should be COP 5,000 per renewal.
The offer uses per-user targeting, so it will appear only after the backend
targets a specific subscription token.

A QA path in `functions/src/retention-offer-targeting.js` attempts to target
this fixed offer only when the server switch
`billingRollout/googlePlay.retentionOfferTargetingTestEnabled` is true and the
verified purchase is an active, monthly, Colombia-region license-test purchase
bound to the signed-in VOZUAL account. Checkout remains enabled; disable the
temporary targeting switch after the retention tests.

On December 2, the existing `androsjapps@gmail.com` license tester purchased
monthly VOZUAL Plus on the Play-installed Mi 9T (version 1.6.12, code 23).
Google Play showed COP 10,000 every five minutes and explicitly stated that no
charge would be made. The backend verified the purchase and Plus became active.
Purchase and offer metadata match (`vozual_plus`, `monthly`, region `CO`); the
offer API reports `ACTIVE` with per-user targeting. The owner granted the
runtime identity `vozual-play-billing@vozual-lsc-prod.iam.gserviceaccount.com`
app-level **Manage store presence** permission. We removed a redundant offer
activation call from each targeting retry, ran all 32 Functions checks, and
deployed the updated billing Functions. A fresh purchase was then started more
than 15 minutes after the last explicit offer activation, with the Play Store
cache cleared to `0 B`, following Google's documented test sequence
([official test steps](https://developer.android.com/google/play/billing/retention-offers#test-retention-offers)).
Despite those conditions, `activateOfferTargeting` again returned HTTP 400:
“The offer was not found on the base plan of the subscription, or the offer has
never been activated.” Logs confirm the IDs, active state, region, and per-user
targeting match. In Play's cancellation UI, only the standard subscription-pause
choice appeared; no 50% offer was shown. The test purchase was canceled and its
accelerated entitlement expired without charge. Restore Purchases was also
checked; Plus remained active while the test purchase was active.

**Repeat on the connected Mi 9T, December 2, 2026:** with the temporary targeting
switch enabled, the Play-delivered app (1.6.11, code 22) completed another
monthly license-test purchase at 10:13 a.m. GMT-5. Google Play displayed
COP 10,000 every five minutes, the always-approve test card, and its no-charge
test notice. The backend verified Plus, then logged the same 400
`INVALID_ARGUMENT` from `activateOfferTargeting` at 10:13:52 and 10:13:54; the
offer context again matched `vozual_plus` / `monthly` / Colombia /
`qa-retention-monthly-50-1` / `ACTIVE` / per-user. The cancellation screen showed
only **“Pausa tu suscripción”**, with no 50% discount. The owner canceled with
reason **Costo**; Play showed the subscription ending at 10:18 a.m. with no
charge. At 10:19, **RESTAURAR COMPRAS** reported that no active subscription was
available. The accidental annual checkout sheet was closed before purchase; no
annual subscription was started. Evidence: `tmp/android-retention-2026-12-02/`.

The temporary
`billingRollout/googlePlay.retentionOfferTargetingTestEnabled` switch is now
`false`; `checkoutEnabled` remains `true`. No additional tester account is
needed. The switch was verified false after the repeat test. The remaining case
is blocked by Google's targeting API: investigate
why the API rejects the active Console offer despite the exact matching product,
base plan, offer ID and successful activation, or ask Play support to inspect
the offer. Once targeting works, repeat the cancellation test and verify the
discount is displayed, Plus remains active if accepted, RTDN type 21 is handled,
and the next two accelerated renewals use the discounted terms. Do not count the
retention discount as validated until those store-delivered steps pass.

The owner elected to defer more work on this optional retention feature. It is
not part of the normal monthly/annual checkout path. Keep the test-only targeting
switch disabled; resume this test only if the retention discount is needed.

## Local illustrated-guide installation: December 2, 2026

The owner authorized installing the current source on the USB-connected Xiaomi
Mi 9T (Android 10). Its Play-delivered 1.6.11 (code 22) had a different signing
certificate from the local upload key. A non-destructive update attempt returned
`INSTALL_FAILED_UPDATE_INCOMPATIBLE`. After the owner explicitly authorized
replacement and local-data removal, the Play installation was uninstalled and
the new locally signed APK installed successfully. This is not a Play-delivered
update and does not establish any new store billing result.

- Artifact: `mobile/android/app/build/outputs/apk/release/app-release.apk`.
- Version: 1.6.11 (code 22), normal policy, ARM64 only, 96,120,658 bytes.
- SHA-256: `337ef96578582de042ee70fdfb93427b4706d6a6f4ea47370dd82ec4d02b177d`.
- `build:avatar-runtime`, `:app:assembleRelease`, `:app:lintRelease`, and APK v2
  signature verification passed. Bundle inspection confirmed the illustrated
  access guide and its account/Settings entry points are packaged.
- Launch succeeded; initial setup downloaded 32 signs and the offline speech
  package. The listener rendered its avatar and showed `1 h` without sign-in.
  The system microphone permission prompt was left for the owner to resolve.
- Screenshots and build logs are under ignored `tmp/android-guide-*`. Copies
  of the previous four Play APK splits are saved there; these are binaries,
  not a backup of deleted app data.

The new guide and the remaining quota scenarios still need owner/device review.
This local review APK reuses the installed version number. Before a future
Play upload, increment the version code, build the new AAB with the guide, and
run the release gate. Do not upload the older AAB as evidence of this UI change.

## Normal quota policy restored: December 1, 2026

The owner requires the normal free plan to enforce 60 minutes of active
listening each day after the existing 7-day initial trial. Historical cleanup
in Remote Config version 18 left `monetization_enabled` and
`quota_enforcement_enabled` false, allowing normal free listening without that
limit. Version 19 restores both defaults to true and was verified by reading
back the published template; the durations and other configuration are
unchanged. Verified Plus remains exempt. Store checkout rollout switches were
not changed. Removing future testing conditions must preserve this enabled
normal policy.

Mobile fallback defaults and regression tests now match the policy. The full
mobile suite passed with 987 tests and one skipped; TypeScript and ESLint
passed with no errors. This verifies source and Remote Config, not receipt of
the update on an installed device. Release builds fetch at most once per hour
on app startup, so cached values can remain until a later eligible fetch.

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

At the November 29 cleanup, Firebase Remote Config retained seven trial days,
60 minutes per day, and disabled global monetization and quota enforcement.
The December 1 correction above supersedes that disabled state. The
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

## Historical deployment notes: November 29, 2026

The owner manually uploaded version 13 to the active internal-testing track.
Existing gcloud credentials previously failed Play publishing with
`ACCESS_TOKEN_SCOPE_INSUFFICIENT`. The Pixel still received public version 11
from Play after opt-in, so version 13 was installed locally from the same AAB
for the license-tester transaction. At that time, store delivery had not yet
been verified; the December 2 release and delivery results are recorded above.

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

## Production readiness: December 2, 2026

This status supersedes the earlier version 13 checklist below. Version
1.6.12 (code 23) is active on the internal track, passed the Android release
gate, and was installed from Play for a monthly license-test checkout. The
separate reinstall/restore run unexpectedly delivered 1.6.11 (code 22).
Current delivery was verified at `2026-12-02T15:39:49Z` by updating from Play
after accepting the internal invitation and refreshing the store cache; a
clean reinstall with an active purchase has not been repeated on code 23.

The sandbox matrix covers monthly and annual checkout, a declined purchase,
plan changes, restore while active and after expiry, account mismatch,
cancellation and entitlement removal, and payment recovery through grace period
and account hold. Pending payment is not applicable to the current auto-renewing
base plans; it would require a prepaid product. No real payment settlement has
been verified.

The owner deferred the optional per-user 50% retention offer. Its test-only
targeting switch is off, while normal checkout remains enabled. The offer does
not block the standard monthly/annual checkout path; do not enable targeting
until its separate test passes.

**Owner release decision, December 2:** the owner explicitly accepted proceeding
with version 1.6.12 (23) and deferred the real-payment check, then stated that
they would promote the release themselves. This supersedes the earlier local
requirement to confirm real payment before rollout. All completed Play
transactions still used license-test instruments and made no real charge;
the decision does not establish payment settlement.

**Production publication confirmed by owner screenshot, December 15:** the
Google Play Console screenshot supplied by the owner shows Production as
**Active**, latest version **23 (1.6.12)**, available in **20 countries or
regions**, with **59 downloads**. The version row says it is available on
Google Play and shows publication time **December 2, 11:06** (timezone not
shown). This updates the earlier internal-track-only status above. No real
customer payment or settlement is established by the screenshot. The optional
retention offer remains deferred and its test-targeting switch stays off.

The earlier code 22 reinstall does not establish code 23
clean-reinstall coverage; the later invitation/cache recovery has confirmed
current code 23 delivery.
Verify the device's normal quota after its next eligible configuration fetch;
Remote Config version 21 has removed the isolated one-minute condition.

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
the retry window, and payment-method recovery. At this point in the November 29
run, grace-period end/account hold were still untested; a later November 30 run
completed them. Subscription cancellation and expiry were also validated later
in this handoff.

Automated coverage was extended for a successful monthly checkout and for the
annual-subscriber screen offering a monthly plan switch. The two focused billing
test files passed: **18 tests across 2 suites**. The initial added monthly test
expectation incorrectly included `currentPlan` in the checkout result; the
service intentionally returns only `active` and `pending`, and the corrected
test asserts that contract. Validation used Node 24 because the Homebrew Node 25
binary on this machine fails to load its linked `libsimdjson.29.dylib`.

Remaining real-store work: grant the billing runtime its app-level offer
management permission, target the Colombia license tester, test the cancellation
offer and its two discounted renewals, then test cancellation with an ineligible
license tester. The signed-out Plus-to-account-to-plan flow, restoration after
reinstall, account mismatch, a declined new purchase, cancellation/expiry, and
grace-period/account hold now have device evidence. A pending-payment instrument
was unavailable for these auto-renewing plans, so that case is not applicable
unless a prepaid product is introduced. Recheck which VOZUAL account is signed
in before restoring: the Play subscription remains with the Google test
account, while server verification requires a VOZUAL account. The original
annual checkout confirmation was not captured, but the active annual Play test
subscription, both plan changes, restore, declined renewal, and recovery are
verified from later device runs.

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

## Quota period protection candidate: November 30, 2026

The Android release candidate is now version **1.6.11** (version code **22**).
Its signed upload AAB is
`mobile/android/app/build/outputs/bundle/release/app-release.aab`, size
107,057,656 bytes, SHA-256
`b6936529e6637badaae132a4f912f75809fcd845c7cabf616a414980353c2eb3`.
Android release lint and Gradle bundle tasks passed. The release verifier
confirmed a non-debug signature, package/API metadata, two supported ABIs, and
16 KB alignment for all 22 ARM64 libraries. Mobile TypeScript and ESLint passed
(75 existing warnings, no errors). The full release gate was not run, so Jest,
dependency audit, generated-sign audit, and verifier regression tests are not
claimed here. R8 printed warnings about stack-map metadata in Google Play
Services Auth while producing the successful bundle.

The candidate contains the mobile change that sends an IANA time zone and uses
the server-confirmed usage period, plus the `accountAccess` change that
calculates account periods from server time and ignores mismatched client
period claims. `accountAccess` was deployed to production on November 30,
revision `accountaccess-00002-gik`; the AAB was uploaded to internal testing and
installed on the Pixel through Google Play. The build came from the current
working tree, which also contained other uncommitted changes; review the
complete diff before promoting it beyond internal testing.

The Pixel test used Remote Config version 16 with the condition
`VOZUAL internal quota verification 1.6.11`: both rollout flags enabled, a
one-day trial, and a one-minute daily quota for version 1.6.11 only. Default
values remain 7 days, 60 minutes, and both flags disabled. The store build
displayed the one-minute policy and blocked HABLAR at the saved 60-second
balance. The branded exhaustion dialog opened, and **VER VOZUAL PLUS** opened
the Play plans without starting checkout. After the phone date was moved
forward one day and the app was force-stopped and reopened, the balance remained
exhausted; accountAccess sync requests appeared in Cloud Functions logs. The
phone's automatic date and time-zone settings were restored afterward. This
validates that advancing the device date cannot unlock another signed-in
account period. Afterward, a separate fresh-balance and server-midnight run was
completed on the same Play-delivered build; see
`docs/ACCESS_POLICY_REALTIME_TEST_PLAN.md` for the detailed run record.

### Fresh-balance and server-midnight verification: November 30, 2026

Remote Config version 17 retained the one-minute test condition and the
7-day/60-minute production defaults. For the remaining live checks, the test
account's pinned usage time zone was temporarily changed from
`America/Bogota` to `Asia/Dubai`; the Pixel's automatic date/time settings were
left on. At 20:00:01 UTC, `accountAccess` created server period `2026-12-01`
with zero seconds consumed, and the open app automatically changed from
exhausted to `60 s` without a reinstall or a device-clock change. Silent active
listening counted down, stopped at zero, and the server usage document reached
60 seconds for the new period. Tapping **HABLAR** reopened the branded quota
dialog and its Plus button. No purchase was started.

Cleanup restored the test account's `America/Bogota` time zone and removed the
`2026-12-01` usage document created by the temporary test period; that document
was confirmed absent before testing. Remote Config version 18 removed the
`VOZUAL internal quota verification 1.6.11` condition and preserved defaults
of 7 trial days, 60 minutes per day, and disabled global monetization/quota
flags. Release clients use a one-hour minimum fetch interval, so a device that
cached the old condition may keep those values until its next successful
Remote Config fetch. The exact physical 59-second snapshot was not captured;
that boundary remains covered by the automated integration test.

## Internal-track restore, failed renewal and cancellation: November 30, 2026

The Pixel was running Play-delivered version **1.6.11 (version code 22)**. The
Play account was `rumboreview@gmail.com`; VOZUAL account A was the same account
used for its monthly license-test subscription. Account B was
`zalooreview@gmail.com`.

- **Account binding:** with Play signed in as A and VOZUAL signed in as B,
  Restore Purchases reported that the purchase belongs to another VOZUAL
  account. B stayed on Free. Signing back in as A showed Plus.
- **Restore after reinstall:** the Play-delivered app was uninstalled and
  reinstalled from the internal track. Fresh-install setup completed, the 26
  signs were downloaded again, and the app displayed the normal Remote Config
  values of 7 trial days and 60 free minutes per day. After signing into A,
  Restore Purchases returned “Compra verificada. VOZUAL Plus está activo.”
- **Declined renewal and entitlement removal:** the Play Billing test payment
  method was changed to “Tarjeta de prueba, siempre se rechaza.” At the next
  accelerated monthly renewal, Play Billing Lab reported “Ya venció tu
  suscripción” and no longer listed an active subscription. After refreshing
  the VOZUAL sheet, the home card changed from Plus to Free. No real charge was
  made. A grace-period or account-hold state was not observed: Billing Lab's
  state selector offered only “Renovar” while the subscription was active, and
  then reported it expired. Those states remain unverified.
- **Cancel and expiry:** a fresh monthly license-test purchase used Play's
  always-approve test card; the checkout explicitly said it was a test and no
  amount would be charged. Play showed COP 10,000 every 5 minutes. Renewal was
  canceled, with expiry set to 5:43 p.m. GMT-5 and no further charge. VOZUAL
  still showed Plus at 5:41; after the expiry, reopening the sheet refreshed
  the entitlement and the home card showed Free. This confirms access through
  the current period followed by removal at expiry.
- **Uncompleted purchase-failure attempt:** the Play payment selector showed
  always-approve, always-decline, and approve-then-chargeback cards; it did not
  show a pending/slow card. Selecting the always-decline option and backing out
  returned to VOZUAL with “Compra cancelada” and no Plus entitlement. A full
  rejected new-purchase result was therefore not captured, and pending-payment
  behavior remains untested.

At one point, reopening VOZUAL showed its listening state active; it was
stopped immediately and the app returned to the “HABLAR” idle state. The final
device state for this run is VOZUAL signed in as A, Free, with listening
stopped. No Firebase configuration was changed. This run passed the
internal-track restore and account-mismatch checks. The later November 30 run
completed grace/account-hold recovery and captured a declined new purchase;
pending payment is unavailable for these auto-renewing plans. The retention
message/offer remains unconfigured, as recorded above.

## Second test identity: purchase, cancellation and expiry on November 30, 2026

The Pixel 10a received Play-delivered version **1.6.11 (version code 22)** from
the internal-test link. Both Google Play and VOZUAL were signed in with the
second test identity, `zalooreview@gmail.com` / `zaloo.review`.

- **Declined new purchase:** Play's always-decline test instrument returned
  `Declined by always denied test instrument`. VOZUAL reported that Google
  Play did not complete the purchase and did not grant Plus.
- **Approved monthly purchase:** Play's always-approve test instrument
  completed checkout. VOZUAL displayed **“Compra verificada. VOZUAL Plus está
  activo”** and the home card showed **PLUS ∞**. Play listed **COP $10,000
  every 5 minutes**. No real charge occurred.
- **Cancel and expiry:** Play recorded cancellation with the current test
  period ending at **7:18 p.m. GMT-5** and no further charge. VOZUAL still
  showed Plus at 7:16. At **7:18:38 p.m.**, while the app remained open, its
  home card changed to **GRATIS**.
- **Restore after expiry:** VOZUAL's Restore Purchases action reported
  **“No encontramos una suscripción activa para restaurar”** and left the
  account on Free.

This run verifies a declined initial checkout, approved monthly checkout,
server-verified Plus activation, cancellation without immediate access loss,
automatic entitlement removal at expiry, and no restoration after expiry. The
Play payment selector did not offer a pending/slow test instrument. Grace-period
end/account hold, restoration after reinstall on this second test identity, and
the retention message/offer remain unverified or unconfigured. Firebase Remote
Config was not changed during this run.

## Play Billing Lab state-transition attempt: November 30, 2026

Play Billing Lab was already installed on the Pixel (version
`2026.11.17.1023614980.0-release`) and was signed in as the same purchase
account, `zalooreview@gmail.com`. After a new monthly test checkout, Billing Lab
found the active **Vozual / VOZUAL Plus** subscription at COP 10,000. Its
test-state selector offered only **“Establecer en → Renovar”**; it did not expose Grace
Period or Account Hold, so no state transition was applied. The temporary
subscription was canceled before its next five-minute renewal; Play showed no
further renewal and an end time of **7:29 p.m. GMT-5**. At 7:29:38, VOZUAL's
home card showed **GRATIS** with listening stopped.

The app's monthly and annual products are auto-renewing. Google's current
subscription documentation says pending subscription transactions apply to
prepaid plans, so pending-payment tests do not apply to these two plans unless a
prepaid product is added. Grace-period/account-hold testing remains open. Later
screenshots confirmed the Play Console recovery settings and that the test
identity is in the selected license-tester list, but Billing Lab still did not
offer those transitions on a fresh annual purchase. Retry with a fresh monthly
purchase after the annual test period expires; if the options remain missing,
investigate Play's acknowledgement/account association. No Play Console
subscription settings or Firebase Remote Config values were changed.

### Console grace-period settings and annual checkout: November 30, 2026

The owner-provided Play Console screenshots confirm both active auto-renewing
base plans have recovery settings configured. The monthly plan has a 7-day grace
period and automatically calculated 53-day account hold; the annual plan has a
14-day grace period and automatically calculated 46-day account hold. Play
calculates each pair to the 60-day combined maximum.

On the same Play-delivered version 1.6.11 (version code 22), `zalooreview` then
completed a sandbox annual checkout. VOZUAL showed the server-verified Plus
success message; Play Billing Lab refreshed to show the annual subscription as
active at COP 99,000 with a 30-minute test period. The Billing Lab state menu
still offered only **“Establecer en → Renovar”**, with no Grace Period or Account
Hold option, so no failure-state transition was applied. Google documents those
options for an acknowledged test subscription and a license tester account;
the purchase processor acknowledges a verified pending purchase before it
grants the entitlement. The owner later provided a Play Console screenshot
confirming that `zalooreview@gmail.com` is included in the selected `vozual`
license-tester list (2 accounts). Missing license-tester registration is
therefore not the explanation for the unavailable state options; the reason
remains unresolved.

The annual sandbox subscription was canceled in Play at 7:43 p.m. GMT-5. Play
confirmed it will end at 8:07 p.m. with no charge; Plus remains available until
that test-period end. This prevents another annual sandbox renewal but does not
complete the grace-period/account-hold validation. No Firebase or Play Console
settings were changed during this run.

After Play marked the annual subscription expired at 8:07 p.m., VOZUAL refreshed
to **GRATIS** with listening stopped. A fresh monthly sandbox purchase then
completed and VOZUAL again showed server-verified Plus. Billing Lab's monthly
state selector still offered only **“Establecer en → Renovar”**. By 8:45 p.m.,
Billing Lab reported **“Ya venció tu suscripción”** and no longer listed an
active purchase, before Grace Period or Account Hold could be applied. A second
monthly sandbox purchase also completed, but Billing Lab required its welcome
flow again and the subscription had expired by the next state check. No grace or
hold transition was applied in either attempt. Google documents monthly test
renewals at five-minute intervals and a maximum of six renewals, which explains
the short validation window. Final device state: VOZUAL is **GRATIS**, signed in
with `zalooreview`, and listening is stopped. No charge occurred; Firebase and
Play Console settings were unchanged.

## Monthly grace period, account hold, and payment recovery: November 30, 2026

The Pixel remained on Play-delivered version **1.6.11 (version code 22)**,
signed into Play as `zalooreview@gmail.com` and VOZUAL as `zaloo.review`. The
monthly sandbox subscription showed COP 10,000 every five minutes. No real
payment was made.

- **Account hold and recovery setup:** Play's subscription page showed
  **“Pago rechazado”** and **“Pago pendiente: $10.000”** with the
  always-declining test instrument. Billing Lab explicitly reported
  **“Suspensión de la cuenta”**. VOZUAL showed **GRATIS** and listening was
  stopped. Changing the test instrument to always approves restored **PLUS ∞**
  in VOZUAL.
- **Grace period:** before the next scheduled renewal at **9:57 p.m. GMT-5**,
  the payment instrument was changed back to always declines. Billing Lab
  explicitly reported **“Período de gracia”** with a pending COP 10,000 payment.
  At about **9:59:55 p.m.** and again at **10:02 p.m.**, VOZUAL showed **PLUS ∞**.
  This verifies access remains available during grace.
- **Account hold:** at about **10:03 p.m.**, Billing Lab changed to
  **“Suspensión de la cuenta”**. After reopening VOZUAL, the home card showed
  **GRATIS** and listening remained stopped. This verifies access is removed
  during account hold.
- **Payment recovery:** the test payment method was changed back to always
  approves. VOZUAL returned to **PLUS ∞** by about **10:04 p.m.**

This completes the previously open real-Play lifecycle check for a declined
renewal: grace retains Plus, account hold removes Plus, and restoring an
approving test payment restores Plus. The final device state is Plus, listening
stopped, with the always-approving test instrument selected. Firebase Remote
Config, Play base-plan grace/hold settings, and retention offers were not
changed.

## Android 2.1.2 urgent candidate: avatar, speech, downloads, and notifications

The 2.1.2 candidate is version code 31. It must pass on-device voice-to-avatar
acceptance before upload; the store build remains untouched.

- A staging debug APK (`com.androsja.vozual.staging`, version 2.1.2/code 31) was
  installed on the Pixel 10a (`5A101JEA311006`). Its APK contains the avatar
  runtime and the 643,854-byte Silero VAD asset. The VAD model is ignored local
  build input, not a Git file. Gradle now checks its pinned SHA-256 and the AAB
  verifier rejects a bundle that omits it.
- The initial install exposed `ENOENT` for a sign's `.motion.json.download`
  temporary file. Sign downloads now recreate the language directory before
  each transfer. The repaired staging build downloaded all 64 signs, and the
  log contained no repeat of that `ENOENT` failure.
- `NOTIFICATIONS_ENABLED` is `false`. The staging app displayed no inbox and
  did not request `POST_NOTIFICATIONS`; the Android permission remained denied
  while the user-started microphone service ran. Product push initialization
  and background handling are gated off. The Android service status notice can
  still be shown by the OS during active, user-started capture.
- With microphone permission revoked, a clean launch left the avatar visible,
  the microphone idle, and no permission prompt on screen. Tapping **HABLAR**
  then produced the microphone permission prompt. After granting it, the local
  Sherpa recognizer started without the earlier missing-VAD failure; a spoken
  `HOLA` was recognized and the avatar playback request fired.
- The owner confirmed the on-device voice-to-avatar interaction works. Android
  logs show the local recognizer emitting results and the avatar runtime
  completing motion playback. Keep the matching physical iPhone voice-to-avatar
  case mandatory for any iOS binary; the iOS plan marks it open until that
  platform has its own binary-specific result.
