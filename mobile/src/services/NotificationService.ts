import {getApp} from '@react-native-firebase/app';
import {
  getToken as getAppCheckToken,
  initializeAppCheck,
  ReactNativeFirebaseAppCheckProvider,
} from '@react-native-firebase/app-check';
import {
  deleteToken as deleteFcmToken,
  getMessaging,
  getToken as getFcmToken,
  getInitialNotification,
  hasPermission,
  onMessage,
  onNotificationOpenedApp,
  onTokenRefresh,
  requestPermission,
  AuthorizationStatus,
} from '@react-native-firebase/messaging';
import {getInstallations, getId} from '@react-native-firebase/installations';
import {getFunctions, httpsCallable} from '@react-native-firebase/functions';
import {PermissionsAndroid, Platform} from 'react-native';

export type NotificationFrequency = 'immediate' | 'daily' | 'weekly' | 'off';

export type NotificationPreferences = {
  consented: boolean;
  frequencyByType: {new_signs: NotificationFrequency};
  timeZone: string;
  deliveryTime: {hour: number; minute: number};
  weeklyDay: number;
  quietHours: {enabled: boolean; startMinute: number; endMinute: number};
  languageIds: string[];
};

export type NotificationInboxOpenRequest = {
  type: 'new_signs';
  deliveryId: string;
  languageId: string;
} | {
  type: 'unsupported';
  languageId?: string;
  fallback: true;
};

type StoredNotificationState = {
  schema: 'vozual.notification-local-state';
  schemaVersion: 1;
  preferences: NotificationPreferences;
  registeredFcmToken?: string;
  registrationState: 'off' | 'pending' | 'active';
  inboxDirty?: boolean;
};

type CallableSubscription = {
  installationId: string;
  fcmToken: string;
  previousFcmToken?: string;
  preferences: NotificationPreferences;
};

type NotificationStateStore = {
  read: () => Promise<StoredNotificationState>;
  write: (state: StoredNotificationState) => Promise<void>;
};

type NotificationClientDependencies = {
  permission: {
    request: () => Promise<boolean>;
    hasPermission: () => Promise<boolean>;
  };
  messaging: {
    getToken: () => Promise<string>;
    deleteToken: () => Promise<void>;
    setAutoInitEnabled: (enabled: boolean) => Promise<void>;
    onTokenRefresh: (listener: (token: string) => void) => () => void;
    onMessage: (listener: (message: unknown) => void) => () => void;
    onNotificationOpenedApp: (listener: (message: unknown) => void) => () => void;
    getInitialNotification: () => Promise<unknown>;
  };
  getInstallationId: () => Promise<string>;
  ensureAppCheck: () => Promise<void>;
  setSubscription: (request: CallableSubscription) => Promise<void>;
  removeSubscription: (installationId: string, fcmToken: string) => Promise<void>;
  store: NotificationStateStore;
};

const NOTIFICATION_STATE_FILE = 'vozual-notification-state-v1.json';
const SAFE_LANGUAGE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const DELIVERY_ID = /^[a-f0-9]{64}$/;

function defaultTimeZone(): string {
  try {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const resolvedTimeZone = Intl.DateTimeFormat('en-US', {timeZone}).resolvedOptions().timeZone;
    if (!resolvedTimeZone) return 'America/Bogota';
    return timeZone;
  } catch {
    return 'America/Bogota';
  }
}

function isInvalidRegistrationTokenError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const value = error as {code?: unknown; message?: unknown; details?: unknown};
  const code = typeof value.code === 'string' ? value.code : '';
  const detailValues = [value.message, value.details];
  const isTokenError = detailValues.some(detail => typeof detail === 'string'
    && detail.includes('notification-fcm-token-invalid'));
  return isTokenError && (code === 'failed-precondition' || code.endsWith('/failed-precondition'));
}

export function defaultNotificationPreferences(timeZone = defaultTimeZone()): NotificationPreferences {
  return {
    consented: false,
    frequencyByType: {new_signs: 'weekly'},
    timeZone,
    deliveryTime: {hour: 18, minute: 0},
    weeklyDay: 3,
    quietHours: {enabled: false, startMinute: 21 * 60, endMinute: 8 * 60},
    languageIds: ['lsc-co'],
  };
}

