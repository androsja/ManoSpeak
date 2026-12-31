/* eslint-env node, es2022 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {createHash, randomBytes} = require('node:crypto');
const {spawnSync} = require('node:child_process');
const {isDeepStrictEqual} = require('node:util');
const {buildPublishedSigns} = require('./build-published-signs');
const {PROJECT_ID, accessToken, buildRelease, publish} = require('./publish-json-motion-release.cjs');
const {createJsonReleaseClient} = require('./json-release-client.cjs');

const MOBILE_ROOT = path.resolve(__dirname, '..');
const MOTIONS = path.join(MOBILE_ROOT, 'assets/motions');
const ARCHIVE_ROOT = process.env.VOZUAL_FIREBASE_ARCHIVE_DIR
  ? path.resolve(process.env.VOZUAL_FIREBASE_ARCHIVE_DIR)
  : path.resolve(MOBILE_ROOT, '../..', 'Vozual-Firebase-Backups');
// Keep publication candidates, release backups, and database backups separate.
const REPORTS = path.join(ARCHIVE_ROOT, PROJECT_ID, 'publication-staging');
const RELEASE_BACKUPS = path.join(ARCHIVE_ROOT, PROJECT_ID, 'json-release-backups');
const MAX_JSON_RELEASE_BACKUPS = 10;
const BACKUP_EVERY_SIGNS = 20;
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const writeJson = (file, value) => fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
const normalize = value => String(value).trim().normalize('NFC').toLocaleUpperCase('es-CO');

function parseArguments(argv) {
  const options = {glosses: [], dryRun: false, verifyOnly: false, backupOnly: false, help: false};
  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index];
    if (argument === '--dry-run') options.dryRun = true;
    else if (argument === '--verify-only') options.verifyOnly = true;
    else if (argument === '--backup-only') options.backupOnly = true;
    else if (argument === '--help') options.help = true;
    else if (argument === '--gloss') {
      const gloss = argv[++index];
      if (!gloss || gloss.startsWith('--')) throw new Error('--gloss needs a sign gloss.');
      options.glosses.push(gloss);
    } else if (argument.startsWith('--')) throw new Error(`Unknown option: ${argument}`);
    else options.glosses.push(argument);
  }
  options.glosses = Array.from(new Set(options.glosses.map(normalize)));
  if (options.glosses.some(gloss => !gloss || /[/\\]/.test(gloss)
      || Array.from(gloss).some(character => character.charCodeAt(0) < 32))) throw new Error('Invalid sign gloss.');
  if (!options.help && !options.verifyOnly && !options.backupOnly && options.glosses.length === 0) throw new Error('Specify an approved sign, for example: npm run publish:sign -- ENERO');
  if (options.verifyOnly && options.dryRun) throw new Error('Use either --verify-only or --dry-run.');
  if (options.backupOnly && (options.verifyOnly || options.dryRun || options.glosses.length > 0)) {
    throw new Error('--backup-only cannot be combined with publication, verification, dry-run, or gloss arguments.');
  }
  return options;
}

function assertApproved(gloss, motion, entry, publishedGlosses) {
  const review = motion?.publicationReview;
  const owner = entry?.review?.ownerApproval;
  if (review?.status !== 'approved' || !review.approvedBy || !Number.isFinite(Date.parse(review.approvedAt))
      || entry?.review?.status !== 'approved' || owner?.status !== 'approved'
      || !owner.approvedBy || !Number.isFinite(Date.parse(owner.approvedAt))
      || entry.motion?.published !== true || normalize(entry.motion.clip) !== gloss
      || !publishedGlosses.includes(gloss)) {
    throw new Error(`${gloss} needs an approved motion, owner-approved linguistic entry, and published_signs membership. Record the owner's approval and promote the reviewed draft first.`);
  }
}

function loadLocal(glosses) {
  const publishedGlosses = readJson(path.join(MOTIONS, 'published_signs.json')).publishedGlosses.map(normalize);
  const entries = readJson(path.join(MOBILE_ROOT, 'assets/data/lsc_linguistic_catalog.json')).entries;
  // Always rebuild the seed; an old generated seed must not bypass approval.
  buildPublishedSigns();
  const all = buildRelease('local-candidate', 1, publishedGlosses);
  const signs = glosses.map(gloss => {
    const sign = all.signs.find(item => item.metadata.gloss === gloss);
    if (!sign) throw new Error(`${gloss} is missing from the approved publication catalog.`);
    const bytes = Buffer.from(sign.chunks.join(''), 'base64');
    const motion = JSON.parse(bytes.toString('utf8'));
    const entry = entries.find(item => normalize(item.motion?.clip ?? '') === gloss);
    assertApproved(gloss, motion, entry, publishedGlosses);
    return {metadata: sign.metadata, bytes, motion};
  });
  return {signs, phrases: all.manifest.phrases};
}

/** New signs must carry their publication date before anything is uploaded. */
function assertPublicationDates(signs, activeSigns) {
  const missing = signs.map(sign => sign.metadata)
    .filter(({gloss, publishedAt}) => !activeSigns.some(sign => sign.gloss === gloss)
      && !(typeof publishedAt === 'string' && Number.isFinite(Date.parse(publishedAt))))
    .map(({gloss}) => gloss);
  if (missing.length) {
    throw new Error(`Missing publication date for new signs: ${missing.join(', ')}. Set review.publishedAt (UTC, ISO 8601) in lsc_linguistic_catalog.json before publishing.`);
  }
}

