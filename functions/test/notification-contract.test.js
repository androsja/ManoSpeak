import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultNotificationPreferences,
  isNotificationEnabled,
  parseNotificationEvent,
  parseNotificationPreferences,
  validateFcmToken,
  validateInstallationId,
} from '../src/notification-contract.js';

const event = {
  schema: 'vozual.notification-event',
  schemaVersion: 1,
  eventId: 'lsc-co-v101',
  type: 'new_signs',
  languageId: 'lsc-co',
  releaseId: 'lsc-co-json-v101',
  signIds: ['nuevo-uno', 'nuevo-dos'],
  createdAt: '2026-12-23T16:00:00Z',
  published: true,
};

function preferences(overrides = {}) {
  return {
    consented: true,
    frequencyByType: {new_signs: 'weekly'},
    timeZone: 'America/Bogota',
    deliveryTime: {hour: 18, minute: 0},
    weeklyDay: 3,
    quietHours: {enabled: false, startMinute: 1260, endMinute: 480},
    languageIds: ['lsc-co'],
    ...overrides,
  };
}

test('parseNotificationEvent accepts grouped published new-sign events', () => {
  const parsed = parseNotificationEvent(event);
  assert.equal(parsed.signIds.length, 2);
  assert.equal(parsed.type, 'new_signs');
  assert.equal(Object.isFrozen(parsed.signIds), true);
});

test('parseNotificationEvent rejects unsupported, unpublished, empty and duplicate events', () => {
  assert.throws(() => parseNotificationEvent({...event, type: 'announcement'}), /unsupported-event/);
  assert.throws(() => parseNotificationEvent({...event, published: false}), /unsupported-event/);
  assert.throws(() => parseNotificationEvent({...event, signIds: []}), /invalid-sign-ids/);
  assert.throws(() => parseNotificationEvent({...event, signIds: ['hola', 'hola']}), /duplicate-sign-id/);
  assert.throws(() => parseNotificationEvent({...event, releaseId: '../other'}), /invalid-release-id/);
});

test('default preferences select weekly delivery without consent', () => {
  const value = defaultNotificationPreferences();
  assert.equal(value.consented, false);
  assert.equal(value.frequencyByType.new_signs, 'weekly');
  assert.deepEqual(value.deliveryTime, {hour: 18, minute: 0});
  assert.equal(value.weeklyDay, 3);
  assert.equal(isNotificationEnabled(value), false);
});

test('preferences accept every supported frequency and custom local schedules', () => {
  for (const frequency of ['immediate', 'daily', 'weekly', 'off']) {
    const value = parseNotificationPreferences(preferences({
      frequencyByType: {new_signs: frequency},
      deliveryTime: {hour: 7, minute: 45},
      weeklyDay: 6,
      quietHours: {enabled: true, startMinute: 1320, endMinute: 420},
    }));
    assert.equal(value.frequencyByType.new_signs, frequency);
    assert.equal(value.deliveryTime.minute, 45);
  }
});

test('preferences reject invalid time zones, out-of-range schedule values and unregistered types', () => {
  assert.throws(() => parseNotificationPreferences(preferences({timeZone: 'Mars/Olympus'})), /invalid-time-zone/);
  assert.throws(() => parseNotificationPreferences(preferences({deliveryTime: {hour: 24, minute: 0}})), /invalid-delivery-hour/);
  assert.throws(() => parseNotificationPreferences(preferences({deliveryTime: {hour: 8, minute: 7}})), /invalid-delivery-minute/);
  assert.throws(() => parseNotificationPreferences(preferences({weeklyDay: 7})), /invalid-weekday/);
  assert.throws(() => parseNotificationPreferences(preferences({
    frequencyByType: {new_signs: 'weekly', announcement: 'daily'},
  })), /unsupported-frequency/);
});

test('preferences reject ambiguous quiet windows and duplicate language values', () => {
  assert.throws(() => parseNotificationPreferences(preferences({
    quietHours: {enabled: true, startMinute: 480, endMinute: 480},
  })), /invalid-quiet-hours/);
  assert.throws(() => parseNotificationPreferences(preferences({languageIds: ['lsc-co', 'lsc-co']})), /duplicate-language-id/);
});

test('installation IDs and FCM tokens have bounded, nonempty formats', () => {
  assert.equal(validateInstallationId('A1b2C3d4E5f6G7h8'), 'A1b2C3d4E5f6G7h8');
  assert.throws(() => validateInstallationId('short'), /invalid-installation-id/);
  assert.equal(validateFcmToken('a'.repeat(64)).length, 64);
  assert.throws(() => validateFcmToken('short'), /invalid-fcm-token/);
  assert.throws(() => validateFcmToken('a'.repeat(64) + '\n'), /invalid-fcm-token/);
});

test('only explicit consent and a non-off frequency enable remote delivery', () => {
  assert.equal(isNotificationEnabled(preferences()), true);
  assert.equal(isNotificationEnabled(preferences({consented: false})), false);
  assert.equal(isNotificationEnabled(preferences({frequencyByType: {new_signs: 'off'}})), false);
});
