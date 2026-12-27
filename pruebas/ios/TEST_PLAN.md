# VOZUAL iOS Plus billing test plan

**Prepared:** November 30, 2026
**App bundle ID:** `com.androsja.vozual`
**Sandbox purchase products:**

| Plan | App Store product ID | Period |
| --- | --- | --- |
| Monthly | `com.androsja.vozual.plus.monthly` | One month |
| Annual | `com.androsja.vozual.plus.annual` | One year |

**Execution status:** Automated backend, Firestore emulator, and React Native Apple
billing unit checks (`A-01` through `A-05`, deferred plan refresh in
`PlayBillingSheet`, stale feedback & iOS copy fixes, and backend fixture validation `S-27`)
passed (`118/118` mobile suites: `1,017` passed, `1` skipped; `typecheck`; `lint`;
`build:published-signs`; `audit:avatar-signs`; `verify:release-assets`;
`25/25` `functions` unit tests; `12/12` Firestore emulator integration tests),
and updated Cloud Functions (`appleBilling`, `appleBillingNotifications`,
`deleteAppleAccountData`) are deployed and `ACTIVE` in `vozual-lsc-prod`.
Sandbox testing on `iPhone 15 Pro Max` (`00008130-000865321A20001C`, `iOS 27.2.1`)
with account `zalooreview@gmail.com` (3-minute cadence) passed `S-01`, `S-02`, `S-03`,
`S-04`, `S-05` (via `S-15`), `S-06`, `S-07` (interrupted Terms flow), `S-08`, `S-10`,
`S-12`, `S-14`, `S-15` (with findings), `S-16`, `S-17`, `S-18`, `S-19`, `S-20`, `S-22`,
and `S-27`, plus real Sandbox V2 notification delivery in `S-25` (`SUBSCRIBED/RESUBSCRIBE`,
`DID_RENEW`, `DID_RENEW/BILLING_RECOVERY`, `DID_CHANGE_RENEWAL_STATUS/AUTO_RENEW_DISABLED`,
`DID_FAIL_TO_RENEW`, `EXPIRED`). A clean Release archive `1.6.11` (`23`) was generated
(`~/Library/Developer/Xcode/Archives/2026-12-02/Vozual-1.6.11-build23.xcarchive`) and
installed on device (`TÉRMINOS DE USO (EULA)` link opening Apple Standard EULA and
Apple-specific account-deletion dialog verified live). `S-21`/`S-23` remain blocked
on App Store Connect Billing Grace Period enablement; `S-09` (reinstall), `S-11`,
`S-13`, `S-24`, `S-26`, `S-28`, `X-01`..`X-06`, and `T-01`..`T-06` remain open.

Planned coverage: 6 Xcode simulation cases, 28 Apple Sandbox cases, 6 TestFlight
cases, and 5 automated backend/service coverage items.

**App Review status:** The owner-provided App Store Connect screenshot records
version `1.6.11` (build `23`) rejected on December 2, 2026 for 2.1(b) because
the VOZUAL Plus products were not submitted for review, 4.2.3(ii) because a
required resource download lacked a clear size disclosure and choice prompt,
and Guideline 4 because some controls were difficult to use by size or
placement. Apple did not name the specific resource screen or controls. See
`docs/IOS_APP_STORE_BILLING_HANDOFF.md` before preparing a resubmission. The
screenshot also shows `1.6.0` as “Ready for Distribution”; current storefront
availability is not independently confirmed.

**Resubmission source status (December 15):** iOS library download confirmation
and approximate size disclosure, a continue-without-download choice, scrollable
centered library layout, larger touch targets, native iPad targeting, and iPad
orientation support have been added. The initial library screen was visually
inspected in the iPad Air 11-inch (M3) simulator on iOS 26.5; physical iPad
review remains open. Candidate `1.6.12` build `24` archived successfully at
`~/Library/Developer/Xcode/Archives/2026-12-15/Vozual-1.6.12-build24-universal.xcarchive`
and exported as the Apple Distribution-signed IPA
`mobile/build/releases/vozual-1.6.12-appstore-24.ipa` (SHA-256
`ed28c697ab344e6bbd2c4b2caceb9c1cd890d6a9f5c8f0942930a72abbc80f44`). It has
not been uploaded or submitted. App Store Connect still needs an App Review
screenshot for each subscription and both products attached to the new version.

## Readiness gates

Complete these before enabling a real Apple purchase flow:

