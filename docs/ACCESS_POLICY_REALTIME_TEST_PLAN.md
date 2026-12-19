# Access Policy and Daily Quota Test Plan

## Purpose

Validate the account trial, free daily sign allowance, quota block, recovery on
the next local day, and Plus entry point. Keep client preview evidence separate
from server enforcement and Google Play purchase evidence.

## Test profiles

The owner requires the normal free plan to enforce 60 minutes of daily active
listening. Both quota rollout flags now default to enabled in source. The
disabled values described in the historical test runs below were the cleanup
state of those runs. Removing a test condition must restore the enabled normal
policy. The existing initial trial and verified Plus access remain exemptions.
Remote Config version 19, published and read back on December 1, 2026, restores
both flags to true while retaining 7 trial days and 60 daily minutes. Mobile
fallback defaults now match that enabled policy. The full mobile validation
passed: 987 tests, one skipped, TypeScript, and ESLint with no errors.

| Profile | Trial | Free allowance | Source of truth | Safe use |
| --- | ---: | ---: | --- | --- |
| Local Android access-test APK | 2 minutes | 60 seconds of active listening per local day, including silence | During the recorded live run: Firebase Remote Config app-version condition plus device-local test clock and usage file | Pixel UI and client transition checks |
| Play internal candidate 1.6.11 (code 22) | Test used 1 day | Test used 1 minute per server day | Remote Config v17 during the run plus deployed `accountAccess`; test condition removed in v18 | Store-binary reset, countdown, silent listening, exhaustion, and phone-clock-change checks; reported seconds remain client supplied |
| Normal policy | 7 days for a newly created account | 60 minutes per day after trial | Remote Config plus mobile client; server calculates signed-in account periods | Both flags enabled; test limits require an isolated condition |
| Google Play license tester | Store sandbox cadence | Store entitlement | Google Play plus deployed billing verification | Purchase, restore, plan changes, pending payment and renewal recovery |

The previous Android access-test build was `1.6.9-access-test`, version code
20. It is a local signed APK, not a Play-delivered build. The 2026-11-29
Remote Config test used template version 8 to supply
`free_trial_minutes = 2` and `free_daily_minutes = 1` only to the test app
version. The scoped condition was removed afterward; the published
`free_daily_minutes = 60` was therefore shown by the local build as 60 minutes
per day. Global monetization and quota flags were disabled at that cleanup;
version 19 supersedes that state. The local build still enables its client-side
test policy independently.

The connected Pixel 10a runs Play-delivered version 1.6.11 (code 22). During
testing, Remote Config condition `VOZUAL internal quota verification 1.6.11`
was scoped to the Firebase Android app ID and version 1.6.11. It enabled both
quota flags and set the trial to 1 day and daily balance to 1 minute. The
condition was removed in Remote Config version 18 after the store-binary run.
Version 18 retained 7 days, 60 minutes, and both flags disabled. Version 19
retains the durations and enables both flags for the normal policy. The app's
Remote Config client uses a one-hour minimum fetch interval in release builds,
so a device that already fetched the temporary condition can retain its cached
values until a later fetch.

## December 2 internal-track recovery and test-policy cleanup

The resumed Android tester session confirmed Play-delivered 1.6.12 (23) on the
Mi 9T at `2026-12-02T15:39:49Z`, after accepting the internal-track invitation
and refreshing Play Store's cache. Avatar launch, opening and returning from
the illustrated Settings guide, localized monthly/annual price display, and
empty Restore passed on that binary. Listening remained inactive; the installed
library was empty, so this run did not repeat listening, trial, or playback
cases. See the Android handoff for the earlier quota and store purchase results.

The live configuration had advanced to version 20 with an isolated Android
1.6.12/build 23 condition: zero trial days and one daily minute. Following the
original test-cleanup commitment, that condition and its overrides were removed
through a validated, ETag-conditional publication. Remote Config version **21**
was read back at `2026-12-02T15:42:20Z`: no conditions, both enforcement flags
true, seven trial days, and 60 daily minutes. The device still showed cached
60-second copy; normal-policy display needs an eligible fetch and relaunch
because release clients use a one-hour minimum fetch interval. This cleanup
did not reset account usage, change account creation, or start a purchase.

