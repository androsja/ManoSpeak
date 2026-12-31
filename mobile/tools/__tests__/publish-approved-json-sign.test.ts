import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const {buildRelease, publish} = require('../publish-json-motion-release.cjs');
const {createJsonReleaseClient} = require('../json-release-client.cjs');
const {
  assertApproved, assertPublicationDates, backupCadenceProgress, chooseVersion, mergePhrases, parseArguments, publishApprovedSigns, sameSign, stageRelease,
} = require('../publish-approved-json-sign.cjs');

const hash = (value: string | Buffer) => crypto.createHash('sha256').update(value).digest('hex');
const approvedAt = '2026-11-29T19:00:00.000Z';
const updateTime = '2026-11-29T19:01:00.123456Z';

function field(value: unknown): object {
  if (value === null) return {nullValue: null};
  if (typeof value === 'string') return {stringValue: value};
  if (typeof value === 'boolean') return {booleanValue: value};
  if (typeof value === 'number') return {integerValue: String(value)};
  if (Array.isArray(value)) return {arrayValue: {values: value.map(field)}};
  return {mapValue: {fields: Object.fromEntries(Object.entries(value as object).map(([key, item]) => [key, field(item)]))}};
}

function document(value: object) {
  return {fields: Object.fromEntries(Object.entries(value).map(([key, item]) => [key, field(item)])), updateTime};
}

function response(value: object, status = 200) {
  return {ok: status >= 200 && status < 300, status,
    json: async () => value, text: async () => JSON.stringify(value)} as Response;
}

type Fixture = ReturnType<typeof fixture>;
function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vozual-approved-json-'));
  const motionDirectory = path.join(root, 'motions');
  const catalogPath = path.join(root, 'catalog.json');
  fs.mkdirSync(motionDirectory);
  const profile = {activeHand: 'right', rigRightPalmScaleMin: 1};
  const approval = {status: 'approved', approvedBy: 'project_owner', approvedAt};
  const motion = {version: 2, fps: 30, layout: 'pose33_left21_right21_face468',
    publicationReview: approval, avatarProfile: profile,
    frames: [{bodyHands: [[0.2, 0.5, -0.2]], face: []}, {bodyHands: [[0.2, 0.5, -0.2]], face: []}]};
  const signs = ['HOLA', 'ENERO'].map(gloss => {
    fs.writeFileSync(path.join(motionDirectory, `${gloss.toLowerCase()}.motion.json`), JSON.stringify(motion));
    return {id: `lsc-co-${gloss.toLowerCase()}`, data: {gloss, profileSha256: hash(JSON.stringify(profile)),
      speechAliases: [gloss.toLowerCase()], categories: ['tiempo_lugares'], lexicalClass: 'noun',
      verbType: 'none', requiresSubjectMarker: false, approved: true, compiled: true}};
  });
  fs.writeFileSync(catalogPath, JSON.stringify({signs, phrases: []}));
  const inputs = {motionDirectory, catalogPath};
  const release = buildRelease('lsc-co-json-v5', 5, ['HOLA', 'ENERO'], inputs);
  const pointer = {data: {schema: 'vozual.sign-json-release-pointer', languageId: 'lsc-co',
    releaseId: release.manifest.releaseId, version: 5, published: true}, updateTime};
  const snapshot = {pointer, manifest: release.manifest};
  const downloaded = release.signs.map((sign: {metadata: {gloss: string}; chunks: string[]}) => {
    const bytes = Buffer.from(sign.chunks.join(''), 'base64');
    return {metadata: sign.metadata, bytes, motion: JSON.parse(bytes.toString('utf8'))};
  });
  const local = {signs: downloaded.filter((sign: {metadata: {gloss: string}}) => sign.metadata.gloss === 'ENERO'), phrases: []};
  return {root, motion, approval, inputs, release, snapshot, downloaded, local};
}