| Gate | Required setup | Current note |
| --- | --- | --- |
| G-01 | Create the **VOZUAL Plus** auto-renewable subscription group and the two exact product IDs above in App Store Connect. Add localized names, descriptions, prices, storefronts, and review information. | Verified on device (`CO` storefront ES/EN localized prices `$ 9.900,00 / $ 99.900,00`, active Sandbox purchases & renewals); note Billing Grace Period is not currently enabled on the group (`S-21`/`S-23`). |
| G-02 | Create a dedicated Sandbox Apple Account and a second VOZUAL account for account-mismatch testing. Keep Apple and VOZUAL identities distinct in the evidence. | Verified in `S-04` and `S-10` using Sandbox `zalooreview@gmail.com` with Apple UID `nmXqIwNMPZWk9kVLAQvj5e3fyH73` vs Google UID `w6XyCyOQXXTl6Pfh4huAEgM7HfT2`. |
| G-03 | Deploy `appleBilling` and `appleBillingNotifications` with the Apple Root certificates and required parameters. Configure the App Store Server Notifications V2 Sandbox URL and confirm the endpoint accepts Apple's signed Sandbox notification. | Verified live: `appleBilling`, `appleBillingNotifications`, and `deleteAppleAccountData` are `ACTIVE` in `vozual-lsc-prod`, and Apple Sandbox V2 notifications (`SUBSCRIBED`, `DID_RENEW`, `DID_CHANGE_RENEWAL_STATUS`, `DID_FAIL_TO_RENEW`, `EXPIRED`) delivered HTTP `200`; manual ASC `Test Notification` still optional under `S-25`. |
| G-04 | Confirm the App Store numeric app ID parameter for Production notification verification. Keep the Sandbox and Production notification URLs distinct. | `APPLE_APP_ID=6809208001` is configured in `functions/.env.vozual-lsc-prod`; Production notification check remains separate after Sandbox passes. |
| G-05 | Decide how to enable test checkout safely. The current `billingRollout/appleAppStore.checkoutEnabled` is a project-wide Boolean, not a Sandbox-account or tester allowlist. Do not turn it on globally while an unintended public iOS build could offer purchases. | Currently `true` in `billingRollout/appleAppStore` in Firestore (`vozual-lsc-prod`) for pre-release testing. Still a project-wide Boolean; scope or toggle off before any unintended public distribution. |
| G-06 | Use a development-signed physical-iPhone build with the correct bundle ID. For App Store Sandbox, do not select an Xcode `.storekit` configuration in the Run scheme. | Satisfied: `Vozual` `Release` (`com.androsja.vozual`, `1.6.11` build `23`, archived in `Vozual-1.6.11-build23.xcarchive`, no `.storekit` config in `Vozual.xcscheme`) is installed and running on `iPhone 15 Pro Max` (`00008130-000865321A20001C`, `iOS 27.2.1`); prior Sandbox lifecycle checks ran on `1.6.11` build `22`. |

App Store Connect agreement, tax, and banking setup belongs to the owner. It is
needed before selling and receiving proceeds; Sandbox success does not verify
real settlement. Never put Apple passwords, private keys, bank information, or
tax IDs in this plan.

## Keep the environments separate

| Environment | What it can prove | What it cannot prove |
| --- | --- | --- |
| Xcode StoreKit configuration | App screens, StoreKit purchase outcomes, cancellation, pending flows, restore, and local subscription lifecycle simulation. | Apple-signed transaction JWS, App Store Connect product availability, backend verification of Apple-signed data, or server notifications. |
| App Store Sandbox on iPhone | App Store Connect products and prices, Apple-signed transactions, authenticated VOZUAL account binding, Firebase verification, and Sandbox server notifications. | Real customer charges or payout. |
| TestFlight | The distributed iOS binary, product configuration, Apple-signed Sandbox transactions, backend verification, and notification delivery. | Real customer charges or payout. TestFlight purchases use Sandbox. |
| Production App Store | Real storefront behavior and actual customer transaction processing after release. | It is not a routine pre-release test environment; purchases may charge real money. |

Xcode transactions are signed by Xcode; Sandbox and TestFlight provide App
Store-signed transactions and renewal information. Do not mark a backend
verification test passed based on an Xcode StoreKit simulation alone.

## Expected entitlement and evidence

For a successful Sandbox purchase, confirm all of the following before marking
the test passed:

1. StoreKit returned a verified transaction for the expected product and
environment.
2. `appleBilling` accepted the signed transaction for the currently signed-in
   Firebase UID. The transaction's `appAccountToken` matches that UID.
3. `applePurchases/{sha256(originalTransactionId)}` records the expected UID,
   `apple-app-store` provider, product, plan, expiry, state, and `Sandbox`
   environment.
4. `access/{uid}` shows the verified entitlement and correct expiry. A different
   VOZUAL UID remains Free.
5. The app displays Plus only after server verification. A StoreKit sheet result
   alone must not grant Plus.

Do not copy signed JWS payloads, bearer tokens, or full Apple transaction data
into test notes. Record the app version, iOS version, device model, test ID,
Sandbox/TestFlight environment, product, a redacted transaction reference, the
VOZUAL test-account alias, server result, notification result, timestamp in
UTC, and screenshots with personal information removed.

## Xcode StoreKit simulation

Create an Xcode StoreKit configuration containing the two product IDs above,
then select it under the app scheme's Run options. These six cases exercise the
client experience and local StoreKit state only. Keep their evidence separate
from Sandbox results.

| ID | Test | Steps | Pass criteria | Status |
| --- | --- | --- | --- | --- |
| X-01 | Product display | Load the Plus sheet with both StoreKit products available. | Monthly and annual options show the StoreKit-provided localized price and correct period; no hard-coded currency or price appears. | NOT RUN |
| X-02 | Monthly local purchase | Complete a simulated monthly purchase. | The sheet shows its success state and the local StoreKit transaction is active. Do not claim Firebase server verification from this test. | NOT RUN |
| X-03 | Annual local purchase | Complete a simulated annual purchase. | The sheet shows its success state and the local StoreKit transaction is active. Do not claim Firebase server verification from this test. | NOT RUN |
| X-04 | Cancel checkout | Open the system purchase sheet and cancel it. | VOZUAL returns to the plan sheet, shows cancellation feedback, and grants no entitlement. | NOT RUN |
| X-05 | Pending / Ask to Buy | Configure StoreKit to return a deferred transaction, then approve and reject it in Xcode's transaction manager. | Pending does not grant Plus. Approval eventually becomes verifiable once the client receives or restores the transaction; rejection leaves the account Free. Record any need to tap Restore or restart. | NOT RUN |
| X-06 | Local lifecycle controls | Use Xcode's transaction manager to restore, renew, cancel, change plans, expire, and revoke a simulated subscription. | The client UI follows the simulated states without crashing. This does not validate Firebase or Apple's production notification delivery. | NOT RUN |