Evidence: ignored `tmp/android-play-resume-2026-12-02/`, including the before
and after Remote Config templates and cleanup verification.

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
- Signed-in account balances renew at midnight in the time zone pinned by the
  server; changing the phone date or time zone does not advance that period.
  Anonymous balances still follow device local midnight. Trial expiry is a
  one-time account event and must not restart at midnight.
- Plus is unlimited only when its store entitlement has been verified. A local
  simulator flag is not evidence of a paid entitlement.

## December 2 policy explanation and targeted revalidation

The December 1 operational change published Remote Config version 19 with both
policy flags enabled; mobile fallback defaults were also enabled. It changed
normal free access enforcement, not store transactions or subscription products.
The December 2 interface change adds the shared `AccessPolicyGuide` to account
activation, Settings > VOZUAL Plus, and the store plan sheet. It illustrates
signed-out daily use, the new-account trial, the post-trial allowance, and Plus.
It explains the VOZUAL account creation anchor, equal Google/Apple treatment,
reinstallation, active listening including silence, midnight renewal, and the
absence of automatic charges. All durations follow the active configuration.
Disabled policy flags and the local access-test profile have distinct copy.

Automated revalidation covers the exact seven-day boundary for both Google and
Apple accounts, immediate daily allowance without sign-in, opening/closing the
guide without checkout, configured durations, disabled flags, and test copy.
The focused six-suite run passed 58 tests. The full mobile run passed 998 tests
with one skipped across 115 suites. TypeScript and ESLint passed with no errors
(75 existing lint warnings). These are automated results, not physical-device
or store-delivery evidence.
The four account-access backend unit tests also passed. A fresh read-only
Remote Config fetch on December 2 confirmed both flags true, 7 trial days,
60 daily minutes, and no testing conditions. This UI task did not publish
another configuration, deploy Functions, or start purchases.

On December 2, the current normal-policy source was compiled as a signed
ARM64 APK and installed on a Xiaomi Mi 9T running Android 10 after explicit
owner approval to replace its differently signed Play installation. Launch,
avatar display, 32-sign installation, and the signed-out `1 h` balance were
observed. The microphone permission prompt was left for the owner. The guide
navigation, full quota exhaustion, trial transitions, and Plus behavior on this
new device remain unverified. See the Android handoff for artifact details.

Run the following targeted checks on Android and iOS using the candidate build.
Record the exact version/build, configuration, account alias, and screenshots.
Keep short-duration tests isolated from normal users. This interface change
does not require discarding previous verified purchase results, but it also
does not complete any pending Apple Sandbox or TestFlight cases.

| ID | Check | Expected outcome | Device status |
| --- | --- | --- | --- |
| UI-01 | Without sign-in, open the time guide from Plus and the account screen. | Daily allowance is clear from first use; only a new VOZUAL account receives the initial trial. No account or purchase is created by reading the guide. | NOT RUN on the new build |
| UI-02 | Sign in with a new Google account, then independently with a new Apple account. | The VOZUAL creation date starts the same configured trial for either provider; existing accounts retain their original date. | NOT RUN on the new build |
| UI-03 | Use an account whose trial has ended and listen, pause, and exhaust its isolated test allowance. | Silence counts, stopping pauses usage, zero stops translation, and the explanation offers next-day free use or Plus. | NOT RUN on the new build |
| UI-04 | Keep the account open through its canonical midnight. | A fresh daily allowance appears without restarting its expired trial or accumulating unused time. | NOT RUN on the new build |
| UI-05 | Relaunch/reinstall and sign in with the same account. | Trial anchor and synced daily usage remain; a reinstall grants no new trial. | NOT RUN on the new build |
| UI-06 | Use an existing server-verified Plus entitlement while the free allowance is exhausted. | No free quota block occurs; no new purchase is needed for this check. | NOT RUN on the new build |
| UI-07 | Open and close each guide in Spanish and English, with larger system text and on a small phone. | All copy remains readable, the guide scrolls, back navigation works, and no store operation starts. | NOT RUN on the new build |

Complete the remaining purchase matrix separately: real App Store Sandbox on
the iPhone, then the distribution checks in `pruebas/ios/TEST_PLAN.md`. Short
Remote Config durations accelerate app policy checks; they cannot change an
Apple subscription's signed expiry. Do not change normal global durations for
those tests.

## Automated test cases

