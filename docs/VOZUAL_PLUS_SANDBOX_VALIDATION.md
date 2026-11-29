# VOZUAL Plus local simulator validation

Validated on November 28, 2026, on a USB-connected Pixel 10a with Android app
1.6.0 (version code 11), developer support enabled, and current JavaScript loaded
from Metro. These results cover the local simulator, not store transactions.

| Scenario | Observed result |
| --- | --- |
| Open Plus from Settings | The simulator opens with its no-charge notice. |
| Free monthly balance | The home banner shows 59 available minutes for the existing local usage. |
| Open Plus from the balance | Tapping the banner opens the simulator. |
| Reset simulated access | The account returns to the free plan and plan choices appear. |
| Cancel purchase | Cancellation feedback appears; Plus remains inactive. |
| Reject purchase | Rejection feedback appears; Plus remains inactive. |
| Restore without a purchase | A no-active-purchase message appears; Plus remains inactive. |
| Approve monthly purchase | Monthly test access becomes active. |
| Restart after monthly approval | Test access remains active; Settings shows unlimited minutes. |
| Restore after restart | Successful restoration feedback appears. |
| Approve annual purchase | Annual test access becomes active. |
| Plus presentation | The free-balance banner disappears and Settings shows unlimited minutes. |

These initial device scenarios preceded the owner's change from a monthly free
allowance to 60 minutes per day and the request to disable Picture-in-Picture.

The active-plan description now promises unlimited translation minutes rather
than claiming that every mode is available. Feature rollout remains independent
of subscription status. The simulator's original private entitlement file was
backed up before testing and restored byte-for-byte afterward.

## Automated checks

- All 18 tests across access policy, local usage, sandbox billing, account access,
  and access configuration passed.
- TypeScript passed. ESLint passed with 59 warnings and no errors.
- The complete suite run earlier in this review reported 101 passing suites and
  one failing suite: `ListenerSpeechConfirmationContract.test.ts` expects a
  specific Android speech comment removed by separate speech changes in the
  working tree. That failure is outside the Plus copy changes.

## Remaining scope

- Google Play and App Store purchase, renewal, cancellation, refund, and receipt
  validation have not been implemented or tested by this simulator.
- Restoring a local test entitlement only reloads a file on this device. It does
  not validate store restoration or synchronization across devices.
- The daily balance measures local avatar playback time. The screen does not
  currently apply the access policy's `quotaBlocked` result to stop translation.
- The purchase simulator is development-only. The compact available-time control is
  visible in release builds as well, with access details instead of a simulator.
- This device pass did not validate iOS, expiry while the app stays open, or
  playback accounting in picture-in-picture mode.

## Daily allowance and floating-window update

The owner requested 60 free minutes per day and disabled Picture-in-Picture.
The mobile fallback and repository Remote Config template now use
`free_daily_minutes = 60` and `picture_in_picture_enabled = false`. The legacy
monthly parameter remains for old versions; current code reads the daily key.

The focused automated checks cover same-day persistence, next-day renewal,
legacy monthly-ledger migration, calendar boundaries, renewal while the screen
stays open, refresh after resuming without background timers, the daily Remote
Config key, Spanish/English daily labels, and the absence of the floating-window
button even for Plus accounts. All 36 focused tests passed.

The live Firebase project `vozual-lsc-prod` was updated to Remote Config version
5 and fetched again to verify `free_daily_minutes = 60` and
`picture_in_picture_enabled = false`. The legacy monthly value remains 60 for
older builds. Other parameter values, including disabled monetization and quota
enforcement, were preserved.

On the Pixel, the free banner now shows **60 min disponibles hoy** and Settings
shows **Sin consumo hoy** plus **60 min incluidos disponibles hoy**. No floating
window control appears. The button and its JavaScript entry handler have also
been removed, so an older enabled config cannot expose them. The test covers
Plus with an enabled historical rollout value as well.

TypeScript and ESLint passed again, with the same 59 lint warnings. The final
complete suite run passed 894 tests in 101 suites, with one skipped test and the
same unrelated speech-comment assertion failing in the remaining suite. The
original local simulator entitlement was restored after the device checks.

## Compact time control and production isolation

The time indicator is now a small text button beside Settings over the avatar,
without a dedicated row or card. It shows today's remaining minutes for a free
daily quota, `PLUS ∞` for Plus, and `∞ min` for unlimited launch access. Full
plan descriptions, including simulated versus real Plus, remain available in
Settings and accessibility labels. Tapping the control opens access settings,
or the purchase preview for a free development account with an active quota.

The owner asked to see the free appearance. Test Plus was reset on the Pixel;
the control showed **58 min ›**, preserving the day's existing usage. The
simulated entitlement was intentionally left inactive for this preview.

The production JavaScript was built through Metro with `dev=false&minify=true`.
The eight checked development markers, including the simulator approval message,
test-environment banner, purchase dialog, and private sandbox filename, were all
absent. Release guards prevent restoring, granting, or clearing local test
entitlements. Tests also confirm that a pre-existing simulated purchase cannot
unlock Plus or expose the simulator in a fresh production screen.

All 24 focused component, localization, and sandbox service tests passed.
TypeScript and ESLint passed, with the existing 59 lint warnings. This validates
the production JavaScript and behavior guards; it does not replace the complete
signed AAB release gate or test real store purchases.
