import {createHash} from 'node:crypto';
import {FieldPath} from 'firebase-admin/firestore';
import {HttpsError} from 'firebase-functions/v2/https';
import {
  isNotificationEnabled,
  parseNotificationEvent,
  parseNotificationPreferences,
  validateFcmToken,
  validateInstallationId,
} from './notification-contract.js';
import {
  isPublishedPointer,
  parsePublishedSignIds,
  parsePublishedSignNames,
} from './sign-release-notifications.js';

const WEEKDAYS = Object.freeze({Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6});
const PAGE_SIZE = 200;
const DELIVERY_LEASE_MS = 5 * 60 * 1000;
const DELIVERY_RETRY_MS = 15 * 60 * 1000;
const MAX_DELIVERY_ATTEMPTS = 8;
export const NOTIFICATION_CALLABLE_RATE_LIMIT = 30;
export const NOTIFICATION_CALLABLE_RATE_WINDOW_MS = 60 * 60 * 1000;
export const NOTIFICATION_RATE_LIMIT_RETENTION_MS = 24 * 60 * 60 * 1000;
export const NOTIFICATION_DELIVERY_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

function dateValue(value) {
  if (value instanceof Date) return value;
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value);
    if (Number.isFinite(parsed.getTime())) return parsed;
  }
  if (value && typeof value.toDate === 'function') {
    const parsed = value.toDate();
    if (parsed instanceof Date && Number.isFinite(parsed.getTime())) return parsed;
  }
  throw new Error('invalid-notification-date');
}

function dateIso(value) {
  return dateValue(value).toISOString();
}

export function localDateParts(value, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(dateValue(value));
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    weekday: WEEKDAYS[values.weekday],
    hour: Number(values.hour),
    minute: Number(values.minute),
  };
}

function localDateToUtc(parts, timeZone) {
  const desired = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
  let candidate = desired;
  const history = [];
  for (let iteration = 0; iteration < 4; iteration += 1) {
    const actual = localDateParts(candidate, timeZone);
    const actualAsUtc = Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour, actual.minute);
    const adjustment = desired - actualAsUtc;
    if (adjustment === 0) break;
    const next = candidate + adjustment;
    history.push({candidate, actualAsUtc});
    if (history.some(entry => entry.candidate === next)) {
      const repeated = localDateParts(next, timeZone);
      const repeatedAsUtc = Date.UTC(
        repeated.year, repeated.month - 1, repeated.day, repeated.hour, repeated.minute,
      );
      const candidates = [...history, {candidate: next, actualAsUtc: repeatedAsUtc}];
      const forward = candidates.filter(entry => entry.actualAsUtc >= desired)
        .sort((left, right) => left.actualAsUtc - right.actualAsUtc)[0];
      if (forward) return new Date(forward.candidate);
      break;
    }
    candidate = next;
  }
  return new Date(candidate);
}

function shiftLocalDate(parts, dayCount) {
  const shifted = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + dayCount));
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    weekday: shifted.getUTCDay(),
  };
}

export function isWithinQuietHours(value, timeZone, quietHours) {
  if (!quietHours?.enabled) return false;
  const local = localDateParts(value, timeZone);
  const minuteOfDay = local.hour * 60 + local.minute;
  if (quietHours.startMinute < quietHours.endMinute) {
    return minuteOfDay >= quietHours.startMinute && minuteOfDay < quietHours.endMinute;
  }
  return minuteOfDay >= quietHours.startMinute || minuteOfDay < quietHours.endMinute;
}

export function quietHoursEnd(value, timeZone, quietHours) {
  const local = localDateParts(value, timeZone);
  const minuteOfDay = local.hour * 60 + local.minute;
  const overnight = quietHours.startMinute > quietHours.endMinute;
  const nextDay = overnight && minuteOfDay >= quietHours.startMinute;
  const localDate = shiftLocalDate(local, nextDay ? 1 : 0);
  return localDateToUtc({
    ...localDate,
    hour: Math.floor(quietHours.endMinute / 60),
    minute: quietHours.endMinute % 60,
  }, timeZone);
}