export function parseNotificationPreferences(value: unknown): NotificationPreferences {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('invalid-notification-preferences');
  }
  const input = value as Partial<NotificationPreferences>;
  const frequencies = input.frequencyByType as NotificationPreferences['frequencyByType'] | undefined;
  const deliveryTime = input.deliveryTime;
  const quietHours = input.quietHours;
  if (typeof input.consented !== 'boolean'
      || !frequencies || !['immediate', 'daily', 'weekly', 'off'].includes(frequencies.new_signs)
      || !deliveryTime || !Number.isInteger(deliveryTime.hour) || deliveryTime.hour < 0 || deliveryTime.hour > 23
      || !Number.isInteger(deliveryTime.minute) || ![0, 15, 30, 45].includes(deliveryTime.minute)
      || typeof input.weeklyDay !== 'number' || !Number.isInteger(input.weeklyDay)
      || input.weeklyDay < 0 || input.weeklyDay > 6
      || !quietHours || typeof quietHours.enabled !== 'boolean'
      || !Number.isInteger(quietHours.startMinute) || quietHours.startMinute < 0 || quietHours.startMinute >= 1440
      || !Number.isInteger(quietHours.endMinute) || quietHours.endMinute < 0 || quietHours.endMinute >= 1440
      || quietHours.startMinute % 15 !== 0 || quietHours.endMinute % 15 !== 0
      || quietHours.startMinute === quietHours.endMinute
      || typeof input.timeZone !== 'string' || input.timeZone.length > 64
      || !Array.isArray(input.languageIds) || input.languageIds.length === 0
      || input.languageIds.some(languageId => typeof languageId !== 'string' || !SAFE_LANGUAGE_ID.test(languageId))
      || new Set(input.languageIds).size !== input.languageIds.length) {
    throw new Error('invalid-notification-preferences');
  }
  try {
    const resolvedTimeZone = Intl.DateTimeFormat('en-US', {timeZone: input.timeZone}).resolvedOptions().timeZone;
    if (!resolvedTimeZone) throw new Error('invalid-notification-time-zone');
  } catch {
    throw new Error('invalid-notification-time-zone');
  }
  return {
    consented: input.consented,
    frequencyByType: {new_signs: frequencies.new_signs},
    timeZone: input.timeZone,
    deliveryTime: {hour: deliveryTime.hour, minute: deliveryTime.minute},
    weeklyDay: input.weeklyDay,
    quietHours: {
      enabled: quietHours.enabled,
      startMinute: quietHours.startMinute,
      endMinute: quietHours.endMinute,
    },
    languageIds: [...input.languageIds],
  };
}

export function parseNotificationMessage(message: unknown): NotificationInboxOpenRequest | null {
  if (typeof message !== 'object' || message === null) return null;
  const data = (message as {data?: unknown}).data;
  if (typeof data !== 'object' || data === null) return null;
  const fields = data as Record<string, unknown>;
  if (fields.notificationType !== 'new_signs'
      || typeof fields.notificationId !== 'string' || !DELIVERY_ID.test(fields.notificationId)
      || typeof fields.languageId !== 'string' || !SAFE_LANGUAGE_ID.test(fields.languageId)) return null;
  return {type: 'new_signs', deliveryId: fields.notificationId, languageId: fields.languageId};
}

export function parseNotificationOpenRequest(message: unknown): NotificationInboxOpenRequest | null {
  const supported = parseNotificationMessage(message);
  if (supported) return supported;
  if (typeof message !== 'object' || message === null || Array.isArray(message)) return null;
  const data = (message as {data?: unknown}).data;
  const fields = typeof data === 'object' && data !== null && !Array.isArray(data)
    ? data as Record<string, unknown>
    : {};
  return {
    type: 'unsupported',
    ...(typeof fields.languageId === 'string' && SAFE_LANGUAGE_ID.test(fields.languageId)
      ? {languageId: fields.languageId}
      : {}),
    fallback: true,
  };
}

function defaultStoredState(): StoredNotificationState {
  return {
    schema: 'vozual.notification-local-state',
    schemaVersion: 1,
    preferences: defaultNotificationPreferences(),
    registrationState: 'off',
  };
}

