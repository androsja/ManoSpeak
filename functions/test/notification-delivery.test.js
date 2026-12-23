import assert from 'node:assert/strict';
import test from 'node:test';
import {HttpsError} from 'firebase-functions/v2/https';
import {
  createNotificationDeliveryService,
  isWithinQuietHours,
  nextNotificationAt,
  notificationWindowKey,
  quietHoursEnd,
} from '../src/notification-delivery.js';

const INSTALLATION_ID = 'install_1234567890';
const TOKEN = 'fcm-token-' + 'x'.repeat(64);
const preferences = (frequency = 'weekly', overrides = {}) => ({
  consented: true,
  frequencyByType: {new_signs: frequency},
  timeZone: 'America/Bogota',
  deliveryTime: {hour: 18, minute: 0},
  weeklyDay: 3,
  quietHours: {enabled: false, startMinute: 22 * 60, endMinute: 7 * 60},
  languageIds: ['lsc-co'],
  ...overrides,
});

function event(eventId, signIds, createdAt = '2026-12-23T12:00:00Z', languageId = 'lsc-co') {
  return {
    schema: 'vozual.notification-event',
    schemaVersion: 1,
    eventId,
    type: 'new_signs',
    languageId,
    releaseId: 'release-2026-12',
    signIds,
    createdAt,
    published: true,
  };
}

function makeHarness({now = '2026-12-23T12:00:00.000Z', sendMessage, logger} = {}) {
  let current = new Date(now);
  const subscriptions = new Map();
  const deliveries = new Map();
  const events = new Map();
  const messages = [];
  const errors = [];
  const safeLogger = logger ?? {
    info: (...args) => errors.push(['info', ...args]),
    warn: (...args) => errors.push(['warn', ...args]),
    error: (...args) => errors.push(['error', ...args]),
  };
  const snapshot = (id, value) => ({id, data: () => structuredClone(value)});
  const store = {
    getSubscription: async id => subscriptions.has(id) ? structuredClone(subscriptions.get(id)) : undefined,
    putSubscription: async (id, value) => subscriptions.set(id, structuredClone(value)),
    removeSubscription: async id => subscriptions.delete(id),
    listConsentedSubscriptions: async (cursor, limit) => ({
      items: [...subscriptions.entries()].filter(([, value]) => value.consented)
        .slice(0, limit).map(([id, value]) => snapshot(id, value)),
      cursor: undefined,
    }),
    listDueSubscriptions: async (nowIso, cursor, limit) => ({
      items: [...subscriptions.entries()].filter(([, value]) => value.consented
        && value.nextDeliveryAt && value.nextDeliveryAt <= nowIso)
        .slice(0, limit).map(([id, value]) => snapshot(id, value)),
      cursor: undefined,
    }),
    listPendingDeliveries: async (nowIso, cursor, limit) => ({
      items: [...deliveries.entries()].filter(([, value]) => value.status === 'pending'
        && value.retryAfter <= nowIso || value.status === 'sending' && value.leaseUntil <= nowIso)
        .slice(0, limit).map(([id, value]) => snapshot(id, value)),
      cursor: undefined,
    }),
    listEvents: async (languageId, since, until, cursor, limit) => ({
      items: [...events.values()].filter(value => value.languageId === languageId
        && value.createdAt > since && value.createdAt <= until).slice(0, limit),
      cursor: undefined,
    }),
    getEventsByIds: async eventIds => eventIds.map(eventId => events.get(eventId)).filter(Boolean),
    createDeferredDelivery: async (id, value) => {
      if (!deliveries.has(id)) deliveries.set(id, structuredClone(value));
    },
    claimDelivery: async (id, record, nowIso, leaseUntilIso) => {
      const previous = deliveries.get(id) ?? {};
      if (['sent', 'invalid-token', 'cancelled', 'failed'].includes(previous.status)) {
        return {claimed: false, attempts: previous.attempts};
      }
      if (previous.status === 'sending' && previous.leaseUntil > nowIso) return {claimed: false};
      if (previous.status === 'pending' && previous.retryAfter > nowIso) return {claimed: false};
      const attempts = (previous.attempts ?? 0) + 1;
      deliveries.set(id, {...structuredClone(record), createdAt: previous.createdAt ?? record.createdAt,
        status: 'sending', attempts, leaseUntil: leaseUntilIso});
      return {claimed: true, attempts};
    },
    updateDelivery: async (id, patch) => deliveries.set(id, {...deliveries.get(id), ...structuredClone(patch)}),
    advanceSubscription: async (id, expectedAt, patch) => {
      const value = subscriptions.get(id);
      if (!value || value.nextDeliveryAt !== expectedAt) return false;
      subscriptions.set(id, {...value, ...structuredClone(patch)});
      return true;
    },
  };
  const service = createNotificationDeliveryService({
    store,
    now: () => new Date(current),
    logger: safeLogger,
    sendMessage: async message => {
      messages.push(message);
      if (sendMessage) return sendMessage(message, messages.length);
      return 'message-id';
    },
  });
  return {
    service, store, subscriptions, deliveries, events, messages, errors,
    setNow: value => { current = new Date(value); },
    current: () => new Date(current),
  };
}

