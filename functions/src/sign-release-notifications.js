import {parseNotificationEvent, NOTIFICATION_SCHEMA_VERSION, NOTIFICATION_SCHEMA} from './notification-contract.js';

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;

function requireId(value, code) {
  if (typeof value !== 'string' || !SAFE_ID.test(value)) throw new Error(code);
  return value;
}

export function isPublishedPointer(value, languageId) {
  return value !== null && typeof value === 'object'
    && value.schema === 'vozual.sign-json-release-pointer'
    && value.published === true
    && value.languageId === languageId
    && typeof value.releaseId === 'string'
    && SAFE_ID.test(value.releaseId);
}

export function parsePublishedSignIds(manifest, languageId) {
  if (manifest === null || typeof manifest !== 'object'
      || manifest.schema !== 'vozual.sign-json-release'
      || manifest.published !== true
      || manifest.languageId !== languageId
      || !Array.isArray(manifest.signs)) {
    throw new Error('invalid-published-sign-manifest');
  }
  const signIds = manifest.signs.map(sign => requireId(sign?.id, 'invalid-published-sign-id'));
  if (new Set(signIds).size !== signIds.length) throw new Error('duplicate-published-sign-id');
  return signIds;
}

export function parsePublishedSignNames(manifest, languageId) {
  const signIds = new Set(parsePublishedSignIds(manifest, languageId));
  const namesById = Object.create(null);
  for (const sign of manifest.signs) {
    if (!signIds.has(sign.id) || typeof sign.gloss !== 'string') continue;
    if (/[\u0000-\u001f\u007f]/u.test(sign.gloss)) continue;
    const name = sign.gloss.trim().replace(/\s+/gu, ' ');
    if (!name || name.length > 64) continue;
    namesById[sign.id] = name;
  }
  return Object.freeze(namesById);
}

export function notificationEventId(languageId, releaseId) {
  return 'new-signs-' + requireId(languageId, 'invalid-language-id')
    + '-' + requireId(releaseId, 'invalid-release-id');
}

function snapshotData(snapshot) {
  return snapshot?.exists ? snapshot.data() : undefined;
}

export function createSignReleaseActivationProcessor({db, readManifest, now = () => new Date()}) {
  return async ({languageId, beforePointer, afterPointer}) => {
    requireId(languageId, 'invalid-language-id');
    if (!isPublishedPointer(afterPointer, languageId)) return {outcome: 'ignored-invalid-after'};
    if (isPublishedPointer(beforePointer, languageId)
        && beforePointer.releaseId === afterPointer.releaseId) {
      return {outcome: 'ignored-same-release'};
    }

    const afterManifest = await readManifest(afterPointer.releaseId, languageId);
    if (afterManifest.releaseId !== afterPointer.releaseId) {
      throw new Error('published-sign-release-mismatch');
    }
    const afterIds = parsePublishedSignIds(afterManifest, languageId);
    const hasPublishedBefore = isPublishedPointer(beforePointer, languageId);
    const beforeManifest = hasPublishedBefore
      ? await readManifest(beforePointer.releaseId, languageId) : undefined;
    if (beforeManifest && beforeManifest.releaseId !== beforePointer.releaseId) {
      throw new Error('previous-sign-release-mismatch');
    }
    const beforeIds = beforeManifest ? parsePublishedSignIds(beforeManifest, languageId) : [];
    const stateRef = db.doc('notificationReleaseState/' + languageId);
    const eventId = notificationEventId(languageId, afterPointer.releaseId);
    const eventRef = db.doc('notificationEvents/' + eventId);

    return db.runTransaction(async transaction => {
      const [stateSnapshot, eventSnapshot] = await Promise.all([
        transaction.get(stateRef),
        transaction.get(eventRef),
      ]);
      const state = snapshotData(stateSnapshot);
      if (stateSnapshot.exists && (state?.schema !== 'vozual.notification-release-state'
          || state.schemaVersion !== 1 || state.languageId !== languageId
          || !Array.isArray(state.seenSignIds))) {
        throw new Error('invalid-notification-release-state');
      }
      const knownIds = new Set(Array.isArray(state?.seenSignIds)
        ? state.seenSignIds.filter(id => typeof id === 'string' && SAFE_ID.test(id))
        : hasPublishedBefore ? beforeIds : afterIds);
      const newSignIds = stateSnapshot.exists || hasPublishedBefore
        ? afterIds.filter(id => !knownIds.has(id))
        : [];
      const nextSeenIds = [...new Set([...knownIds, ...beforeIds, ...afterIds])];
      const nextState = {
        schema: 'vozual.notification-release-state',
        schemaVersion: 1,
        languageId,
        seenSignIds: nextSeenIds,
        lastReleaseId: afterPointer.releaseId,
        updatedAt: now().toISOString(),
      };

      if (stateSnapshot.exists) transaction.set(stateRef, nextState);
      else transaction.create(stateRef, nextState);

      if (newSignIds.length === 0) {
        return {outcome: stateSnapshot.exists || hasPublishedBefore ? 'no-new-signs' : 'seeded', signCount: 0};
      }
      if (eventSnapshot.exists) return {outcome: 'duplicate-event', eventId, signCount: 0};

      const event = parseNotificationEvent({
        schema: NOTIFICATION_SCHEMA,
        schemaVersion: NOTIFICATION_SCHEMA_VERSION,
        eventId,
        type: 'new_signs',
        languageId,
        releaseId: afterPointer.releaseId,
        signIds: newSignIds,
        createdAt: now().toISOString(),
        published: true,
      });
      transaction.create(eventRef, event);
      return {outcome: 'created', eventId, signCount: newSignIds.length};
    });
  };
}

export function createSignReleasePointerWriteHandler({db, logger = console, now}) {
  const processActivation = createSignReleaseActivationProcessor({
    db,
    now,
    readManifest: async (releaseId, languageId) => {
      const snapshot = await db.doc('signJsonReleases/' + releaseId).get();
      if (!snapshot.exists) throw new Error('published-sign-manifest-missing');
      const manifest = snapshot.data();
      if (manifest.languageId !== languageId) throw new Error('published-sign-language-mismatch');
      return manifest;
    },
  });
  return async event => {
    const beforeSnapshot = event.data?.before;
    const afterSnapshot = event.data?.after;
    const result = await processActivation({
      languageId: event.params.languageId,
      beforePointer: snapshotData(beforeSnapshot),
      afterPointer: snapshotData(afterSnapshot),
    });
    logger.info('Sign release notification event processed', {
      outcome: result.outcome,
      signCount: result.signCount ?? 0,
    });
  };
}