export function nextNotificationAt(frequency, preferences, after = new Date()) {
  if (frequency !== 'daily' && frequency !== 'weekly') return null;
  const afterDate = dateValue(after);
  const localNow = localDateParts(afterDate, preferences.timeZone);
  for (let offset = 0; offset <= 14; offset += 1) {
    const localDate = shiftLocalDate(localNow, offset);
    if (frequency === 'weekly' && localDate.weekday !== preferences.weeklyDay) continue;
    let candidate = localDateToUtc({
      ...localDate,
      hour: preferences.deliveryTime.hour,
      minute: preferences.deliveryTime.minute,
    }, preferences.timeZone);
    if (candidate <= afterDate) continue;
    if (isWithinQuietHours(candidate, preferences.timeZone, preferences.quietHours)) {
      candidate = quietHoursEnd(candidate, preferences.timeZone, preferences.quietHours);
    }
    if (candidate > afterDate) return candidate.toISOString();
  }
  throw new Error('notification-schedule-unavailable');
}

export function notificationWindowKey(frequency, scheduledAt, timeZone) {
  const local = localDateParts(scheduledAt, timeZone);
  const localDate = [local.year, String(local.month).padStart(2, '0'), String(local.day).padStart(2, '0')].join('-');
  return frequency + ':' + localDate;
}

export function notificationDeliveryId(installationId, windowKey) {
  return createHash('sha256').update(installationId + '\u0000new_signs\u0000' + windowKey).digest('hex');
}

export function createSignDigest(events) {
  const eventIds = [];
  const signIds = new Set();
  for (const rawEvent of events) {
    const event = parseNotificationEvent(rawEvent);
    eventIds.push(event.eventId);
    for (const signId of event.signIds) signIds.add(signId);
  }
  return Object.freeze({
    eventIds: Object.freeze([...new Set(eventIds)]),
    signIds: Object.freeze([...signIds]),
    signCount: signIds.size,
  });
}

const MAX_NOTIFICATION_SIGN_NAMES = 3;

function normalizedSignNames(signNames, signCount) {
  if (!Array.isArray(signNames)) return [];
  const seen = new Set();
  const names = [];
  for (const rawName of signNames) {
    if (typeof rawName !== 'string' || /[\u0000-\u001f\u007f]/u.test(rawName)) continue;
    const name = rawName.trim().replace(/\s+/gu, ' ');
    const key = name.toLocaleLowerCase('es-CO');
    if (!name || name.length > 64 || seen.has(key)) continue;
    seen.add(key);
    names.push(name);
    if (names.length >= Math.min(MAX_NOTIFICATION_SIGN_NAMES, signCount)) break;
  }
  return names;
}

function joinSpanishNames(names) {
  if (names.length < 2) return names[0] ?? '';
  if (names.length === 2) return names[0] + ' y ' + names[1];
  return names.slice(0, -1).join(', ') + ' y ' + names.at(-1);
}

export function createSignNotificationMessage({deliveryId, languageId, signCount, signNames = []}) {
  if (signCount < 1) throw new Error('empty-notification-digest');
  const names = normalizedSignNames(signNames, signCount);
  let title;
  if (signCount === 1) {
    title = names.length === 1 ? '¡Nueva seña: ' + names[0] + '!' : 'Nueva seña en VOZUAL';
  } else {
    title = '¡' + signCount + ' nuevas señas en VOZUAL!';
  }
  let body;
  if (signCount === 1) {
    body = 'Ya puedes descubrirla en tu biblioteca.';
  } else if (names.length === 0) {
    body = 'Ya puedes explorar ' + signCount + ' señas nuevas en tu biblioteca.';
  } else {
    const visibleNames = names.length === signCount ? names : names.slice(0, Math.min(2, names.length));
    const remainingCount = Math.max(0, signCount - visibleNames.length);
    const joinedNames = joinSpanishNames(visibleNames);
    const preview = visibleNames.length === 2 && remainingCount > 0
      ? visibleNames.join(', ') : joinedNames;
    const remaining = remainingCount > 0 ? ' y ' + remainingCount + ' más' : '';
    body = 'Incluye ' + preview + remaining + '; ya están en tu biblioteca.';
  }
  return {
    notification: {title, body},
    data: {
      notificationType: 'new_signs',
      notificationId: deliveryId,
      languageId,
      signCount: String(signCount),
      signNames: JSON.stringify(names),
    },
    android: {
      notification: {
        channelId: 'vozual_updates',
        tag: deliveryId,
      },
    },
    apns: {
      headers: {'apns-collapse-id': deliveryId.slice(0, 64)},
      payload: {aps: {sound: 'default'}},
    },
  };
}

function preferencesFromSubscription(subscription) {
  return parseNotificationPreferences({
    consented: subscription.consented,
    frequencyByType: subscription.frequencyByType,
    timeZone: subscription.timeZone,
    deliveryTime: subscription.deliveryTime,
    weeklyDay: subscription.weeklyDay,
    quietHours: subscription.quietHours,
    languageIds: subscription.languageIds,
  });
}

