import assert from 'node:assert/strict';
import test from 'node:test';
import {HttpsError} from 'firebase-functions/v2/https';
import {
  createNotificationDeliveryService,
  createFirebaseNotificationStore,
  createSignNotificationMessage,
  isWithinQuietHours,
  NOTIFICATION_CALLABLE_RATE_LIMIT,
  NOTIFICATION_CALLABLE_RATE_WINDOW_MS,
  NOTIFICATION_DELIVERY_RETENTION_MS,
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

function makeHarness({now = '2026-12-23T12:00:00.000Z', sendMessage, validateToken, logger} = {}) {
  let current = new Date(now);
  const subscriptions = new Map();
  const deliveries = new Map();
  const rateLimits = new Map();
  const events = new Map();
  const messages = [];
  const errors = [];
  const validatedTokens = [];
  const safeLogger = logger ?? {
    info: (...args) => errors.push(['info', ...args]),
    warn: (...args) => errors.push(['warn', ...args]),
    error: (...args) => errors.push(['error', ...args]),
  };
  const snapshot = (id, value) => ({id, data: () => structuredClone(value)});
  const store = {
    consumeCallableRateLimit: async (id, nowIso) => {
      const nowMs = Date.parse(nowIso);
      const previous = rateLimits.get(id);
      const activeWindow = previous && nowMs >= previous.windowStartedAt
        && nowMs - previous.windowStartedAt < NOTIFICATION_CALLABLE_RATE_WINDOW_MS;
      if (activeWindow && previous.requestCount >= NOTIFICATION_CALLABLE_RATE_LIMIT) return false;
      const windowStartedAt = activeWindow ? previous.windowStartedAt : nowMs;
      const requestCount = activeWindow ? previous.requestCount + 1 : 1;
      rateLimits.set(id, {windowStartedAt, requestCount});
      return requestCount <= NOTIFICATION_CALLABLE_RATE_LIMIT;
    },
    getSubscription: async id => subscriptions.has(id) ? structuredClone(subscriptions.get(id)) : undefined,
    putSubscription: async (id, value) => subscriptions.set(id, structuredClone(value)),
    putSubscriptionIfTokenMatches: async (id, expectedToken, value) => {
      const current = subscriptions.get(id);
      if (current && current.fcmToken !== expectedToken) return false;
      if (!current && value.fcmToken !== expectedToken) return false;
      subscriptions.set(id, structuredClone(value));
      return true;
    },
    removeSubscription: async id => subscriptions.delete(id),
    removeSubscriptionIfTokenMatches: async (id, expectedToken) => {
      const current = subscriptions.get(id);
      if (!current || current.fcmToken !== expectedToken) return false;
      return subscriptions.delete(id);
    },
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
    getActiveSignNames: async () => ({hola: 'HOLA', gracias: 'GRACIAS', 'por-favor': 'POR FAVOR'}),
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
        expireAt: previous.expireAt ?? record.expireAt,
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
    validateToken: async token => {
      validatedTokens.push(token);
      if (validateToken) return validateToken(token);
    },
    sendMessage: async message => {
      messages.push(message);
      if (sendMessage) return sendMessage(message, messages.length);
      return 'message-id';
    },
  });
  return {
    service, store, subscriptions, deliveries, rateLimits, events, messages, errors, validatedTokens,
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

test('push copy names one sign, previews grouped signs and falls back safely without names', () => {
  const single = createSignNotificationMessage({
    deliveryId: 'delivery-one', languageId: 'lsc-co', signCount: 1, signNames: ['HOLA'],
  });
  assert.equal(single.notification.title, '¡Nueva seña: HOLA!');
  assert.equal(single.notification.body, 'Ya puedes descubrirla en tu biblioteca.');
  assert.equal(single.data.signCount, '1');
  assert.equal(single.data.signNames, '["HOLA"]');
  assert.equal(single.android.notification.channelId, 'vozual_updates');
  assert.equal(single.apns.payload.aps.sound, 'default');
  assert.equal(single.apns.headers['apns-collapse-id'], 'delivery-one');

  const grouped = createSignNotificationMessage({
    deliveryId: 'delivery-many', languageId: 'lsc-co', signCount: 5,
    signNames: ['HOLA', 'GRACIAS', 'POR FAVOR', 'NO DEBE MOSTRARSE'],
  });
  assert.equal(grouped.notification.title, '¡5 nuevas señas en VOZUAL!');
  assert.equal(grouped.notification.body, 'Incluye HOLA, GRACIAS y 3 más; ya están en tu biblioteca.');
  assert.equal(grouped.data.signNames, '["HOLA","GRACIAS","POR FAVOR"]');

  const fallback = createSignNotificationMessage({
    deliveryId: 'delivery-no-names', languageId: 'lsc-co', signCount: 2,
  });
  assert.equal(fallback.notification.body, 'Ya puedes explorar 2 señas nuevas en tu biblioteca.');
  assert.equal(fallback.data.signNames, '[]');

  const unnamedSingle = createSignNotificationMessage({
    deliveryId: 'delivery-unnamed', languageId: 'lsc-co', signCount: 1,
  });
  assert.equal(unnamedSingle.notification.title, 'Nueva seña en VOZUAL');
  assert.equal(unnamedSingle.notification.body, 'Ya puedes descubrirla en tu biblioteca.');

  const sanitized = createSignNotificationMessage({
    deliveryId: 'delivery-sanitized', languageId: 'lsc-co', signCount: 3,
    signNames: ['HOLA', 'hola', 'GRACIAS\nOYENTE', 'GRACIAS'],
  });
  assert.equal(sanitized.data.signNames, '["HOLA","GRACIAS"]');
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

test('preflights new FCM tokens before storing them and skips unchanged tokens', async () => {
  const harness = makeHarness();
  await harness.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: TOKEN, preferences: preferences('weekly'),
  }));
  assert.deepEqual(harness.validatedTokens, [TOKEN]);
  const nextToken = 'rotated-token-' + 'v'.repeat(64);
  await harness.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID,
    fcmToken: nextToken,
    previousFcmToken: TOKEN,
    preferences: preferences('daily'),
  }));
  assert.deepEqual(harness.validatedTokens, [TOKEN, nextToken]);
  await harness.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID,
    fcmToken: nextToken,
    previousFcmToken: nextToken,
    preferences: preferences('weekly'),
  }));
  assert.deepEqual(harness.validatedTokens, [TOKEN, nextToken]);
});