function runValidation(directory, log) {
  const gates = [
    ['build:published-signs'], ['audit:avatar-signs'], ['verify:release-assets'],
    ['test', '--', '--runInBand'], ['typecheck'], ['lint'],
  ];
  for (const gate of gates) {
    log(`Validating ${gate[0]}...`);
    const args = gate[0] === 'test' ? gate : ['run', ...gate];
    const result = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', args, {
      cwd: MOBILE_ROOT,
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
      env: {...process.env, PATH: `${path.dirname(process.execPath)}${path.delimiter}${process.env.PATH ?? ''}`},
    });
    const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
    const filename = path.join(directory, `${gate[0].replace(/:/g, '-')}.log`);
    fs.writeFileSync(filename, output);
    if (result.error || result.status !== 0) {
      throw new Error(`Validation failed (${gate[0]}). Log: ${filename}\n${result.error?.message ?? output.slice(-3000)}`);
    }
  }
}

function sameSign(left, right) {
  return right !== undefined && ['id', 'gloss', 'sha256', 'profileSha256', 'speechAliases',
    'categories', 'lexicalClass', 'verbType', 'requiresSubjectMarker', 'publishedAt', 'publicationStatus', 'reviewScope']
    .every(key => isDeepStrictEqual(left[key], right[key]));
}

function backupCadenceProgress(reportsRoot) {
  const publications = new Map();
  let backedUpSigns = 0;
  for (const entry of fs.readdirSync(reportsRoot, {withFileTypes: true})) {
    if (!entry.isDirectory() || !entry.name.startsWith('run-')) continue;
    const directory = path.join(reportsRoot, entry.name);
    const publicationPath = path.join(directory, 'publication.json');
    if (fs.existsSync(publicationPath)) {
      const publication = readJson(publicationPath);
      // Older publications predate the owner's request to start a new count.
      if (publication.published === true && Array.isArray(publication.countedGlosses)) {
        publications.set(publication.releasePath, new Set(publication.countedGlosses).size);
      }
    }
    const checkpointPath = path.join(directory, 'backup-cadence.json');
    if (fs.existsSync(checkpointPath)) {
      const checkpoint = readJson(checkpointPath);
      if (!Number.isSafeInteger(checkpoint.backedUpSigns) || checkpoint.backedUpSigns < 0) {
        throw new Error(`Invalid backup cadence checkpoint: ${checkpointPath}`);
      }
      backedUpSigns = Math.max(backedUpSigns, checkpoint.backedUpSigns);
    }
  }
  const publishedSigns = [...publications.values()].reduce((sum, count) => sum + count, 0);
  if (backedUpSigns > publishedSigns) throw new Error('Publication history is missing for the backup cadence. Restore the publication-staging evidence.');
  return {interval: BACKUP_EVERY_SIGNS, publishedSigns, signsSinceBackup: publishedSigns - backedUpSigns};
}

