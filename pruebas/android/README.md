# Android Google Play billing and access tests

**Record updated:** December 2, 2026
**Devices:** Pixel 10a (November 29–30) and Xiaomi Mi 9T (`Android 10`, December 2)
**Store builds used:**
- Pixel 10a (Nov 30): VOZUAL `1.6.11`, version code `22`, delivered by Google Play's internal test track.
- Xiaomi Mi 9T (Dec 2): VOZUAL `1.6.12` (code `23`) for initial checkout/cancel/expiry and `1.6.11` (code `22`) after Play reinstall (`com.android.vending`, Beta listing) for restore, signed-out flow, declined annual checkout, approved annual checkout, annual↔monthly plan switches, and cancel/retention check.
**Environment:** Google Play license testing; all purchases described here were test transactions and did not charge real money.

## Tests completed

| Scenario | Result | Evidence / notes |
| --- | --- | --- |
| Monthly Plus purchase | Passed | Play-delivered builds on both Pixel 10a (`1.6.11` code 22) and Xiaomi Mi 9T (`1.6.12` code 23, `androsjapps@gmail.com`) completed approved COP $10,000 test purchases (accelerated 5-minute test period) and showed server-verified Plus. |
| Annual Plus purchase | Passed | Play-delivered `1.6.11` (code 22) on Xiaomi Mi 9T (`androsjapps@gmail.com`) completed an approved COP $99,000 test purchase (accelerated 30-minute test period, no charge) and showed server-verified Plus (`Plan anual` in sheet, `PLUS ∞` on home, active annual record in `access` and `playPurchases`). |
| Change annual to monthly and monthly to annual | Passed | Verified on both Pixel 10a (`1.6.3`) and Play-delivered Mi 9T (`1.6.11` code 22, `androsjapps@gmail.com`). Both directions updated Play, Firestore (`supersededBy` on prior token and updated `access.basePlanId`), and the VOZUAL sheet (`Cambio de plan verificado con Google Play.`). |
| Declined new purchase | Passed | Tested on Pixel 10a (`zalooreview`) for monthly and Play-delivered Mi 9T (`1.6.11` code 22, `androsjapps`) for annual using Play's always-decline test card; Play returned `Declined by always denied test instrument` and VOZUAL granted no Plus. |
| Cancel renewal, retain paid access, then expire | Passed (monthly & Pixel annual); Cancel retention verified (Mi 9T annual) | On Mi 9T (`1.6.12` code 23 and `1.6.11` code 22, `androsjapps`), canceled monthly test subscriptions retained Plus until expiry and removed it afterward; empty restore returned no active subscription. In the Dec 2 Mi 9T annual run, canceling under reason `Costo` delivered RTDN (`SUBSCRIPTION_STATE_CANCELED`), retained Plus after app force-stop/relaunch until the scheduled `8:35 a.m. GMT-5` test expiry, and confirmed no custom Play retention offer is configured yet. |
| Restore after reinstall | Passed | Verified on Pixel 10a (`1.6.11` code 22, `rumboreview`) and Xiaomi Mi 9T (reinstalled via Play `1.6.11` code 22, `androsjapps`), plus annual restore on Mi 9T (`Compra verificada. VOZUAL Plus está activo.`). |
| Signed-out Plus flow to Google sign-in | Passed | Verified on Play-delivered Mi 9T (`1.6.11` code 22): signed-out Plus sheet explained account requirement, opened Google account selection without adding accounts, and returned to localized monthly/annual plans without starting checkout. |
| Bind a purchase to the correct VOZUAL account | Passed | Restoring while signed into a different VOZUAL account was rejected and that account stayed Free. Signing into the purchase-bound account restored Plus. |
| Failed renewal and grace period | Passed (Pixel `1.6.11`) | Billing Lab showed a declined renewal in **Período de gracia** and VOZUAL retained Plus during grace. In-app `paymentActionRequired` banner (`1.6.12` code 23 source) still requires verification in a Play-delivered `1.6.12+` build. |
| Account hold and payment recovery | Passed | Billing Lab showed **Suspensión de la cuenta** and VOZUAL changed to Free. Switching to the always-approve test instrument restored Plus. |
| Remote Config quota exhaustion | Passed | A temporary, version-targeted Remote Config condition set a one-minute daily limit. After 60 seconds of active listening, HABLAR was blocked and the app showed its explanation and Plus action. The Plus action opened plan choices without starting a purchase. |
| Prevent reset by changing the phone date | Passed | With the quota exhausted, advancing the device date and reopening did not grant a fresh period; server access synchronization was observed. |
| Reset at the server's next usage period | Passed | At the next server period, the open app received a fresh 60-second balance without reinstalling or changing the phone clock. Active listening counted down and stopped at zero; HABLAR reopened the quota dialog. |
| Cleanup after temporary quota test | Passed (Nov 30 condition removed; Dec 2 condition remains open for code 23) | The Nov 30 temporary time zone/test condition were cleaned up; Remote Config v19 restored normal enabled defaults (`7` trial days, `60` daily minutes, `monetization_enabled=true`, `quota_enforcement_enabled=true`). Note: live Remote Config currently retains an isolated condition (`VOZUAL internal 1.6.12 quota verification`) scoped only to `1.6.12` build `23` (`free_trial_days=0`, `free_daily_minutes=1`). |

## Not completed or not applicable

- **Play-delivered `1.6.12` (code 23) installation on reinstall:** On December 2, Mi 9T initially updated to `1.6.12` (code 23), but uninstall/reinstall and `market://details?id=com.androsja.vozual` subsequently resolved to `Vozual (Beta)` (`1.6.11`, code 22). Verify Play Console track distribution so testers receive code `23+` (`AccessPolicyGuide` and in-app `paymentActionRequired` recovery notice).
- **In-app payment-recovery notice (`paymentActionRequired`) in Play-delivered build:** Implemented in `1.6.12` (code 23) source and Functions, not yet exercised live on a Play-delivered `1.6.12+` build.
- **Illustrated `AccessPolicyGuide` device checks (`UI-01`..`UI-07`):** Pending on a Play-delivered or authorized `1.6.12+` build.
- **Grace-period and account-hold settings:** The monthly plan is configured for a 7-day grace period and automatically calculated 53-day account hold; the annual plan is configured for 14 and 46 days. The live monthly lifecycle was tested.
- **Pending payment:** The two products are auto-renewing subscriptions. The Play test instrument shown did not offer a pending/slow-payment option, and the handoff records pending purchase testing as inapplicable unless a prepaid product is introduced.
- **Retention message or offer on cancellation:** Confirmed unconfigured as of December 2 (canceling under reason `Costo` on Mi 9T displayed only Google Play's built-in `Pausa tu suscripción` card).
- **Refund or chargeback after an approved purchase:** Not recorded as tested (though Play's approve-then-chargeback test instrument is available in the selector).
- **Real customer charge, payout, or production settlement:** Not tested. The runs above used Play's license-test instruments.
- **Exact on-device 59-second quota snapshot:** Not captured. Automated tests cover this boundary.

## Source records

- [Android internal billing handoff](../../docs/ANDROID_INTERNAL_BILLING_HANDOFF.md)
- [Realtime access-policy test plan and run log](../../docs/ACCESS_POLICY_REALTIME_TEST_PLAN.md)
- [Firebase activation and monetization behavior](../../docs/FIREBASE_ACTIVATION_AND_MONETIZATION.md)

The handoff is chronological and contains earlier states that were still open
at the time. The November 30 sections titled **Monthly grace period, account
hold, and payment recovery** and **Fresh-balance and server-midnight
verification** record the later completed runs and supersede those earlier
open items.
