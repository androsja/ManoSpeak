/* eslint-env node, es2022 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {isDeepStrictEqual} = require('node:util');
const {buildPublishedSigns} = require('./build-published-signs');
const {PROJECT_ID, accessToken, buildRelease, publish} = require('./publish-json-motion-release.cjs');
const {createJsonReleaseClient} = require('./json-release-client.cjs');

const MOBILE_ROOT = path.resolve(__dirname, '..');
const MOTIONS = path.join(MOBILE_ROOT, 'assets/motions');
const REPORTS = path.join(MOBILE_ROOT, 'build/json-publications');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const writeJson = (file, value) => fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
const normalize = value => String(value).trim().normalize('NFC').toLocaleUpperCase('es-CO');

function parseArguments(argv) {
  const options = {glosses: [], dryRun: false, verifyOnly: false, help: false};
  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index];
    if (argument === '--dry-run') options.dryRun = true;
    else if (argument === '--verify-only') options.verifyOnly = true;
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
  if (!options.help && !options.verifyOnly && options.glosses.length === 0) throw new Error('Specify an approved sign, for example: npm run publish:sign -- ENERO');
  if (options.verifyOnly && options.dryRun) throw new Error('Use either --verify-only or --dry-run.');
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
    'categories', 'lexicalClass', 'verbType', 'requiresSubjectMarker', 'publicationStatus', 'reviewScope']
    .every(key => isDeepStrictEqual(left[key], right[key]));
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
  const directory = fs.mkdtempSync(path.join(root, 'run-'));
  function finish(result) {
    const summary = {...result, projectId: PROJECT_ID, glosses: options.glosses, evidenceDirectory: directory};
    writeJson(path.join(directory, 'result.json'), summary);
    return summary;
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
    const local = localLoader(options.glosses);
    const availableGlosses = Array.from(new Set([...snapshot.manifest.signs.map(sign => sign.gloss), ...options.glosses]));
    const phrases = mergePhrases(snapshot.manifest.phrases, local.phrases, availableGlosses, options.glosses);
    const unchanged = phrases.length === snapshot.manifest.phrases.length
      && local.signs.every(sign => sameSign(sign.metadata, snapshot.manifest.signs.find(item => item.gloss === sign.metadata.gloss)));
    if (unchanged) {
      log('Requested signs are already current; verifying without creating a release.');
      const verification = await client.verify(snapshot.manifest, options.glosses);
      await client.assertActive(snapshot);
      return finish({status: 'already-current', ...verification});
    }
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
      onPublished: summary => writeJson(path.join(directory, 'publication.json'), summary),
    });
    const active = await client.active();
    if (active.manifest.releaseId !== staged.release.manifest.releaseId) throw new Error('The published release is no longer active; inspect the saved evidence.');
    log('Verifying the active pointer and downloaded JSON...');
    const verification = await client.verify(staged.release.manifest, options.glosses);
    await client.assertActive(active);
    return finish({status: 'published', ...verification});
  } catch (error) {
    writeJson(path.join(directory, 'error.json'), {message: error.message, at: new Date().toISOString()});
    throw new Error(`${error.message}\nEvidence: ${directory}`, {cause: error});
  }
}

if (require.main === module) {
  (async () => {
    const options = parseArguments(process.argv.slice(2));
    if (options.help) {
      process.stdout.write('Usage: npm run publish:sign -- GLOSS [GLOSS ...] [--dry-run]\n       npm run publish:sign -- --verify-only [GLOSS ...]\nRequires recorded owner approval and gcloud credentials. Publishes by default; --dry-run never writes to Firebase.\n');
      return;
    }
    const project = readJson(path.join(MOBILE_ROOT, '../.firebaserc')).projects.default;
    if (project !== PROJECT_ID) throw new Error(`Expected Firebase project ${PROJECT_ID}; repository selects ${project}.`);
    const result = await publishApprovedSigns(options);
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  })().catch(error => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });
}

module.exports = {assertApproved, chooseVersion, loadLocal, mergePhrases, parseArguments, publishApprovedSigns, sameSign, stageRelease};
