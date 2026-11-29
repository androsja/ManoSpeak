/* eslint-env node, es2022 */
/* global AbortSignal */
'use strict';

const crypto = require('node:crypto');
const zlib = require('node:zlib');
const {isDeepStrictEqual} = require('node:util');
const {PROJECT_ID} = require('./publish-json-motion-release.cjs');

const POINTER_PATH = 'signJsonReleasePointers/lsc-co';
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

function plainValue(value) {
  if ('nullValue' in value) return null;
  for (const key of ['stringValue', 'booleanValue', 'doubleValue']) {
    if (key in value) return value[key];
  }
  if ('integerValue' in value) return Number(value.integerValue);
  if (value.arrayValue) return (value.arrayValue.values ?? []).map(plainValue);
  if (value.mapValue) return plainDocument({fields: value.mapValue.fields});
  throw new Error('Unsupported Firestore value in JSON release.');
}

function plainDocument(document) {
  return Object.fromEntries(Object.entries(document.fields ?? {}).map(([key, value]) => [key, plainValue(value)]));
}

function safeId(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value)) {
    throw new Error('Invalid JSON release or sign ID.');
  }
  return value;
}

function validateManifest(manifest) {
  if (manifest?.schema !== 'vozual.sign-json-release' || manifest.languageId !== 'lsc-co'
      || manifest.published !== true || !Number.isSafeInteger(manifest.version) || manifest.version < 1
      || !Array.isArray(manifest.signs) || !Array.isArray(manifest.phrases)) {
    throw new Error('Invalid published JSON release manifest.');
  }
  safeId(manifest.releaseId);
  const ids = new Set();
  const glosses = new Set();
  for (const sign of manifest.signs) {
    safeId(sign.id);
    if (ids.has(sign.id) || glosses.has(sign.gloss) || typeof sign.gloss !== 'string'
        || !sign.gloss.trim() || sign.approved !== true || sign.compiled !== true || sign.published !== true
        || !/^[a-f0-9]{64}$/.test(sign.sha256) || !/^[a-f0-9]{64}$/.test(sign.profileSha256)
        || !Number.isSafeInteger(sign.sizeBytes) || sign.sizeBytes <= 0
        || !Array.isArray(sign.speechAliases) || !sign.speechAliases.length
        || sign.speechAliases.some(alias => typeof alias !== 'string' || !alias.trim())
        || !Number.isSafeInteger(sign.jsonChunkCount) || sign.jsonChunkCount < 1) {
      throw new Error(`Invalid JSON sign metadata: ${sign.gloss ?? sign.id}.`);
    }
    ids.add(sign.id);
    glosses.add(sign.gloss);
  }
  const phraseIds = new Set();
  for (const phrase of manifest.phrases) {
    if (!phrase?.id || phraseIds.has(phrase.id) || !Array.isArray(phrase.glossSequence)
        || phrase.glossSequence.length === 0 || phrase.glossSequence.some(gloss => !glosses.has(gloss))) {
      throw new Error('Invalid or duplicate phrase in JSON release.');
    }
    phraseIds.add(phrase.id);
  }
  return manifest;
}