| ID | Scenario | Expected result | Evidence / status |
| --- | --- | --- | --- |
| AT-01 | Default / unavailable Remote Config | Normal fallback enables both flags and enforces 60 daily minutes after the initial trial; verified Plus remains exempt. | Passed in `AppAccessConfigService.test.ts` and `AccessPolicyService.test.ts`, including the 3,599/3,600-second boundary. |
| AT-02 | Test trial boundaries | 2:00 starts as active; 1 second before expiry remains active; at expiry the trial is inactive and its daily allowance becomes available. | Passed in `ListenerIosSpeechQueue.test.tsx` with a fake clock. |
| AT-03 | Trial persistence | Re-reading the same account keeps its original start time; reset changes it; a different account gets an independent start. | Passed in `AccessPolicyTestService.test.ts`, including two isolated account clocks. |
| AT-04 | Usage measurement | Active listening seconds are added even during silence; stopped/idle time is excluded. | Passed: listener integration test counts five silent seconds, pauses for six stopped seconds, and verifies ledger deltas. |
| AT-05 | Allowance threshold | At 59 seconds of a 60-second allowance, access remains available; at 60 seconds of active listening it blocks; extra deltas cannot create negative remaining time. | Passed in the listener integration and policy tests. |
| AT-06 | Plus at zero allowance | A verified Plus entitlement bypasses the quota block while the free account is blocked. | `AccessPolicyService.test.ts`; store entitlement proof is a separate device test. |
| AT-07 | Day-boundary renewal | At the account's server-local midnight, same-screen refresh and resume refresh load a fresh allowance. Confirm an expired trial stays expired. Cover month end, year end and leap day. | Passed in same-screen, resume, expired-trial and calendar-boundary tests; also passed on the Play binary at a real server midnight in the test account's temporary time zone. Month/year/leap boundaries remain automated-only. |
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
| RT-06 | With trial expired and no signs required, leave listening active for 59 seconds. | The listener remains available and 1 second remains. | The exact 59-second snapshot is covered by the automated integration test. The Play binary was also run from a fresh 60-second balance through exhaustion; a physical snapshot at exactly 59 seconds was not captured. |
| RT-07 | Keep listening active until the 60-second allowance is reached. | VOZUAL stops listening and playback, clears queued signs, and blocks another listening session; remaining allowance is zero. | Passed on Pixel: silent active listening reached 0 s, automatically stopped, and a later HABLAR tap opened the quota modal. Exact 59/60 boundary remains covered by the automated test. |
| RT-08 | Tap HABLAR after exhaustion. Tap **AHORA NO**, tap outside/back, reopen, then tap **VER VOZUAL PLUS**. | Branded quota dialog opens; close actions return to listener; Plus CTA opens the in-app Plus sheet. Do not confirm checkout. | Passed on Pixel for modal display and CTA to the Plus sheet with monthly/annual Play prices; close/backdrop actions passed automated tests. No purchase was confirmed. |
| RT-09 | Force-stop and reopen while exhausted. | Same account remains exhausted for the current server day. | Passed before reset: the locally blocked state remained after force-stop and app replacement. Store-binary clock-forward evidence is recorded in the run log. |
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

The same-screen and resume renewal tests already use Jest fake timers. For a
signed-in store build, moving the phone date forward must leave the server-day
balance unchanged; a real renewal occurs only when server time reaches midnight
in the pinned account time zone. Use a test clock in server-side tests to cover
the boundary without waiting; do not treat a changed device date as a simulated
server day.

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

The local Android test proves the client UI only. The Play-delivered live run
also confirmed signed-in account period rollover at actual server midnight and
the persisted total, but `accountAccess` still trusts the client's reported
listening seconds and does not independently enforce the quota ceiling. The
mobile client reads `free_trial_days` and applies trial expiry locally from a
server-stored Auth creation time. Before enabling production quota, add and
test server-owned trial expiry, trusted usage updates, account/device transfer,
duplicate/replayed usage requests, offline behavior, and entitlement bypass.
Do not treat this live period test as proof of tamper-resistant quota
enforcement.

## Run log

