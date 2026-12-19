# iOS App Store billing test record

**Record updated:** December 2, 2026
**Store-test status:** Automated backend/mobile Apple billing suites
(`A-01`–`A-05`), live App Store Sandbox testing on a physical `iPhone 15 Pro Max`
(`iOS 27.2.1`, `Vozual 1.6.11` build `22`), and Release archive build verification
(`1.6.11` build `23` in `Vozual-1.6.11-build23.xcarchive`) are recorded in
[TEST_PLAN.md](TEST_PLAN.md). `S-09`, TestFlight (`T-01`–`T-06`), and
blocked/deferred edge cases remain open.

The detailed execution checklist is in [TEST_PLAN.md](TEST_PLAN.md). It covers
Xcode StoreKit simulation, real Apple Sandbox transactions, TestFlight, account
binding, renewals, billing recovery, and server notifications across 40 manual
cases plus 5 automated coverage items.

## Current implementation state

The working tree contains the StoreKit 2 bridge, the React Native Apple billing
service, `appleBilling`, `appleBillingNotifications`, and `deleteAppleAccountData`
deployed and `ACTIVE` in `vozual-lsc-prod`. All automated checks (`functions` unit
`25/25`, `functions` Firestore emulator `12/12`, `mobile` Jest `118/118` suites,
`typecheck`, and `lint`) passed. The server-side `billingRollout/appleAppStore`
`checkoutEnabled` flag is `true` in `vozual-lsc-prod` for controlled Sandbox
testing and remains a project-wide Boolean that must be scoped or turned off
before unintended public distribution.

## Store tests completed

Verified on `2026-12-02` UTC on `iPhone 15 Pro Max` (`00008130-000865321A20001C`,
`iOS 27.2.1`, `VOZUAL 1.6.11` build `22`, Sandbox account `zalooreview@gmail.com`,
VOZUAL Apple UID `nmXqIwNMPZWk9kVLAQvj5e3fyH73` vs Google UID `w6XyCyOQXXTl6Pfh4huAEgM7HfT2`,
3-minute Sandbox renewal cadence):

- **Passed (including Release fixes in `1.6.11` build `23`):** `S-01` (disabled
  rollout gate), `S-02` (signed-out gate), `S-03` (`CO` storefront ES/EN & offline
  `TRY AGAIN` on `build 22`, Google Play offline string fixed to `appleBilling.productsUnavailable`
  in `1.6.11` (`23`) + verified in `PlayBillingSheetIos.test.tsx` & `main.jsbundle`,
  plus in-app `TÉRMINOS DE USO (EULA)` link and Apple-only account deletion dialog
  verified live on `build 23`), `S-04` (monthly purchase), `S-05` (annual via renewal
  switch), `S-06` (checkout cancel + Sandbox blocked-purchase failure simulation),
  `S-07` (Sandbox interrupted Media Services Terms purchase + recovery), `S-08`
  (force-relaunch `AppStore.sync()` restore + empty restore), `S-10` (`409` UID mismatch
  & re-restore), `S-12` (Firestore `applePurchases`/`access` consistency), `S-14`
  (UI busy lock + single `applePurchases` doc), `S-15` (with findings) & `S-16`
  (plan switches), `S-17` (Sandbox auto-renew cancellation + access through paid expiry),
  `S-18` (multiple `DID_RENEW` V2 cycles), `S-19` (expiry on `build 22` + stale-feedback
  fix verified in `PlayBillingSheetIos.test.tsx` for `build 23`), `S-20` (billing retry
  without grace via `DID_FAIL_TO_RENEW`), `S-22` (payment recovery via
  `DID_RENEW/BILLING_RECOVERY`), and `S-27`.
- **Release archive ready (`15:22:53Z`):** Generated
  `~/Library/Developer/Xcode/Archives/2026-12-02/Vozual-1.6.11-build23.xcarchive`
  (`1.6.11` build `23`, team `285H7QF84F`), passed `118/118` Jest suites (`1,017`
  passed, `1` skipped), `typecheck`, `lint`, `build:published-signs`,
  `audit:avatar-signs`, and `verify:release-assets`, and installed/smoke-verified
  `build 23` on `iPhone 15 Pro Max`.
- **Partial / Open / Blocked:** `S-25` (real Sandbox V2 webhooks `SUBSCRIBED/RESUBSCRIBE`,
  `DID_RENEW`, `DID_RENEW/BILLING_RECOVERY`, `DID_CHANGE_RENEWAL_STATUS/AUTO_RENEW_DISABLED`,
  `DID_FAIL_TO_RENEW`, and `EXPIRED/VOLUNTARY` all verified HTTP `200`; ASC synthetic
  `Test Notification` button & `S-26` resend not triggered); `S-21`/`S-23` blocked until
  Billing Grace Period is enabled on the App Store Connect subscription group; `S-09`
  (reinstall), `S-11`, `S-13`, `S-24` (no self-service refund control in iOS Sandbox
  Settings), `S-28` (cross-store coexistence with Android Play), `X-01`–`X-06`, and
  `T-01`–`T-06` remain open.
- **Cleanup verified (`15:03:50Z`):** Sandbox subscription canceled, `Permitir compras
  y renovaciones` restored ON, interrupted/customer-recovery switches restored OFF,
  VOZUAL returned to Spanish UI in clean `free` state (`Tiempo disponible: 30 min.`),
  and Firestore `access`/`applePurchases` confirmed `free` / `EXPIRED`.

## Required setup before a Sandbox run

The owner still needs to complete the App Store Connect setup documented in
the handoff:

1. Confirm the Paid Apps Agreement, tax information, and payout account in App
   Store Connect.
2. Create the **VOZUAL Plus** auto-renewable subscription group and the monthly
   and annual products with IDs `com.androsja.vozual.plus.monthly` and
   `com.androsja.vozual.plus.annual`.
3. Set prices, storefront availability, localized metadata, and review details.
4. Create a Sandbox tester and configure the App Store Server Notifications V2
   Sandbox URL. Confirm the Apple billing Functions are deployed and can verify
   sandbox transactions before enabling checkout.
5. Set the Apple numeric App ID Function parameter where needed. Keep the
   server-only checkout rollout disabled until the Sandbox path is verified.

Do not put Apple account passwords, private keys, banking details, or tax IDs
in this record or the repository.

## Test matrix to record after setup

- Product loading and localized Apple prices for monthly and annual plans.
- Approved monthly and annual purchases, signed transaction verification, and
  Plus activation for the intended Firebase UID.
- Purchase-sheet cancellation and signed-out behavior; neither may grant Plus.
- Restore after reinstall or on a second device using the same Apple Account
  and VOZUAL UID.
- Account mismatch: a different VOZUAL UID must not receive an entitlement
  silently.
- Subscription changes, cancellation, access through paid expiry, and removal
  after expiry.
- Renewal failure, grace period, payment recovery, refund/revocation, and
  App Store Server Notifications V2 delivery and idempotency.
- Repeat the distributed build path in TestFlight. TestFlight uses Sandbox and
  does not prove real payment settlement.

## Source record

- [iOS App Store billing handoff](../../docs/IOS_APP_STORE_BILLING_HANDOFF.md)

When a test is performed, add its date, iPhone/iOS version, app build, Sandbox
or TestFlight environment, account pairing, observed server result, and cleanup
here. Keep local Xcode StoreKit simulation separate from real Sandbox and
TestFlight evidence.