function mergePhrases(active, local, glosses, selectedGlosses) {
  const result = [...active];
  const ids = new Set(active.map(phrase => phrase.id));
  for (const phrase of local) {
    if (!ids.has(phrase.id) && phrase.glossSequence.every(gloss => glosses.includes(gloss))
        && phrase.glossSequence.some(gloss => selectedGlosses.includes(gloss))) {
      result.push(phrase);
      ids.add(phrase.id);
    }
  }
  return result;
}

function pruneOldReleaseBackups(backupRoot, preserveDirectory, maximum = MAX_JSON_RELEASE_BACKUPS) {
  if (!Number.isSafeInteger(maximum) || maximum < 1) throw new Error('The JSON backup retention limit must be at least one.');
  const backups = [];
  for (const entry of fs.readdirSync(backupRoot, {withFileTypes: true})) {
    if (entry.name.startsWith('.incomplete-') || !entry.isDirectory()) continue;
    const directory = path.join(backupRoot, entry.name);
    const manifestPath = path.join(directory, 'backup-manifest.json');
    if (!fs.existsSync(manifestPath)) {
      throw new Error(`Unrecognized folder in JSON release backup directory; refusing cleanup: ${directory}`);
    }
    const backupManifest = readJson(manifestPath);
    const capturedAt = Date.parse(backupManifest.capturedAtUtc);
    if (backupManifest.schema !== 'vozual.sign-json-release-backup'
        || backupManifest.projectId !== PROJECT_ID || !Number.isFinite(capturedAt)
        || !Array.isArray(backupManifest.files)) {
      throw new Error(`Invalid JSON release backup manifest; refusing cleanup: ${manifestPath}`);
    }
    backups.push({directory, capturedAt});
  }

  const preserved = path.resolve(preserveDirectory);
  const toRemove = backups.filter(backup => path.resolve(backup.directory) !== preserved)
    .sort((left, right) => left.capturedAt - right.capturedAt)
    .slice(0, Math.max(0, backups.length - maximum));
  for (const backup of toRemove) fs.rmSync(backup.directory, {recursive: true, force: false});
  return toRemove.map(backup => backup.directory);
}