test('rejects an FCM-unregistered token without persisting the subscription', async () => {
  const harness = makeHarness({
    validateToken: async () => {
      throw Object.assign(new Error('registration-token-not-registered'), {
        code: 'messaging/registration-token-not-registered',
      });
    },
  });
  await assert.rejects(harness.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: TOKEN, preferences: preferences('weekly'),
  })), error => error instanceof HttpsError
    && error.code === 'failed-precondition'
    && error.message === 'notification-fcm-token-invalid');
  assert.equal(harness.subscriptions.has(INSTALLATION_ID), false);
});

test('valid subscription callables are rate-limited per installation and reset after the window', async () => {
  const harness = makeHarness();
  await assert.rejects(harness.service.setSubscription(checkedRequest({
    installationId: 'short', fcmToken: TOKEN, preferences: preferences(),
  })), error => error.code === 'invalid-argument');
  await harness.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: TOKEN, preferences: preferences('weekly'),
  }));
  await assert.rejects(harness.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID,
    fcmToken: 'another-token-' + 'y'.repeat(64),
    preferences: preferences('daily'),
  })), error => error.code === 'permission-denied');
  const concurrentCalls = await Promise.all(Array.from(
    {length: NOTIFICATION_CALLABLE_RATE_LIMIT - 1}, () => harness.service.setSubscription(checkedRequest({
      installationId: INSTALLATION_ID, fcmToken: TOKEN, preferences: preferences('weekly'),
    })),
  ));
  assert.equal(concurrentCalls.length, NOTIFICATION_CALLABLE_RATE_LIMIT - 1);
  await assert.rejects(harness.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: TOKEN, preferences: preferences('daily'),
  })), error => error instanceof HttpsError
    && error.code === 'resource-exhausted'
    && error.message === 'notification-rate-limit-exceeded');
  await assert.rejects(harness.service.removeSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: TOKEN,
  })), error => error.code === 'resource-exhausted');

  harness.setNow(new Date(harness.current().getTime() + NOTIFICATION_CALLABLE_RATE_WINDOW_MS + 1));
  await harness.service.removeSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: TOKEN,
  }));
  assert.equal(harness.subscriptions.has(INSTALLATION_ID), false);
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

test('a new installation cannot claim a different previous token', async () => {
  const harness = makeHarness();
  await assert.rejects(harness.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID,
    fcmToken: TOKEN,
    previousFcmToken: 'stolen-previous-token-' + 'a'.repeat(64),
    preferences: preferences('weekly'),
  })), error => error instanceof HttpsError && error.code === 'permission-denied');
  assert.equal(harness.subscriptions.has(INSTALLATION_ID), false);
});