## Apple Sandbox on a physical iPhone

Use a development-signed build without a selected StoreKit configuration, the
App Store Connect products, and the dedicated Sandbox Apple Account. Sandbox
renewal speed is configurable and accelerated; record the configured rate and
test timestamps. Apple limits Sandbox renewals, so prepare the next scenario
before starting a short test subscription.

| ID | Priority | Test | Steps | Pass criteria | Status |
| --- | --- | --- | --- | --- | --- |
| S-01 | P0 | Checkout disabled | Keep the server rollout off and open the Plus sheet. Tap a plan. | Product display may load, but the app reports checkout unavailable and never opens a purchase sheet or grants Plus. | PASS (`iPhone 15 Pro Max`, `1.6.11` build `22`, `2026-12-02T06:21Z`: `checkoutEnabled=false` blocked checkout with *"Las compras de Apple todavía no están disponibles. Inténtalo más tarde."* and rollout was restored to `true`) |
| S-02 | P0 | Sign-in requirement | Sign out of VOZUAL; open Plus, restore, and tap a plan. | VOZUAL asks the user to sign in. No Apple transaction starts and no entitlement or account is created by checkout. Free use remains available. | PASS (`iPhone 15 Pro Max`, `1.6.11` (`22`), `2026-12-02T06:38Z`: signed out to `Sin cuenta activada`; `VOZUAL Plus` stayed on free `1 h de 1 h` and gated purchase/restore behind `"INICIAR SESIÓN O CREAR CUENTA"` opening Google/Apple sign-in modal without starting StoreKit) |
| S-03 | P0 | Product catalog and localized price | Enable test checkout through the approved scoped procedure. Load plans in at least two storefront/locale settings if available. | Only the two configured product IDs are offered; localized Apple price, currency, period, and renewal disclosure match StoreKit/App Store Connect. Product-load failure has a retry path and grants nothing. | PASS (CO storefront ES/EN `$ 9.900,00 / $ 99.900,00` verified `06:21Z–06:30Z` & `14:00Z`; `14:57:41Z` offline `TRY AGAIN` granted nothing and `14:58:38Z` retry loaded plans on `build 22`; Google Play offline copy finding was fixed in `PlayBillingSheet.tsx` for `1.6.11 (23)` (`appleBilling.productsUnavailable` verified in `PlayBillingSheetIos.test.tsx` & archive `main.jsbundle`), and in-app `TÉRMINOS DE USO (EULA)` + Apple account-deletion copy verified live on `build 23`; second storefront not run) |
| S-04 | P0 | Approved monthly purchase | Sign in as VOZUAL A and buy monthly using the Sandbox Apple Account. Inspect app feedback and server records. | Apple confirms the test purchase without a real charge; backend verifies the signed JWS; only VOZUAL A receives active monthly Plus with Sandbox environment and correct expiry. | PASS (`iPhone 15 Pro Max`, `1.6.11` (`22`), `2026-12-02T06:22:51Z`, `Sandbox`, `testPurchase=true`, UID `nmXqIwNMPZWk9kVLAQvj5e3fyH73`, `appAccountToken=d0ef80fb-bc75-50b2-ad8c-c7afab732987`, redacted tx `2000001274063536`, expiry `06:27:46Z`) |
| S-05 | P0 | Approved annual purchase | Repeat S-04 for annual. | Annual product ID, price, plan, expiry, and server entitlement are correct. No real charge occurs. | PASS (via `S-15` renewal into `com.androsja.vozual.plus.annual` at `2026-12-02T06:28:18Z`, redacted tx `2000001274066671`, expiry `07:27:56Z`; standalone fresh annual checkout not yet run) |
| S-06 | P0 | Cancel or failed authorization | Cancel checkout once. In a separate run, use Apple's Sandbox failure scenario. | Cancellation/failure feedback is clear; no server Plus entitlement is created. Retry remains possible. | PASS (`06:37:19Z` cancel in ES returned `"Compra cancelada."`; `14:38:41Z` cancel in EN returned `"Purchase cancelled."`; `14:38:52Z` with Sandbox `Permitir compras y renovaciones` OFF triggered Apple's Sandbox purchase error modal, kept `access/nmXqIwNMPZWk9kVLAQvj5e3fyH73` on `free` with `"Purchase cancelled."`, and retry succeeded once re-enabled) |
| S-07 | P1 | Pending / interrupted purchase | Trigger a Sandbox interrupted or Ask to Buy transaction. Test while the app stays open and after approval/rejection. | Pending never grants Plus. After approval, the verified transaction grants Plus once; rejection grants none. If approval is not detected, Restore must recover it without a new charge. Log any missing transaction-update behavior as a release blocker. | PASS (Sandbox `Probar compras interrumpidas` ON: Apple interrupted checkout with Media Services Terms & Conditions while `access` remained `free`; accepting Terms re-presented payment sheet -> confirmation updated VOZUAL live to `VOZUAL Plus is active` / `Monthly plan`, single `applePurchases` doc `tx 2000001274306975`, `applebillingnotifications` HTTP `200` `SUBSCRIBED/RESUBSCRIBE` UUID `5a65286a-0e15-452f-8bec-a86de6928904`; Ask to Buy / rejection path not separately run) |
| S-08 | P0 | Restore after relaunch | Buy Plus for VOZUAL A, force-close and reopen, then tap Restore Purchases. | `AppStore.sync()` and server verification restore the same active entitlement to A; repeated restore does not create a second purchase record. | PASS (force-closed & relaunched `14:21:18Z`; `RESTORE PURCHASES` + `zalooreview@gmail.com` Sandbox sign-in completed `AppStore.sync()` + `appleBilling` `200` at `14:23:25Z` restoring monthly Plus `"Purchase verified. VOZUAL Plus is active."` on the single `applePurchases` doc `d8e02ed0...` (`tx 2000001274309908`); empty-state Restore returned no active subscription) |
| S-09 | P0 | Restore after reinstall / second device | With an active Sandbox purchase, reinstall VOZUAL or install on a second iPhone. Sign in to the same VOZUAL A and restore. | Plus is restored from the same Apple Account and same VOZUAL UID. No new purchase is required. Record reinstall and second-device outcomes separately. | NOT RUN |
| S-10 | P0 | Apple purchase bound to another VOZUAL UID | Buy under VOZUAL A; sign out, use VOZUAL B with the same Sandbox Apple Account, and restore. | The backend rejects the account-token mismatch; B remains Free and sees a clear account-mismatch message. Signing back in as A restores Plus. | PASS (`2026-12-02T06:43Z`: Google B `w6XyCyOQXXTl6Pfh4huAEgM7HfT2` stayed Free and showed *"Esta compra pertenece a otra cuenta de VOZUAL. Inicia sesión con la cuenta que usaste al comprar."* after server `409`; signing back into Apple A `nmXqIwNMPZWk9kVLAQvj5e3fyH73` at `06:45Z` restored `VOZUAL Plus está activo` / `Plan anual`) |
| S-11 | P1 | Account changes during an operation | Start restore or verification as A, then sign out or change to B before the server response returns. | The late response cannot grant Plus to B. The UI returns to the correct account state. | NOT RUN |
| S-12 | P0 | Server verifies signed transaction | Complete a normal Sandbox purchase and inspect the server-owned records. | Bundle ID is `com.androsja.vozual`; product ID is allow-listed; environment is Sandbox; token maps to the UID; `access/{uid}` and Apple purchase record agree on active plan/expiry. | PASS (`2026-12-02T06:22:51Z` & `06:28:18Z`: `applePurchases` & `access/nmXqIwNMPZWk9kVLAQvj5e3fyH73` match `ACTIVE`, `Sandbox`, `app-store` provider) |
| S-13 | P1 | Network failure after Apple approval | Disable network after Apple completes purchase but before the app can verify with Firebase. Restore connectivity and retry Restore. | The app does not grant Plus based only on StoreKit. The unfinished/current Apple transaction can be restored and server-verified once online; transaction finishing occurs only after verification succeeds. | NOT RUN |
| S-14 | P1 | Duplicate taps and idempotency | Tap a plan repeatedly while loading; call Restore more than once; replay the same transaction through the supported verification path. | The UI blocks duplicate checkout while busy; the backend has one stable original-transaction record and does not extend or duplicate access incorrectly. | PASS (confirmed `Close VOZUAL Plus`, `Monthly plan`, `Annual plan`, `RESTORE PURCHASES`, and guide button all `disabled` while `Verifying your purchase with Apple...` ran; repeated Restore and multi-cycle renewals `14:12Z–15:04Z` kept 1 single `applePurchases` doc `d8e02ed0...`) |
| S-15 | P0 | Monthly to annual change | Buy monthly, request annual change, and review Apple's confirmation sheet. | Apple shows its effective timing and price before confirmation. VOZUAL updates to the server-verified Apple state and does not invent a proration date. Confirm only one current entitlement. | PASS WITH FINDINGS (`2026-12-02T06:25:00Z` sheet showed `$ 99.900 por año · A partir del 01/12/2026`; Apple deferred switch until renewal at `06:28:18Z`, where `Transaction.updates` updated UI & server. Findings: 1) `PlayBillingSheet` optimistically set `annual` before `loadStatus()` — fixed in `PlayBillingSheet.tsx` & covered in `PlayBillingSheetIos.test.tsx`; 2) App Store Connect subscription level order treats `monthly` above `annual`) |
| S-16 | P0 | Annual to monthly change | Buy annual, request monthly change, and review Apple's confirmation sheet. | Same checks as S-15; follow the effective date Apple reports and verify the server retains the correct entitlement through the transition. | PASS (`iPhone 15 Pro Max`, `1.6.11` (`22`), `2026-12-02T06:59Z–07:00:45Z`: StoreKit sheet showed `$ 9.900 por mes · A partir de hoy`; VOZUAL updated live to `Suscripción actual: Plan mensual` + `"Cambio de plan verificado con Apple."`, and Firestore `applePurchases`/`access` updated immediately to `monthly`, tx `2000001274084611`, expiry `07:05:42Z`, keeping 1 record) |
| S-17 | P0 | Cancel auto-renewal | Cancel from Apple's subscription management screen while the Sandbox period is active. | Renewal stops, but Plus remains available until Apple's paid expiry. VOZUAL shows the active plan and directs management to Apple. | PASS (`14:27:10Z` & `15:03:20Z` canceled in iOS `Ajustes → Suscripciones → VOZUAL Plus Mensual`; `applebillingnotifications` logged `DID_CHANGE_RENEWAL_STATUS/AUTO_RENEW_DISABLED` HTTP `200`, UUIDs `4d1deb1c-aea1-4c9e-9343-c547517fb80d` & `f8dff150-88a1-4dea-9aef-9c79fbe2745f`; VOZUAL kept `Unlimited · VOZUAL Plus` / `Monthly plan` until expiry and `MANAGE SUBSCRIPTION` opened App Store) |
| S-18 | P1 | Successful renewal | Leave auto-renew on through one accelerated Sandbox renewal. Inspect notification and server expiry. | Apple sends the renewal transaction/notification; duplicate delivery is safe; server expiry advances and Plus remains active. | PASS (`14:17:32Z–14:59:58Z` verified multiple 3-min Sandbox renewals via `applebillingnotifications` `DID_RENEW` HTTP `200`, e.g. `a8e0f248-4413-45c7-bf20-d029fa5cddca`, `8edf4f5e-2d2b-4598-839a-62b0b2283215`, `f8600554-928e-4ec8-93d7-736ddf9d5735`, `64c5e324-b765-492c-bbc2-2e45d0219a86`, `7745c4a1-c017-4c58-b29a-bc319bd5f725`, advancing expiry and updating VOZUAL live) |
| S-19 | P0 | Expiration | Let a canceled or naturally expiring Sandbox subscription reach its verified expiry. Refresh the app and Restore. | Server entitlement becomes inactive; Plus is removed; Restore reports no active Apple subscription. The UI does not retain stale success feedback. | PASS (`14:31:11Z` & `15:03:46Z` expiry on `build 22` synced `access` to `free` & `applePurchases` to `EXPIRED` `active=false`, VOZUAL reverted to `30 min`, fresh `PlayBillingSheet` showed no stale banner, empty Restore reported no active subscription, and `EXPIRED/VOLUNTARY` logged HTTP `200` at `08:00:47Z`; stale-feedback retention across an open-sheet expiry/renewal boundary found on `build 22` was fixed in `PlayBillingSheet.tsx` for `1.6.11 (23)` and verified in `PlayBillingSheetIos.test.tsx`) |
| S-20 | P1 | Billing retry without grace | Disable Sandbox Billing Grace Period, cause renewal failure, and observe the retry state. | After the paid period expires, the account is not entitled during retry without grace; server and app agree. Do not treat billing retry alone as Plus access. | PASS (App Store Connect group had no Billing Grace Period enabled; disabling `Permitir compras y renovaciones` caused `DID_FAIL_TO_RENEW` `subtype=null` UUID `84ac19b2-76bb-4ea4-af30-f0424a58901c` at `14:50:32Z` HTTP `200` `synced:EXPIRED`; `access` cleared to `free` and `applePurchases` `EXPIRED`) |
| S-21 | P1 | Billing grace period | Enable grace for Sandbox only, buy a subscription, then simulate a failed renewal. | During Apple's grace window, the server and app retain Plus and show the payment-action notice; the Apple payment-management link opens. | BLOCKED (requires enabling Billing Grace Period in App Store Connect; live failure sent `subtype=null`, not `GRACE_PERIOD`; logic covered in `A-04`/`A-05`) |
| S-22 | P1 | Recover payment | Starting in grace or billing retry, re-enable successful Sandbox purchases/renewals and wait for recovery. | The renewal recovers, Apple's update is processed, the payment warning clears, and Plus remains active with the updated expiry. | PASS (from `S-20` Billing Retry, re-enabling `Permitir compras y renovaciones` ON and confirming Apple's `"Problema de facturación"` prompt triggered `DID_RENEW/BILLING_RECOVERY` UUID `b18dfd75-ac79-4177-ac27-799ede6dd7bb` at `14:54:51Z` HTTP `200` `synced:ACTIVE`, restoring `plan=plus` until `14:57:46Z` with clean `VOZUAL Plus is active` UI) |
| S-23 | P1 | Grace expires without recovery | Start a grace scenario, keep billing failure enabled, and wait for grace to end. | Plus is removed after grace expiry; no stale client/server entitlement remains. | BLOCKED (depends on enabling Billing Grace Period in App Store Connect; logic covered in `A-04`) |
| S-24 | P1 | Refund or revocation | Use Apple's supported Sandbox refund/revocation test flow for the active transaction. | The signed revocation is verified, notification or refresh updates the server, and Plus is removed. Replaying the revocation remains safe. | NOT RUN (iOS Sandbox `Suscripciones` exposes cancel only; requires App Store Server API / Xcode revocation; server revocation covered in `A-04`) |
| S-25 | P0 | Server Notification V2 delivery | Use Apple's test-notification action for the Sandbox endpoint; inspect App Store Connect notification history and Firebase logs. Then exercise renewal/expiry notifications. | Endpoint verifies Apple's signed payload, acknowledges valid notifications, rejects invalid signatures, and server state matches the transaction. Record notification UUID/type and result without copying signed payloads. | PARTIAL (live Sandbox V2 notifications `SUBSCRIBED/RESUBSCRIBE`, `DID_RENEW`, `DID_RENEW/BILLING_RECOVERY`, `DID_CHANGE_RENEWAL_STATUS/AUTO_RENEW_DISABLED`, `DID_FAIL_TO_RENEW`, and `EXPIRED/VOLUNTARY` all verified HTTP `200` in `applebillingnotifications` matching Firestore; invalid signature checks covered in `A-04`; ASC synthetic `Test Notification` UI button not separately run) |
| S-26 | P1 | Notification retry and duplicate delivery | Resend/replay a valid Sandbox notification using Apple's supported notification-history flow. | Repeated delivery is idempotent and does not duplicate purchases, regress a newer expiry, or regrant a revoked transaction. | NOT RUN |
| S-27 | P0 | Invalid transaction inputs | Exercise backend automated cases for wrong bundle, unknown product, wrong `appAccountToken`, expired/revoked transaction, malformed JWS, and unsupported environment. | Backend rejects each invalid case and grants no Plus. These cases should use test fixtures, not fabricated production transactions. | PASS (backend fixtures: `functions/test/apple-policy.test.js`, `functions/test/apple-billing-handlers.test.js`) |
| S-28 | P1 | Apple and Google entitlements on one VOZUAL UID | With a verified Play entitlement active, query Apple checkout status; then exercise the approved case where both providers have valid records. | Apple checkout is blocked while Play is the active provider, as designed. `access/{uid}` follows the longer verified entitlement without deleting either store record. | NOT RUN (live device/store check pending; automated backend parity covered in `A-02` and `A-03`) |

