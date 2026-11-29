# Access Policy and Daily Quota Test Plan

## Purpose

Validate the account trial, free daily sign allowance, quota block, recovery on
the next local day, and Plus entry point. Keep client preview evidence separate
from server enforcement and Google Play purchase evidence.

## Test profiles

| Profile | Trial | Free allowance | Source of truth | Safe use |
| --- | ---: | ---: | --- | --- |
| Local Android access-test APK | 2 minutes | 60 seconds of active listening per local day, including silence | During the recorded live run: Firebase Remote Config app-version condition plus device-local test clock and usage file | Pixel UI and client transition checks |
| Production policy | 7 days for a newly created account | 60 minutes per local day after trial | Currently configured Remote Config values plus mobile client | Copy/config review only until trusted server enforcement is deployed |
| Google Play license tester | Store sandbox cadence | Store entitlement | Google Play plus deployed billing verification | Purchase, restore, plan changes, pending payment and renewal recovery |

The currently installed Android access-test build is `1.6.9-access-test`,
version code 20. It is a local signed APK, not a Play-delivered build. The
2026-11-29 Remote Config test used template version 8 to supply
`free_trial_minutes = 2` and `free_daily_minutes = 1` only to the test app
version. The scoped condition was removed afterward; the current published
`free_daily_minutes = 60` is therefore shown by the local build as 60 minutes
per day. Global monetization and quota flags remain disabled. The local build
still enables its client-side test policy independently.

## Measurement and expected behavior

- The daily allowance measures each second that the listening session is active,
  including silence and gaps between signs. Tapping **DETENER ESCUCHA** stops
  the meter immediately. Time while listening is stopped or the app is idle
  does not consume it.
- During the account trial, sign playback is not charged against the daily
  allowance. Expiring the trial starts the free allowance; it does not itself
  block the account.
- When the allowance reaches zero, stop listening, stop playback, clear queued
  signs, and prevent new translation. The HABLAR button remains available to
  open the quota explanation.
- Closing the explanation returns to the listener. The Plus action opens the
  in-app VOZUAL Plus surface. Testing the entry point must not confirm a store
  purchase.
- The daily allowance renews at the device's local midnight. Trial expiry is a
  one-time account event and must not restart at midnight.
- Plus is unlimited only when its store entitlement has been verified. A local
  simulator flag is not evidence of a paid entitlement.

## Automated test cases

| ID | Scenario | Expected result | Evidence / status |
| --- | --- | --- | --- |
| AT-01 | Default / unavailable Remote Config | Safe fallback remains non-monetized and does not unexpectedly block listening. | `AppAccessConfigService.test.ts`; run before release. |
| AT-02 | Test trial boundaries | 2:00 starts as active; 1 second before expiry remains active; at expiry the trial is inactive and its daily allowance becomes available. | Passed in `ListenerIosSpeechQueue.test.tsx` with a fake clock. |
| AT-03 | Trial persistence | Re-reading the same account keeps its original start time; reset changes it; a different account gets an independent start. | Passed in `AccessPolicyTestService.test.ts`, including two isolated account clocks. |
| AT-04 | Usage measurement | Active listening seconds are added even during silence; stopped/idle time is excluded. | Passed: listener integration test counts five silent seconds, pauses for six stopped seconds, and verifies ledger deltas. |
| AT-05 | Allowance threshold | At 59 seconds of a 60-second allowance, access remains available; at 60 seconds of active listening it blocks; extra deltas cannot create negative remaining time. | Passed in the listener integration and policy tests. |
| AT-06 | Plus at zero allowance | A verified Plus entitlement bypasses the quota block while the free account is blocked. | `AccessPolicyService.test.ts`; store entitlement proof is a separate device test. |
| AT-07 | Day-boundary renewal | At local midnight, same-screen refresh and resume refresh load a fresh allowance. Confirm an expired trial stays expired. Cover month end, year end and leap day. | Passed in same-screen, resume and expired-trial listener fake-clock tests, plus usage-service calendar boundary tests. |
| AT-08 | Quota modal | Blocked HABLAR opens the branded dialog; dismiss and backdrop close it; Plus CTA navigates to a visible Plus/settings surface. | Passed in `ListenerIosSpeechQueue.test.tsx`, including close, backdrop and CTA transitions. |
| AT-09 | Locale and copy | Spanish and English explain the exhausted allowance and Plus benefit without native system-dialog copy or references to a launch. | `I18n.test.ts`; inspect both locales. |
| AT-10 | Account boundary | Unsigned use is not accidentally assigned another account's trial or quota; switching accounts loads that account's own data. | Service and listener tests; physical sign-in switching is a separate manual case. |