function createActiveReleaseBackup(snapshot, downloaded, backupRoot = RELEASE_BACKUPS) {
  const manifest = snapshot?.manifest;
  if (!manifest?.releaseId || !Array.isArray(manifest.signs) || !Array.isArray(manifest.phrases)
      || !Array.isArray(downloaded) || downloaded.length !== manifest.signs.length) {
    throw new Error('Cannot back up an incomplete active JSON release.');
  }

  const downloadedByGloss = new Map(downloaded.map(sign => [sign.metadata?.gloss, sign]));
  if (downloadedByGloss.size !== manifest.signs.length
      || manifest.signs.some(sign => !downloadedByGloss.has(sign.gloss))) {
    throw new Error('Downloaded JSON signs do not match the active release manifest.');
  }

  fs.mkdirSync(backupRoot, {recursive: true, mode: 0o700});
  fs.chmodSync(backupRoot, 0o700);
  const temporaryDirectory = fs.mkdtempSync(path.join(backupRoot, '.incomplete-'));
  fs.chmodSync(temporaryDirectory, 0o700);
  const files = [];

  const save = (relativePath, value) => {
    if (path.isAbsolute(relativePath) || relativePath.split(path.sep).includes('..')) {
      throw new Error('Invalid path while writing the local JSON release backup.');
    }
    const destination = path.join(temporaryDirectory, relativePath);
    fs.mkdirSync(path.dirname(destination), {recursive: true, mode: 0o700});
    const bytes = Buffer.isBuffer(value) ? value : Buffer.from(value);
    fs.writeFileSync(destination, bytes, {flag: 'wx', mode: 0o600});
    const savedBytes = fs.readFileSync(destination);
    if (!savedBytes.equals(bytes)) throw new Error(`Local backup verification failed: ${relativePath}.`);
    files.push({path: relativePath.split(path.sep).join('/'), sizeBytes: savedBytes.length,
      sha256: createHash('sha256').update(savedBytes).digest('hex')});
  };

  try {
    save('pointer.json', `${JSON.stringify(snapshot.pointer, null, 2)}\n`);
    save('manifest.json', `${JSON.stringify(manifest, null, 2)}\n`);
    const signs = manifest.signs.map(metadata => {
      const downloadedSign = downloadedByGloss.get(metadata.gloss);
      const filename = metadata.assetName;
      if (!Buffer.isBuffer(downloadedSign.bytes) || typeof filename !== 'string'
          || path.basename(filename) !== filename || !/^[A-Za-z0-9._-]+\.motion\.json$/.test(filename)) {
        throw new Error(`Invalid motion file in active release: ${metadata.gloss}.`);
      }
      save(path.join('motions', filename), downloadedSign.bytes);
      return {id: metadata.id, data: metadata};
    });
    save('catalog.json', `${JSON.stringify({
      signs,
      phrases: manifest.phrases.map(phrase => ({id: phrase.id, data: phrase})),
    }, null, 2)}\n`);

    for (const file of files) {
      const bytes = fs.readFileSync(path.join(temporaryDirectory, file.path));
      if (bytes.length !== file.sizeBytes || createHash('sha256').update(bytes).digest('hex') !== file.sha256) {
        throw new Error(`Local backup checksum mismatch: ${file.path}.`);
      }
    }

    const capturedAt = new Date().toISOString();
    const backupManifest = {
      schema: 'vozual.sign-json-release-backup',
      formatVersion: 1,
      projectId: PROJECT_ID,
      capturedAtUtc: capturedAt,
      activeReleaseId: manifest.releaseId,
      activeReleaseVersion: manifest.version,
      activePointerUpdateTime: snapshot.pointer?.updateTime ?? null,
      signs: manifest.signs.length,
      phrases: manifest.phrases.length,
      files,
    };
    save('backup-manifest.json', `${JSON.stringify(backupManifest, null, 2)}\n`);

    const timestamp = capturedAt.replace(/[:.]/g, '-');
    const backupDirectory = path.join(backupRoot,
      `${timestamp}-${manifest.releaseId}-${randomBytes(4).toString('hex')}`);
    fs.renameSync(temporaryDirectory, backupDirectory);
    const prunedBackups = pruneOldReleaseBackups(backupRoot, backupDirectory);
    return {directory: backupDirectory, releaseId: manifest.releaseId,
      version: manifest.version, signs: manifest.signs.length, phrases: manifest.phrases.length,
      files: files.length, prunedBackups};
  } catch (error) {
    fs.rmSync(temporaryDirectory, {recursive: true, force: true});
    throw error;
  }
}

function stageRelease(snapshot, downloaded, local, selectedGlosses, version, directory) {
  const motions = path.join(directory, 'motions');
  fs.mkdirSync(motions);
  const selected = new Map(local.signs.map(sign => [sign.metadata.gloss, sign]));
  const signs = downloaded.map(sign => selected.get(sign.metadata.gloss) ?? sign);
  for (const sign of local.signs) {
    if (!signs.some(item => item.metadata.gloss === sign.metadata.gloss)) signs.push(sign);
  }
  const glosses = signs.map(sign => sign.metadata.gloss);
  const phrases = mergePhrases(snapshot.manifest.phrases, local.phrases, glosses, selectedGlosses);
  for (const sign of signs) {
    const filename = `${sign.metadata.gloss.toLocaleLowerCase('es-CO')}.motion.json`;
    if (path.basename(filename) !== filename) throw new Error('Unsafe motion filename.');
    fs.writeFileSync(path.join(motions, filename), sign.bytes);
  }
  const catalogPath = path.join(directory, 'catalog.json');
  writeJson(catalogPath, {
    signs: signs.map(sign => ({id: sign.metadata.id, data: sign.metadata})),
    phrases: phrases.map(phrase => ({id: phrase.id, data: phrase})),
  });
  const releaseId = `lsc-co-json-v${version}`;
  const inputs = {motionDirectory: motions, catalogPath};
  const release = buildRelease(releaseId, version, glosses, inputs);
  for (const previous of snapshot.manifest.signs) {
    if (!selectedGlosses.includes(previous.gloss)
        && !sameSign(previous, release.manifest.signs.find(sign => sign.gloss === previous.gloss))) {
      throw new Error(`Existing live sign changed unexpectedly: ${previous.gloss}.`);
    }
  }
  for (const phrase of snapshot.manifest.phrases) {
    if (!isDeepStrictEqual(phrase, release.manifest.phrases.find(item => item.id === phrase.id))) {
      throw new Error(`Existing live phrase changed unexpectedly: ${phrase.id}.`);
    }
  }
  for (const sign of local.signs) {
    if (!sameSign(sign.metadata, release.manifest.signs.find(item => item.gloss === sign.metadata.gloss))) {
      throw new Error(`Staged JSON differs from the approved source: ${sign.metadata.gloss}.`);
    }
  }
  return {release, inputs, glosses};
}