### Current implementation checks to watch

- The server rollout is a project-wide Boolean. Scope it to a safe test
  population before enabling the Sandbox checkout in the production Firebase
  project.
- `VozualStoreKit.swift` now runs a `Transaction.updates` observer (emitting
  `VozualApplePurchasesUpdated` while idle outside an active checkout) and
  exposes silent `syncCurrentEntitlements` (`Transaction.unfinished` and
  `Transaction.currentEntitlements` without `AppStore.sync()`). `App.tsx` and
  `AppleBillingService.ts` sync on launch, foreground activation, and native
  update events with a 45 s request timeout; `S-07` and `S-13` must still verify
  this recovery live on a physical iPhone in Sandbox.
- Explicit restore in `VozualStoreKit.swift` calls `AppStore.sync()` and
  collects both `Transaction.unfinished` and `Transaction.currentEntitlements`.
  Confirm the system restore prompt, network failure, and empty-entitlement
  cases on device.

## TestFlight distribution

After Sandbox purchase and notification tests pass, upload a signed beta build
to App Store Connect. TestFlight IAPs use Apple's Sandbox; they do not charge
testers. These six cases validate the distributed binary and App Store product
configuration, not real payment settlement.

| ID | Priority | Test | Steps | Pass criteria | Status |
| --- | --- | --- | --- | --- | --- |
| T-00 | P0 | Physical voice-to-avatar acceptance for each binary | Install the committed candidate on a physical iPhone before upload. Open VOZUAL and confirm the microphone is idle; tap HABLAR; speak an alias for an approved installed sign. | The recognized text and expected LSC sequence appear, the avatar renders and performs the sign, and no microphone prompt appears before HABLAR is tapped. Record build, iPhone/iOS version, phrase, result, and visual evidence. | NOT RUN |
| T-01 | P0 | Install exact TestFlight build | Install the uploaded build on a physical iPhone from TestFlight; verify version/build and bundle ID. | Native StoreKit bridge loads, app signs in, and no development-only configuration or simulator entitlement is present. | NOT RUN |
| T-02 | P0 | TestFlight product display | Open Plus and load products on the intended Sandbox storefront. | Both plans and localized prices load from App Store Connect; disclosures and period labels are correct. | NOT RUN |
| T-03 | P0 | TestFlight monthly purchase | Buy monthly using TestFlight. | Test purchase is verified by the backend and Plus is granted to the signed-in VOZUAL UID; no charge is made. | NOT RUN |
| T-04 | P0 | TestFlight annual purchase | Repeat with annual. | Annual transaction is verified with correct product, period, and expiry; no charge is made. | NOT RUN |
| T-05 | P0 | TestFlight restore and account binding | Restore after relaunch/reinstall with the same VOZUAL UID, then attempt with a second VOZUAL UID. | Original UID restores; the second UID is rejected and remains Free. | NOT RUN |
| T-06 | P1 | TestFlight cancellation and notification lifecycle | Cancel renewal in Apple subscription management; observe one accelerated renewal if timing permits, then expiry and server notifications. | Plus persists through the Apple-reported paid expiry and is removed afterward; server notification history and VOZUAL state agree. | NOT RUN |