const checkedRequest = (data, appId = 'vozual-mobile') => ({data, app: appId ? {appId} : undefined});

test('local schedule helpers account for time zones, daylight saving and overnight quiet hours', () => {
  assert.equal(nextNotificationAt('daily', preferences('daily'), '2026-12-23T12:00:00Z'),
    '2026-12-23T23:00:00.000Z');
  assert.equal(nextNotificationAt('weekly', preferences('weekly'), '2026-12-23T12:00:00Z'),
    '2026-12-23T23:00:00.000Z');
  assert.equal(isWithinQuietHours('2026-12-23T03:00:00Z', 'America/Bogota', {
    enabled: true, startMinute: 22 * 60, endMinute: 7 * 60,
  }), true);
  assert.equal(quietHoursEnd('2026-12-23T03:00:00Z', 'America/Bogota', {
    enabled: true, startMinute: 22 * 60, endMinute: 7 * 60,
  }).toISOString(), '2026-12-23T12:00:00.000Z');
  assert.equal(nextNotificationAt('daily', preferences('daily', {
    timeZone: 'America/New_York', deliveryTime: {hour: 2, minute: 30},
  }), '2026-03-08T05:00:00Z'), '2026-03-08T07:30:00.000Z');
  assert.equal(notificationWindowKey('weekly', '2026-12-23T23:00:00Z', 'America/Bogota'), 'weekly:2026-12-23');
});

test('callables reject missing App Check, invalid input and persist validated guest preferences', async () => {
  const harness = makeHarness();
  await assert.rejects(harness.service.setSubscription(checkedRequest({}, null)), error =>
    error instanceof HttpsError && error.code === 'failed-precondition');
  await assert.rejects(harness.service.setSubscription(checkedRequest({
    installationId: 'short', fcmToken: TOKEN, preferences: preferences(),
  })), error => error instanceof HttpsError && error.code === 'invalid-argument');
  const result = await harness.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: TOKEN, preferences: preferences('daily'),
  }));
  assert.deepEqual(result, {registered: true, frequency: 'daily'});
  const stored = harness.subscriptions.get(INSTALLATION_ID);
  assert.equal(stored.fcmToken, TOKEN);
  assert.equal(stored.nextDeliveryAt, '2026-12-23T23:00:00.000Z');
  const before = stored.nextDeliveryAt;
  harness.setNow('2026-12-23T13:00:00Z');
  await harness.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: TOKEN, preferences: preferences('daily'),
  }));
  assert.equal(harness.subscriptions.get(INSTALLATION_ID).nextDeliveryAt, before);
});

test('off removes the installation subscription and removal requires App Check', async () => {
  const harness = makeHarness();
  await harness.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: TOKEN, preferences: preferences('weekly'),
  }));
  await assert.rejects(harness.service.removeSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: TOKEN,
  }, null)),
    error => error.code === 'failed-precondition');
  await assert.rejects(harness.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID,
    fcmToken: 'another-token-' + 'y'.repeat(64),
    preferences: preferences('daily'),
  })), error => error.code === 'permission-denied');
  await assert.rejects(harness.service.removeSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: 'another-token-' + 'y'.repeat(64),
  })), error => error.code === 'permission-denied');
  const result = await harness.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: TOKEN, preferences: preferences('off'),
  }));
  assert.deepEqual(result, {registered: false});
  assert.equal(harness.subscriptions.has(INSTALLATION_ID), false);
});

test('FCM token rotation requires the previously registered token', async () => {
  const harness = makeHarness();
  const nextToken = 'rotated-token-' + 'z'.repeat(64);
  await harness.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: TOKEN, preferences: preferences('daily'),
  }));
  await harness.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID,
    fcmToken: nextToken,
    previousFcmToken: TOKEN,
    preferences: preferences('daily'),
  }));
  assert.equal(harness.subscriptions.get(INSTALLATION_ID).fcmToken, nextToken);
  await assert.rejects(harness.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID,
    fcmToken: TOKEN,
    preferences: preferences('weekly'),
  })), error => error.code === 'permission-denied');
  await harness.service.removeSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: nextToken,
  }));
  assert.equal(harness.subscriptions.has(INSTALLATION_ID), false);
});

