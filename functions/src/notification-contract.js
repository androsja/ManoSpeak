export const NOTIFICATION_SCHEMA = 'vozual.notification-event';
export const NOTIFICATION_SUBSCRIPTION_SCHEMA = 'vozual.notification-subscription';
export const NOTIFICATION_SCHEMA_VERSION = 1;
export const NOTIFICATION_FREQUENCIES = Object.freeze(['immediate', 'daily', 'weekly', 'off']);
export const SCHEDULE_MINUTES = Object.freeze([0, 15, 30, 45]);
const MAX_NOTIFICATION_LANGUAGES = 32;

export const NOTIFICATION_TYPES = Object.freeze({
  new_signs: Object.freeze({
    defaultFrequency: 'weekly',
    frequencies: NOTIFICATION_FREQUENCIES,
    grouping: 'release',
  }),
});

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;

export class NotificationContractError extends Error {
  constructor(code) {
    super(code);
    this.name = 'NotificationContractError';
    this.code = code;
  }
}

function requireObject(value, code) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new NotificationContractError(code);
  }
  return value;
}

function requireSafeId(value, code) {
  if (typeof value !== 'string' || !SAFE_ID.test(value)) {
    throw new NotificationContractError(code);
  }
  return value;
}

function requireScheduleMinute(value, code) {
  if (!Number.isInteger(value) || !SCHEDULE_MINUTES.includes(value)) {
    throw new NotificationContractError(code);
  }
  return value;
}

function requireHour(value, code) {
  if (!Number.isInteger(value) || value < 0 || value > 23) {
    throw new NotificationContractError(code);
  }
  return value;
}

function requireTimeZone(value) {
  if (typeof value !== 'string' || value.length > 64) {
    throw new NotificationContractError('invalid-time-zone');
  }
  try {
    new Intl.DateTimeFormat('en-US', {timeZone: value});
  } catch {
    throw new NotificationContractError('invalid-time-zone');
  }
  return value;
}

function requireTimestamp(value) {
  if (typeof value === 'string' && Number.isFinite(Date.parse(value))) return value;
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  if (value && typeof value.toDate === 'function' && value.toDate() instanceof Date) return value;
  throw new NotificationContractError('invalid-created-at');
}

export function parseNotificationEvent(value) {
  const event = requireObject(value, 'invalid-event');
  if (event.schema !== NOTIFICATION_SCHEMA || event.schemaVersion !== NOTIFICATION_SCHEMA_VERSION
      || event.type !== 'new_signs' || event.published !== true) {
    throw new NotificationContractError('unsupported-event');
  }
  const eventId = requireSafeId(event.eventId, 'invalid-event-id');
  const languageId = requireSafeId(event.languageId, 'invalid-language-id');
  const releaseId = requireSafeId(event.releaseId, 'invalid-release-id');
  if (!Array.isArray(event.signIds) || event.signIds.length === 0 || event.signIds.length > 10000) {
    throw new NotificationContractError('invalid-sign-ids');
  }
  const signIds = event.signIds.map(signId => requireSafeId(signId, 'invalid-sign-id'));
  if (new Set(signIds).size !== signIds.length) {
    throw new NotificationContractError('duplicate-sign-id');
  }
  return Object.freeze({
    schema: NOTIFICATION_SCHEMA,
    schemaVersion: NOTIFICATION_SCHEMA_VERSION,
    eventId,
    type: 'new_signs',
    languageId,
    releaseId,
    signIds: Object.freeze(signIds),
    createdAt: requireTimestamp(event.createdAt),
    published: true,
  });
}

export function parseNotificationPreferences(value) {
  const preferences = requireObject(value, 'invalid-preferences');
  if (typeof preferences.consented !== 'boolean') {
    throw new NotificationContractError('invalid-consent');
  }
  const frequencyByType = requireObject(preferences.frequencyByType, 'invalid-frequencies');
  for (const [type, frequency] of Object.entries(frequencyByType)) {
    const registeredType = NOTIFICATION_TYPES[type];
    if (!registeredType || !registeredType.frequencies.includes(frequency)) {
      throw new NotificationContractError('unsupported-frequency');
    }
  }
  if (!Object.hasOwn(frequencyByType, 'new_signs')) {
    throw new NotificationContractError('missing-sign-frequency');
  }
  const deliveryTime = requireObject(preferences.deliveryTime, 'invalid-delivery-time');
  const hour = requireHour(deliveryTime.hour, 'invalid-delivery-hour');
  const minute = requireScheduleMinute(deliveryTime.minute, 'invalid-delivery-minute');
  if (!Number.isInteger(preferences.weeklyDay) || preferences.weeklyDay < 0 || preferences.weeklyDay > 6) {
    throw new NotificationContractError('invalid-weekday');
  }
  if (!Array.isArray(preferences.languageIds) || preferences.languageIds.length === 0
      || preferences.languageIds.length > MAX_NOTIFICATION_LANGUAGES) {
    throw new NotificationContractError('invalid-languages');
  }
  const languageIds = preferences.languageIds.map(id => requireSafeId(id, 'invalid-language-id'));
  if (new Set(languageIds).size !== languageIds.length) {
    throw new NotificationContractError('duplicate-language-id');
  }
  const quietHours = requireObject(preferences.quietHours, 'invalid-quiet-hours');
  if (typeof quietHours.enabled !== 'boolean'
      || !Number.isInteger(quietHours.startMinute) || quietHours.startMinute < 0 || quietHours.startMinute >= 1440
      || !Number.isInteger(quietHours.endMinute) || quietHours.endMinute < 0 || quietHours.endMinute >= 1440
      || quietHours.startMinute % 15 !== 0 || quietHours.endMinute % 15 !== 0
      || quietHours.startMinute === quietHours.endMinute) {
    throw new NotificationContractError('invalid-quiet-hours');
  }

  return Object.freeze({
    consented: preferences.consented,
    frequencyByType: Object.freeze({new_signs: frequencyByType.new_signs}),
    timeZone: requireTimeZone(preferences.timeZone),
    deliveryTime: Object.freeze({hour, minute}),
    weeklyDay: preferences.weeklyDay,
    quietHours: Object.freeze({
      enabled: quietHours.enabled,
      startMinute: quietHours.startMinute,
      endMinute: quietHours.endMinute,
    }),
    languageIds: Object.freeze(languageIds),
  });
}

export function defaultNotificationPreferences(timeZone = 'America/Bogota') {
  return parseNotificationPreferences({
    consented: false,
    frequencyByType: {new_signs: NOTIFICATION_TYPES.new_signs.defaultFrequency},
    timeZone,
    deliveryTime: {hour: 18, minute: 0},
    weeklyDay: 3,
    quietHours: {enabled: false, startMinute: 1260, endMinute: 480},
    languageIds: ['lsc-co'],
  });
}

export function validateInstallationId(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{10,128}$/.test(value)) {
    throw new NotificationContractError('invalid-installation-id');
  }
  return value;
}

export function validateFcmToken(value) {
  if (typeof value !== 'string' || value.length < 32 || value.length > 4096
      || /[\s\u0000-\u001f\u007f]/u.test(value)) {
    throw new NotificationContractError('invalid-fcm-token');
  }
  return value;
}

export function isNotificationEnabled(preferences, type = 'new_signs') {
  const parsed = parseNotificationPreferences(preferences);
  return parsed.consented && parsed.frequencyByType[type] !== 'off';
}
