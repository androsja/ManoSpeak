# VOZUAL iOS App Store subscription handoff

This document records the implementation contract and the owner-operated
App Store Connect steps for testing and later selling VOZUAL Plus on iPhone.
Do not place banking details, tax identifiers, App Store private keys, or
Sandbox account passwords in this repository.

## App Review result: December 2, 2026

The owner-provided App Store Connect screenshot shows version **1.6.11 (build
23)** rejected after review on December 2. Apple listed three findings:

- **2.1(b) App Completeness:** VOZUAL Plus in-app purchase products were
  referenced by the app but had not been submitted for review. Apple's message
  asks for the subscription products, their App Review screenshots, and a new
  binary to be submitted together.
- **4.2.3(ii) Minimum Functionality:** the review found that users had to
  download or unpack extra resources to continue, without a clearly disclosed
  download size and a choice prompt first. The exact screen/resource was not
  identified in the rejection text. The current library flow downloads a
  language's signs from its download action and displays the package size; it
  needs review against Apple's finding to ensure the size and explicit choice
  appear before any required download.
- **Guideline 4 Design:** Apple found controls that were difficult to use due
  to size or placement and specifically notes iPad compatibility. The message
  does not identify individual controls; review the iPad Air 11-inch layout and
  tap targets before resubmission.

The screenshot also shows version **1.6.0** as “Ready for Distribution”; it
does not establish whether that version was released to the storefront. No
later iOS approval or TestFlight distribution is recorded here.

## Resubmission preparation: December 15, 2026

The current working tree addresses the reported app issues as follows:

- First-time iOS library downloads now show an explicit confirmation with the
  language, sign count, and approximate compressed download size before any
  download starts. The user can continue without downloading and add the
  library later.
- The first-run library can scroll when content does not fit, uses a centered
  readable width on iPad, and has larger download, navigation, and category
  controls. Listening, confirmation, and settings controls now use at least a
  44-point touch height where they were smaller; billing and settings sheets
  have a centered maximum width on iPad. The app now targets iPhone and iPad,
  with iPad portrait and landscape orientations enabled.
- The initial library screen was visually inspected in the iPad Air 11-inch
  (M3) simulator on iOS 26.5. The language card showed 35 signs and an
  approximately 0.8 MB download, and “Continue without downloading” remained
  available. This is simulator evidence; a physical iPad review remains open.
- To satisfy the App Store Connect 13-inch iPad screenshot requirement without
  a physical iPad, captured the app's initial library screen in the iPad Pro
  13-inch (M4) simulator on iOS 26.5. The PNG is
  `mobile/build/app-store-screenshots/1.6.12-25/ipad-pro-13-inch.png` at
  2064×2752 pixels. It shows the 0.8 MB package size and the option to
  continue without downloading. Upload it under version 1.6.12's iPad
  App Previews and Screenshots; this metadata screenshot remains to be added.
- The first universal archive, **1.6.12 (build 24)**, failed Xcode's upload
  validation because its asset catalog omitted iPad app icons. Do not upload
  that archive or its exported IPA.
- Added the iPad icon variants to `mobile/ios/Vozual/Images.xcassets/AppIcon.appiconset`
  using the existing 1024-pixel master. Xcode compiled the required 152×152
  and 167×167 iPad renditions into the app asset catalog.
- Corrected candidate **1.6.12 (build 25)** is archived at
  `~/Library/Developer/Xcode/Archives/2026-12-15/Vozual-1.6.12-build25-universal.xcarchive`.
  The archive succeeded, passed code-signature validation, and was uploaded
  from Organizer. At 9:08 PM on December 15, App Store Connect showed build
  25 as **Processing**. It is not ready to attach to the version until
  processing completes. The prior submitted build remains 1.6.11 (23).

The owner uploaded App Review screenshots for both VOZUAL Plus products and
added the monthly and annual subscriptions to one draft submission. Wait for
build 25 to finish processing, then add version 1.6.12 to that same draft
before submitting all three items together. Apple did not
identify the exact earlier resource screen or controls that triggered its
findings. The simulator review reduces those risks but does not guarantee
approval; check the same flow on a physical iPad Air 11-inch before
resubmitting.

## App Review result: December 16, 2026

Apple rejected resubmission **1.6.12 (build 25)** under Guideline 2.3.2
(Accurate Metadata). Review on iPad Air 11-inch (M3) found that promotional
images associated with different promoted in-app purchases and/or win-back
offers are duplicate or identical. The notice does not name the affected
products. This is App Store Connect product metadata, not an app-binary issue.

The owner-provided App Store Connect screenshots confirm that the monthly and
annual products have the same VOZUAL Plus image in the **Image (optional)**
section. This matches the local generic asset at
`mobile/assets/images/vozual/plus/vozual-plus-branding-v1-1024.png` and
confirms the duplicate reported by Apple. The separate screenshots in the
Review Information section show different app screens and do not need to be
replaced to address this finding. Apple requires a unique promotional image
for each promoted in-app purchase.

Owner action in App Store Connect: inspect both subscription products and any
win-back offers, identify every duplicated image, and either replace it with a
unique image that represents that offer or remove the promotion/image for an
offer that will not be promoted. Apple documents editing the image under
**Apps → VOZUAL → Monetization → In-App Purchases → product → Image** and the
promotion controls under **App Store Image → Promote on the App Store**. Check
the affected assets and resubmit the metadata with the app version as needed.
No source-code change can resolve a duplicate image stored only in App Store
Connect.