function remoteDocuments(test: Fixture) {
  const docs = new Map<string, ReturnType<typeof document>>();
  docs.set('signJsonReleasePointers/lsc-co', document(test.snapshot.pointer.data));
  docs.set(`signJsonReleases/${test.release.manifest.releaseId}`, document(test.release.manifest));
  for (const sign of test.release.signs) {
    for (const [folder, parts] of [['compressedChunks', sign.compressedChunks]] as Array<[string, string[]]>) {
      parts.forEach((contentBase64, index) => docs.set(
        `signJsonReleases/${test.release.manifest.releaseId}/motions/${sign.metadata.id}/${folder}/${String(index).padStart(4, '0')}`,
        document({releaseId: test.release.manifest.releaseId, signId: sign.metadata.id,
          index, count: parts.length, sha256: sign.metadata.sha256, contentBase64}),
      ));
    }
  }
  return docs;
}

describe('approved JSON sign publication command', () => {
  let test: Fixture;
  beforeEach(() => { test = fixture(); });
  afterEach(() => { jest.restoreAllMocks(); fs.rmSync(test.root, {recursive: true, force: true}); });

  it('publishes by default, normalizes quoted glosses, and rejects ambiguous arguments', () => {
    expect(parseArguments(['enero', 'ÉL', '--gloss', 'ENERO'])).toEqual({
      glosses: ['ENERO', 'ÉL'], dryRun: false, verifyOnly: false, backupOnly: false, help: false,
    });
    expect(parseArguments(['--verify-only']).verifyOnly).toBe(true);
    expect(parseArguments(['enero', '--dry-run']).dryRun).toBe(true);
    expect(() => parseArguments([])).toThrow('Specify an approved sign');
    expect(() => parseArguments(['--gloss', '--dry-run'])).toThrow('--gloss needs');
    expect(() => parseArguments(['../enero'])).toThrow('Invalid sign gloss');
    expect(() => parseArguments(['ENERO', '--yes'])).toThrow('Unknown option');
    expect(() => parseArguments(['--verify-only', '--dry-run'])).toThrow('either');
  });

  it('rejects drafts and missing catalog approval rather than inventing approval', () => {
    const entry = {motion: {clip: 'ENERO', published: true},
      review: {status: 'approved', ownerApproval: test.approval}};
    expect(() => assertApproved('ENERO', test.motion, entry, ['ENERO'])).not.toThrow();
    expect(() => assertApproved('ENERO', {...test.motion, publicationReview: {status: 'draft'}}, entry, ['ENERO'])).toThrow('needs an approved motion');
    expect(() => assertApproved('ENERO', test.motion, {...entry, review: {status: 'approved'}}, ['ENERO'])).toThrow('needs an approved motion');
    expect(() => assertApproved('ENERO', test.motion, entry, [])).toThrow('published_signs');
  });

  it('refuses to upload a new sign without a valid publication date', async () => {
    const [sign] = test.local.signs;
    const dated = (publishedAt?: string) => [{...sign, metadata: {...sign.metadata, publishedAt}}];
    expect(() => assertPublicationDates(dated(), [])).toThrow('Missing publication date for new signs: ENERO');
    expect(() => assertPublicationDates(dated('ayer'), [])).toThrow('Missing publication date');
    expect(() => assertPublicationDates(dated(approvedAt), [])).not.toThrow();
    expect(() => assertPublicationDates(dated(), test.snapshot.manifest.signs)).not.toThrow();

    const manifest = {...test.snapshot.manifest, signs: test.snapshot.manifest.signs.filter((item: {gloss: string}) => item.gloss !== 'ENERO')};
    const client = {active: jest.fn().mockResolvedValue({...test.snapshot, manifest})};
    const validate = jest.fn(); const publisher = jest.fn();
    await expect(publishApprovedSigns(parseArguments(['ENERO']), {
      client, validate, publish: publisher, loadLocal: () => test.local, reportsRoot: path.join(test.root, 'reports'), log: jest.fn(),
    })).rejects.toThrow('Missing publication date');
    expect(validate).not.toHaveBeenCalled(); expect(publisher).not.toHaveBeenCalled();
  });

  it('retains remote motions despite unrelated local edits and replaces only the requested sign', () => {
    const changed = {...test.motion, description: 'Updated owner-approved hand.'};
    fs.writeFileSync(path.join(test.inputs.motionDirectory, 'enero.motion.json'), JSON.stringify(changed));
    fs.writeFileSync(path.join(test.inputs.motionDirectory, 'hola.motion.json'), JSON.stringify({...test.motion, description: 'Unrequested local edit.'}));
    const candidate = buildRelease('candidate', 1, ['ENERO'], test.inputs).signs[0];
    const bytes = Buffer.from(candidate.chunks.join(''), 'base64');
    const local = {signs: [{metadata: candidate.metadata, bytes}], phrases: []};
    const directory = path.join(test.root, 'staging'); fs.mkdirSync(directory);
    const staged = stageRelease(test.snapshot, test.downloaded, local, ['ENERO'], 6, directory);
    expect(staged.glosses).toEqual(['HOLA', 'ENERO']);
    expect(sameSign(test.release.signs[0].metadata, staged.release.signs[0].metadata)).toBe(true);
    expect(staged.release.signs[1].metadata.sha256).toBe(hash(bytes));
    expect(staged.release.signs[1].metadata.sha256).not.toBe(test.release.signs[1].metadata.sha256);
  });

  it('retains existing phrases exactly and adds only new phrases involving selected signs', () => {
    const old = {id: 'hola', glossSequence: ['HOLA'], spanish: 'Hola.'};
    const added = {id: 'hola-enero', glossSequence: ['HOLA', 'ENERO'], spanish: 'Hola, enero.'};
    expect(mergePhrases([old], [{...old, spanish: 'Unrequested change.'}, added,
      {id: 'missing', glossSequence: ['ENERO', 'FALTA']}, {id: 'other', glossSequence: ['HOLA']}],
    ['HOLA', 'ENERO'], ['ENERO'])).toEqual([old, added]);
  });

  it('skips immutable release IDs left by interrupted uploads', async () => {
    const client = {document: jest.fn().mockResolvedValueOnce({data: {version: 6}}).mockResolvedValueOnce(null)};
    await expect(chooseVersion(client, 5)).resolves.toBe(7);
    expect(client.document).toHaveBeenLastCalledWith('signJsonReleases/lsc-co-json-v7', {authenticated: true, allowMissing: true});
  });

  it('verifies an unchanged sign without validation, credentials, or publication', async () => {
    const client = {active: jest.fn().mockResolvedValue(test.snapshot), verify: jest.fn().mockResolvedValue({releaseId: 'lsc-co-json-v5', signs: 2}), assertActive: jest.fn()};
    const validate = jest.fn(); const publisher = jest.fn(); const getToken = jest.fn();
    const result = await publishApprovedSigns(parseArguments(['ENERO']), {
      client, validate, publish: publisher, getToken, loadLocal: () => test.local, reportsRoot: path.join(test.root, 'reports'), log: jest.fn(),
    });
    expect(result.status).toBe('already-current');
    expect(client.verify).toHaveBeenCalledWith(test.release.manifest);
    expect(validate).not.toHaveBeenCalled(); expect(publisher).not.toHaveBeenCalled(); expect(getToken).not.toHaveBeenCalled();
    expect(fs.existsSync(path.join(result.evidenceDirectory, 'result.json'))).toBe(true);
  });

  it('aborts before downloading or uploading when a required validation gate fails', async () => {
    const local = {signs: [{...test.local.signs[0], metadata: {...test.local.signs[0].metadata, sha256: 'b'.repeat(64)}}], phrases: []};
    const client = {active: jest.fn().mockResolvedValue(test.snapshot), download: jest.fn()};
    const publisher = jest.fn();
    await expect(publishApprovedSigns(parseArguments(['ENERO']), {
      client, publish: publisher, loadLocal: () => local, reportsRoot: path.join(test.root, 'reports'), log: jest.fn(),
      validate: () => { throw new Error('fixture lint failed'); },
    })).rejects.toThrow('fixture lint failed');
    expect(publisher).not.toHaveBeenCalled(); expect(client.download).not.toHaveBeenCalled();
  });

  it('validates and stages a changed sign in dry-run mode without calling the publisher', async () => {
    fs.writeFileSync(path.join(test.inputs.motionDirectory, 'enero.motion.json'), JSON.stringify({...test.motion, description: 'Approved update.'}));
    const sign = buildRelease('candidate', 1, ['ENERO'], test.inputs).signs[0];
    const local = {signs: [{metadata: sign.metadata, bytes: Buffer.from(sign.chunks.join(''), 'base64')}], phrases: []};
    const client = {active: jest.fn().mockResolvedValue(test.snapshot), download: jest.fn().mockResolvedValue(test.downloaded),
      document: jest.fn().mockResolvedValue(null), assertActive: jest.fn()};
    const publisher = jest.fn(); const validate = jest.fn();
    const result = await publishApprovedSigns(parseArguments(['ENERO', '--dry-run']), {
      client, publish: publisher, validate, loadLocal: () => local, reportsRoot: path.join(test.root, 'reports'), log: jest.fn(),
    });
    expect(result.status).toBe('dry-run'); expect(result.version).toBe(6);
    expect(validate).toHaveBeenCalledTimes(1); expect(publisher).not.toHaveBeenCalled();
    expect(fs.existsSync(path.join(result.evidenceDirectory, 'dry-run-manifest.json'))).toBe(true);
    expect(backupCadenceProgress(path.join(test.root, 'reports')).signsSinceBackup).toBe(0);
  });

  it('does not discard a new reviewed phrase when the requested sign is already current', async () => {
    const local = {...test.local, phrases: [{id: 'lsc-co-hola-enero', languageId: 'lsc-co', version: 1,
      spanish: 'Hola, enero.', glossSequence: ['HOLA', 'ENERO'], releaseSha256: hash('phrase'), approved: true, published: true}]};
    const client = {active: jest.fn().mockResolvedValue(test.snapshot), download: jest.fn().mockResolvedValue(test.downloaded),
      document: jest.fn().mockResolvedValue(null), assertActive: jest.fn()};
    const validate = jest.fn();
    const result = await publishApprovedSigns(parseArguments(['ENERO', '--dry-run']), {
      client, validate, loadLocal: () => local, reportsRoot: path.join(test.root, 'reports'), log: jest.fn(),
    });
    expect(result.status).toBe('dry-run'); expect(result.phrases).toBe(1);
    expect(validate).toHaveBeenCalledTimes(1);
  });

  it.each([0, 19])('publishes a changed sign with %i earlier sign publications and backs up only at 20', async earlierCount => {
    const reportsRoot = path.join(test.root, 'reports');
    const backupRoot = path.join(test.root, 'backups');
    const priorRun = path.join(reportsRoot, 'run-prior');
    fs.mkdirSync(priorRun, {recursive: true});
    fs.writeFileSync(path.join(priorRun, 'publication.json'), JSON.stringify({
      published: true, releasePath: 'signJsonReleases/earlier',
      countedGlosses: Array.from({length: earlierCount}, (_, index) => `SIGN${index}`),
    }));
    fs.writeFileSync(path.join(test.inputs.motionDirectory, 'enero.motion.json'), JSON.stringify({...test.motion, description: 'Approved update.'}));
    const sign = buildRelease('candidate', 1, ['ENERO'], test.inputs).signs[0];
    const local = {signs: [{metadata: sign.metadata, bytes: Buffer.from(sign.chunks.join(''), 'base64')}], phrases: []};
    const docs = remoteDocuments(test);
    const requests: Array<{method: string; key: string}> = [];
    let sequence = 0;
    jest.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
      const url = new URL(String(input)); const key = url.pathname.split('/documents/')[1];
      const method = init?.method ?? 'GET'; requests.push({method, key});
      if (method === 'GET') return docs.has(key) ? response(docs.get(key)!) : response({}, 404);
      const body = JSON.parse(String(init?.body));
      body.updateTime = `2026-11-29T20:00:00.${String(sequence++).padStart(6, '0')}Z`;
      if (method === 'POST') {
        const target = `${key}/${url.searchParams.get('documentId')}`;
        if (docs.has(target)) return response({}, 409);
        docs.set(target, body);
      } else if (method === 'PATCH') {
        if (url.searchParams.get('currentDocument.updateTime') !== docs.get(key)!.updateTime) return response({}, 412);
        docs.set(key, body);
      }
      return response(body);
    });
    const getToken = () => 'fixture-token';
    const client = createJsonReleaseClient({request: global.fetch, getToken});
    const result = await publishApprovedSigns(parseArguments(['ENERO']), {
      client, getToken, loadLocal: () => local, validate: jest.fn(),
      reportsRoot, backupRoot, log: jest.fn(),
    });
    expect(result).toMatchObject({status: 'published', version: 6, signs: 2, phrases: 0});
    expect(docs.get('signJsonReleasePointers/lsc-co')!.fields.version).toEqual({integerValue: '6'});
    const activation = requests.findIndex(request => request.method === 'PATCH');
    expect(requests.slice(0, activation).some(request => request.method === 'GET'
      && request.key.includes('lsc-co-json-v6/motions/lsc-co-enero/compressedChunks/0000'))).toBe(true);
    // The uncompressed copy must never be uploaded again.
    expect(requests.some(request => request.key.includes('/chunks'))).toBe(false);
    expect([...docs.keys()].some(key => key.includes('lsc-co-json-v6/') && key.includes('/chunks/'))).toBe(false);
    expect(fs.existsSync(path.join(result.evidenceDirectory, 'verified-before-activation.json'))).toBe(true);
    expect(result.backupCadence).toMatchObject({publishedSigns: earlierCount + 1,
      signsSinceBackup: earlierCount === 19 ? 0 : 1});
    expect(fs.existsSync(backupRoot)).toBe(earlierCount === 19);
    if (earlierCount === 19) {
      const backedUp = JSON.parse(fs.readFileSync(path.join(result.backupCadence.backup.directory, 'manifest.json'), 'utf8'));
      expect(backedUp.releaseId).toBe('lsc-co-json-v6');
      expect(backedUp.signs[1].sha256).toBe(sign.metadata.sha256);
    }
    const retried = await publishApprovedSigns(parseArguments(['ENERO']), {
      client, getToken, loadLocal: () => local, validate: jest.fn(), reportsRoot, backupRoot, log: jest.fn(),
    });
    expect(retried.status).toBe('already-current');
    expect(retried.backupCadence.publishedSigns).toBe(earlierCount + 1);
  });

  it('retries a due backup after a failure without uploading or counting a sign again', async () => {
    const reportsRoot = path.join(test.root, 'reports');
    const priorRun = path.join(reportsRoot, 'run-prior');
    fs.mkdirSync(priorRun, {recursive: true});
    fs.writeFileSync(path.join(priorRun, 'publication.json'), JSON.stringify({
      published: true, releasePath: 'signJsonReleases/earlier',
      countedGlosses: Array.from({length: 20}, (_, index) => `SIGN${index}`),
    }));
    const backupRoot = path.join(test.root, 'blocked-backup');
    fs.writeFileSync(backupRoot, 'fixture blocks backup directory creation');
    const publisher = jest.fn();
    const client = {active: jest.fn().mockResolvedValue(test.snapshot),
      verify: jest.fn().mockResolvedValue({releaseId: 'lsc-co-json-v5', signs: 2}),
      download: jest.fn().mockResolvedValue(test.downloaded), assertActive: jest.fn()};
    const dependencies = {client, publish: publisher, loadLocal: () => test.local,
      validate: jest.fn(), reportsRoot, backupRoot, log: jest.fn()};
    await expect(publishApprovedSigns(parseArguments(['ENERO']), dependencies)).rejects.toThrow();
    expect(backupCadenceProgress(reportsRoot).signsSinceBackup).toBe(20);
    fs.unlinkSync(backupRoot);
    const result = await publishApprovedSigns(parseArguments(['ENERO']), dependencies);
    expect(result.backupCadence).toMatchObject({publishedSigns: 20, signsSinceBackup: 0});
    expect(publisher).not.toHaveBeenCalled();
  });

  it('verifies public compressed JSON without an uncompressed copy and detects corruption', async () => {
    const docs = remoteDocuments(test);
    const request = jest.fn(async (url: string) => {
      const key = url.split('/documents/')[1];
      return docs.has(key) ? response(docs.get(key)!) : response({}, 404);
    });
    const client = createJsonReleaseClient({request});
    const active = await client.active();
    await expect(client.verify(active.manifest)).resolves.toMatchObject({signs: 2, version: 5});
    const key = `signJsonReleases/lsc-co-json-v5/motions/${test.release.signs[1].metadata.id}/compressedChunks/0000`;
    const damaged = docs.get(key)!;
    damaged.fields.contentBase64 = {stringValue: Buffer.from('damaged').toString('base64')};
    await expect(client.verify(active.manifest)).rejects.toThrow();
  });

  it('rejects a pointer that changes during verification', async () => {
    const docs = remoteDocuments(test);
    const request = jest.fn(async (url: string) => response(docs.get(url.split('/documents/')[1])!));
    const client = createJsonReleaseClient({request});
    const active = await client.active();
    docs.set('signJsonReleasePointers/lsc-co', {...document(test.snapshot.pointer.data), updateTime: '2026-11-29T20:00:00Z'});
    await expect(client.assertActive(active)).rejects.toThrow('active JSON release changed');
  });

  function mockPublisherBackend(patchStatus = 200) {
    const calls: Array<{method: string; url: string}> = [];
    jest.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input); const method = init?.method ?? 'GET'; calls.push({method, url});
      if (method === 'GET' && url.includes('signJsonReleases/')) return response({}, 404);
      if (method === 'GET') return response(document(test.snapshot.pointer.data));
      return response({}, method === 'PATCH' ? patchStatus : 200);
    });
    return calls;
  }

  it('does not activate a release whose uploaded JSON verification fails', async () => {
    const calls = mockPublisherBackend();
    await expect(publish('lsc-co-json-v6', 6, ['ENERO'], false, {...test.inputs,
      accessTokenProvider: () => 'fixture-token', expectedPointerUpdateTime: updateTime,
      beforeActivate: () => { throw new Error('uploaded bytes corrupted'); },
    })).rejects.toThrow('uploaded bytes corrupted');
    expect(calls.some(call => call.method === 'POST')).toBe(true);
    expect(calls.some(call => call.method === 'PATCH')).toBe(false);
  });

  it('rejects a changed pointer before writing any release documents', async () => {
    const calls = mockPublisherBackend();
    await expect(publish('lsc-co-json-v6', 6, ['ENERO'], false, {...test.inputs,
      accessTokenProvider: () => 'fixture-token', expectedPointerUpdateTime: 'older-time',
    })).rejects.toThrow('pointer changed during preparation');
    expect(calls.every(call => call.method === 'GET')).toBe(true);
  });

  it('uses an update-time precondition so a concurrent publisher cannot be overwritten', async () => {
    const calls = mockPublisherBackend(412); const beforeActivate = jest.fn();
    await expect(publish('lsc-co-json-v6', 6, ['ENERO'], false, {...test.inputs,
      accessTokenProvider: () => 'fixture-token', expectedPointerUpdateTime: updateTime, beforeActivate,
    })).rejects.toThrow('failed (412)');
    expect(beforeActivate).toHaveBeenCalledTimes(1);
    expect(calls.find(call => call.method === 'PATCH')?.url).toContain(`currentDocument.updateTime=${encodeURIComponent(updateTime)}`);
  });
});