function createJsonReleaseClient({request = fetch, getToken} = {}) {
  const base = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/`;

  async function document(documentPath, {allowMissing = false, authenticated = false} = {}) {
    const response = await request(base + documentPath, {
      ...(authenticated ? {headers: {Authorization: `Bearer ${getToken()}`}} : {}),
      signal: AbortSignal.timeout(30000),
    });
    if (allowMissing && response.status === 404) return null;
    if (!response.ok) throw new Error(`JSON release read failed: ${documentPath} (HTTP ${response.status}).`);
    const raw = await response.json();
    return {data: plainDocument(raw), updateTime: raw.updateTime};
  }

  async function active() {
    const pointer = await document(POINTER_PATH);
    const data = pointer.data;
    if (data.schema !== 'vozual.sign-json-release-pointer' || data.languageId !== 'lsc-co'
        || data.published !== true || !pointer.updateTime || !Number.isSafeInteger(data.version)) {
      throw new Error('Invalid active JSON release pointer.');
    }
    const manifest = validateManifest((await document(`signJsonReleases/${safeId(data.releaseId)}`)).data);
    if (manifest.releaseId !== data.releaseId || manifest.version !== data.version) {
      throw new Error('Active JSON pointer and manifest disagree.');
    }
    return {pointer, manifest};
  }

  async function chunks(releaseId, sign, compressed) {
    const count = compressed ? sign.jsonCompressedChunkCount : sign.jsonChunkCount;
    if (!Number.isSafeInteger(count) || count < 1) throw new Error(`Invalid chunk count for ${sign.gloss}.`);
    const parts = [];
    for (let index = 0; index < count; index++) {
      const folder = compressed ? 'compressedChunks' : 'chunks';
      const chunk = (await document(`signJsonReleases/${safeId(releaseId)}/motions/${safeId(sign.id)}/${folder}/${String(index).padStart(4, '0')}`)).data;
      if (chunk.releaseId !== releaseId || chunk.signId !== sign.id || chunk.index !== index
          || chunk.count !== count || chunk.sha256 !== sign.sha256
          || typeof chunk.contentBase64 !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(chunk.contentBase64)) {
        throw new Error(`Invalid chunk envelope for ${sign.gloss}.`);
      }
      parts.push(chunk.contentBase64);
    }
    const bytes = Buffer.from(parts.join(''), 'base64');
    return compressed ? zlib.gunzipSync(bytes, {maxOutputLength: sign.sizeBytes}) : bytes;
  }

  async function readSign(releaseId, sign, verifyFallback = false) {
    const bytes = await chunks(releaseId, sign, sign.jsonCompression === 'gzip');
    if (bytes.length !== sign.sizeBytes || hash(bytes) !== sign.sha256) {
      throw new Error(`JSON content size/hash mismatch for ${sign.gloss}.`);
    }
    const motion = JSON.parse(bytes.toString('utf8'));
    if (!Array.isArray(motion.frames) || motion.frames.length < 2
        || hash(Buffer.from(JSON.stringify(motion.avatarProfile ?? {}))) !== sign.profileSha256) {
      throw new Error(`JSON motion/profile mismatch for ${sign.gloss}.`);
    }
    if (verifyFallback && sign.jsonCompression === 'gzip') {
      const fallback = await chunks(releaseId, sign, false);
      if (!fallback.equals(bytes)) throw new Error(`Fallback chunks differ for ${sign.gloss}.`);
    }
    return {metadata: sign, bytes, motion};
  }

  async function download(manifest, fallbackGlosses = []) {
    validateManifest(manifest);
    const results = Array(manifest.signs.length);
    let next = 0;
    async function worker() {
      while (next < manifest.signs.length) {
        const index = next++;
        const sign = manifest.signs[index];
        results[index] = await readSign(manifest.releaseId, sign, fallbackGlosses.includes(sign.gloss));
      }
    }
    await Promise.all(Array.from({length: Math.min(4, results.length)}, worker));
    return results;
  }

  async function verify(manifest, fallbackGlosses = []) {
    const remote = validateManifest((await document(`signJsonReleases/${safeId(manifest.releaseId)}`)).data);
    if (!isDeepStrictEqual(remote.signs, manifest.signs) || !isDeepStrictEqual(remote.phrases, manifest.phrases)) {
      throw new Error('Published JSON manifest differs from the prepared release.');
    }
    const verified = await download(remote, fallbackGlosses);
    return {releaseId: remote.releaseId, version: remote.version, signs: verified.length, phrases: remote.phrases.length};
  }

  async function assertActive(snapshot) {
    const pointer = await document(POINTER_PATH);
    if (pointer.updateTime !== snapshot.pointer.updateTime || !isDeepStrictEqual(pointer.data, snapshot.pointer.data)) {
      throw new Error('The active JSON release changed; run publication again.');
    }
  }

  return {document, active, download, verify, assertActive};
}

module.exports = {POINTER_PATH, createJsonReleaseClient, hash, plainDocument, validateManifest};