## iOS/APNs notification acceptance

The iOS production notification matrix requires the production bundle
`com.androsja.vozual`, a signed owner-controlled iPhone build, and evidence of
the APNs environment. Simulator builds and QA Firebase/APNs sandbox runs do
not establish TestFlight delivery; TestFlight uses the APNs production
environment. Do not send a production message until the owner explicitly
authorizes a single-device test.

| ID | Priority | Test | Steps | Pass criteria | Status |
| --- | --- | --- | --- | --- | --- |
| IP-01 | P0 | Clean install and default consent | Install the exact signed candidate on an owner iPhone and launch without opening notification settings. | No notification permission prompt; consent is off; no server subscription exists; inbox remains usable. | PARTIAL — TestFlight 3.0.4 (36) opened without a notification prompt and the inbox showed 6 unread items; clean-install and server-subscription state not established |
| IP-02 | P0 | Upgrade behavior | Upgrade an existing signed install with push off, then with push already enabled. | No new consent is inferred; existing consent remains visible and permission state is represented accurately. | NOT RUN — owner iPhone/TestFlight required |
| IP-03 | P0 | Explicit opt-in and grant | In VOZUAL Settings, enable `new_signs`, grant the iOS prompt, save and reopen preferences. | Permission is requested only after the in-app action; frequency, time, IANA zone, weekday, quiet hours and languages persist; exactly one installation subscription is active. | PARTIAL — Save returned “Preferencias guardadas.” after app relaunch; a read-only Firestore check found one recently active installation matching this iPhone's weekly Wednesday 18:00 preference, among four consented records; direct APNs delivery is confirmed below, but exact total subscription ownership is not |
| IP-04 | P0 | Permission denial | Enable notifications in Settings and deny the system prompt. | App remains usable, consent and subscription are off, status explains denial, and inbox is available. | NOT RUN — owner iPhone/TestFlight required |
| IP-05 | P0 | Permission revocation | Revoke VOZUAL notifications in iOS Settings, return to the app, and foreground it. | The app detects denial, removes its server subscription, disables/clears the FCM token, shows the unavailable state, and keeps the inbox available. | NOT RUN — owner iPhone/TestFlight required |
| IP-06 | P0 | Saved preferences | Change schedule, zone, quiet hours and language selection, save, terminate and relaunch. | Reloaded values match; the weekly default before changes is Wednesday at 18:00 local time. | NOT RUN — owner iPhone/TestFlight required |
| IP-07 | P0 | Foreground receipt | With explicit owner approval, send one direct diagnostic push to the opted-in owner installation while VOZUAL is foregrounded. | Inbox refreshes without a duplicate system alert; no sign release is created or changed. | PARTIAL — FCM accepted while VOZUAL was open; no banner or visible inbox-count change appeared. The diagnostic ID had no backing event, so the in-app refresh callback is not proven |
| IP-08 | P0 | Background tap | With explicit owner approval, send one direct diagnostic push to the opted-in owner installation, background VOZUAL, then tap it. | VOZUAL opens the inbox and routes a valid event to the corresponding sign. | PARTIAL — single and grouped alerts appeared on the iPhone while VOZUAL was not foregrounded; tap routing was not tested, and these diagnostics had no backing event |
| IP-09 | P0 | Cold-start tap | Force quit VOZUAL, then tap a direct diagnostic push sent only to the owner installation. | The cold start opens the inbox and routes a valid event to the corresponding sign; unknown payloads use the safe inbox fallback. | NOT RUN — needs an event-backed diagnostic to verify routing without inventing a production event |
| IP-10 | P0 | Opt-out cleanup | Disable notifications from VOZUAL Settings while subscribed. | Server subscription is removed, FCM auto-init is disabled, local registered token is cleared, and inbox remains available. | NOT RUN — owner iPhone/TestFlight required |
| IP-11 | P1 | Actual token rotation | Observe a naturally rotated FCM token on the opted-in owner installation and verify server continuity without logging the token. | The existing installation is updated once, the stale token is replaced, and no second installation is created. | NOT RUN — owner iPhone/TestFlight required |
| IP-12 | P0 | APNs environment and App Check | Record the signed build's APNs entitlement/profile and Firebase App Check provider for the production app. | Development/sandbox QA is labeled separately; TestFlight uses APNs production and the production App Check provider is accepted by both notification callables. | PARTIAL — 3.0.4 (36) archive has APNs production entitlement; preference save succeeded after a full app relaunch and direct FCM alerts visibly arrived through APNs; notification removal callable remains unverified |

