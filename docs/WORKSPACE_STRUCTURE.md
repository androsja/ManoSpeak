# Vozual Workspace Structure

This guide is the placement rule for new files and folders. Keep the repository root limited to project entry points, shared configuration, and the established module directories. Before creating a new root folder, check this map; if no destination fits, put short-lived work in `tmp/` and propose a durable location in the relevant change.

## Where files belong

| Content | Put it here | Commit rule |
| --- | --- | --- |
| Product, architecture, security, release, billing, and development guidance | `docs/` | Commit maintained project documentation. Keep personal records and raw exports out. |
| React Native screens, services, app state, and source tests | `mobile/src/` | Commit source and tests. |
| App images, fonts, approved sign motions, catalog data, and shipped models | `mobile/assets/` | Commit only reviewed runtime assets. Follow the motion authoring and publication workflow in `AGENTS.md`. |
| Motion authoring recipes and unapproved motion drafts | `mobile/assets/motions/drafts/` | Drafts may be committed when they are intentional, reproducible project work; they are not approved or publishable by virtue of being present. |
| Mobile build helpers and motion generators | `mobile/tools/` | Commit maintained source scripts and tests. Put generated previews and captures in `tmp/`. |
| Python model, preprocessing, training, and evaluation source | `ml/src/`, `ml/tests/`, and `ml/` package configuration | Commit source, tests, and reproducible configuration. |
| Local training data and downloaded datasets, including the LSC70 corpus | `datasets/` | This is the stable local input path used by ML tools. It is ignored; never commit corpus files. |
| Other local training data, trained weights, and checkpoints | `ml/data/` and `ml/checkpoints/` | Local data and model outputs are ignored. Commit a small, explicitly reviewed fixture only when a test requires it and licensing permits it. |
| Firebase Cloud Functions implementation and tests | `functions/src/`, `functions/test/`, and `functions/integration/` | Commit source and tests. Never commit `.env` files, credentials, or emulator logs. |
| Firebase-hosted pages and their public runtime assets | `hosting/` | Commit the assets needed to serve the site. Keep local exports and screenshots elsewhere. |
| Shared schemas and small deterministic fixtures | `schemas/` and `schemas/fixtures/` | Commit versioned contracts and fixtures. Large/private source datasets do not belong here. |
| macOS editor source and build scripts | `desktop/` | Commit source and reproducible scripts. Keep built app bundles and archives out. |
| Manual test plans and reviewed release evidence | `pruebas/` | Commit maintained plans. Add evidence only when it is intentionally reviewed and safe to share. |
| Small, reviewed model or product evaluation reports | `analysis_results/` | This folder is currently tracked: add only durable, reproducible evidence with a clear purpose. Put one-off diagnostics in `tmp/`. |
| Cross-module maintenance scripts | `scripts/` | Commit maintained scripts, not their output. |
| Short-lived captures, logs, scratch data, temporary exports, and preview output | `tmp/` | Never commit. This folder is ignored. Remove stale items when the work is done. |
| Owner-only source files and local references | `local/` under named subfolders such as `avatar-source/`, `app-store/review/`, and `app-store/assets/` | The entire folder is ignored. Keep large/private files here only when they must remain alongside the checkout. |
| Personal, financial, legal, or account records | Prefer outside the repository; use `local/personal/` or `local/agreements/` only when the owner needs them in this checkout | Never commit. Do not create separate root folders for these records. |
| Credentials, signing keys, service account files, access tokens, or secrets | Secret manager or an owner-controlled location outside the repository | Never commit, including encrypted-looking copies or temporary exports. |

## Keep out of commits

Do not add, force-add, or commit:

- Secrets and local configuration: `.env*`, Firebase service account files, signing keys, certificates, private keys, tokens, and local credential exports.
- Local/private material: personal documents, invoices, financial records, store-console screenshots, downloaded avatar/source packages, and customer or user data.
- Large or replaceable inputs and outputs: downloaded datasets, trained weights/checkpoints, generated model files, app bundles/APKs/archives, and build output.
- Runtime noise: dependency directories, caches, coverage, simulator/device output, Firebase emulator state, debug logs, and files under `.dwp/` or `tmp/`.
- Raw recordings, audio, transcripts, camera frames, or landmarks that could contain personal data.

The root `.gitignore` and module-specific ignore files are part of this boundary. Do not use `git add -f` to bypass them. If Git shows a likely local artifact, add a narrow ignore rule after identifying its source; do not hide an entire source tree to silence status output.

## Root-level rules

- Do not create root-level `output`, `results`, `new`, `misc`, or date-named folders. Use `datasets/` for local ML inputs, `local/` for persistent private material, or `tmp/` for temporary files.
- Keep root files to project-wide instructions and configuration such as `AGENTS.md`, `firebase.json`, lock/version files, and root package metadata when the project needs them.
- Put maintained explanations in `docs/`, not in loose root `.txt`, `.md`, or exported document files.
- Give generated files an owner and a reproducible command. Store generated runtime assets only at the path expected by that module, and scratch output under `tmp/`.
- Before adding a new durable category, update this map and the root directory overview in `AGENTS.md` in the same change.

## Incoming-file routine

1. Identify the owner, source, and whether the file contains private or licensed data.
2. Put source code and maintained assets in the owning module. Put research references in `docs/references/` only when they are shareable and source details are recorded.
3. Put temporary or not-yet-classified items under `tmp/`; do not leave them in the repository root.
4. Check `git status --short` and `git check-ignore -v <path>` before staging.
5. Stage only the intended paths, then inspect `git diff --cached --stat` and `git diff --cached --name-only` before committing.
6. Remove temporary material after the task, and keep large release backups outside the repository as described in `docs/FIREBASE_BACKUPS.md`.

## Current local items

Existing local material has been grouped under ignored `local/`: fiscal records, App Store review builds and screenshots, purchased avatar source packages, store imagery, and the Apple developer agreement. The LSC70 corpus is under ignored `datasets/LSC70/`; the ML tools retain `datasets/` as their stable input path. Root and Functions Firestore debug logs are ignored. Keep new local-only files in these categories and review any unexpected root file before staging it.
