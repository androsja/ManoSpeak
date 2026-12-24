# Android Release Build

VOZUAL release artifacts fail closed when upload-signing credentials are absent or incomplete. The release variant never falls back to `android/app/debug.keystore`.

## Upload key

Create and back up the production upload key outside this repository. Do not put a keystore, password, certificate private key, or credential-bearing Gradle properties file in Git. The upload key is distinct from the app-signing key managed by Google Play App Signing.

Provide all four values as environment variables or Gradle properties:

```bash
export VOZUAL_UPLOAD_STORE_FILE=/absolute/path/to/vozual-upload.keystore
export VOZUAL_UPLOAD_STORE_PASSWORD='...'
export VOZUAL_UPLOAD_KEY_ALIAS='...'
export VOZUAL_UPLOAD_KEY_PASSWORD='...'
```

Aliases named `androiddebugkey`, files named `debug.keystore`, and certificates whose subject contains `CN=Android Debug` are rejected.

## Build and verify

Use Node 24 LTS (the repository pins the tested version in `.nvmrc`) and JDK 17. The authoritative local and CI command is:

```bash
cd mobile
npm run release:check:android
```

The gate requires the four upload-signing variables above, but never prints or stores their values. It runs a deterministic `npm ci`, Jest, TypeScript, ESLint, production dependency policy, sign-resource compilation/structural audit, verifier regression fixtures, clears only Gradle's generated `.cxx` cache, runs app-scoped Gradle release checks, builds the signed AAB and inspects the artifact. It never invokes Firebase deployment or a Play upload command.

Its machine-readable handoff values and step results are written to ignored file `mobile/build/reports/android-release-check.txt`. A failure ends with the name of the failing step and confirms that nothing was uploaded.

To inspect an already built AAB again without rebuilding:

```bash
cd mobile
npm run verify:release:android
```

The AAB is written to `android/app/build/outputs/bundle/release/app-release.aab`. The verifier checks:

- package `com.androsja.vozual`, compile SDK 36, and target SDK 36;
- a valid non-debug AAB signature;
- the Google Play Billing permission and library-version manifest metadata;
- ARM64 and ARMv7 as the only packaged ABIs;
- 16 KB ZIP alignment requested by the bundle and 16 KB ELF alignment for every ARM64 library;
- embedded R8 mapping and native symbol tables;
- the packaged `sherpa/silero_vad.onnx` asset required for local microphone capture;
- removal of obsolete shared-storage permissions and development-only assets/markers.

The VAD model is an ignored local input at
`android/app/src/main/assets/sherpa/silero_vad.onnx`. Keep it out of Git. The
Gradle prebuild gate checks its pinned SHA-256, and the AAB verifier rejects a
bundle without it. A successful build alone does not prove microphone capture.

## Physical device acceptance

Do not upload an Android candidate until its exact binary has been installed and
checked on a physical phone. On launch, confirm the microphone is idle and no
microphone or notification permission prompt appears. Tap **HABLAR**, grant the
microphone permission if requested, speak an alias for an installed approved
sign such as “hola”, then confirm recognition, the planned LSC gloss, and the
avatar animation. Also install or update at least one sign and verify there is
no `.motion.json.download` `ENOENT` error. Record device and binary evidence in
the Android handoff. A release check on a different artifact does not satisfy
this gate.

Keep `NOTIFICATIONS_ENABLED` in `mobile/src/config/featureFlags.ts` set to
`false` while product notifications remain unapproved. This disables push
initialization and handling, the inbox route, and the runtime request for
`POST_NOTIFICATIONS`. Android's required foreground-service status notice can
still appear only while the user has started microphone listening.

The production AAB contains the R8 mapping and native symbol tables in `BUNDLE-METADATA`, allowing Google Play to deobfuscate Java/Kotlin and native crashes. A temporary validation key can prove the build pipeline locally, but an artifact signed with that temporary key must never be uploaded.

## Historical Play Billing bootstrap

Version 1.6.1 (version code 12) was the first build with Google Play Billing
9.1.0 and enabled the subscription catalog in Play Console. It is superseded;
use the current candidate and device state recorded in
`ANDROID_INTERNAL_BILLING_HANDOFF.md` for upload decisions.

The bootstrap did not enable checkout or grant store entitlements. Store
checkout, receipt verification, restoration, and license-tester purchases are
tracked in the billing handoff. Global monetization and quota flags were
disabled at bootstrap; the current normal policy enables both for the daily
free allowance. Adding the SDK alone is not a payment test.

## Dependency audit policy

The release gate rejects every critical advisory and every unreviewed high
advisory. The December 2, 2026 review removed the previous exceptions and pinned
patched build-tool dependencies: `cross-spawn` 7.1.0, `image-size` 2.3.0,
`websocket-driver` 0.8.3, and `ws` 6.2.7/7.5.14 on their existing major branches.
The persistent `metro+0.87.0.patch` reads image files as buffers for image-size's
version 2 API. The release bundle build validates that integration. These
changes retain the existing React Native version. The policy has no allowed
high/critical advisories and requires re-review by December 16, 2026.

The review used the upstream advisories for
[cross-spawn](https://github.com/advisories/GHSA-ghv9-86vm-4v8m),
[image-size JXL/HEIF](https://github.com/advisories/GHSA-5p2g-fcmc-qvqq),
[image-size ICNS](https://github.com/advisories/GHSA-w3rx-r6r6-pgpr),
[websocket-driver](https://github.com/advisories/GHSA-v674-7268-hvqh), and
[ws](https://github.com/advisories/GHSA-37g9-w4hg-h9qr).
The prior [braces advisory](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm)
was withdrawn upstream. Release inputs must remain repository-controlled.
