# Vozual — Root Agent Guide

Welcome to the **Vozual** repository. This file serves as the main entry point and guide for AI agents and developers working on this codebase.

## 1. Document Index

| Document | Description |
| :--- | :--- |
| [PRODUCT_SPEC.md](file:///Users/jflorezgaleano/Documents/JulianFlorez/TraductorSeñas/docs/PRODUCT_SPEC.md) | Non-technical spec: Stoke queremas, LSC integration, and project goals. |
| [ARCHITECTURE.md](file:///Users/jflorezgaleano/Documents/JulianFlorez/TraductorSeñas/docs/ARCHITECTURE.md) | Computational flow: MediaPipe extraction, Sliding Windows, PhonSSM, and TTS. |
| [STANDARDS.md](file:///Users/jflorezgaleano/Documents/JulianFlorez/TraductorSeñas/docs/STANDARDS.md) | Invariances, coordinate normalizations, INT8 quantization, and Sim2Real augmentation. |
| [DEVELOPMENT_COMMANDS.md](file:///Users/jflorezgaleano/Documents/JulianFlorez/TraductorSeñas/docs/DEVELOPMENT_COMMANDS.md) | Authoritative reference for running and building the ML and Mobile modules. |
| [TESTING_GUIDE.md](file:///Users/jflorezgaleano/Documents/JulianFlorez/TraductorSeñas/docs/TESTING_GUIDE.md) | Testing protocols: mocking landmarks, mobile component test cases. |
| [SECURITY.md](file:///Users/jflorezgaleano/Documents/JulianFlorez/TraductorSeñas/docs/SECURITY.md) | Local-first, on-device data isolation, and user privacy boundaries. |
| [PERFORMANCE.md](file:///Users/jflorezgaleano/Documents/JulianFlorez/TraductorSeñas/docs/PERFORMANCE.md) | Mobile execution metrics (30+ FPS, <15MB model footprint, <100ms latency). |
| [DESIGN.md](file:///Users/jflorezgaleano/Documents/JulianFlorez/TraductorSeñas/docs/DESIGN.md) | Vocal synthesis modulation (TTS) and UI translation presentation. |
| [FIREBASE_ACTIVATION_AND_MONETIZATION.md](docs/FIREBASE_ACTIVATION_AND_MONETIZATION.md) | Accounts, access policy, Google Play billing, rollout and monetization boundaries. |
| [FIREBASE_BACKUPS.md](docs/FIREBASE_BACKUPS.md) | Full local Firebase backup command, recovery steps, and JSON release archives after every 20 sign publications. |
| [WORKSPACE_STRUCTURE.md](docs/WORKSPACE_STRUCTURE.md) | Canonical repository layout, file destinations, and what must stay uncommitted. |
| [ANDROID_INTERNAL_BILLING_HANDOFF.md](docs/ANDROID_INTERNAL_BILLING_HANDOFF.md) | Latest Google Play internal billing status, device evidence and remaining sandbox cases. |
| [LSC_SIGN_INTERPRETATION_MANUAL.md](docs/LSC_SIGN_INTERPRETATION_MANUAL.md) | Authoring & interpretation guide distilled from INSOR DBLSC (neutral vs. discourse forms, 7 verb types, intensity, quantity, modality, aspect, classifiers, and flexible non-manual rules). |
| [IOS_APP_STORE_BILLING_HANDOFF.md](docs/IOS_APP_STORE_BILLING_HANDOFF.md) | iOS StoreKit implementation contract and owner-led App Store Connect/Sandbox setup. |
| [iOS billing test plan](pruebas/ios/TEST_PLAN.md) | Xcode, App Store Sandbox, TestFlight, and backend test cases with execution status. |
| [VOZUAL_PLUS_SANDBOX_VALIDATION.md](docs/VOZUAL_PLUS_SANDBOX_VALIDATION.md) | Earlier development simulator scenarios; not evidence of real store billing. |
| [AI_AGENT_ONBOARDING.md](file:///Users/jflorezgaleano/Documents/JulianFlorez/TraductorSeñas/docs/docs/AI_AGENT_ONBOARDING.md) | Quickstart guide for setting up environments and making first commits. |
| [AI_AGENT_COLLAB.md](file:///Users/jflorezgaleano/Documents/JulianFlorez/TraductorSeñas/docs/docs/AI_AGENT_COLLAB.md) | Rules on concurrency, handoffs, and avoiding conflicts. |

## 2. Directory Structure

```text
Vozual/
├── .agents/                  # Repository agent configuration and commands
├── desktop/                  # macOS desktop editor and related source
├── docs/                     # Product, architecture, operations, and workflow docs
├── functions/                # Firebase Cloud Functions source and tests
├── hosting/                  # Firebase Hosting pages and public assets
├── ml/                       # Python ML source, tests, and package config
├── mobile/                   # React Native app, tests, tools, and runtime assets
├── pruebas/                  # Manual and store validation plans/evidence indexes
├── schemas/                  # Versioned data contracts and fixtures
├── scripts/                  # Cross-module maintenance, Firebase backup, and automation scripts
├── datasets/                 # Local ML datasets; ignored, stable input path for tools
├── analysis_results/         # Reviewed, versioned evaluation evidence only
├── local/                    # Ignored private source material and owner-only records
├── tmp/                      # Ignored scratch files and short-lived previews
└── AGENTS.md                 # Root instructions; CLAUDE.md is its symlink
```

See [docs/WORKSPACE_STRUCTURE.md](docs/WORKSPACE_STRUCTURE.md) before adding a new top-level folder or generated artifact.

## 3. Mandatory Development Rules

1. **Language:** English-only for code, comments, commit messages, and documentation (except where Spanish is explicitly needed to reference LSC Spanish glossaries/dictionaries).
2. **Conventional Commits:** Commit messages must follow the `type(scope): description` pattern:
   - **Scopes:** `ml`, `mobile`, `docs`, `config`, `dwp`
   - **Types:** `feat`, `fix`, `docs`, `style`, `refactor`, `test`, `chore`
3. **Validation Gates:** Before proposing a change as complete, you must run the validation commands for the relevant modules. Never commit code that breaks linting, type checks, or unit tests.
4. **Gitignored Areas:** Never force-add files ignored by Git. Keep credentials, local datasets, checkpoints, build output, logs, caches, personal material, and temporary previews out of commits. Use `datasets/` for local ML inputs, `local/` for persistent private source material, and `tmp/` for short-lived scratch work. See [docs/WORKSPACE_STRUCTURE.md](docs/WORKSPACE_STRUCTURE.md) for the full map and ignore policy.
5. **No Placeholders:** Never write `<your code here>` or `TODO: add tests`. Propose stub implementations or ask the user directly if requirements are unclear.
6. **Token Budget Guard:** The owner works on a limited plan. Before any step that is likely to consume many tokens, stop and warn the owner first, following section 9.

## 4. Motion Formats and Firebase Publication

- New and updated sign motions use authored JSON and are published through the immutable `signJsonReleases/{releaseId}` Firebase release plus its active pointer. Do not publish new work through the legacy per-sign compact/Base64 route.
- Releases upload only the gzip copy of each motion (`compressedChunks`). Never upload the uncompressed `chunks` copy again: it took over 90% of Firestore storage and only app 1.5.1 needed it. Keep `jsonChunkCount` in the manifest, because released apps validate it.
- **Upload only what the app needs (owner rule, 2026-12-31):** Firestore storage is billed and its free quota is 1 GiB. Before adding any upload to Firebase, confirm that a released app or Function reads it. Never upload duplicate or uncompressed copies, drafts, source captures, videos, logs, evidence or backups to Firestore; keep them on the local Mac. Do not publish a release only to test or when nothing changed: use `--dry-run` or `--verify-only`, and publish several approved signs together when they are ready at the same time. If a change makes each release noticeably larger than about 3 MB, stop and tell the owner first.
- Existing legacy assets remain readable for compatibility. Preserve that reader, but do not treat legacy assets as the source format for new signs.
- A local JSON file, including a generated number-motion draft, is not available to users until it has passed the approved-sign workflow and is included in an explicitly published JSON release. A release must include the intended playable signs and their reviewed speech aliases.
- Voice playback is limited to signs in the user's installed library. When a recognized word does not animate, check the active Firebase JSON release manifest and the device's installed-sign list before diagnosing speech recognition.
- `motionFormat: "legacy-json-v2"` names the JSON document schema accepted by the runtime; it does not mean that the sign was fetched through the legacy Firebase publication route.
- After owner approval has been recorded and the reviewed motion promoted, use `npm --prefix mobile run publish:sign -- "GLOSS"`. This is the standard JSON publication command. Reuse it instead of writing temporary auth, version-selection, chunk-upload, or hash-verification scripts.
- When the owner asks Codex, Claude, or Antigravity to publish a sign from an editable draft, use `npm --prefix mobile run publish:draft -- "GLOSS"`. In an agent session, pass the exact Spanish recommendation with `--phrase` and its comma-separated LSC glosses with `--sequence`. Run with `--preview` to report the mandatory publication date, the aliases, exact phrase IDs and sequences, and projected phrase count. Use `--approved` only after the owner has visually approved the draft, explicitly approved the phrase and its sequence, and authorized Firebase publication. The command promotes the reviewed sources and calls the standard JSON publisher. A request to pause publication takes precedence.
- For phrase-only publication, use `npm --prefix mobile run publish:phrase -- "SPANISH PHRASE" --sequence "GLOSS, GLOSS"`. Preview the exact phrase and sequence with `--preview`, and use `--approved` after explicit owner approval and publication authorization. Every gloss must exist in the active JSON release.

### Firebase backups

- **Full backup (users, Functions and every sign):** when the owner asks for a Firebase backup, run `python3 scripts/backup-firebase.py`. Do not write a new backup script or repeat the steps by hand.
- It saves to `../Vozual-Firebase-Backups/vozual-lsc-prod/<STAMP>/` and captures all of Firestore (including every historical sign release), Authentication accounts, deployed Functions source, rules, indexes, Remote Config, Hosting, the active sign release as JSON files, and local sign sources and drafts.
- It needs `gcloud` and `firebase` logged in with the owner's account, Node 24, and 10 GB free. Run it in the background: it downloads several gigabytes. A backup is valid only when it ends with `COMPLETE`. After a failure, continue with `--resume <STAMP>`; recheck an old copy with `--verify <STAMP>`.
- **Signs only:** `npm --prefix mobile run publish:sign -- --backup-only`. The publisher also runs it automatically every 20 sign publications.
- Take a full backup weekly and always before deleting or migrating Firebase data. The command never deletes anything; deleting old releases, cloud exports or local backups needs explicit owner approval.
- Backups contain personal data and credentials. Never commit, share or print them. Restore only into a separate project first. See [docs/FIREBASE_BACKUPS.md](docs/FIREBASE_BACKUPS.md).

## 5. Quick Commands

### Mobile Module (`mobile/`)
| Purpose | Command | Notes |
| :--- | :--- | :--- |
| Install Dependencies | `npm install` | Run within `mobile/` |
| Start Metro Server | `npm start` | Or `npx expo start` if using Expo |
| Run Tests | `npm test` | Executed using Jest |
| Run Linter | `npm run lint` | ESLint checks |
| Run Typecheck | `npm run typecheck` | `tsc --noEmit` |
| Publish Approved JSON Sign | `npm run publish:sign -- "ENERO"` | Runs validation, preserves live signs/phrases, publishes and verifies |
| Publish a Reviewed Draft | `npm run publish:draft -- "GLOSS"` | Reviews aliases and phrases, records approval, promotes the draft and runs the JSON publisher |
| Verify Active JSON Release | `npm run publish:sign -- --verify-only` | Reads the JSON release and pointer; no publication |

### Mobile Binary Device Acceptance Gate

- Build Android and iOS store candidates only from committed source. Review the source diff first; commit the approved release changes before producing the final artifact.
- Before uploading any Android APK/AAB or iOS archive, run its platform release gate, inspect the exact artifact, and install the candidate on a physical device. On Android, keep any Play-installed app intact and use a separate staging package or test device. After internal-track delivery, verify the Play-delivered candidate before widening rollout.
- For every new Android and iOS binary, manually test speech-to-avatar playback: open the app and confirm the microphone is idle with no permission prompt; tap **HABLAR**; speak an alias for an approved sign installed on the device; verify the recognized text and expected LSC sequence; then verify the avatar is visible and performs the sign. A preview button alone does not pass this check. Record build, device/OS, spoken test phrase, recognized sequence, result, and visual evidence in the release handoff.
- Confirm at least one approved sign can be installed or updated on the candidate, then confirm its avatar playback. Treat any download error, including an `ENOENT` for a `.motion.json.download` file, as a release blocker.
- Keep the unapproved notification inbox and push registration out of a release until the owner has approved and committed them. Android may show its foreground-service notification and request `POST_NOTIFICATIONS` only after the user taps **HABLAR** to start listening; never start listening or request microphone/notification permissions on app launch.
- Never upload or roll out a candidate that fails any device check. Stop rollout if any device shows a blank/error avatar such as `net::ERR_FILE_NOT_FOUND`.

### Machine Learning Module (`ml/`)
| Purpose | Command | Notes |
| :--- | :--- | :--- |
| Install Dependencies | `poetry install` | Run within `ml/` |
| Run Training Tests | `poetry run pytest` | Unit testing models and extractors |
| Run Linter | `poetry run ruff check .` | Ruff fast lint checks |
| Run Typecheck | `poetry run mypy .` | Python strict typing |

## 6. Authoring and Publishing New LSC Signs

Follow this end-to-end workflow whenever creating, refining, or publishing a Colombian Sign Language (LSC) sign:

0. **Track Progress Against the INSOR Dictionary (`INSOR_PROGRESS.md`):**
   - A complete structured index of all 1,184 entries from `docs/references/lsc-manuals/diccionario-basico-lsc-insor-mineducacion.pdf` (with printed page, PDF page `printedPage + 52`, thematic section, and current Vozual status) is maintained at `docs/references/lsc-manuals/insor-dictionary-index.json` and summarized in `docs/references/lsc-manuals/INSOR_PROGRESS.md`.
   - Whenever the owner asks *"¿qué seña continuamos?"* (or asks which sign to work on next), read `docs/references/lsc-manuals/INSOR_PROGRESS.md` (and query `insor-dictionary-index.json` if needed) instead of scanning the PDF:
     1. First check **Currently In Progress / Pending / Blocked** (for example, unpromoted drafts under `mobile/assets/motions/drafts/`).
     2. Then recommend the next `not_started` INSOR entries in thematic/page order—prioritizing partially completed sections (such as `I. HOMBRE > Tiempo: Meses del año` -> `OCTUBRE`, `NOVIEMBRE`, `DICIEMBRE`, then `Días de la semana`, `Fórmulas de cortesía`, `Familia`, etc.)—and include their exact INSOR printed page and PDF page (`printedPage + 52`).
   - Refresh both tracker files whenever a sign is drafted, approved, or published:
     ```bash
     python3 scripts/build-insor-dictionary-index.py
     ```

1. **Research the LSC Reference First:**
   - Read [docs/LSC_SIGN_INTERPRETATION_MANUAL.md](docs/LSC_SIGN_INTERPRETATION_MANUAL.md) before authoring or refining a sign so you evaluate its neutral vs. discourse form, entry type/compound/doublet status, motivation (`racional`), spatial/verb class, modifiability (intensity, quantity, modality, aspect), classifier scope, and non-manual markers consistently.
   - Look up the sign in the local references under `docs/references/lsc-manuals/` (`diccionario-basico-lsc-insor-mineducacion.pdf`, `diccionario-lsc-signwriting-2023.pdf`, `elementos-didactica-lsc-y-matematicas-estudiantes-sordos.pdf`) or in an owner-provided video/description.
   - Record the exact source citation and page number in the authoring recipe and documentation. Note any described non-manual markers (facial expression, mouth/lip shape, gaze, brow, cheek, or head movement) alongside manual parameters. Do not invent handshapes or claim linguistic approval without owner review.

2. **Create a Procedural Authoring Draft (`drafts/`):**
   - Add an editable keyframe recipe at `mobile/assets/motions/drafts/<category>/<slug>.authoring.json` and a deterministic generator script at `mobile/tools/generate-<slug>-motion-draft.cjs` (follow existing courtesy examples such as `mobile/tools/generate-gracias-motion-draft.cjs` and `mobile/tools/generate-querer-motion-draft.cjs`).
   - Generate `mobile/assets/motions/drafts/<category>/<slug>.motion.json` in `version: 2`, `layout: "pose33_left21_right21_face468"` format:
     - Keep uncaptured `face` landmarks as zeros unless explicitly captured, and drive facial expressions/handshapes via `avatarProfile` (`activeHand`, `forceTwoHands`, `rigArmDepthSpace: "shoulder-relative"`, `rigRightHandShape`, `rigLeftHandShape`, `rigHandKeyframes`, `contactAnchor`).
     - Set `publicationReview.status` to `"draft"`.
     - Add a unit test under `mobile/tools/__tests__/<slug>-authored-motion.test.ts` validating deterministic rebuilds, geometric/contact invariants, and `parseJsonMotionDocument`.
   - **Flexible Facial, Lip, and Non-Manual Muscle Rule (New and Refined Signs):**
     - Whenever generating or refining a sign, actively evaluate what the face, lips, and surrounding muscles should do—never treat them as an afterthought, and never apply a rigid one-size-fits-all expression.
     - Consider all relevant possibilities according to the LSC reference, the sign's meaning, and natural signing context:
       - **Neutral or relaxed baseline:** appropriate when a sign carries no marked expression (do not force artificial smiles or exaggerated faces).
       - **Lips and mouth:** partial or full mouthing, lip rounding/puckering, lip stretching/spreading, pressing/closing, vertical mouth/jaw opening, asymmetric shapes, or blowing/air-release gestures when described.
       - **Eyebrows and forehead:** relaxed, raised, lowered, or furrowed (e.g., questions, negation, emphasis, emotion).
       - **Eyes and gaze:** natural openness, widening, narrowing/squinting, or gaze directed toward the listener, the hands, or a signing locus.
       - **Cheeks, jaw, nose, and head posture:** cheek puff/tension, jaw drop/shift, nose wrinkle, or head nod/shake/tilt when linguistically relevant.
       - **Timing and optionality:** distinguish obligatory markers from optional/contextual ones (noting variations across tone or sentence context), and transition muscle intensity smoothly through onset, hold, and release instead of snapping abruptly or freezing a stiff mask.
     - Drive supported facial controls in `rigHandKeyframes` (`smile`, `mouthPucker`, `mouthOpening`, `eyeWidening`, `browRaise` — see `mobile/src/services/AvatarMotionPresentation.ts`). If the reference calls for a facial, lip, gaze, or head action that the current rig cannot yet animate directly (for example, lip stretching, cheek puff, or gaze direction), document it explicitly in the authoring recipe notes so the linguistic requirement is preserved for future rig capabilities and owner review rather than silently dropped.

3. **Preview on the 3D Avatar and Get Owner Approval:**
   - Start the local 3D pose reference preview from `mobile/`:
     ```bash
     npm run pose:reference
     ```
   - Open `http://127.0.0.1:4175/hand-pose-reference?gloss=<URL_ENCODED_GLOSS>&draft=1` (or share the preview with the owner) and refine timing, coordinates, palm orientation, finger curls, and facial/lip/brow/eye expression (checking that it feels natural, readable, and neither stiff nor overly rigid) until the owner explicitly approves the sign visually.
   - Never treat a draft as approved or publish it to Firebase without explicit owner approval.

4. **Promote the Approved Sign and Validate Locally:**
   - Use `publish:draft` for the draft-to-Firebase workflow. Its preview performs no local promotion or Firebase writes. The fields below describe the asset contract and the workflow for already promoted signs.
   - Write the approved motion to `mobile/assets/motions/<gloss_lowercase>.motion.json` with `publicationReview.status = "approved"`.
   - Update `mobile/assets/data/lsc_linguistic_catalog.json` (`review.status = "approved"`, `ownerApproval`, `synonyms`, `forms`), `mobile/assets/motions/published_signs.json`, `mobile/assets/motions/avatar_profile_overrides.json` (if runtime profile overrides are needed), and `mobile/assets/data/lsc_recommended_phrases.json` (when adding reviewed phrases).
   - Before every Firebase sign publication, inspect the catalog entry's lemma, synonyms and forms, then verify the staged `speechAliases`. Include approved singular/plural and spelling variants in `forms`; add synonyms only when they are source-supported or explicitly reviewed by the owner. Do not assume that a related or affectionate term (for example, a diminutive) is an approved synonym or maps to the same LSC sign. Tell the owner which aliases the release will carry and call out any candidate variants that are not included.
- **Mandatory publication date (owner rule, 2026-12-31):** every new sign must have its UTC publication date in `review.publishedAt` in `lsc_linguistic_catalog.json` **before** it is uploaded to Firebase. Releases are immutable, so a date added afterwards only reaches users in another release. `publish:draft` sets the date automatically for a new sign and shows it in the preview; `publish:sign` refuses to upload a new sign without a valid date. Never bypass this check. Tell the owner the date before publishing, and confirm afterwards that the active release manifest carries it. Preserve the original date of already published signs; if one is missing, recover it from immutable release history instead of inventing it. The library marks a sign `NUEVA` for seven days after its `publishedAt` time.
- A normalized spoken alias must map to only one published gloss. `build:published-signs` rejects cross-sign alias collisions before publication; the reviewed contextual homograph `como` remains allowed only for `COMER` and `¿CÓMO?`, which the runtime disambiguates by context.
   - For each newly published sign, include at least one new recommended phrase containing its gloss in the same Firebase release. Use at least four words in the Spanish recommendation. Review its ordered LSC gloss sequence, verify that every required gloss will be playable in the release, and obtain explicit owner approval of the phrase and sequence before adding it to `lsc_recommended_phrases.json`.
   - Also inspect `lsc_recommended_phrases.json` for reviewed local phrases containing the selected gloss and compare them with the active release's phrase IDs/count before publication. The publisher automatically adds eligible local phrases containing a requested gloss, so report the exact new phrase IDs (or explicitly say there are none and existing phrases will only be retained). Never create or publish a phrase without a reviewed gloss sequence and owner approval of that phrase. Do not claim that a new word produced a new phrase unless the release manifest confirms it.
   - The publication command in step 5 runs the full validation suite automatically. For local validation without publication, the equivalent gate is:
     ```bash
     npm run build:published-signs && npm run audit:avatar-signs && npm run verify:release-assets && npm test -- --runInBand && npm run typecheck && npm run lint
     ```

5. **Publish an Immutable Firebase JSON Release (`signJsonReleases`):**
   - Reuse the standard command after explicit owner approval and publication authorization:
     ```bash
     npm --prefix mobile run publish:sign -- "ENERO"
     ```
   - `mobile/tools/publish-approved-json-sign.cjs` rejects missing approval, builds and validates the local assets, retains the full active set of JSON signs and existing phrases, selects the next unused immutable release version, records a dry-run manifest, uploads through the existing JSON publisher, verifies every uploaded JSON before activation, conditionally updates the pointer, and verifies the active release again. Unrequested local motion changes are not published. Existing phrases are preserved; eligible local phrases containing a requested sign can be added. Before running it, inspect and report the exact phrase additions and speech aliases as required in step 4; afterward, verify the publication evidence confirms the expected sign, aliases, phrase count and phrase IDs.
   - Pass several quoted glosses to publish them together. Repeating the command for unchanged signs verifies the active release without creating another version.
   - For an optional rehearsal, add `--dry-run` (no Firebase writes). To save the current active sign JSON release locally without publishing, run `npm --prefix mobile run publish:sign -- --backup-only`. For read-only verification, run `npm --prefix mobile run publish:sign -- --verify-only "ENERO"`, or omit the gloss to verify the full active release.
   - The owner requested a backup after every 20 new or changed sign publications, starting with MÁS O MENOS on December 1, 2026. The standard publisher counts successfully activated sign changes in `publication-staging/run-*/publication.json`. Phrase-only releases, unchanged signs, verification and dry runs do not advance the count. On reaching 20, it archives the complete active release to `../Vozual-Firebase-Backups/vozual-lsc-prod/json-release-backups/` and records the checkpoint in `backup-cadence.json`. Keep the publication evidence because it stores the durable counter. A failed due backup is retried on the next publication invocation, including an unchanged-sign retry. `--backup-only` creates an immediate backup and resets the interval. The publisher keeps the 10 newest completed backup folders. Each backup directory is restricted to the local user. See `docs/FIREBASE_BACKUPS.md` for archive scope and recovery. `VOZUAL_FIREBASE_ARCHIVE_DIR` overrides the archive root. Node 24 LTS and authorized `gcloud` credentials are required for publication.
   - The older `verify:published-signs` / `status:published-signs` commands query the legacy `signs` collection and must not be used to assess a JSON release. The low-level `publish-json-motion-release.cjs` remains available for deliberate release-wide maintenance; routine approved-sign publication uses `publish:sign`.

## 7. Persistent Brand Assets

- Reuse saved app and subscription branding from `mobile/assets/images/vozual/`.
- The VOZUAL Plus icon and its preserved master are indexed in `mobile/assets/images/vozual/plus/README.md`.
- Do not regenerate or overwrite an existing branding version unless the owner explicitly requests a design change. Store requested revisions as new versions and preserve previous files.

## 8. VOZUAL Plus Billing Test Status

- The normal free plan must enforce 600 minutes of active listening per day after
  the existing initial trial, with verified Plus exempt. Keep both
  `monetization_enabled` and `quota_enforcement_enabled` enabled in Remote Config
  and mobile fallback defaults. Historical test cleanup restored these switches
  to false. That historical state is superseded by the owner's correction.
  Removing testing conditions must restore the normal enabled limit. Store
  checkout availability uses its separate server-side billing rollout switch.

- `CLAUDE.md` is a symlink to this `AGENTS.md`; update this file when shared agent context changes.
- The current Android production release is 1.6.12 (code 23), archived at `mobile/build/releases/vozual-1.6.12-internal-23.aab` (107,067,059 bytes; SHA-256 `fcaa92787cac001b9ffccffec1c3446f1a754003773f689164b03bafcfb37b66`). The full release gate passed on December 2 with 1,007 tests, TypeScript, ESLint, dependency policy, native lint/build, upload signature, two ABIs and 16 KB validation. It includes the illustrated guide and normal enabled 7-day/60-minute defaults and is not an access-test build. Play delivery to the Mi 9T was reconfirmed at `2026-12-02T15:39:49Z` after accepting the internal invitation and refreshing the Play Store cache; the earlier clean reinstall/active-restore run was code 22. Code 23 launch, Settings guide navigation, localized plan prices, and empty Restore passed; earlier license-test purchases are recorded in the Android handoff. An owner-provided Play Console screenshot confirms production version 23 (1.6.12) is active, available in 20 countries/regions, with 59 downloads; it shows publication on December 2 at 11:06. Remote Config version 21 removed the isolated zero-day/one-minute condition and verified both enforcement flags true, 7 trial days and 60 daily minutes. The device still had cached 60-second copy and needs an eligible fetch/relaunch before normal-policy display is confirmed. Retention testing is owner-deferred and its targeting switch remains off. The dependency policy now has no high/critical exceptions and is reviewed through December 16; see `docs/ANDROID_RELEASE_BUILD.md`. Preserve the Metro image-buffer compatibility patch.
- On December 2, the normal-policy current source with the illustrated access guide was installed locally on the connected Xiaomi Mi 9T (Android 10), as version 1.6.11 (code 22), ARM64 APK. The owner explicitly authorized removing its differently signed Play installation first. Launch showed the avatar, 32 installed signs, and `1 h` without sign-in; the microphone permission prompt and further UI/quota review were left to the owner. This local install is not Play delivery or new purchase evidence. See the Android handoff for its APK hash and pending checks; the prior AAB does not contain this guide.
- Billing status and evidence live in `docs/ANDROID_INTERNAL_BILLING_HANDOFF.md`. Keep store-verified results separate from local simulator and automated test results.
- On December 2, the owner accepted promoting Android 1.6.12 (23) with the real-payment check deferred and said they would perform the production promotion. The owner-provided Google Play Console screenshot now confirms version 23 (1.6.12) active in Production, with 20 countries/regions and 59 downloads. No real charge has been verified. Keep the optional retention targeting disabled.
- Android offers two Google Play subscription products: `vozual_plus` base plan `monthly` (`P1M`) and `annual` (`P1Y`). The app must display localized Play prices and let Google Play explain the timing and price of a plan change before the tester confirms it.
- The connected Pixel 10a has the local signed access-test APK `1.6.9-access-test` (version code 20) installed; it is not Play-delivered. The regular source and signed AAB candidate are version 1.6.9 (version code 20). The full Android release gate passed, and the final bundle with generated avatar runtime assets passed JAR signature verification and `bundletool validate`: `mobile/android/app/build/outputs/bundle/release/app-release.aab` (84,466,206 bytes, SHA-256 `980b058fb580185a6271acca61fef0e859adb5e0bed07c88664bf99a28950968`). It has not been uploaded. The normal Firebase Remote Config policy keeps 7 initial trial days and 60 daily minutes, with monetization and quota enforcement enabled as required by the owner. Time balances use seconds only at 60 seconds or less, then minutes, hours and days. The access-test build enables its local test policy independently. Keep store-verified results separate from this local build. Payment-recovery source remains unverified in a Play-delivered build; see the handoff for deployment and upload status.
- Continue the sandbox matrix from the handoff before any production rollout: pending payment for a new purchase, restore after reinstall/on another device, account mismatch, and grace-period end/account hold. Cancellation-through-expiry and automatic entitlement removal have now been validated with the license tester.

## 9. Token Budget Guard

The owner uses a limited usage plan (Claude Pro). Agents must help the owner notice expensive work early, so the owner can stop it in time.

Before work that is likely to consume substantial model usage, warn the owner in Spanish and offer a lower-usage option. Ask the owner to pause only when the work would require unusually large reads or outputs. Running a local script, test suite, typecheck, lint, or the standard sign publisher uses machine time, not model tokens, and does not by itself require a warning or confirmation. Keep command output concise and inspect failures only. Use this format when a warning is warranted:

> ⚠️ **Aviso de consumo:** <qué voy a hacer> puede consumir muchos tokens porque <motivo>. Si seguimos, puede gastar una parte importante de tu límite. Alternativa más barata: <opción>. ¿Continúo?

Potential high-consumption triggers:

1. Reading PDF pages (especially the LSC manuals in `docs/references/lsc-manuals/`) without an exact page number, or reading more than 3 pages at once.
2. Reading or printing whole large files: motion JSON with landmark frames, `lsc_linguistic_catalog.json`, `lsc_dictionary.json`, `package-lock.json`, build logs, or any file over ~500 lines when only a section is needed.
3. A fourth (or later) visual adjustment round on the same sign in the same session.
4. Broad repository searches or unusually large multi-step investigations.
5. Repeating a failing command or fix approach for the third time.
6. A session that is already long (several signs or many iterations): suggest `/clear` before starting the next sign.
7. Suggesting or switching to Fable 5.2, which also consumes extra usage credits.

Also, during work that is already running, warn the owner as soon as the work turns out larger than expected (for example, more files or more iterations than planned) instead of silently continuing.

Cheaper defaults that need no warning: targeted reads with line ranges, `grep` before `Read`, tests scoped to the sign (`npm test -- <slug>`), standard scripted validation/publication, and output piped through `tail`/`grep` to show only failures.

## 10. Telemetry, Crashlytics, and Store Disclosure Rules

- **Installed telemetry:**
  - **Firebase Analytics** (`@react-native-firebase/analytics`) via `mobile/src/services/AnalyticsService.ts` (`logScreenBreadcrumb`, `logBreadcrumb`, `analyticsDurationBucket`) for anonymous/authenticated product usage and screen-flow breadcrumbs.
  - **Firebase Crashlytics** (`@react-native-firebase/crashlytics`) via `mobile/src/services/CrashlyticsService.ts` (`initializeCrashlytics`, `logCrashlyticsBreadcrumb`, `setCrashlyticsContext`, `recordNonFatalError`) for fatal crashes, unhandled JS/promise errors, and categorized non-fatal issues (`app_init`, `sign_library`, `sign_download`, `avatar_playback`, `speech_recognition`, `billing`, `auth`, `remote_config`, `usage_sync`, `onnx_ml`).
  - `AnalyticsService.ts` automatically mirrors sanitized screen views and breadcrumbs into Crashlytics logs and `current_screen` context so crash/non-fatal reports include the preceding user flow.
- **Privacy & non-advertising guardrails (enforced by `mobile/src/services/__tests__/AccountPrivacyContract.test.ts`):**
  - Android removes `com.google.android.gms.permission.AD_ID` (`tools:node="remove"`) and sets `google_analytics_adid_collection_enabled` and `google_analytics_default_allow_ad_personalization_signals` to `false` in `mobile/android/app/src/main/AndroidManifest.xml`.
  - iOS sets `$RNFirebaseAnalyticsWithoutAdIdSupport = true` in `mobile/ios/Podfile` (no IDFA / `IdentitySupport`), and root `firebase.json` enables Crashlytics collection/chaining for iOS/Android.
  - Advertising SDKs (`react-native-google-mobile-ads`) and cross-app tracking remain strictly forbidden.
  - Never log audio, transcripts, recognized/searched Spanish phrases, camera frames/landmarks, emails, UIDs, display names, tokens, or receipts in Analytics or Crashlytics; never call `setUserId` with personal account IDs. Route all new events or error reports through `AnalyticsService.ts` and `CrashlyticsService.ts`.
- **Store & Hosting release requirements (must be completed by the owner before shipping a new store build):**
  - Deploy `hosting/privacidad.html` (`firebase deploy --only hosting`) so the live privacy policy reflects Firebase Analytics and Crashlytics without advertising IDs.
  - Update **Google Play Console → Data safety** against `docs/ANDROID_DATA_SAFETY.md` to declare `App interactions`, `Device or other IDs`, `Crash logs`, and `Diagnostics` (no `AD_ID`, no ad sharing/selling).
  - Update **App Store Connect → App Privacy** to declare non-tracking Usage Data and Diagnostics / Crash Data before submitting an iOS build with these SDKs.
  - Whenever telemetry fields or SDKs change, update `hosting/privacidad.html`, `docs/ANDROID_DATA_SAFETY.md`, `docs/SECURITY.md`, and `AccountPrivacyContract.test.ts` in the same change.

## 11. Marketing Videos and YouTube Shorts (Working Context, January 2027)

- **Owner request:** produce short vertical videos about Vozual for YouTube Shorts (9 planned, Tuesday–Thursday from 5 January 2027, 4:00 p.m. Colombia time) and three advertising videos (communicate with a deaf person; listen and understand around you; learn sign language). Nothing is uploaded to YouTube or any social network without explicit owner approval.
- **Output folder:** `tmp/shorts-enero-2027/` (git-ignored; never commit it). Finished files so far: `short1.mp4`, `short2.mp4`, `short4.mp4`, `short5.mp4`, `short6.mp4`, `short9.mp4` (1080×1920). Still missing: `short3.mp4` (Escuchar mode, needs the owner to speak a phrase on the device), `short7.mp4` and `short8.mp4` (blocked by the "No encontré señas instaladas" warning, which the owner is fixing).
- **Recording source:** use the **release build with the production Firebase JSON release** (`vozual-lsc-prod`, release `lsc-co-json-v122`, 74 signs). The debug/staging build reads `test-project-44eb8` and only has 3 signs; do not use it for recordings. The Play Store build is not used. The release APK at `mobile/android/app/build/outputs/apk/release/app-release.apk` is a local test build from uncommitted source, not a store candidate.
- **Recording rules:** speed 1x; no system notifications; Do Not Disturb enabled during recordings (`adb shell settings put global zen_mode 2`, then restore to 0); no personal data on screen (the lock screen shows weather and location, so it must never be recorded). Trim the status bar and the notification bell when they appear. Respect the 30-second maximum for Shorts and the 40-second maximum for app-screen videos.
- **Scripts:** the batch recording scripts live in the agent scratchpad and are not part of the repository. Use them only after checking the device state.
- **Device caveats:** the Pixel locks after inactivity, and a locked screen ruins a recording; ask the owner to unlock it before recording. Never guess a PIN. Never press Back when the keyboard is hidden on the Comunicar screen, because it closes the app.
- **Known app issue:** some phrases report "No encontré señas instaladas para esa frase" even though their signs are in the 74 published signs (for example "El baño está allá", "Por favor, ayúdame hoy"). The owner is investigating; do not record those phrases until it is resolved, and do not invent substitute signs.
- **Scripts first:** the owner asked to write the advertising script before producing any advertising video. Original characters should be drawn in a simple, original cartoon style; do not copy existing characters. Phone-screen scenes must use real recordings of the app inside a drawn phone frame.
- **Sign-language content:** do not invent signs, aliases or approvals. Quote the number of published signs from the active release only.
- **Credentials:** the upload keystore is `vozual-upload.jks` at the repository root. Its password was pasted into a chat and should be rotated. Never write keystore passwords into any file, script or document.