test('immediate mode groups one release event and deterministic retries do not duplicate accepted delivery', async () => {
  const harness = makeHarness();
  await harness.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: TOKEN, preferences: preferences('immediate'),
  }));
  const releaseEvent = event('release-event-1', ['hola', 'gracias'], '2026-12-23T12:01:00Z');
  assert.deepEqual(await harness.service.onSignReleaseEvent(releaseEvent), {eligible: 1, accepted: 1});
  assert.deepEqual(await harness.service.onSignReleaseEvent(releaseEvent), {eligible: 1, accepted: 0});
  assert.equal(harness.messages.length, 1);
  assert.match(harness.messages[0].notification.body, /2 señas/);
  assert.equal(harness.messages[0].data.notificationType, 'new_signs');
  assert.equal([...harness.deliveries.values()][0].status, 'sent');
});

test('immediate delivery waits until quiet hours end', async () => {
  const harness = makeHarness({now: '2026-12-23T03:00:00Z'});
  const quiet = {enabled: true, startMinute: 22 * 60, endMinute: 7 * 60};
  harness.events.set('release-quiet', event('release-quiet', ['hola'], '2026-12-23T03:01:00Z'));
  await harness.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: TOKEN,
    preferences: preferences('immediate', {quietHours: quiet}),
  }));
  await harness.service.onSignReleaseEvent(event('release-quiet', ['hola'], '2026-12-23T03:01:00Z'));
  assert.equal(harness.messages.length, 0);
  const deferred = [...harness.deliveries.values()][0];
  assert.equal(deferred.status, 'pending');
  assert.equal(deferred.retryAfter, '2026-12-23T12:00:00.000Z');
  harness.setNow('2026-12-23T12:00:00Z');
  await harness.service.runScheduled();
  assert.equal(harness.messages.length, 1);
  assert.equal([...harness.deliveries.values()][0].status, 'sent');
});

test('pending sends cancel sign IDs withdrawn before quiet-hour delivery or retry', async () => {
  const quiet = makeHarness({now: '2026-12-23T03:00:00Z'});
  const quietHours = {enabled: true, startMinute: 22 * 60, endMinute: 7 * 60};
  let activeQuietSigns = ['hola'];
  quiet.store.getActiveSignIds = async () => activeQuietSigns;
  quiet.events.set('release-withdraw-quiet', event(
    'release-withdraw-quiet', ['hola'], '2026-12-23T03:01:00Z',
  ));
  await quiet.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: TOKEN,
    preferences: preferences('immediate', {quietHours}),
  }));
  await quiet.service.onSignReleaseEvent(quiet.events.get('release-withdraw-quiet'));
  activeQuietSigns = [];
  quiet.setNow('2026-12-23T12:00:00Z');
  await quiet.service.runScheduled();
  assert.equal(quiet.messages.length, 0);
  assert.equal([...quiet.deliveries.values()][0].status, 'cancelled');

  const retry = makeHarness({
    sendMessage: () => { throw Object.assign(new Error('network unavailable'), {code: 'messaging/server-unavailable'}); },
  });
  let activeRetrySigns = ['hola'];
  retry.store.getActiveSignIds = async () => activeRetrySigns;
  retry.events.set('release-withdraw-retry', event(
    'release-withdraw-retry', ['hola'], '2026-12-23T12:01:00Z',
  ));
  await retry.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: TOKEN, preferences: preferences('immediate'),
  }));
  await retry.service.onSignReleaseEvent(retry.events.get('release-withdraw-retry'));
  activeRetrySigns = [];
  retry.setNow('2026-12-23T12:15:00Z');
  await retry.service.runScheduled();
  assert.equal(retry.messages.length, 1);
  assert.equal([...retry.deliveries.values()][0].status, 'cancelled');
});

test('daily and weekly modes suppress empty digests and send distinct signs in due digest windows', async () => {
  const daily = makeHarness({now: '2026-12-23T22:00:00Z'});
  await daily.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: TOKEN, preferences: preferences('daily'),
  }));
  daily.setNow('2026-12-23T23:05:00Z');
  await daily.service.runScheduled();
  assert.equal(daily.messages.length, 0);
  assert.equal(daily.subscriptions.get(INSTALLATION_ID).nextDeliveryAt, '2026-12-24T23:00:00.000Z');

  const weekly = makeHarness({now: '2026-12-22T23:00:00Z'});
  await weekly.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: TOKEN, preferences: preferences('weekly'),
  }));
  weekly.events.set('event-a', event('event-a', ['hola', 'gracias'], '2026-12-23T00:00:00Z'));
  weekly.events.set('event-b', event('event-b', ['gracias', 'por-favor'], '2026-12-23T00:30:00Z'));
  weekly.setNow('2026-12-23T23:05:00Z');
  await weekly.service.runScheduled();
  assert.equal(weekly.messages.length, 1);
  assert.match(weekly.messages[0].notification.body, /3 señas/);
  assert.equal(weekly.subscriptions.get(INSTALLATION_ID).nextDeliveryAt, '2026-12-30T23:00:00.000Z');
});