### TestFlight device run — 2026-12-27

- Installed candidate: TestFlight 3.0.4 (36), on the owner iPhone 15 Pro Max
  running iOS 27.2.1. VOZUAL opened with the microphone permission already
  granted; the notification inbox showed 7 unread items at the latest check.
- Push opt-in: the iOS notification prompt appeared only after tapping
  **ACTIVAR NOTIFICACIONES**. The owner selected Allow. Preferences show weekly,
  Wednesday at 18:00, `America/Bogota`, with quiet hours off. Saving failed on
  two attempts and the UI displayed “No se pudieron guardar las preferencias”.
  The button then showed **DESACTIVAR NOTIFICACIONES** despite the save error,
  so local consent and remote registration may disagree. A concurrent device
  log captured an App Check App Attest exchange failure (HTTP 403, “App
  attestation failed”). At that stage, server subscription and push delivery
  were unconfirmed; no diagnostic push was sent.
- After the Firebase App Check configuration review, VOZUAL was terminated and
  relaunched. Saving the existing weekly preferences then returned
  “Preferencias guardadas.” A read-only Firestore query found four consented
  installation records and exactly one recently active record matching this
  iPhone's weekly Wednesday 18:00 `America/Bogota` settings. Only that matching
  registration was used for direct delivery; no token was recorded.