function safeErrorCode(error) {
  return typeof error?.code === 'string' && /^[A-Za-z0-9/_-]{1,80}$/.test(error.code)
    ? error.code : 'unknown';
}

function invalidRegistrationToken(error) {
  return error?.code === 'messaging/registration-token-not-registered'
    || error?.code === 'messaging/invalid-registration-token';
}

function samePreferences(left, right) {
  return JSON.stringify({
    consented: left.consented,
    frequencyByType: left.frequencyByType,
    timeZone: left.timeZone,
    deliveryTime: left.deliveryTime,
    weeklyDay: left.weeklyDay,
    quietHours: left.quietHours,
    languageIds: left.languageIds,
  }) === JSON.stringify({
    consented: right.consented,
    frequencyByType: right.frequencyByType,
    timeZone: right.timeZone,
    deliveryTime: right.deliveryTime,
    weeklyDay: right.weeklyDay,
    quietHours: right.quietHours,
    languageIds: right.languageIds,
  });
}

export function createFirebaseNotificationStore(db) {
  const subscriptions = db.collection('notificationInstallations');
  const events = db.collection('notificationEvents');
  const deliveries = db.collection('notificationDeliveryAttempts');
  const requestLimits = db.collection('notificationRequestLimits');

  async function getActiveManifest(languageId) {
    const pointerSnapshot = await db.doc('signJsonReleasePointers/' + languageId).get();
    const pointer = pointerSnapshot.exists ? pointerSnapshot.data() : undefined;
    if (!isPublishedPointer(pointer, languageId)) return undefined;
    const manifestSnapshot = await db.doc('signJsonReleases/' + pointer.releaseId).get();
    if (!manifestSnapshot.exists) throw new Error('active-notification-release-missing');
    const manifest = manifestSnapshot.data();
    if (manifest.releaseId !== pointer.releaseId) throw new Error('active-notification-release-mismatch');
    return manifest;
  }

  return {
    async consumeCallableRateLimit(installationId, nowIso) {
      const key = createHash('sha256')
        .update('vozual-notification-callable-v1\u0000' + installationId)
        .digest('hex');
      const reference = requestLimits.doc(key);
      const nowDate = dateValue(nowIso);
      const nowMs = nowDate.getTime();
      return db.runTransaction(async transaction => {
        const snapshot = await transaction.get(reference);
        const previous = snapshot.exists ? snapshot.data() : {};
        const previousStart = typeof previous.windowStartedAt === 'string'
          ? Date.parse(previous.windowStartedAt) : NaN;
        const activeWindow = Number.isFinite(previousStart)
          && nowMs >= previousStart
          && nowMs - previousStart < NOTIFICATION_CALLABLE_RATE_WINDOW_MS;
        if (activeWindow && Number.isInteger(previous.requestCount)
          && previous.requestCount >= NOTIFICATION_CALLABLE_RATE_LIMIT) return false;
        const windowStartedAtMs = activeWindow ? previousStart : nowMs;
        const requestCount = activeWindow && Number.isInteger(previous.requestCount)
          ? previous.requestCount + 1 : 1;
        transaction.set(reference, {
          schema: 'vozual.notification-request-limit',
          schemaVersion: 1,
          windowStartedAt: new Date(windowStartedAtMs).toISOString(),
          requestCount,
          updatedAt: nowDate,
          expireAt: new Date(windowStartedAtMs + NOTIFICATION_RATE_LIMIT_RETENTION_MS),
        });
        return requestCount <= NOTIFICATION_CALLABLE_RATE_LIMIT;
      });
    },
    async getSubscription(installationId) {
      const snapshot = await subscriptions.doc(installationId).get();
      return snapshot.exists ? snapshot.data() : undefined;
    },
    async putSubscription(installationId, value) {
      await subscriptions.doc(installationId).set(value);
    },
    async putSubscriptionIfTokenMatches(installationId, expectedToken, value) {
      const reference = subscriptions.doc(installationId);
      return db.runTransaction(async transaction => {
        const snapshot = await transaction.get(reference);
        if (snapshot.exists) {
          if (snapshot.data().fcmToken !== expectedToken) return false;
        } else if (value.fcmToken !== expectedToken) {
          return false;
        }
        transaction.set(reference, value);
        return true;
      });
    },
    async removeSubscription(installationId) {
      await subscriptions.doc(installationId).delete();
    },
    async removeSubscriptionIfTokenMatches(installationId, expectedToken) {
      const reference = subscriptions.doc(installationId);
      return db.runTransaction(async transaction => {
        const snapshot = await transaction.get(reference);
        if (!snapshot.exists || snapshot.data().fcmToken !== expectedToken) return false;
        transaction.delete(reference);
        return true;
      });
    },
    async listConsentedSubscriptions(cursor, limit = PAGE_SIZE) {
      let query = subscriptions.where('consented', '==', true)
        .orderBy(FieldPath.documentId()).limit(limit);
      if (cursor) query = query.startAfter(cursor);
      const snapshot = await query.get();
      return {items: snapshot.docs, cursor: snapshot.docs.at(-1)};
    },
    async listDueSubscriptions(nowIso, cursor, limit = PAGE_SIZE) {
      let query = subscriptions.where('nextDeliveryAt', '<=', nowIso)
        .orderBy('nextDeliveryAt').limit(limit);
      if (cursor) query = query.startAfter(cursor);
      const snapshot = await query.get();
      return {items: snapshot.docs.filter(document => document.data().consented === true
        && typeof document.data().nextDeliveryAt === 'string'),
        cursor: snapshot.docs.at(-1)};
    },
    async listPendingDeliveries(nowIso, cursor, limit = PAGE_SIZE) {
      // A single-field status query avoids a composite index on operational state.
      let query = deliveries.where('status', 'in', ['pending', 'sending'])
        .orderBy(FieldPath.documentId()).limit(limit);
      if (cursor) query = query.startAfter(cursor);
      const snapshot = await query.get();
      return {
        items: snapshot.docs.filter(document => {
          const data = document.data();
          return data.status === 'pending' && data.retryAfter <= nowIso
            || data.status === 'sending' && data.leaseUntil <= nowIso;
        }),
        cursor: snapshot.docs.at(-1),
      };
    },
    async listEvents(languageId, since, until, cursor, limit = PAGE_SIZE) {
      let query = events
        .where('schema', '==', 'vozual.notification-event')
        .where('published', '==', true)
        .where('type', '==', 'new_signs')
        .where('languageId', '==', languageId)
        .where('createdAt', '>', since)
        .where('createdAt', '<=', until)
        .orderBy('createdAt', 'desc').limit(limit);
      if (cursor) query = query.startAfter(cursor);
      const snapshot = await query.get();
      return {items: snapshot.docs.map(document => document.data()), cursor: snapshot.docs.at(-1)};
    },
    async getEventsByIds(eventIds) {
      const references = eventIds.map(eventId => events.doc(eventId));
      const snapshots = [];
      for (let offset = 0; offset < references.length; offset += PAGE_SIZE) {
        snapshots.push(...await db.getAll(...references.slice(offset, offset + PAGE_SIZE)));
      }
      return snapshots.filter(snapshot => snapshot.exists).map(snapshot => snapshot.data());
    },
    async getActiveSignIds(languageId) {
      const manifest = await getActiveManifest(languageId);
      return manifest ? parsePublishedSignIds(manifest, languageId) : [];
    },
    async getActiveSignNames(languageId) {
      const manifest = await getActiveManifest(languageId);
      return manifest ? parsePublishedSignNames(manifest, languageId) : Object.freeze(Object.create(null));
    },
    async createDeferredDelivery(deliveryId, value) {
      const reference = deliveries.doc(deliveryId);
      await db.runTransaction(async transaction => {
        const snapshot = await transaction.get(reference);
        if (!snapshot.exists) transaction.create(reference, value);
      });
    },
    async claimDelivery(deliveryId, record, nowIso, leaseUntilIso) {
      const reference = deliveries.doc(deliveryId);
      return db.runTransaction(async transaction => {
        const snapshot = await transaction.get(reference);
        const previous = snapshot.exists ? snapshot.data() : {};
        if (['sent', 'invalid-token', 'cancelled'].includes(previous.status)) return false;
        if (previous.status === 'sending' && previous.leaseUntil > nowIso) return false;
        if (previous.status === 'pending' && previous.retryAfter > nowIso) return false;
        const attempts = (previous.attempts ?? 0) + 1;
        transaction.set(reference, {
          ...record,
          status: 'sending',
          createdAt: previous.createdAt ?? record.createdAt,
          expireAt: previous.expireAt ?? record.expireAt,
          attempts,
          leaseUntil: leaseUntilIso,
          updatedAt: nowIso,
        });
        return {claimed: true, attempts};
      });
    },
    async updateDelivery(deliveryId, patch) {
      await deliveries.doc(deliveryId).set(patch, {merge: true});
    },
    async advanceSubscription(installationId, expectedAt, patch) {
      const reference = subscriptions.doc(installationId);
      return db.runTransaction(async transaction => {
        const snapshot = await transaction.get(reference);
        if (!snapshot.exists || snapshot.data().nextDeliveryAt !== expectedAt) return false;
        transaction.set(reference, patch, {merge: true});
        return true;
      });
    },
  };
}