| Date | Environment | Checks run | Result |
| --- | --- | --- | --- |
| 2026-11-29 | Pixel 10a, local APK `1.6.8-access-test` (code 19), before active-listening meter change | Install/start; trial reset and countdown; expiry to 60 seconds; idle/listening; custom quota dialog; Plus CTA and localized Play prices. | Passed for trial expiry, custom UI, Plus entry and reset. The old build did not charge silent listening; do not use this run as evidence for the updated policy. |
| 2026-11-29 | Pixel 10a, rebuilt local APK `1.6.8-access-test` (code 19) | Reinstall; reset two-minute test; wait for expiry; silent active listening; stop/pause; exhaust balance; open quota modal; reset test. | Passed: silent listening reduced 60 s to 50 s without signs; stopping held 42 s stable across two checks; another silent session reached 0 s, stopped listening, and opened the quota modal. Reset restored the local trial to 1:57 and left HABLAR stopped. |
| 2026-11-29 | Pixel 10a, local APK `1.6.8-access-test` (code 19), Firebase Remote Config template v8 | Fetch app-version-specific 2-minute/1-minute values; reset; wait for expiry; meter silent listening; pause; exhaust quota; open blocked dialog and Plus CTA. | Passed: Settings and the reset button reflected the live Remote Config values. Trial expiry changed to 60 s/day without restarting the app. Silent listening reduced the balance; after stopping, 24 s remained unchanged across two screenshots six seconds apart. At 0 s, listening stopped; the blocked dialog explained the 60-second limit; **VER VOZUAL PLUS** opened the Plus sheet. No purchase was started. The test condition was then removed from Firebase; production defaults remained 7 days/60 minutes, with global monetization and quota enforcement off. |
| 2026-11-29 | Pixel 10a after Remote Config template v9 restored defaults | Force-stop/reopen, confirm refreshed allowance, stop listening, and reset the local test account. | Passed: the app showed the restored 3,600-second daily allowance. Relaunch started listening automatically; it consumed 38 seconds before **DETENER ESCUCHA** was pressed. The final reset left listening stopped with a fresh 1:58 trial and the 3,600-second daily allowance. |
| 2026-11-29 | Pixel 10a, local APK `1.6.9-access-test` (code 20) | Update-install over code 19; check the avatar runtime and access-time display. | Passed: existing local account data remained; the avatar rendered and the WebView file error was gone. A full 3,600-second balance showed `1 h`; after active listening began, the remaining balance showed minutes. Current Remote Config is 60 minutes/day, so this run did not exercise the live 60-second allowance. |
| 2026-11-29 | Mobile source | Typecheck; lint; seven focused listener, usage-meter, access-config, access-policy, test-clock, billing and i18n suites. | Typecheck passed; lint had no errors (75 existing warnings); seven suites and 56 tests passed. Coverage includes silent-session metering, stop/pause, 59/60-second blocking, next-day renewal, Remote Config contract and Settings explanation. |
| 2026-11-30 | Pixel 10a, Play-delivered VOZUAL 1.6.11 (code 22), Remote Config v16, `accountAccess` revision `accountaccess-00002-gik` | Confirm version; receive the 1-day/60-second policy; tap blocked HABLAR and Plus CTA; move phone date from Nov 30 to Dec 1; force-stop/reopen; restore automatic date/time. | Passed: HABLAR opened the branded exhaustion dialog; VER VOZUAL PLUS opened Play plans without checkout. Moving the phone date forward did not unlock the exhausted server-day balance. Automatic date and time were restored. The starting balance was already exhausted, so fresh countdown and server midnight were checked in the later run below. |
| 2026-11-30 | Pixel 10a, Play-delivered VOZUAL 1.6.11 (code 22), Remote Config v17, `accountAccess` revision `accountaccess-00002-gik` | Temporarily pin the test account to `Asia/Dubai`; leave VOZUAL open through the server's midnight; verify fresh balance; listen silently through exhaustion; restore the account time zone and remove test data/condition. | Passed: at 20:00:01 UTC the server created period `2026-12-01` with 0 seconds and the app refreshed itself to 60 seconds without reinstall or phone-clock change. Silent active listening counted down; listening stopped at 0, Firestore recorded 60/60, and tapping HABLAR reopened the quota explanation with Plus. No purchase was started. Restored `America/Bogota`, deleted only the test-created `2026-12-01` usage record (absent before the test), and published Remote Config v18 with the test condition removed and defaults preserved at 7 days/60 minutes/flags off. |