function localStateStore(): NotificationStateStore {
  return {
    async read() {
      try {
        const fileSystem = require('react-native-fs') as {
          DocumentDirectoryPath: string;
          exists: (path: string) => Promise<boolean>;
          readFile: (path: string, encoding: string) => Promise<string>;
        };
        const statePath = `${fileSystem.DocumentDirectoryPath}/${NOTIFICATION_STATE_FILE}`;
        if (!(await fileSystem.exists(statePath))) return defaultStoredState();
        const parsed = JSON.parse(await fileSystem.readFile(statePath, 'utf8')) as Partial<StoredNotificationState>;
        if (parsed.schema !== 'vozual.notification-local-state' || parsed.schemaVersion !== 1) {
          return defaultStoredState();
        }
        const preferences = parseNotificationPreferences(parsed.preferences);
        const registrationState = parsed.registrationState;
        if (!['off', 'pending', 'active'].includes(registrationState ?? '')) return defaultStoredState();
        const registeredFcmToken = typeof parsed.registeredFcmToken === 'string'
          && parsed.registeredFcmToken.length >= 32 ? parsed.registeredFcmToken : undefined;
        return {
          schema: 'vozual.notification-local-state',
          schemaVersion: 1,
          preferences,
          ...(registeredFcmToken ? {registeredFcmToken} : {}),
          registrationState: registrationState as StoredNotificationState['registrationState'],
          inboxDirty: parsed.inboxDirty === true,
        };
      } catch {
        return defaultStoredState();
      }
    },
    async write(state) {
      const fileSystem = require('react-native-fs') as {
        DocumentDirectoryPath: string;
        writeFile: (path: string, content: string, encoding: string) => Promise<void>;
      };
      const statePath = `${fileSystem.DocumentDirectoryPath}/${NOTIFICATION_STATE_FILE}`;
      await fileSystem.writeFile(statePath, JSON.stringify(state), 'utf8');
    },
  };
}