- Two owner-authorized FCM HTTP v1 diagnostics targeted that single recent
  registration while VOZUAL was not foregrounded (iOS Settings was open). The
  individual alert and the grouped-summary alert were both accepted by FCM and
  each appeared as an iOS banner. The grouped message was labeled as a test and
  stated that it did not change the library. These direct messages did not
  create a `notificationEvents` document or a delivery-attempt record, so they
  prove production APNs display on this iPhone, not sign-event fan-out, tap
  routing, or scheduled digest delivery.
- A third diagnostic was accepted by FCM while VOZUAL was foregrounded. No
  banner or visible inbox-count change appeared. Since the direct diagnostic
  had no backing event, this does not establish whether the app's foreground
  inbox-refresh callback ran. The implementation has one notification type,
  `new_signs`; individual and grouped messages are presentation variants.
- The weekly preference was not modified. A direct FCM push bypasses the
  scheduler. With Sunday, 2026-12-27 as the test date, the next saved schedule
  window is Wednesday, 2026-12-30 at 18:00 `America/Bogota`. No production
  event was created because that could fan out beyond this iPhone. Scheduled
  delivery therefore remains unverified; background/cold-start tap routing
  also remains unverified.
- Two focused backend tests passed (25 skipped by the name filter): timezone
  and weekly-window calculation, plus delivery of a weekly digest when its
  Wednesday 18:00 window is due. This validates the scheduler logic with a
  controlled clock, not the production Cloud Scheduler or delivery to this
  iPhone on Wednesday.
