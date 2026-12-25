import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  createSignReleaseActivationProcessor,
  isPublishedPointer,
  notificationEventId,
  parsePublishedSignIds,
  parsePublishedSignNames,
} from '../src/sign-release-notifications.js';

const languageId = 'lsc-co';

function pointer(releaseId, published = true) {
  return {schema: 'vozual.sign-json-release-pointer', languageId, releaseId, published};
}

function manifest(releaseId, signIds, extra = {}) {
  return {
    schema: 'vozual.sign-json-release',
    languageId,
    releaseId,
    published: true,
    signs: signIds.map(id => ({id, gloss: id.toUpperCase()})),
    ...extra,
  };
}

function createMemoryDb() {
  const documents = new Map();
  let transactionTail = Promise.resolve();
  return {
    documents,
    doc(path) {
      return {path};
    },
    async runTransaction(operation) {
      let releaseTransaction;
      const previousTransaction = transactionTail;
      transactionTail = new Promise(resolve => { releaseTransaction = resolve; });
      await previousTransaction;
      const staged = new Map();
      const transaction = {
        async get(ref) {
          const value = staged.has(ref.path) ? staged.get(ref.path) : documents.get(ref.path);
          return {exists: value !== undefined, data: () => value};
        },
        create(ref, value) {
          const current = staged.has(ref.path) ? staged.get(ref.path) : documents.get(ref.path);
          if (current !== undefined) throw new Error('already-exists');
          staged.set(ref.path, value);
        },
        set(ref, value) {
          staged.set(ref.path, value);
        },
      };
      try {
        const result = await operation(transaction);
        for (const [path, value] of staged) documents.set(path, value);
        return result;
      } finally {
        releaseTransaction();
      }
    },
  };
}

function makeProcessor(db, releases) {
  return createSignReleaseActivationProcessor({
    db,
    now: () => new Date('2026-12-23T18:00:00.000Z'),
    readManifest: async releaseId => {
      const value = releases.get(releaseId);
      if (!value) throw new Error('manifest missing');
      return value;
    },
  });
}

test('pointer validation requires a published pointer for its language', () => {
  assert.equal(isPublishedPointer(pointer('lsc-co-json-v1'), languageId), true);
  assert.equal(isPublishedPointer(pointer('lsc-co-json-v1', false), languageId), false);
  assert.equal(isPublishedPointer({...pointer('lsc-co-json-v1'), languageId: 'other'}, languageId), false);
  assert.equal(notificationEventId(languageId, 'lsc-co-json-v1'), 'new-signs-lsc-co-lsc-co-json-v1');
});

test('manifest sign IDs are validated, stable and unique', () => {
  assert.deepEqual(parsePublishedSignIds(manifest('v1', ['hola', 'gracias']), languageId), ['hola', 'gracias']);
  assert.throws(() => parsePublishedSignIds(manifest('v1', ['hola', 'hola']), languageId), /duplicate-published-sign-id/);
  assert.throws(() => parsePublishedSignIds(manifest('v1', ['../secret']), languageId), /invalid-published-sign-id/);
  assert.throws(() => parsePublishedSignIds({...manifest('v1', []), published: false}, languageId), /invalid-published-sign-manifest/);
});

test('published glosses provide safe user-facing names keyed by stable sign ID', () => {
  const value = manifest('v1', ['hola', 'por-favor']);
  value.signs[0].gloss = '  Hola   cordial  ';
  value.signs[1].gloss = 'Por favor';
  assert.deepEqual({...parsePublishedSignNames(value, languageId)}, {
    hola: 'Hola cordial',
    'por-favor': 'Por favor',
  });

  const partial = manifest('v1', ['hola', 'gracias', 'por-favor']);
  partial.signs[1].gloss = ' ';
  partial.signs[2].gloss = 'Gracias\nOyente';
  assert.deepEqual({...parsePublishedSignNames(partial, languageId)}, {hola: 'HOLA'});
});

test('initial activation seeds known signs without an event', async () => {
  const db = createMemoryDb();
  const releases = new Map([['lsc-co-json-v1', manifest('lsc-co-json-v1', ['hola', 'gracias'])]]);
  const process = makeProcessor(db, releases);
  const result = await process({languageId, beforePointer: undefined, afterPointer: pointer('lsc-co-json-v1')});
  assert.equal(result.outcome, 'seeded');
  assert.equal(db.documents.has('notificationEvents/new-signs-lsc-co-lsc-co-json-v1'), false);
  assert.deepEqual(db.documents.get('notificationReleaseState/lsc-co').seenSignIds, ['hola', 'gracias']);
});