export function createNotificationClient(dependencies: NotificationClientDependencies) {
  const refreshListeners = new Set<() => void>();
  const openListeners = new Set<(request: NotificationInboxOpenRequest) => void>();
  let pendingOpenRequest: NotificationInboxOpenRequest | null = null;
  let cleanupLifecycle: (() => void) | undefined;
  let syncInFlight: Promise<boolean> | undefined;
  let syncRequested = false;
  let pendingFcmToken: string | undefined;

  function publishRefresh() {
    for (const listener of refreshListeners) listener();
  }

  function publishOpenRequest(request: NotificationInboxOpenRequest | null) {
    if (!request) return;
    pendingOpenRequest = request;
    publishRefresh();
    for (const listener of openListeners) listener(request);
  }

  async function removeRemoteSubscription(state: StoredNotificationState): Promise<void> {
    const installationId = await dependencies.getInstallationId();
    await dependencies.ensureAppCheck();
    const fcmToken = state.registeredFcmToken ?? await dependencies.messaging.getToken();
    await dependencies.removeSubscription(installationId, fcmToken);
    await dependencies.messaging.deleteToken().catch(() => undefined);
    await dependencies.store.write({...state, registeredFcmToken: undefined, registrationState: 'off'});
  }

  async function syncSubscription(fcmTokenOverride?: string): Promise<boolean> {
    const current = await dependencies.store.read();
    const frequency = current.preferences.frequencyByType.new_signs;
    if (!current.preferences.consented || frequency === 'off') {
      await dependencies.messaging.setAutoInitEnabled(false);
      if (current.registeredFcmToken) await removeRemoteSubscription(current);
      return false;
    }
    if (!(await dependencies.permission.hasPermission())) {
      const disabled = {
        ...current,
        preferences: {...current.preferences, consented: false},
        registrationState: 'off' as const,
      };
      await dependencies.messaging.setAutoInitEnabled(false);
      await dependencies.store.write(disabled);
      if (current.registeredFcmToken) await removeRemoteSubscription(disabled);
      return false;
    }

    await dependencies.ensureAppCheck();
    await dependencies.messaging.setAutoInitEnabled(true);
    const installationId = await dependencies.getInstallationId();
    const fcmToken = fcmTokenOverride ?? await dependencies.messaging.getToken();
    const previousFcmToken = current.registeredFcmToken ?? fcmToken;
    const request = {
      installationId,
      fcmToken,
      previousFcmToken,
      preferences: current.preferences,
    };
    let registeredFcmToken = fcmToken;
    try {
      await dependencies.setSubscription(request);
    } catch (error) {
      if (!isInvalidRegistrationTokenError(error)) throw error;
      await dependencies.messaging.deleteToken();
      const refreshedToken = await dependencies.messaging.getToken();
      if (refreshedToken === fcmToken) throw error;
      await dependencies.setSubscription({
        ...request,
        fcmToken: refreshedToken,
        previousFcmToken: current.registeredFcmToken ?? refreshedToken,
      });
      registeredFcmToken = refreshedToken;
    }
    await dependencies.store.write({
      ...current,
      registeredFcmToken,
      registrationState: 'active',
    });
    return true;
  }

  function queueSync(fcmToken?: string): Promise<boolean> {
    if (fcmToken) pendingFcmToken = fcmToken;
    if (syncInFlight) {
      syncRequested = true;
      return syncInFlight;
    }
    const run = async () => {
      let result = false;
      do {
        syncRequested = false;
        const token = pendingFcmToken;
        pendingFcmToken = undefined;
        result = await syncSubscription(token);
      } while (syncRequested || pendingFcmToken !== undefined);
      return result;
    };
    const active = run();
    syncInFlight = active;
    return active.finally(() => {
      if (syncInFlight === active) syncInFlight = undefined;
      if (syncRequested || pendingFcmToken !== undefined) queueSync().catch(() => undefined);
    });
  }

  async function loadPreferences(): Promise<NotificationPreferences> {
    return parseNotificationPreferences((await dependencies.store.read()).preferences);
  }

  async function savePreferences(value: unknown): Promise<'registered' | 'off' | 'permission-denied'> {
    const preferences = parseNotificationPreferences(value);
    const initial = await dependencies.store.read();
    const wantsRemote = preferences.consented && preferences.frequencyByType.new_signs !== 'off';
    await dependencies.store.write({
      ...initial,
      preferences,
      registrationState: wantsRemote ? 'pending' : 'off',
    });
    if (!wantsRemote) {
      await queueSync();
      return 'off';
    }

    if (!(await dependencies.permission.request())) {
      const denied = {...preferences, consented: false};
      await dependencies.store.write({
        ...initial,
        preferences: denied,
        registrationState: 'off',
      });
      await queueSync();
      return 'permission-denied';
    }
    await queueSync();
    return 'registered';
  }

  function subscribeToInboxEvents(handlers: {
    onRefresh?: () => void;
    onOpen?: (request: NotificationInboxOpenRequest) => void;
  }): () => void {
    if (handlers.onRefresh) refreshListeners.add(handlers.onRefresh);
    if (handlers.onOpen) openListeners.add(handlers.onOpen);
    if (handlers.onOpen && pendingOpenRequest) handlers.onOpen(pendingOpenRequest);
    return () => {
      if (handlers.onRefresh) refreshListeners.delete(handlers.onRefresh);
      if (handlers.onOpen) openListeners.delete(handlers.onOpen);
    };
  }

  function consumePendingOpenRequest(): NotificationInboxOpenRequest | null {
    const value = pendingOpenRequest;
    pendingOpenRequest = null;
    return value;
  }

  function startLifecycle(): () => void {
    if (cleanupLifecycle) return cleanupLifecycle;
    const unsubscribers = [
      dependencies.messaging.onMessage(message => {
        if (parseNotificationMessage(message)) publishRefresh();
      }),
      dependencies.messaging.onNotificationOpenedApp(message => {
        publishOpenRequest(parseNotificationOpenRequest(message));
      }),
      dependencies.messaging.onTokenRefresh(token => {
        queueSync(token).catch(() => undefined);
      }),
    ];
    dependencies.messaging.getInitialNotification()
      .then(message => publishOpenRequest(parseNotificationOpenRequest(message)))
      .catch(() => undefined);
    queueSync().catch(() => undefined);
    cleanupLifecycle = () => {
      for (const unsubscribe of unsubscribers) unsubscribe();
      cleanupLifecycle = undefined;
    };
    return cleanupLifecycle;
  }

  async function handleBackgroundMessage(message: unknown): Promise<void> {
    if (!parseNotificationMessage(message)) return;
    const current = await dependencies.store.read();
    await dependencies.store.write({...current, inboxDirty: true});
  }

  async function consumeInboxDirty(): Promise<boolean> {
    const current = await dependencies.store.read();
    if (current.inboxDirty !== true) return false;
    await dependencies.store.write({...current, inboxDirty: false});
    return true;
  }

  function onAppActive() {
    publishRefresh();
    queueSync().catch(() => undefined);
  }

  return Object.freeze({
    loadPreferences,
    savePreferences,
    startLifecycle,
    subscribeToInboxEvents,
    consumePendingOpenRequest,
    handleBackgroundMessage,
    consumeInboxDirty,
    onAppActive,
  });
}