- Microphone startup UI: before tapping **HABLAR**, the app displayed
  “Autorizando micrófono y reconocimiento de voz…” for more than 8 seconds.
  Source inspection shows the initial iOS permission state is `undetermined`,
  which the screen renders as authorization in progress; the actual permission
  request is inside the user-triggered listening path. Treat this as an
  inaccurate startup status, not proof that the microphone is already active.
- First listening attempt: the owner reports the first **HABLAR** press does
  not capture speech and the second does. This was not reproduced because iOS
  disables microphone input while Device MCP mirrors the iPhone. Recheck on the
  physical phone with mirroring stopped before another upload.

Owner-provided Firebase Console screenshots dated 2026-12-26 confirm that the
VOZUAL iOS app has a Production APNs authentication key configured and is
registered with App Attest in App Check. The Development APNs row remains
empty. No App Check enforcement setting was changed. The TestFlight 3.0.4 (36)
run above confirms that preference registration now succeeds and that direct
production FCM alerts reach this iPhone. It does not verify notification
removal, event-backed routing, or scheduled weekly dispatch.

## Automated backend tests to include in the release gate

The repository includes `functions/test/apple-policy.test.js`,
`functions/test/apple-billing-handlers.test.js`,
`functions/integration/apple-store.test.js`,
`mobile/src/services/__tests__/AppleBillingService.test.ts`, and
`mobile/src/components/__tests__/PlayBillingSheetIos.test.tsx`. Add or confirm
these checks remain green in the release gate:

| ID | Test seam | Required assertions | Status |
| --- | --- | --- | --- |
| A-01 | Apple purchase-store persistence | Idempotent same-UID transaction replay, original-transaction mismatch rejection, and safe account deletion. | PASS (`functions/integration/apple-store.test.js`, Firestore emulator) |
| A-02 | Best entitlement across stores | Apple/Google active-state precedence, longer verified expiry, and no accidental deletion of the other store's record. | PASS (`functions/integration/apple-store.test.js`, Firestore emulator) |
| A-03 | Apple Function authentication and status | Missing/invalid Firebase ID token, missing user profile, checkout disabled, Play-provider conflict, and correct account token. | PASS (`functions/test/apple-billing-handlers.test.js`) |
| A-04 | App Store Server Notifications V2 | Valid/invalid signature, Sandbox/Production verifier selection, renewal, grace, expiry/revocation, unclaimed purchase, duplicate notification, and retry behavior. | PASS (`functions/test/apple-billing-handlers.test.js`) |
| A-05 | React Native Apple service and UI | Signed-out gate, disabled checkout, success, pending, cancellation, mismatch, unavailable product/network, restore, and plan-change feedback. | PASS (`mobile/src/services/__tests__/AppleBillingService.test.ts`, `mobile/src/components/__tests__/PlayBillingSheetIos.test.tsx`) |

## Release exit criteria

Do not consider iOS monetization ready for production until all P0 Sandbox
cases, the TestFlight distribution cases, server notification verification,
and automated Apple backend tests pass. Resolve the global-rollout and pending
transaction recovery checks first. Record P1 failures and decide their release
impact before submitting. Only then consider a controlled Production smoke
purchase, which may charge real money and must be separately authorized.

## Official Apple references

- [APS environment entitlement and sandbox/production selection](https://developer.apple.com/documentation/bundleresources/entitlements/aps-environment)
- [App Attest environment](https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.developer.devicecheck.appattest-environment)
- [Testing at all stages: Xcode, Sandbox, and TestFlight](https://developer.apple.com/documentation/storekit/testing-at-all-stages-of-development-with-xcode-and-the-sandbox)
- [Testing an auto-renewable subscription](https://developer.apple.com/documentation/storekit/testing-an-auto-renewable-subscription)
- [Testing failing subscription renewals and billing grace periods](https://developer.apple.com/documentation/storekit/testing-failing-subscription-renewals-and-in-app-purchases)
- [Testing App Store Server Notifications](https://developer.apple.com/documentation/storekit/testing-app-store-server-notifications)
- [Get App Store Server Notification history](https://developer.apple.com/documentation/appstoreserverapi/get-notification-history)