test('turning notifications off while the token rotates removes the proven old subscription', async () => {
  const harness = makeHarness();
  const rotatedToken = 'rotated-token-' + 'm'.repeat(64);
  await harness.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: TOKEN, preferences: preferences('weekly'),
  }));
  const result = await harness.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID,
    fcmToken: rotatedToken,
    previousFcmToken: TOKEN,
    preferences: preferences('off'),
  }));
  assert.deepEqual(result, {registered: false});
  assert.equal(harness.subscriptions.has(INSTALLATION_ID), false);
});

test('concurrent first registrations cannot replace a token after the installation is claimed', async () => {
  const harness = makeHarness();
  const competingToken = 'competing-token-' + 'q'.repeat(64);
  const outcomes = await Promise.allSettled([
    harness.service.setSubscription(checkedRequest({
      installationId: INSTALLATION_ID, fcmToken: TOKEN, preferences: preferences('weekly'),
    })),
    harness.service.setSubscription(checkedRequest({
      installationId: INSTALLATION_ID, fcmToken: competingToken, preferences: preferences('daily'),
    })),
  ]);
  assert.equal(outcomes.filter(outcome => outcome.status === 'fulfilled').length, 1);
  assert.equal(outcomes.filter(outcome => outcome.status === 'rejected'
    && outcome.reason.code === 'permission-denied').length, 1);
  assert.ok([TOKEN, competingToken].includes(harness.subscriptions.get(INSTALLATION_ID).fcmToken));
});

test('subscription writes discard caller-controlled server fields and require consent', async () => {
  const harness = makeHarness();
  const forged = {
    ...preferences('daily'),
    schema: 'attacker.schema',
    installationId: 'other-installation-123',
    fcmToken: 'forged-token',
    createdAt: '1970-01-01T00:00:00Z',
    consentedAt: '1970-01-01T00:00:00Z',
    admin: true,
  };
  await harness.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: TOKEN, preferences: forged,
  }));
  const stored = harness.subscriptions.get(INSTALLATION_ID);
  assert.equal(stored.schema, 'vozual.notification-subscription');
  assert.equal(stored.installationId, INSTALLATION_ID);
  assert.equal(stored.fcmToken, TOKEN);
  assert.notEqual(stored.createdAt, forged.createdAt);
  assert.equal(Object.hasOwn(stored, 'admin'), false);

  const noConsent = makeHarness();
  const result = await noConsent.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID,
    fcmToken: TOKEN,
    preferences: preferences('weekly', {consented: false}),
  }));
  assert.deepEqual(result, {registered: false});
  assert.equal(noConsent.subscriptions.size, 0);
});

test('bad token and oversized language inputs are rejected before any write', async () => {
  const harness = makeHarness();
  const invalidTokens = [
    'x'.repeat(31),
    'x'.repeat(4097),
    'x'.repeat(32) + '\u0000',
    'x'.repeat(32) + '\n',
  ];
  for (const fcmToken of invalidTokens) {
    await assert.rejects(harness.service.setSubscription(checkedRequest({
      installationId: INSTALLATION_ID, fcmToken, preferences: preferences('weekly'),
    })), error => error instanceof HttpsError && error.code === 'invalid-argument');
  }
  await assert.rejects(harness.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID,
    fcmToken: TOKEN,
    preferences: preferences('weekly', {languageIds: Array.from({length: 33}, (_, index) => 'lang-' + index)}),
  })), error => error instanceof HttpsError && error.code === 'invalid-argument');
  assert.equal(harness.subscriptions.size, 0);
});

test('a token change racing with opt-out cannot delete another token owner subscription', async () => {
  const harness = makeHarness();
  const rotatedToken = 'rotated-token-' + 'r'.repeat(64);
  await harness.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: TOKEN, preferences: preferences('weekly'),
  }));
  const originalGet = harness.store.getSubscription;
  let replaceAfterRead = true;
  harness.store.getSubscription = async id => {
    const value = await originalGet(id);
    if (replaceAfterRead) {
      replaceAfterRead = false;
      harness.subscriptions.set(id, {...value, fcmToken: rotatedToken});
    }
    return value;
  };
  await assert.rejects(harness.service.removeSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: TOKEN,
  })), error => error instanceof HttpsError && error.code === 'permission-denied');
  assert.equal(harness.subscriptions.get(INSTALLATION_ID).fcmToken, rotatedToken);
});