let appCheckInstance: ReturnType<typeof initializeAppCheck> | undefined;

export function initializeNotificationAppCheck() {
  if (appCheckInstance) return appCheckInstance;
  const provider = new ReactNativeFirebaseAppCheckProvider();
  provider.configure({
    android: {provider: __DEV__ ? 'debug' : 'playIntegrity'},
    apple: {provider: __DEV__ ? 'debug' : 'appAttestWithDeviceCheckFallback'},
  });
  appCheckInstance = initializeAppCheck(getApp(), {
    provider,
    isTokenAutoRefreshEnabled: true,
  });
  return appCheckInstance;
}

function hasNewsPermission(): Promise<boolean> {
  if (Platform.OS === 'android') {
    if (Number(Platform.Version) < 33) return Promise.resolve(true);
    return PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  }
  if (Platform.OS === 'ios') {
    return hasPermission(getMessaging()).then(status => (
      status === AuthorizationStatus.AUTHORIZED || status === AuthorizationStatus.PROVISIONAL
    ));
  }
  return Promise.resolve(false);
}

async function requestNewsPermission(): Promise<boolean> {
  if (Platform.OS === 'android') {
    if (Number(Platform.Version) < 33) return true;
    const current = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
    if (current) return true;
    const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
    return result === PermissionsAndroid.RESULTS.GRANTED;
  }
  if (Platform.OS === 'ios') {
    const status = await requestPermission(getMessaging(), {alert: true, badge: true, sound: true});
    return status === AuthorizationStatus.AUTHORIZED || status === AuthorizationStatus.PROVISIONAL;
  }
  return false;
}

function productionDependencies(): NotificationClientDependencies {
  const messaging = getMessaging();
  const functions = getFunctions(getApp(), 'us-central1');
  const setCallable = httpsCallable<CallableSubscription, {registered: boolean}>(
    functions,
    'setNotificationSubscription',
  );
  const removeCallable = httpsCallable<{
    installationId: string;
    fcmToken: string;
  }, {registered: false}>(functions, 'removeNotificationSubscription');
  return {
    permission: {request: requestNewsPermission, hasPermission: hasNewsPermission},
    messaging: {
      getToken: () => getFcmToken(messaging),
      deleteToken: () => deleteFcmToken(messaging),
      setAutoInitEnabled: enabled => messaging.setAutoInitEnabled(enabled),
      onTokenRefresh: listener => onTokenRefresh(messaging, listener),
      onMessage: listener => onMessage(messaging, listener),
      onNotificationOpenedApp: listener => onNotificationOpenedApp(messaging, listener),
      getInitialNotification: () => getInitialNotification(messaging),
    },
    getInstallationId: () => getId(getInstallations()),
    ensureAppCheck: async () => {
      await getAppCheckToken(initializeNotificationAppCheck());
    },
    setSubscription: async request => {
      const response = await setCallable(request);
      if (response.data.registered !== true) throw new Error('notification-registration-rejected');
    },
    removeSubscription: async (installationId, fcmToken) => {
      await removeCallable({installationId, fcmToken});
    },
    store: localStateStore(),
  };
}

const notificationClient = createNotificationClient(productionDependencies());

export function initializeNotificationLifecycle(): () => void {
  return notificationClient.startLifecycle();
}

export function subscribeToNotificationInboxEvents(handlers: {
  onRefresh?: () => void;
  onOpen?: (request: NotificationInboxOpenRequest) => void;
}): () => void {
  return notificationClient.subscribeToInboxEvents(handlers);
}

export function consumePendingNotificationOpen(): NotificationInboxOpenRequest | null {
  return notificationClient.consumePendingOpenRequest();
}

export function refreshNotificationInbox() {
  notificationClient.onAppActive();
}

export async function loadNotificationPreferences(): Promise<NotificationPreferences> {
  return notificationClient.loadPreferences();
}

export async function saveNotificationPreferences(value: unknown): Promise<'registered' | 'off' | 'permission-denied'> {
  return notificationClient.savePreferences(value);
}

export async function handleBackgroundNotificationMessage(message: unknown): Promise<void> {
  await notificationClient.handleBackgroundMessage(message);
}

export async function consumeNotificationInboxDirty(): Promise<boolean> {
  return notificationClient.consumeInboxDirty();
}
