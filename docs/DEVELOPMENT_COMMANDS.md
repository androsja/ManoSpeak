# Development Commands Reference — Vozual

## 1. Machine Learning Module (`ml/`)
The machine learning pipeline is built with Python 3.11/3.12 and managed via Poetry.

### Setup and Installation
Install dependencies, including PyTorch, MediaPipe, and Ruff linting utilities:
```bash
cd ml
poetry install
```

### Preprocessing and Landmark Extraction
Run landmark extraction on a directory of LSC videos:
```bash
poetry run python src/preprocess.py --video_dir data/raw_videos --output_dir data/landmarks
```

### Model Training
Train the PhonSSM network on the unified landmark dataset:
```bash
poetry run python src/train.py --epochs 800 --batch_size 16 --lr 1e-3
```

The default dataset location is `../datasets/landmarks_unified`. The best checkpoint is saved to `checkpoints/best_model.pt`.

### Resume Training
Resume from the best checkpoint when a long training run is interrupted:
```bash
poetry run python src/train.py \
  --epochs 780 \
  --batch_size 16 \
  --lr 1e-4 \
  --resume_from checkpoints/best_model.pt \
  --start_epoch 20 \
  --best_val_loss 3.1968
```

`--start_epoch` is used for epoch numbering, and `--best_val_loss` preserves the previous best-validation threshold when deciding whether to overwrite `checkpoints/best_model.pt`.

### End-to-End Pipeline
Run training and export the best checkpoint to the mobile app:
```bash
./run_pipeline.sh 800 16 1e-3
```

Resume the full pipeline from an existing checkpoint:
```bash
./run_pipeline.sh 780 16 1e-4 checkpoints/best_model.pt 20 3.1968
```

`run_pipeline.sh` appends progress to `ml/training.log`, stops stale `src/train.py` processes, trains, and then exports the best checkpoint.

### Quantization and Export (ONNX)
Export the trained PyTorch weights to an INT8-quantized ONNX file for `onnxruntime-react-native`:
```bash
poetry run python src/export_onnx.py --model_path checkpoints/best_model.pt --output_path ../mobile/assets/models/phonssm.onnx
```

### Run Tests and Lints
```bash
poetry run ruff check .
poetry run mypy .
poetry run pytest
```

---

## 2. Mobile Module (`mobile/`)
The frontend is a React Native app configured for mobile deployment.

### Setup and Installation
```bash
cd mobile
npm install
```

### Run on iOS
```bash
npm run ios
```

### Run on Android
```bash
npm run android
```

### Run Linter & Typechecks
```bash
npm run lint
npm run typecheck
```

### Run Jest Unit Tests
```bash
npm test
```

### Run the Complete Android Release Gate

Use Node 24 LTS, JDK 17 and externally supplied upload-signing variables as described in `docs/ANDROID_RELEASE_BUILD.md`:

```bash
cd mobile
npm run release:check:android
```

This command builds and verifies a local AAB. It does not publish to Firebase or upload to Google Play.

### Publish an Approved Sign to Firebase

After recording explicit owner approval in the motion and linguistic catalog,
promoting the reviewed JSON to `mobile/assets/motions/`, and including its gloss
in `published_signs.json`, run this single command from the repository root:

```bash
npm --prefix mobile run publish:sign -- "ENERO"
```

From `mobile/`, use `npm run publish:sign -- "ENERO"`. Multiple quoted glosses
can be supplied together. Publication requires Node 24 LTS and an authorized
`gcloud` login for the repository's Firebase project (`vozual-lsc-prod`). The
command publishes by default; it does not grant or infer visual approval.

It runs the published-sign build, avatar audit, release asset verification,
Jest, typecheck and lint. It reads the active JSON release, retains unrequested
live motions and existing phrases, and selects the next unused release ID.
New local phrases using a selected sign may be added; existing phrases are
retained unchanged. A staged manifest and verification of all uploaded JSON
and fallback chunks precede a conditional active-pointer update. The active
release is then verified again. An unchanged sign produces an `already-current`
result without a new release or repeated validation gates.

Before every Firebase publication, review the selected catalog entries' lemmas,
synonyms and forms, then check their staged `speechAliases`. Make approved
singular, plural and spelling forms explicit; only add synonyms when the source
or owner review supports that mapping. Do not infer that a diminutive or other
related term uses the same sign. Report the aliases that will ship and identify
unreviewed variants separately.

Compare reviewed local phrase IDs involving the selected glosses with the
active release before publishing. The publisher can automatically add eligible
local phrases that use a selected gloss. Report the exact additions, or state
that none will be added and existing phrases will only be retained. Do not
create or publish a phrase without an owner-reviewed gloss sequence. After
publication, confirm the release evidence has the intended sign aliases,
phrase IDs and phrase count; a new sign does not imply that a new phrase was
published.

```bash
npm --prefix mobile run publish:sign -- "ENERO" --dry-run
npm --prefix mobile run publish:sign -- --backup-only
npm --prefix mobile run publish:sign -- --verify-only "ENERO"
npm --prefix mobile run publish:sign -- --verify-only
```

`--dry-run` runs preparation and validation without Firebase writes.
`--backup-only` downloads and verifies the current active JSON release, then
archives its pointer, manifest, catalog, phrases and all motion JSON files
locally without changing Firebase. The publisher creates the same archive
automatically after every 20 new or changed signs. For a full project backup
(users, Functions and all sign releases), run `python3
scripts/backup-firebase.py`; see `docs/FIREBASE_BACKUPS.md`. The publisher retains the 10 newest completed
JSON release backup folders and prunes older ones after verifying a new
archive. This limit applies only to `json-release-backups`, not to full
Firestore backups or publication evidence. Backups are stored under
`../Vozual-Firebase-Backups/vozual-lsc-prod/json-release-backups/` with private
directory and file permissions and SHA-256 checksums. The archive root can be
overridden with `VOZUAL_FIREBASE_ARCHIVE_DIR`.

`--verify-only` reads the active JSON release, with no local approval requirement
and no publication. Evidence and per-gate logs are saved outside the repository
under `../Vozual-Firebase-Backups/vozual-lsc-prod/publication-staging/run-*/`
(override the archive root with `VOZUAL_FIREBASE_ARCHIVE_DIR`); the command
prints their directory. Each run folder is local staging/evidence for a sign
release. It is separate from both the active-release archives and full Firebase
data backups.
Failures before activation leave the previous release active. A concurrent
pointer update aborts activation; rerun the command to prepare against the new
release. Existing immutable IDs are skipped, including interrupted uploads.

Agents must reuse this command instead of recreating temporary publication
scripts. The older `verify:published-signs` and `status:published-signs` commands
read the legacy `signs` collection and do not report JSON release publication.