test('cleanup for an invalid old FCM token cannot delete a concurrently rotated token', async () => {
  const rotatedToken = 'rotated-token-' + 'v'.repeat(64);
  let harness;
  harness = makeHarness({sendMessage: () => {
    harness.subscriptions.set(INSTALLATION_ID, {
      ...harness.subscriptions.get(INSTALLATION_ID), fcmToken: rotatedToken,
    });
    throw Object.assign(new Error('unregistered'), {
      code: 'messaging/registration-token-not-registered',
    });
  }});
  await harness.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: TOKEN, preferences: preferences('immediate'),
  }));
  await harness.service.onSignReleaseEvent(event('release-stale-token', ['hola'], '2026-12-23T12:01:00Z'));
  assert.equal(harness.subscriptions.get(INSTALLATION_ID).fcmToken, rotatedToken);
  assert.equal([...harness.deliveries.values()][0].status, 'invalid-token');
});

test('forged or malformed release events never reach FCM', async () => {
  const harness = makeHarness();
  await harness.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: TOKEN, preferences: preferences('immediate'),
  }));
  for (const invalidEvent of [
    {...event('unpublished', ['hola']), published: false},
    {...event('wrong-type', ['hola']), type: 'admin_broadcast'},
    {...event('duplicate-sign', ['hola', 'hola'])},
    {...event('unsafe-language', ['hola']), languageId: '../other'},
  ]) {
    await assert.rejects(harness.service.onSignReleaseEvent(invalidEvent));
  }
  assert.equal(harness.messages.length, 0);
  assert.equal(harness.deliveries.size, 0);
});

test('push payloads do not contain recipient tokens, installation IDs or event IDs', async () => {
  const harness = makeHarness();
  harness.events.set('private-event-id', event('private-event-id', ['hola'], '2026-12-23T12:01:00Z'));
  await harness.service.setSubscription(checkedRequest({
    installationId: INSTALLATION_ID, fcmToken: TOKEN, preferences: preferences('immediate'),
  }));
  await harness.service.onSignReleaseEvent(harness.events.get('private-event-id'));
  const message = harness.messages[0];
  assert.equal(message.token, TOKEN);
  const publicPayload = JSON.stringify({notification: message.notification, data: message.data});
  assert.equal(publicPayload.includes(TOKEN), false);
  assert.equal(publicPayload.includes(INSTALLATION_ID), false);
  assert.equal(publicPayload.includes('private-event-id'), false);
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
  assert.equal(harness.messages[0].notification.title, '¡2 nuevas señas en VOZUAL!');
  assert.equal(harness.messages[0].notification.body, 'Incluye HOLA y GRACIAS; ya están en tu biblioteca.');
  assert.equal(harness.messages[0].data.signNames, '["HOLA","GRACIAS"]');
  assert.equal(harness.messages[0].data.notificationType, 'new_signs');
  const delivery = [...harness.deliveries.values()][0];
  assert.equal(delivery.status, 'sent');
  assert.equal(delivery.expireAt.toISOString(), new Date(
    Date.parse('2026-12-23T12:00:00.000Z') + NOTIFICATION_DELIVERY_RETENTION_MS,
  ).toISOString());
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
  assert.equal(deferred.expireAt.toISOString(), new Date(
    Date.parse('2026-12-23T03:00:00.000Z') + NOTIFICATION_DELIVERY_RETENTION_MS,
  ).toISOString());
  harness.setNow('2026-12-23T12:00:00Z');
  await harness.service.runScheduled();
  assert.equal(harness.messages.length, 1);
  assert.equal(harness.messages[0].notification.title, '¡Nueva seña: HOLA!');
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
  assert.equal(weekly.messages[0].notification.title, '¡3 nuevas señas en VOZUAL!');
  assert.match(weekly.messages[0].notification.body, /HOLA, GRACIAS y POR FAVOR/);
  assert.equal(weekly.messages[0].data.signNames, '["HOLA","GRACIAS","POR FAVOR"]');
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
  const originalExpiry = [...harness.deliveries.values()][0].expireAt.toISOString();
  shouldFail = false;
  harness.setNow('2026-12-23T12:15:00Z');
  await harness.service.runScheduled();
  assert.equal([...harness.deliveries.values()][0].status, 'sent');
  assert.equal([...harness.deliveries.values()][0].expireAt.toISOString(), originalExpiry);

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
  assert.equal(harness.messages[2].notification.title, '¡Nueva seña: GRACIAS!');
  assert.equal(harness.messages[2].data.signNames, '["GRACIAS"]');
  assert.equal(harness.messages[2].data.signCount, '1');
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
  assert.equal(harness.messages[0].notification.body, 'Ya puedes descubrirla en tu biblioteca.');
  assert.equal(harness.messages[0].notification.title, '¡Nueva seña: GRACIAS!');
  assert.equal(harness.messages[0].data.signNames, '["GRACIAS"]');
});

