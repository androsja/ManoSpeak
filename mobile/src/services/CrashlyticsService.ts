export type CrashlyticsArea =
  | 'app_init'
  | 'sign_library'
  | 'sign_download'
  | 'avatar_playback'
  | 'speech_recognition'
  | 'billing'
  | 'auth'
  | 'remote_config'
  | 'usage_sync'
  | 'onnx_ml';

type CrashlyticsContextValue = string | number | boolean;

type CrashlyticsSdk = {
  getCrashlytics: () => unknown;
  log: (crashlytics: unknown, message: string) => void;
  recordError: (crashlytics: unknown, error: Error, jsErrorName?: string) => void;
  setAttribute?: (crashlytics: unknown, name: string, value: string) => Promise<unknown>;
  setAttributes?: (
    crashlytics: unknown,
    attributes: Record<string, string>,
  ) => Promise<unknown>;
};

const BLOCKED_CONTEXT_KEYS = new Set([
  'audio',
  'transcript',
  'phrase',
  'phrase_text',
  'spanish',
  'search',
  'query',
  'email',
  'uid',
  'user_id',
  'displayname',
  'display_name',
  'token',
  'receipt',
]);

const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

let cachedSdk: CrashlyticsSdk | null | undefined;
let initialized = false;

function redactEmails(text: string): string {
  return text.replace(EMAIL_PATTERN, '[redacted-email]');
}

function resolveCrashlyticsSdk(): CrashlyticsSdk | null {
  if (cachedSdk !== undefined) return cachedSdk;
  try {
    // Load lazily so Jest suites using minimal react-native mocks stay isolated.
    const mod = require('@react-native-firebase/crashlytics') as Partial<CrashlyticsSdk>;
    if (
      typeof mod?.getCrashlytics === 'function'
      && typeof mod?.log === 'function'
      && typeof mod?.recordError === 'function'
    ) {
      cachedSdk = {
        getCrashlytics: mod.getCrashlytics,
        log: mod.log,
        recordError: mod.recordError,
        setAttribute: typeof mod.setAttribute === 'function' ? mod.setAttribute : undefined,
        setAttributes: typeof mod.setAttributes === 'function' ? mod.setAttributes : undefined,
      };
      return cachedSdk;
    }
  } catch {
    // Crashlytics is optional; app flows must continue if the native module is absent.
  }
  cachedSdk = null;
  return null;
}

function getConfiguredCrashlytics(): {sdk: CrashlyticsSdk; instance: unknown} | null {
  const sdk = resolveCrashlyticsSdk();
  if (!sdk) return null;
  try {
    const instance = sdk.getCrashlytics();
    if (!initialized) {
      initialized = true;
      sdk.setAttribute?.(instance, 'app_surface', 'mobile').catch(() => undefined);
    }
    return {sdk, instance};
  } catch {
    return null;
  }
}

export function sanitizeCrashlyticsAttributes(
  attributes: Record<string, unknown>,
): Record<string, string> {
  const clean: Record<string, string> = {};
  for (const [rawKey, rawValue] of Object.entries(attributes)) {
    const key = rawKey.trim().toLowerCase().slice(0, 40);
    if (!key || BLOCKED_CONTEXT_KEYS.has(key)) continue;
    if (typeof rawValue === 'string') {
      clean[key] = redactEmails(rawValue).slice(0, 100);
    } else if (typeof rawValue === 'number' && Number.isFinite(rawValue)) {
      clean[key] = String(rawValue);
    } else if (typeof rawValue === 'boolean') {
      clean[key] = String(rawValue);
    }
  }
  return clean;
}

function toSafeError(error: unknown, fallbackMessage: string): Error {
  if (error instanceof Error) {
    const safeMessage = redactEmails(error.message || fallbackMessage).slice(0, 300);
    if (safeMessage === error.message) return error;
    const sanitized = new Error(safeMessage);
    sanitized.name = error.name || 'Error';
    sanitized.stack = error.stack;
    return sanitized;
  }
  if (typeof error === 'string') {
    return new Error(redactEmails(error).slice(0, 300) || fallbackMessage);
  }
  if (error && typeof error === 'object' && 'message' in error) {
    const rawMsg = (error as {message?: unknown}).message;
    const rawCode = 'code' in error ? (error as {code?: unknown}).code : undefined;
    const prefix = typeof rawCode === 'string' && rawCode ? `[${rawCode}] ` : '';
    const msg = typeof rawMsg === 'string' ? rawMsg : fallbackMessage;
    return new Error(redactEmails(`${prefix}${msg}`).slice(0, 300));
  }
  return new Error(fallbackMessage);
}

/** Ensures Crashlytics native/JS global handlers are attached at startup. */
export function initializeCrashlytics(): void {
  getConfiguredCrashlytics();
}

/** Appends a sanitized breadcrumb message to Crashlytics' rolling log buffer. */
export function logCrashlyticsBreadcrumb(message: string): void {
  const client = getConfiguredCrashlytics();
  if (!client) return;
  try {
    const safeMessage = redactEmails(message).trim().slice(0, 200);
    if (!safeMessage) return;
    client.sdk.log(client.instance, safeMessage);
  } catch {
    // Telemetry must never disrupt app execution.
  }
}

/** Sets non-PII string attributes on Crashlytics reports. */
export function setCrashlyticsContext(
  attributes: Record<string, CrashlyticsContextValue>,
): void {
  const client = getConfiguredCrashlytics();
  if (!client) return;
  const clean = sanitizeCrashlyticsAttributes(attributes);
  if (Object.keys(clean).length === 0) return;
  try {
    if (client.sdk.setAttributes) {
      client.sdk.setAttributes(client.instance, clean).catch(() => undefined);
    } else if (client.sdk.setAttribute) {
      for (const [key, value] of Object.entries(clean)) {
        client.sdk.setAttribute(client.instance, key, value).catch(() => undefined);
      }
    }
  } catch {
    // Telemetry must never disrupt app execution.
  }
}

/** Records a non-fatal error with area classification and privacy-safe context. */
export function recordNonFatalError(
  area: CrashlyticsArea,
  error: unknown,
  context?: Record<string, CrashlyticsContextValue>,
): void {
  const client = getConfiguredCrashlytics();
  if (!client) return;
  try {
    const cleanContext = sanitizeCrashlyticsAttributes({
      error_area: area,
      ...(context ?? {}),
    });
    if (client.sdk.setAttributes) {
      client.sdk.setAttributes(client.instance, cleanContext).catch(() => undefined);
    }
    const safeError = toSafeError(error, `Non-fatal error in ${area}`);
    client.sdk.log(client.instance, `non_fatal:${area}:${safeError.message.slice(0, 140)}`);
    client.sdk.recordError(
      client.instance,
      safeError,
      `${area}:${safeError.name || 'Error'}`,
    );
  } catch {
    // Telemetry must never disrupt app execution.
  }
}

export function resetCrashlyticsForTests(): void {
  cachedSdk = undefined;
  initialized = false;
}