export function createNotificationDeliveryService({
  store,
  sendMessage,
  validateToken = async () => undefined,
  now = () => new Date(),
  logger = console,
}) {
  const getNow = () => dateValue(now());

  async function enforceCallableRateLimit(installationId) {
    if (typeof store.consumeCallableRateLimit !== 'function') {
      throw new HttpsError('unavailable', 'notification-rate-limiter-unavailable');
    }
    const allowed = await store.consumeCallableRateLimit(installationId, getNow().toISOString());
    if (!allowed) throw new HttpsError('resource-exhausted', 'notification-rate-limit-exceeded');
  }

  async function removeSubscription(request) {
    if (!request.app?.appId) throw new HttpsError('failed-precondition', 'app-check-required');
    let installationId;
    let token;
    try {
      installationId = validateInstallationId(request.data?.installationId);
      token = validateFcmToken(request.data?.fcmToken);
    } catch {
      throw new HttpsError('invalid-argument', 'invalid-installation-proof');
    }
    const existing = await store.getSubscription(installationId);
    if (!existing) return {registered: false};
    if (existing.fcmToken !== token) throw new HttpsError('permission-denied', 'installation-proof-invalid');
    await enforceCallableRateLimit(installationId);
    const removed = store.removeSubscriptionIfTokenMatches
      ? await store.removeSubscriptionIfTokenMatches(installationId, token)
      : (await store.removeSubscription(installationId), true);
    if (!removed) throw new HttpsError('permission-denied', 'installation-proof-invalid');
    return {registered: false};
  }

  async function setSubscription(request) {
    if (!request.app?.appId) throw new HttpsError('failed-precondition', 'app-check-required');
    let installationId;
    let token;
    let previousToken;
    let preferences;
    try {
      installationId = validateInstallationId(request.data?.installationId);
      token = validateFcmToken(request.data?.fcmToken);
      previousToken = request.data?.previousFcmToken === undefined
        ? token : validateFcmToken(request.data.previousFcmToken);
      preferences = parseNotificationPreferences(request.data?.preferences);
    } catch (error) {
      throw new HttpsError('invalid-argument',
        error?.code && /^[a-z-]{1,64}$/.test(error.code) ? error.code : 'invalid-notification-subscription');
    }
    const existing = await store.getSubscription(installationId);
    if (existing && existing.fcmToken !== previousToken) {
      throw new HttpsError('permission-denied', 'installation-proof-invalid');
    }
    if (!existing && previousToken !== token) {
      throw new HttpsError('permission-denied', 'installation-proof-invalid');
    }
    await enforceCallableRateLimit(installationId);
    if (!isNotificationEnabled(preferences)) {
      const removed = store.removeSubscriptionIfTokenMatches
        ? await store.removeSubscriptionIfTokenMatches(installationId, previousToken)
        : (await store.removeSubscription(installationId), true);
      if (!removed && await store.getSubscription(installationId)) {
        throw new HttpsError('permission-denied', 'installation-proof-invalid');
      }
      return {registered: false};
    }
    if (!existing || existing.fcmToken !== token) {
      try {
        await validateToken(token);
      } catch (error) {
        if (invalidRegistrationToken(error)) {
          throw new HttpsError('failed-precondition', 'notification-fcm-token-invalid');
        }
        logger.error('FCM registration-token validation failed.', {code: safeErrorCode(error)});
        throw new HttpsError('unavailable', 'notification-token-validation-unavailable');
      }
    }
    const same = existing?.consented === true && samePreferences(existing, preferences);
    const frequency = preferences.frequencyByType.new_signs;
    const nextDeliveryAt = frequency === 'daily' || frequency === 'weekly'
      ? same && typeof existing.nextDeliveryAt === 'string'
        ? existing.nextDeliveryAt : nextNotificationAt(frequency, preferences, getNow())
      : null;
    const nowIso = getNow().toISOString();
    const value = {
      schema: 'vozual.notification-subscription',
      schemaVersion: 1,
      installationId,
      fcmToken: token,
      consented: preferences.consented,
      frequencyByType: preferences.frequencyByType,
      timeZone: preferences.timeZone,
      deliveryTime: preferences.deliveryTime,
      weeklyDay: preferences.weeklyDay,
      quietHours: preferences.quietHours,
      languageIds: preferences.languageIds,
      createdAt: existing?.createdAt ?? nowIso,
      firstSubscribedAt: existing?.firstSubscribedAt ?? nowIso,
      lastDigestAt: existing?.lastDigestAt ?? nowIso,
      nextDeliveryAt,
      lastSeenAt: nowIso,
    };
    const stored = store.putSubscriptionIfTokenMatches
      ? await store.putSubscriptionIfTokenMatches(installationId, previousToken, value)
      : (await store.putSubscription(installationId, value), true);
    if (!stored) throw new HttpsError('permission-denied', 'installation-proof-invalid');
    return {registered: true, frequency};
  }

  async function signNamesFor(languageId, signIds) {
    if (typeof store.getActiveSignNames !== 'function') return [];
    const namesById = await store.getActiveSignNames(languageId);
    if (!namesById || typeof namesById !== 'object') return [];
    return signIds.map(signId => namesById[signId]).filter(name => typeof name === 'string');
  }

  async function createDelivery(subscription, {
    windowKey, eventIds, signCount, signNames = [], languageId, frequency, scheduledFor,
  }) {
    if (signCount < 1) return {status: 'empty'};
    const deliveryId = notificationDeliveryId(subscription.installationId, windowKey);
    const nowDate = getNow();
    const nowIso = nowDate.toISOString();
    const record = {
      schema: 'vozual.notification-delivery',
      schemaVersion: 1,
      deliveryId,
      installationId: subscription.installationId,
      notificationType: 'new_signs',
      frequency,
      windowKey,
      eventIds,
      signCount,
      languageId,
      ...(scheduledFor ? {scheduledFor} : {}),
      retryAfter: nowIso,
      createdAt: nowIso,
      expireAt: new Date(nowDate.getTime() + NOTIFICATION_DELIVERY_RETENTION_MS),
    };
    const claim = await store.claimDelivery(
      deliveryId,
      record,
      nowIso,
      new Date(nowDate.getTime() + DELIVERY_LEASE_MS).toISOString(),
    );
    if (!claim?.claimed) return {status: 'not-claimed', deliveryId};
    try {
      await sendMessage({
        token: subscription.fcmToken,
        ...createSignNotificationMessage({deliveryId, languageId, signCount, signNames}),
      });
      const sentAt = getNow().toISOString();
      await store.updateDelivery(deliveryId, {
        status: 'sent',
        sentAt,
        retryAfter: null,
        leaseUntil: null,
        updatedAt: sentAt,
      });
      return {status: 'sent', deliveryId};
    } catch (error) {
      if (invalidRegistrationToken(error)) {
        if (store.removeSubscriptionIfTokenMatches) {
          await store.removeSubscriptionIfTokenMatches(subscription.installationId, subscription.fcmToken);
        } else {
          await store.removeSubscription(subscription.installationId);
        }
        await store.updateDelivery(deliveryId, {
          status: 'invalid-token',
          retryAfter: null,
          leaseUntil: null,
          updatedAt: getNow().toISOString(),
        });
        logger.warn('Notification delivery removed an invalid installation token.');
        return {status: 'invalid-token', deliveryId};
      }
      if (claim.attempts >= MAX_DELIVERY_ATTEMPTS) {
        await store.updateDelivery(deliveryId, {
          status: 'failed',
          retryAfter: null,
          leaseUntil: null,
          updatedAt: getNow().toISOString(),
        });
        logger.error('Notification delivery exhausted retries.', {code: safeErrorCode(error)});
        return {status: 'failed', deliveryId};
      }
      const retryAfter = new Date(getNow().getTime() + DELIVERY_RETRY_MS).toISOString();
      await store.updateDelivery(deliveryId, {
        status: 'pending',
        retryAfter,
        leaseUntil: null,
        updatedAt: getNow().toISOString(),
      });
      logger.error('Notification delivery will retry.', {code: safeErrorCode(error)});
      return {status: 'pending', deliveryId};
    }
  }

  async function deferDelivery(subscription, event, signCount) {
    const dueAt = quietHoursEnd(getNow(), subscription.timeZone, subscription.quietHours);
    const windowKey = 'immediate:' + event.eventId;
    const deliveryId = notificationDeliveryId(subscription.installationId, windowKey);
    const nowDate = getNow();
    await store.createDeferredDelivery(deliveryId, {
      schema: 'vozual.notification-delivery',
      schemaVersion: 1,
      deliveryId,
      installationId: subscription.installationId,
      notificationType: 'new_signs',
      frequency: 'immediate',
      windowKey,
      eventIds: [event.eventId],
      signCount,
      languageId: event.languageId,
      status: 'pending',
      attempts: 0,
      retryAfter: dueAt.toISOString(),
      createdAt: nowDate.toISOString(),
      expireAt: new Date(nowDate.getTime() + NOTIFICATION_DELIVERY_RETENTION_MS),
    });
  }

  async function onSignReleaseEvent(rawEvent) {
    const event = parseNotificationEvent(rawEvent);
    const activeSignIds = typeof store.getActiveSignIds === 'function'
      ? new Set(await store.getActiveSignIds(event.languageId)) : new Set(event.signIds);
    const activeEventSignIds = event.signIds.filter(signId => activeSignIds.has(signId));
    if (activeEventSignIds.length === 0) return {eligible: 0, accepted: 0};
    const signNames = await signNamesFor(event.languageId, activeEventSignIds);
    let cursor;
    let examined = 0;
    let sent = 0;
    do {
      const page = await store.listConsentedSubscriptions(cursor, PAGE_SIZE);
      for (const snapshot of page.items) {
        const subscription = snapshot.data();
        if (subscription.frequencyByType?.new_signs !== 'immediate'
            || !subscription.languageIds?.includes(event.languageId)
            || dateValue(event.createdAt) <= dateValue(subscription.firstSubscribedAt)) continue;
        examined += 1;
        if (isWithinQuietHours(getNow(), subscription.timeZone, subscription.quietHours)) {
          await deferDelivery(subscription, event, activeEventSignIds.length);
          continue;
        }
        const result = await createDelivery(subscription, {
          windowKey: 'immediate:' + event.eventId,
          eventIds: [event.eventId],
          signCount: activeEventSignIds.length,
          signNames,
          languageId: event.languageId,
          frequency: 'immediate',
        });
        if (result.status === 'sent') sent += 1;
      }
      cursor = page.cursor;
    } while (cursor);
    logger.info('Sign notification event processed', {outcome: 'immediate', eligible: examined, accepted: sent});
    return {eligible: examined, accepted: sent};
  }

  async function eventDigest(subscription, nowIso) {
    const cutoff = subscription.lastDigestAt ?? subscription.firstSubscribedAt;
    const allEvents = [];
    for (const languageId of subscription.languageIds ?? []) {
      const activeSignIds = typeof store.getActiveSignIds === 'function'
        ? new Set(await store.getActiveSignIds(languageId)) : undefined;
      let cursor;
      do {
        const page = await store.listEvents(languageId, cutoff, nowIso, cursor, PAGE_SIZE);
        for (const rawEvent of page.items) {
          const event = parseNotificationEvent(rawEvent);
          const signIds = activeSignIds
            ? event.signIds.filter(signId => activeSignIds.has(signId)) : event.signIds;
          if (signIds.length > 0) allEvents.push({...event, signIds});
        }
        cursor = page.cursor;
      } while (cursor);
    }
    const byId = new Map();
    for (const rawEvent of allEvents) {
      const event = parseNotificationEvent(rawEvent);
      if (dateValue(event.createdAt).getTime() <= dateValue(cutoff).getTime()) continue;
      byId.set(event.eventId, event);
    }
    return createSignDigest([...byId.values()]);
  }

  async function advanceScheduledSubscription(installationId, subscription, scheduledFor, nowDate) {
    const preferences = preferencesFromSubscription(subscription);
    const frequency = preferences.frequencyByType.new_signs;
    const nextDeliveryAt = nextNotificationAt(frequency, preferences, nowDate);
    await store.advanceSubscription(installationId, scheduledFor, {
      lastDigestAt: scheduledFor,
      lastDigestWindowKey: notificationWindowKey(frequency, scheduledFor, preferences.timeZone),
      nextDeliveryAt,
      lastSeenAt: nowDate.toISOString(),
    });
  }

  async function processPendingDelivery(snapshot) {
    const record = snapshot.data();
    const subscription = await store.getSubscription(record.installationId);
    if (!subscription?.consented) {
      await store.updateDelivery(record.deliveryId, {status: 'cancelled', updatedAt: getNow().toISOString()});
      return 'cancelled';
    }
    if (record.frequency !== subscription.frequencyByType?.new_signs
        || !subscription.languageIds?.includes(record.languageId)) {
      await store.updateDelivery(record.deliveryId, {status: 'cancelled', updatedAt: getNow().toISOString()});
      return 'cancelled';
    }
    const pendingEvents = typeof store.getEventsByIds === 'function'
      ? await store.getEventsByIds(Array.isArray(record.eventIds) ? record.eventIds : []) : [];
    const activeByLanguage = new Map();
    const eligibleEvents = [];
    for (const rawEvent of pendingEvents) {
      const event = parseNotificationEvent(rawEvent);
      if (!subscription.languageIds?.includes(event.languageId)) continue;
      if (!activeByLanguage.has(event.languageId)) {
        const activeIds = typeof store.getActiveSignIds === 'function'
          ? await store.getActiveSignIds(event.languageId) : event.signIds;
        activeByLanguage.set(event.languageId, new Set(activeIds));
      }
      const activeIds = activeByLanguage.get(event.languageId);
      const signIds = event.signIds.filter(signId => activeIds.has(signId));
      if (signIds.length > 0) eligibleEvents.push({...event, signIds});
    }
    const digest = createSignDigest(eligibleEvents);
    if (digest.signCount === 0) {
      await store.updateDelivery(record.deliveryId, {status: 'cancelled', updatedAt: getNow().toISOString()});
      return 'cancelled';
    }
    if (isWithinQuietHours(getNow(), subscription.timeZone, subscription.quietHours)) {
      await store.updateDelivery(record.deliveryId, {
        retryAfter: quietHoursEnd(getNow(), subscription.timeZone, subscription.quietHours).toISOString(),
        updatedAt: getNow().toISOString(),
      });
      return 'deferred';
    }
    const result = await createDelivery(subscription, {
      windowKey: record.windowKey,
      eventIds: digest.eventIds,
      signCount: digest.signCount,
      signNames: await signNamesFor(record.languageId, digest.signIds),
      languageId: record.languageId,
      frequency: record.frequency,
      scheduledFor: record.scheduledFor,
    });
    if (['sent', 'failed'].includes(result.status) && record.scheduledFor
        && subscription.nextDeliveryAt === record.scheduledFor) {
      await advanceScheduledSubscription(record.installationId, subscription, record.scheduledFor, getNow());
    }
    return result.status;
  }

  async function processPendingDeliveries() {
    let cursor;
    do {
      const page = await store.listPendingDeliveries(getNow().toISOString(), cursor, PAGE_SIZE);
      for (const snapshot of page.items) await processPendingDelivery(snapshot);
      cursor = page.cursor;
    } while (cursor);
  }

  async function processScheduledSubscription(snapshot) {
    const installationId = snapshot.id;
    const subscription = snapshot.data();
    const scheduledFor = subscription.nextDeliveryAt;
    if (typeof scheduledFor !== 'string') return;
    const preferences = preferencesFromSubscription(subscription);
    const frequency = preferences.frequencyByType.new_signs;
    if (frequency !== 'daily' && frequency !== 'weekly') return;
    const digest = await eventDigest(subscription, getNow().toISOString());
    if (digest.signCount === 0) {
      await advanceScheduledSubscription(installationId, subscription, scheduledFor, getNow());
      return;
    }
    const result = await createDelivery(subscription, {
      windowKey: notificationWindowKey(frequency, scheduledFor, preferences.timeZone),
      eventIds: digest.eventIds,
      signCount: digest.signCount,
      signNames: await signNamesFor(subscription.languageIds[0], digest.signIds),
      languageId: subscription.languageIds[0],
      frequency,
      scheduledFor,
    });
    if (result.status === 'sent' || result.status === 'failed') {
      await advanceScheduledSubscription(installationId, subscription, scheduledFor, getNow());
    }
  }

  async function runScheduled() {
    await processPendingDeliveries();
    let cursor;
    let processed = 0;
    do {
      const page = await store.listDueSubscriptions(getNow().toISOString(), cursor, PAGE_SIZE);
      for (const snapshot of page.items) {
        await processScheduledSubscription(snapshot);
        processed += 1;
      }
      cursor = page.cursor;
    } while (cursor);
    logger.info('Notification digest schedule completed', {processed});
    return {processed};
  }

  async function handleCreatedNotificationEvent(snapshot) {
    if (!snapshot?.exists) return {eligible: 0, accepted: 0};
    return onSignReleaseEvent(snapshot.data());
  }

  return Object.freeze({setSubscription, removeSubscription, onSignReleaseEvent, handleCreatedNotificationEvent, runScheduled});
}

export function createNotificationDeliveryServiceHandlers(options) {
  const service = createNotificationDeliveryService(options);
  return service;
}