test('Firebase notification store resolves names only from the active published release', async () => {
  const documents = new Map([
    ['signJsonReleasePointers/lsc-co', {
      schema: 'vozual.sign-json-release-pointer', languageId: 'lsc-co',
      releaseId: 'release-active', published: true,
    }],
    ['signJsonReleases/release-active', {
      schema: 'vozual.sign-json-release', languageId: 'lsc-co',
      releaseId: 'release-active', published: true,
      signs: [
        {id: 'lsc-co-hola', gloss: 'HOLA'},
        {id: 'lsc-co-gracias', gloss: 'GRACIAS'},
      ],
    }],
  ]);
  const store = createFirebaseNotificationStore({
    collection: () => ({}),
    doc: path => ({
      get: async () => ({exists: documents.has(path), data: () => documents.get(path)}),
    }),
  });

  assert.deepEqual({...await store.getActiveSignNames('lsc-co')}, {
    'lsc-co-hola': 'HOLA',
    'lsc-co-gracias': 'GRACIAS',
  });
  assert.deepEqual(await store.getActiveSignIds('lsc-co'), ['lsc-co-hola', 'lsc-co-gracias']);
});

test('Firebase subscription store checks token continuity inside Firestore transactions', async () => {
  const documents = new Map();
  let transactionTail = Promise.resolve();
  const reference = path => ({
    get: async () => ({exists: documents.has(path), data: () => documents.get(path)}),
    set: async value => documents.set(path, structuredClone(value)),
    delete: async () => documents.delete(path),
  });
  const db = {
    runTransaction: callback => {
      const result = transactionTail.then(() => callback({
        get: async ref => ref.get(),
        set: (ref, value) => documents.set(ref.path, structuredClone(value)),
        delete: ref => documents.delete(ref.path),
      }));
      transactionTail = result.catch(() => undefined);
      return result;
    },
    doc: path => reference(path),
  };
  const baseRef = reference;
  db.collection = name => ({doc: id => ({
    ...baseRef(name + '/' + id),
    path: name + '/' + id,
  })});
  const store = createFirebaseNotificationStore(db);
  const path = 'notificationInstallations/' + INSTALLATION_ID;
  const rotatedToken = 'rotated-token-' + 's'.repeat(64);
  const initial = {installationId: INSTALLATION_ID, fcmToken: TOKEN, consented: true};
  assert.equal(await store.putSubscriptionIfTokenMatches(INSTALLATION_ID, TOKEN, initial), true);
  assert.equal(await store.putSubscriptionIfTokenMatches(INSTALLATION_ID, rotatedToken, {
    ...initial, fcmToken: rotatedToken,
  }), false);
  assert.equal(documents.get(path).fcmToken, TOKEN);
  assert.equal(await store.putSubscriptionIfTokenMatches(INSTALLATION_ID, TOKEN, {
    ...initial, fcmToken: rotatedToken,
  }), true);
  assert.equal(documents.get(path).fcmToken, rotatedToken);
  assert.equal(await store.removeSubscriptionIfTokenMatches(INSTALLATION_ID, TOKEN), false);
  assert.equal(documents.has(path), true);
  assert.equal(await store.removeSubscriptionIfTokenMatches(INSTALLATION_ID, rotatedToken), true);
  assert.equal(documents.has(path), false);

  for (let request = 0; request < NOTIFICATION_CALLABLE_RATE_LIMIT; request += 1) {
    assert.equal(await store.consumeCallableRateLimit(
      INSTALLATION_ID, '2026-12-23T12:00:00.000Z',
    ), true);
  }
  assert.equal(await store.consumeCallableRateLimit(
    INSTALLATION_ID, '2026-12-23T12:00:00.000Z',
  ), false);
  const rateLimitEntries = [...documents.entries()]
    .filter(([documentPath]) => documentPath.startsWith('notificationRequestLimits/'));
  assert.equal(rateLimitEntries.length, 1);
  assert.equal(rateLimitEntries[0][0].includes(INSTALLATION_ID), false);
  assert.equal(rateLimitEntries[0][1].requestCount, NOTIFICATION_CALLABLE_RATE_LIMIT);
  assert.ok(rateLimitEntries[0][1].expireAt instanceof Date);
  assert.equal(await store.consumeCallableRateLimit(
    INSTALLATION_ID, '2026-12-23T13:00:00.001Z',
  ), true);
  const concurrent = await Promise.all(Array.from({length: 40}, () =>
    store.consumeCallableRateLimit('install_concurrent_123456', '2026-12-23T14:00:00.000Z')));
  assert.equal(concurrent.filter(Boolean).length, NOTIFICATION_CALLABLE_RATE_LIMIT);
  assert.equal(concurrent.filter(allowed => !allowed).length, 10);
});