async function chooseVersion(client, currentVersion) {
  for (let version = currentVersion + 1; version <= currentVersion + 100; version++) {
    const existing = await client.document(`signJsonReleases/lsc-co-json-v${version}`, {authenticated: true, allowMissing: true});
    if (!existing) return version;
  }
  throw new Error('No unused release ID found in the next 100 versions.');
}

async function publishApprovedSigns(options, dependencies = {}) {
  const log = dependencies.log ?? (message => process.stdout.write(`[publish:sign] ${message}\n`));
  const localLoader = dependencies.loadLocal ?? loadLocal;
  const validate = dependencies.validate ?? runValidation;
  const publisher = dependencies.publish ?? publish;
  let token;
  const getToken = dependencies.getToken ?? (() => (token ??= accessToken()));
  const client = dependencies.client ?? createJsonReleaseClient({getToken});
  const root = dependencies.reportsRoot ?? REPORTS;
  fs.mkdirSync(root, {recursive: true});
  fs.chmodSync(root, 0o700);
  const directory = fs.mkdtempSync(path.join(root, 'run-'));
  function finish(result) {
    const summary = {...result, projectId: PROJECT_ID, glosses: options.glosses, evidenceDirectory: directory};
    writeJson(path.join(directory, 'result.json'), summary);
    return summary;
  }
  async function backUpIfDue(snapshot, force = false) {
    const progress = backupCadenceProgress(root);
    if (!force && progress.signsSinceBackup < BACKUP_EVERY_SIGNS) return progress;
    log(`Backing up ${snapshot.manifest.releaseId} after ${progress.signsSinceBackup} sign publications...`);
    const downloaded = await client.download(snapshot.manifest);
    await client.assertActive(snapshot);
    const backup = createActiveReleaseBackup(snapshot, downloaded, dependencies.backupRoot ?? RELEASE_BACKUPS);
    await client.assertActive(snapshot);
    writeJson(path.join(directory, 'backup-cadence.json'), {
      backedUpSigns: progress.publishedSigns,
      releaseId: snapshot.manifest.releaseId,
      backupDirectory: backup.directory,
    });
    log(`Saved verified active-release backup to ${backup.directory}`);
    if (backup.prunedBackups.length) log(`Retention removed ${backup.prunedBackups.length} older JSON release backup(s).`);
    return {...progress, signsSinceBackup: 0, backup};
  }
  try {
    const snapshot = await client.active();
    writeJson(path.join(directory, 'active-before.json'), snapshot);
    for (const gloss of options.glosses) {
      if (options.verifyOnly && !snapshot.manifest.signs.some(sign => sign.gloss === gloss)) throw new Error(`${gloss} is not in the active JSON release.`);
    }
    if (options.verifyOnly) {
      log(`Verifying ${snapshot.manifest.releaseId}...`);
      const verification = await client.verify(snapshot.manifest, options.glosses);
      await client.assertActive(snapshot);
      return finish({status: 'verified', ...verification});
    }
    if (options.backupOnly) {
      const progress = await backUpIfDue(snapshot, true);
      return finish({status: 'backup-created', ...progress.backup});
    }
    const local = localLoader(options.glosses);
    assertPublicationDates(local.signs, snapshot.manifest.signs);
    const availableGlosses = Array.from(new Set([...snapshot.manifest.signs.map(sign => sign.gloss), ...options.glosses]));
    const phrases = mergePhrases(snapshot.manifest.phrases, local.phrases, availableGlosses, options.glosses);
    dependencies.checkReview?.({snapshot, local, phrases});
    const unchanged = phrases.length === snapshot.manifest.phrases.length
      && local.signs.every(sign => sameSign(sign.metadata, snapshot.manifest.signs.find(item => item.gloss === sign.metadata.gloss)));
    if (unchanged) {
      log('Requested signs are already current; verifying without creating a release.');
      const verification = await client.verify(snapshot.manifest, options.glosses);
      await client.assertActive(snapshot);
      const backupCadence = await backUpIfDue(snapshot);
      return finish({status: 'already-current', ...verification, backupCadence});
    }
    if (!options.dryRun) await backUpIfDue(snapshot);
    validate(directory, log);
    const checked = localLoader(options.glosses);
    if (!isDeepStrictEqual(checked.signs.map(sign => sign.metadata), local.signs.map(sign => sign.metadata))
        || !isDeepStrictEqual(checked.phrases, local.phrases)) {
      throw new Error('Local approved sources changed during validation; run publication again.');
    }
    log('Downloading and preserving the active JSON signs and phrases...');
    const downloaded = await client.download(snapshot.manifest);
    const version = await chooseVersion(client, snapshot.manifest.version);
    const staged = stageRelease(snapshot, downloaded, local, options.glosses, version, directory);
    writeJson(path.join(directory, 'dry-run-manifest.json'), staged.release.manifest);
    await client.assertActive(snapshot);
    if (options.dryRun) return finish({status: 'dry-run', releaseId: staged.release.manifest.releaseId, version, signs: staged.glosses.length, phrases: staged.release.phrases.length});
    const countedGlosses = local.signs.filter(sign => !sameSign(sign.metadata,
      snapshot.manifest.signs.find(previous => previous.gloss === sign.metadata.gloss)))
      .map(sign => sign.metadata.gloss);
    log(`Uploading ${staged.release.manifest.releaseId} (${staged.glosses.length} signs)...`);
    await publisher(staged.release.manifest.releaseId, version, staged.glosses, false, {
      ...staged.inputs,
      accessTokenProvider: getToken,
      expectedPointerUpdateTime: snapshot.pointer.updateTime,
      beforeActivate: async uploaded => {
        log('Verifying uploaded JSON and fallback chunks before activation...');
        const verification = await client.verify(uploaded.manifest, uploaded.manifest.signs.map(sign => sign.gloss));
        writeJson(path.join(directory, 'verified-before-activation.json'), verification);
      },
      onPublished: summary => writeJson(path.join(directory, 'publication.json'), {...summary, countedGlosses}),
    });
    const active = await client.active();
    if (active.manifest.releaseId !== staged.release.manifest.releaseId) throw new Error('The published release is no longer active; inspect the saved evidence.');
    log('Verifying the active pointer and downloaded JSON...');
    const verification = await client.verify(staged.release.manifest, options.glosses);
    await client.assertActive(active);
    const backupCadence = await backUpIfDue(active);
    log(`Backup cadence: ${backupCadence.signsSinceBackup}/${BACKUP_EVERY_SIGNS} changed or new signs.`);
    return finish({status: 'published', ...verification, backupCadence});
  } catch (error) {
    writeJson(path.join(directory, 'error.json'), {message: error.message, at: new Date().toISOString()});
    throw new Error(`${error.message}\nEvidence: ${directory}`, {cause: error});
  }
}

if (require.main === module) {
  (async () => {
    const options = parseArguments(process.argv.slice(2));
    if (options.help) {
      process.stdout.write('Usage: npm run publish:sign -- GLOSS [GLOSS ...] [--dry-run]\n       npm run publish:sign -- --backup-only\n       npm run publish:sign -- --verify-only [GLOSS ...]\nRequires recorded owner approval and gcloud credentials for publishing. The active release is backed up after every 20 new or changed sign publications. --backup-only saves an immediate backup and resets the interval.\n');
      return;
    }
    const project = readJson(path.join(MOBILE_ROOT, '../.firebaserc')).projects.default;
    if (project !== PROJECT_ID) throw new Error(`Expected Firebase project ${PROJECT_ID}; repository selects ${project}.`);
    const result = await publishApprovedSigns(options);
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  })().catch(error => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });
}

module.exports = {assertApproved, assertPublicationDates, backupCadenceProgress, chooseVersion, createActiveReleaseBackup, loadLocal, mergePhrases, parseArguments, pruneOldReleaseBackups, publishApprovedSigns, sameSign, stageRelease};