Apple references: [Promoting In-App Purchases](https://developer.apple.com/app-store/promoting-in-app-purchases/)
and [View and edit In-App Purchase information](https://developer.apple.com/help/app-store-connect/manage-in-app-purchases/view-and-edit-in-app-purchase-information/).

## Product identifiers used by the iOS client

Create both products with these exact, case-sensitive identifiers:

| VOZUAL plan | Product ID | Duration |
| --- | --- | --- |
| Monthly | `com.androsja.vozual.plus.monthly` | One month |
| Annual | `com.androsja.vozual.plus.annual` | One year |

Create them as auto-renewable subscriptions in one group named **VOZUAL Plus**.
They provide the same service, so assign the same subscription level. Choose
the actual customer prices and available storefronts in App Store Connect;
the iOS app reads localized price strings from StoreKit and does not contain
or remotely set prices. Product IDs cannot be changed after creation.

## What the repository implements

- iOS StoreKit 2 product loading, purchase, transaction restore and account
  token attachment are bridged by `mobile/ios/Vozual/VozualStoreKit.swift`.
- `mobile/src/services/AppleBillingService.ts` sends Apple-signed transaction
  JWS values to the authenticated `appleBilling` Function.
- The Function verifies signed transaction and notification data with Apple's
  official App Store Server Node library and Apple Root CA certificates. It
  checks bundle ID, allowed product ID, expiry, revocation and the deterministic
  `appAccountToken` bound to the Firebase UID before writing `access/{uid}`.
- App Store Server Notifications V2 are accepted at `appleBillingNotifications`
  and update the server-owned entitlement for renewals, grace, expiry and
  revocation. Google Play and Apple receipts remain separate, and the longer
  verified entitlement wins if one VOZUAL account has purchases on both stores.
- Apple checkout is disabled until the server-only rollout document
  `billingRollout/appleAppStore` has `checkoutEnabled: true`. No rollout or
  Firebase value was changed as part of this implementation.

## App Store Connect setup, to do with the owner

1. In **Business → Agreements**, the Account Holder accepts the Paid Apps
   Agreement. The seller entity/account must be the legal person or company
   that will receive proceeds.
2. In **Business → Agreements → Tax Forms**, answer Apple's questions and
   submit the forms shown for that seller's country and legal/tax status. Apple
   determines the applicable forms; use the seller's actual records and a tax
   professional for jurisdiction-specific advice.
3. In **Bank Accounts**, add the receiving account belonging to the enrolled
   individual or legal entity. Apple verifies submitted information. Never send
   account numbers or tax IDs in chat or add them to the repository.
4. Under **Apps → VOZUAL → Monetization → Subscriptions**, create the group
   **VOZUAL Plus** and the two product IDs above. Set monthly/annual durations,
   choose the customer prices and storefront availability, and add localized
   names, descriptions, and required review information.
5. Create a Sandbox tester, then set the App Store Server Notifications V2
   Sandbox and Production URLs to the deployed
   `appleBillingNotifications` endpoint. Use Sandbox first. Do not enable
   server checkout until the Functions are deployed and the notification URL
   and products have been checked.
6. Add the app's Apple numeric App ID as the Functions parameter
   `APPLE_APP_ID` before enabling production notification verification. The
   Sandbox verifier does not require it.
7. The owner chooses the actual prices in App Store Connect. The UI always
   displays StoreKit's localized customer price; no guessed COP/USD amount is
   hardcoded here.

Apple says the Paid Apps Agreement must be active before offering IAPs;
tax forms and bank details are required to receive proceeds. The information
is entered in App Store Connect, not this codebase.

## Test sequence after prerequisites

1. Run the iOS app on the physical iPhone with a development-signed build and
   no Xcode StoreKit configuration selected. Sign in to the intended VOZUAL
   account and use the iPhone's Sandbox Apple Account for purchases.
2. Check that both plans load localized Apple prices. Buy monthly, verify Plus
   in VOZUAL and the server-owned access record, then restore after reinstall
   or on another device with the same Apple Account and VOZUAL UID.
3. Test annual purchase and both plan changes through Apple's subscription
   group. Confirm dates and effective changes in Apple's subscription manager.
4. Cancel renewal, retain Plus through the paid period, then confirm expiry
   removes Plus. Test renewal failure/grace, restore, refund/revocation and a
   different VOZUAL UID. A different UID must never receive the purchase
   entitlement automatically.
5. Repeat the distribution path using a TestFlight build. TestFlight purchases
   use Sandbox; they do not prove real customer charges or proceeds.

## Keep these test environments distinct

- **Xcode StoreKit configuration:** local product/price fixtures and local
  transaction simulation; no App Store server, backend JWS verification,
  App Store Connect product availability, or real storefront price validation.
- **Apple Sandbox on device:** StoreKit uses App Store Connect products and
  Apple's sandbox transaction/notification infrastructure; no tester charge.
- **TestFlight:** distributed beta build with Sandbox purchases; still no real
  payment settlement.
- **Production App Store:** real customer transactions and proceeds. Verify
  settlement separately; a Sandbox success is not payout evidence.