## Pixel real-time scenarios

Run these on the connected Pixel 10a using the local access-test APK. Capture a
screenshot or screen recording at each state transition and note the displayed
timer and remaining allowance.

| ID | Steps | Expected result | Status |
| --- | --- | --- | --- |
| RT-01 | Confirm the app reports `1.6.8-access-test` / code 19 and a signed-in test account. Open Settings. | The local-test panel shows the configured trial and daily allowance; account data is retained. Settings explains that silence counts and DETENER ESCUCHA pauses the timer. | Passed on Pixel: code 19 installed; Settings showed the active-listening explanation. |
| RT-02 | Press **REINICIAR PRUEBA · 2 MIN + 60 S**. Close Settings and open it again. | Trial shows approximately 2:00, daily use is 0, and reopening Settings does not restart the clock. | Passed on Pixel: reset showed 1:57; the trial expired to 60 s while listening was stopped. Relaunch persistence during an active trial remains to verify. |
| RT-03 | While trial is active, tap HABLAR and complete a sign animation if speech recognition is available. | Listening and signs remain usable. Trial time counts down; daily allowance remains 60 seconds. | A listening session was confirmed after trial expiry, but no recognized sign animation was captured during the trial. |
| RT-04 | Leave the app open until the two-minute trial expires. | The display changes from trial countdown to 60 seconds available; no quota dialog appears at expiry. | Passed on Pixel: the expired trial showed 60 seconds available and HABLAR remained enabled. |
| RT-05 | With trial expired, leave the app idle, then tap HABLAR and remain silent for 5 seconds. Check usage in Settings. | Idle time does not reduce the allowance; the 5 seconds with listening active do, even without speech. | Passed on Pixel: silent listening with no sign output reduced the balance from 60 s to 50 s; time stopped when listening stopped. |
| RT-06 | With trial expired and no signs required, leave listening active for 59 seconds. | The listener remains available and 1 second remains. | Automated integration test passed; physical test pending. |
| RT-07 | Keep listening active until the 60-second allowance is reached. | VOZUAL stops listening and playback, clears queued signs, and blocks another listening session; remaining allowance is zero. | Passed on Pixel: silent active listening reached 0 s, automatically stopped, and a later HABLAR tap opened the quota modal. Exact 59/60 boundary remains covered by the automated test. |
| RT-08 | Tap HABLAR after exhaustion. Tap **AHORA NO**, tap outside/back, reopen, then tap **VER VOZUAL PLUS**. | Branded quota dialog opens; close actions return to listener; Plus CTA opens the in-app Plus sheet. Do not confirm checkout. | Passed on Pixel for modal display and CTA to the Plus sheet with monthly/annual Play prices; close/backdrop actions passed automated tests. No purchase was confirmed. |
| RT-09 | Force-stop and reopen while exhausted. | Same account remains exhausted for the current local day. | Passed before reset: the locally blocked state remained after force-stop and app replacement. |
| RT-10 | In Settings, reset the local test. | Only the local test account's timer and usage clear; trial displays 2:00 and daily allowance returns to 60 seconds. | Passed on Pixel after exhaustion: reset restored the 2-minute trial (1:57 at capture) and kept listening stopped. |
| RT-11 | Put a test usage record on the previous local date, then resume the app on the current date. | Allowance renews without waiting 24 hours; the expired trial does not restart. | Passed in same-screen and resume fake-clock tests; no phone system clock change was needed. |
| RT-12 | Verify Plus with an existing verified license-test entitlement while free quota is exhausted. | Plus remains usable without the free quota modal; the status names the verified plan. | Separate store-entitlement test. Never infer this from the local access-test mode. |
| RT-13 | With trial expired, note the remaining seconds, tap **DETENER ESCUCHA**, and wait six seconds. | The display changes back to HABLAR and the remaining allowance stays unchanged. | Passed on Pixel: after stopping, 42 s remained unchanged in two screenshots six seconds apart. |
| RT-14 | Publish short values to a Remote Config condition scoped to the local APK, reopen the app, and reset its test clock. | Settings shows the remotely supplied 2-minute trial and 60-second daily allowance; production defaults and global enforcement flags are unchanged. | Passed on Pixel against Firebase template v8: the reset control showed `2 MIN + 60 S`; Settings showed 60 s/day; trial expired to a fresh 60 s without app restart. The test-only condition was removed after validation. |

## Next-day simulation

Do not wait an actual 24 hours. Simulate the local date boundary with a
deterministic clock in tests:

1. Set local time to 23:59:59 and store 60 seconds of usage for that date.
2. Advance past midnight while the listener remains mounted; expect 60 minutes
   (or the one-minute test allowance) available.