test('transient FCM failures retry on the worker and stop after a bounded number of attempts', async () => {
  let shouldFail = true;
  const harness = makeHarness({sendMessage: () => {
    if (shouldFail) throw Object.assign(new Error('network unavailable'), {code: 'messaging/server-unavailable'});
  }});
  harness.events.set('release-retry', event('release-retry', ['hola'], '2026-12-23T12:01:00Z'));
  await harness.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: TOKEN, preferences: preferences('immediate'),
  }));
  await harness.service.onSignReleaseEvent(event('release-retry', ['hola'], '2026-12-23T12:01:00Z'));
  assert.equal([...harness.deliveries.values()][0].status, 'pending');
  assert.equal([...harness.deliveries.values()][0].retryAfter, '2026-12-23T12:15:00.000Z');
  shouldFail = false;
  harness.setNow('2026-12-23T12:15:00Z');
  await harness.service.runScheduled();
  assert.equal([...harness.deliveries.values()][0].status, 'sent');

  const exhausted = makeHarness({sendMessage: () => {
    throw Object.assign(new Error('network unavailable'), {code: 'messaging/server-unavailable'});
  }});
  exhausted.events.set('release-exhausted', event('release-exhausted', ['hola'], '2026-12-23T12:01:00Z'));
  await exhausted.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: TOKEN, preferences: preferences('immediate'),
  }));
  await exhausted.service.onSignReleaseEvent(event('release-exhausted', ['hola'], '2026-12-23T12:01:00Z'));
  for (let attempt = 2; attempt <= 8; attempt += 1) {
    exhausted.setNow(new Date(Date.parse('2026-12-23T12:00:00Z') + attempt * 15 * 60 * 1000).toISOString());
    await exhausted.service.runScheduled();
  }
  assert.equal([...exhausted.deliveries.values()][0].attempts, 8);
  assert.equal([...exhausted.deliveries.values()][0].status, 'failed');
});

test('events arriving during a scheduled retry remain available for the next local window', async () => {
  const harness = makeHarness({
    now: '2026-12-23T22:00:00Z',
    sendMessage: (_message, attempt) => {
      if (attempt === 1) throw Object.assign(new Error('temporary outage'), {code: 'messaging/server-unavailable'});
    },
  });
  await harness.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: TOKEN, preferences: preferences('daily'),
  }));
  harness.events.set('first-event', event('first-event', ['hola'], '2026-12-23T22:30:00Z'));
  harness.setNow('2026-12-23T23:05:00Z');
  await harness.service.runScheduled();
  assert.equal([...harness.deliveries.values()][0].status, 'pending');

  harness.events.set('late-event', event('late-event', ['gracias'], '2026-12-23T23:10:00Z'));
  harness.setNow('2026-12-23T23:20:00Z');
  await harness.service.runScheduled();
  assert.equal([...harness.deliveries.values()][0].status, 'sent');
  assert.equal(harness.subscriptions.get(INSTALLATION_ID).lastDigestAt, '2026-12-23T23:00:00.000Z');

  harness.setNow('2026-12-24T23:05:00Z');
  await harness.service.runScheduled();
  assert.equal(harness.messages.length, 3);
  assert.match(harness.messages[2].notification.body, /una seña nueva/);
});

test('invalid FCM tokens remove the subscription and operational logs exclude IDs and token values', async () => {
  const harness = makeHarness({sendMessage: () => {
    throw Object.assign(new Error('unregistered'), {code: 'messaging/registration-token-not-registered'});
  }});
  await harness.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: TOKEN, preferences: preferences('immediate'),
  }));
  await harness.service.onSignReleaseEvent(event('release-invalid-token', ['hola'], '2026-12-23T12:01:00Z'));
  assert.equal(harness.subscriptions.has(INSTALLATION_ID), false);
  assert.equal([...harness.deliveries.values()][0].status, 'invalid-token');
  assert.equal(JSON.stringify(harness.errors).includes(INSTALLATION_ID), false);
  assert.equal(JSON.stringify(harness.errors).includes(TOKEN), false);
});

test('immediate and digest messages omit signs that are no longer in the active release', async () => {
  const harness = makeHarness();
  harness.store.getActiveSignIds = async () => ['gracias'];
  await harness.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: TOKEN, preferences: preferences('immediate'),
  }));
  await harness.service.onSignReleaseEvent(event('release-filter', ['hola', 'gracias'], '2026-12-23T12:01:00Z'));
  assert.equal(harness.messages.length, 1);
  assert.match(harness.messages[0].notification.body, /una seña nueva/);
});