test('release update creates one grouped event with only added sign IDs', async () => {
  const db = createMemoryDb();
  const releases = new Map([
    ['lsc-co-json-v1', manifest('lsc-co-json-v1', ['hola', 'gracias'])],
    ['lsc-co-json-v2', manifest('lsc-co-json-v2', ['hola', 'gracias', 'nuevo-uno', 'nuevo-dos'])],
  ]);
  const process = makeProcessor(db, releases);
  await process({languageId, beforePointer: undefined, afterPointer: pointer('lsc-co-json-v1')});
  const result = await process({
    languageId,
    beforePointer: pointer('lsc-co-json-v1'),
    afterPointer: pointer('lsc-co-json-v2'),
  });
  assert.equal(result.outcome, 'created');
  assert.equal(result.signCount, 2);
  const event = db.documents.get('notificationEvents/' + result.eventId);
  assert.deepEqual(event.signIds, ['nuevo-uno', 'nuevo-dos']);
  assert.equal(event.published, true);
});

test('corrections and phrase-only releases create no event', async () => {
  const db = createMemoryDb();
  const releases = new Map([
    ['lsc-co-json-v1', manifest('lsc-co-json-v1', ['hola', 'gracias'])],
    ['lsc-co-json-v2', manifest('lsc-co-json-v2', ['hola', 'gracias'], {phrases: [{id: 'phrase-new'}]})],
  ]);
  const process = makeProcessor(db, releases);
  await process({languageId, beforePointer: undefined, afterPointer: pointer('lsc-co-json-v1')});
  const result = await process({
    languageId,
    beforePointer: pointer('lsc-co-json-v1'),
    afterPointer: pointer('lsc-co-json-v2'),
  });
  assert.equal(result.outcome, 'no-new-signs');
  assert.equal([...db.documents.keys()].filter(path => path.startsWith('notificationEvents/')).length, 0);
});

test('duplicate triggers and pointer timestamp-only writes do not create duplicate events', async () => {
  const db = createMemoryDb();
  const releases = new Map([
    ['lsc-co-json-v1', manifest('lsc-co-json-v1', ['hola'])],
    ['lsc-co-json-v2', manifest('lsc-co-json-v2', ['hola', 'nuevo'])],
  ]);
  const process = makeProcessor(db, releases);
  await process({languageId, beforePointer: undefined, afterPointer: pointer('lsc-co-json-v1')});
  const activation = {languageId, beforePointer: pointer('lsc-co-json-v1'), afterPointer: pointer('lsc-co-json-v2')};
  assert.equal((await process(activation)).outcome, 'created');
  assert.equal((await process(activation)).outcome, 'no-new-signs');
  assert.equal([...db.documents.keys()].filter(path => path.startsWith('notificationEvents/')).length, 1);
});

test('rollback and reactivation do not notify previously seen signs', async () => {
  const db = createMemoryDb();
  const releases = new Map([
    ['lsc-co-json-v1', manifest('lsc-co-json-v1', ['hola'])],
    ['lsc-co-json-v2', manifest('lsc-co-json-v2', ['hola', 'nuevo'])],
    ['lsc-co-json-v3', manifest('lsc-co-json-v3', ['hola', 'nuevo', 'gracias'])],
  ]);
  const process = makeProcessor(db, releases);
  await process({languageId, beforePointer: undefined, afterPointer: pointer('lsc-co-json-v1')});
  await process({languageId, beforePointer: pointer('lsc-co-json-v1'), afterPointer: pointer('lsc-co-json-v2')});
  assert.equal((await process({
    languageId,
    beforePointer: pointer('lsc-co-json-v2'),
    afterPointer: pointer('lsc-co-json-v1'),
  })).outcome, 'no-new-signs');
  assert.equal((await process({
    languageId,
    beforePointer: pointer('lsc-co-json-v1'),
    afterPointer: pointer('lsc-co-json-v3'),
  })).signCount, 1);
  assert.deepEqual(db.documents.get('notificationEvents/new-signs-lsc-co-lsc-co-json-v3').signIds, ['gracias']);
});

test('out-of-order concurrent activations preserve unique sign IDs and grouped feed events', async () => {
  const db = createMemoryDb();
  const releases = new Map([
    ['lsc-co-json-v1', manifest('lsc-co-json-v1', ['hola'])],
    ['lsc-co-json-v2', manifest('lsc-co-json-v2', ['hola', 'nuevo'])],
    ['lsc-co-json-v3', manifest('lsc-co-json-v3', ['hola', 'nuevo', 'gracias'])],
  ]);
  const process = makeProcessor(db, releases);
  await process({languageId, beforePointer: undefined, afterPointer: pointer('lsc-co-json-v1')});
  const results = await Promise.all([
    process({languageId, beforePointer: pointer('lsc-co-json-v2'), afterPointer: pointer('lsc-co-json-v3')}),
    process({languageId, beforePointer: pointer('lsc-co-json-v1'), afterPointer: pointer('lsc-co-json-v2')}),
  ]);
  assert.equal(results.reduce((count, result) => count + (result.signCount ?? 0), 0), 2);
  const notified = [...db.documents.entries()]
    .filter(([path]) => path.startsWith('notificationEvents/'))
    .flatMap(([, value]) => value.signIds);
  assert.deepEqual(new Set(notified), new Set(['nuevo', 'gracias']));
});