3. Repeat with the app backgrounded; advance to the next day, emit app resume,
   and expect the same renewal.
4. Repeat across month end, December 31, and February 28/29.
5. Confirm trial expiry remains expired on the next day.

The same-screen and resume renewal tests already use Jest fake timers. A physical
next-day demonstration should use a dedicated debug clock or test fixture, not a
manual clock change on a billing device.

## Google Play sandbox cases

Use only the configured Play license tester. Do not use real checkout for this
access-policy exercise. Test opening plan choices from the quota dialog, localized
monthly and annual prices, cancellation, restore, pending payment, account
mismatch, grace-period access, payment recovery, grace-period end/account hold,
expiration, and the Play Console retention message. For the retention flow,
check both an eligible and ineligible tester; accept the offer once and verify
that Plus remains active, the discounted renewal is reflected, and RTDN type 21
is processed. Record whether each checkout is Play-delivered and server
verified. Existing results and remaining cases are tracked in
`ANDROID_INTERNAL_BILLING_HANDOFF.md` and `VOZUAL_PLUS_SANDBOX_VALIDATION.md`.

## Production readiness gates

The local Android test proves the client UI only. The current monetization
document says the mobile client reads `free_trial_days`, keeps a local daily usage
preview and does not yet create or expire trusted production trials or enforce
authoritative quota in Cloud Functions. Before enabling production quota, add
and test server-owned trial creation/expiry, server-time day boundaries,
trusted usage updates, account/device transfer, duplicate/replayed usage
requests, offline behavior, and entitlement bypass. Do not treat the test APK,
local usage file, or a successful UI test as proof of server enforcement.

## Run log

| Date | Environment | Checks run | Result |
| --- | --- | --- | --- |
| 2026-11-29 | Pixel 10a, local APK `1.6.8-access-test` (code 19), before active-listening meter change | Install/start; trial reset and countdown; expiry to 60 seconds; idle/listening; custom quota dialog; Plus CTA and localized Play prices. | Passed for trial expiry, custom UI, Plus entry and reset. The old build did not charge silent listening; do not use this run as evidence for the updated policy. |
| 2026-11-29 | Pixel 10a, rebuilt local APK `1.6.8-access-test` (code 19) | Reinstall; reset two-minute test; wait for expiry; silent active listening; stop/pause; exhaust balance; open quota modal; reset test. | Passed: silent listening reduced 60 s to 50 s without signs; stopping held 42 s stable across two checks; another silent session reached 0 s, stopped listening, and opened the quota modal. Reset restored the local trial to 1:57 and left HABLAR stopped. |
| 2026-11-29 | Pixel 10a, local APK `1.6.8-access-test` (code 19), Firebase Remote Config template v8 | Fetch app-version-specific 2-minute/1-minute values; reset; wait for expiry; meter silent listening; pause; exhaust quota; open blocked dialog and Plus CTA. | Passed: Settings and the reset button reflected the live Remote Config values. Trial expiry changed to 60 s/day without restarting the app. Silent listening reduced the balance; after stopping, 24 s remained unchanged across two screenshots six seconds apart. At 0 s, listening stopped; the blocked dialog explained the 60-second limit; **VER VOZUAL PLUS** opened the Plus sheet. No purchase was started. The test condition was then removed from Firebase; production defaults remained 7 days/60 minutes, with global monetization and quota enforcement off. |
| 2026-11-29 | Pixel 10a after Remote Config template v9 restored defaults | Force-stop/reopen, confirm refreshed allowance, stop listening, and reset the local test account. | Passed: the app showed the restored 3,600-second daily allowance. Relaunch started listening automatically; it consumed 38 seconds before **DETENER ESCUCHA** was pressed. The final reset left listening stopped with a fresh 1:58 trial and the 3,600-second daily allowance. |
| 2026-11-29 | Pixel 10a, local APK `1.6.9-access-test` (code 20) | Update-install over code 19; check the avatar runtime and access-time display. | Passed: existing local account data remained; the avatar rendered and the WebView file error was gone. A full 3,600-second balance showed `1 h`; after active listening began, the remaining balance showed minutes. Current Remote Config is 60 minutes/day, so this run did not exercise the live 60-second allowance. |
| 2026-11-29 | Mobile source | Typecheck; lint; seven focused listener, usage-meter, access-config, access-policy, test-clock, billing and i18n suites. | Typecheck passed; lint had no errors (75 existing warnings); seven suites and 56 tests passed. Coverage includes silent-session metering, stop/pause, 59/60-second blocking, next-day renewal, Remote Config contract and Settings explanation. |
