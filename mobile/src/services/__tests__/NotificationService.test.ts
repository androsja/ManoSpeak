jest.mock('@react-native-firebase/app', () => ({getApp: jest.fn(() => ({name: 'default'}))}));
jest.mock('@react-native-firebase/app-check', () => ({
  getToken: jest.fn(async () => ({token: 'app-check-token'})),
  initializeAppCheck: jest.fn(() => ({app: {name: 'default'}})),
  ReactNativeFirebaseAppCheckProvider: jest.fn().mockImplementation(() => ({configure: jest.fn()})),
}));
jest.mock('@react-native-firebase/messaging', () => ({
  AuthorizationStatus: {AUTHORIZED: 1, PROVISIONAL: 2},
  getMessaging: jest.fn(() => ({})),
  getToken: jest.fn(async () => 'fcm-token-' + 'x'.repeat(64)),
  getInitialNotification: jest.fn(async () => null),
  hasPermission: jest.fn(async () => 1),
  onMessage: jest.fn(() => jest.fn()),
  onNotificationOpenedApp: jest.fn(() => jest.fn()),
  onTokenRefresh: jest.fn(() => jest.fn()),
  requestPermission: jest.fn(async () => 1),
}));
jest.mock('@react-native-firebase/installations', () => ({
  getInstallations: jest.fn(() => ({})),
  getId: jest.fn(async () => 'installation-1234567890'),
}));
jest.mock('@react-native-firebase/functions', () => ({
  getFunctions: jest.fn(() => ({})),
  httpsCallable: jest.fn(() => jest.fn(async () => ({data: {registered: true}}))),
}));

import {
  createNotificationClient,
  defaultNotificationPreferences,
  parseNotificationMessage,
  parseNotificationOpenRequest,
  type NotificationPreferences,
} from '../NotificationService';

const FCM_TOKEN = 'fcm-token-' + 'x'.repeat(64);
const ROTATED_TOKEN = 'fcm-token-' + 'y'.repeat(64);
const DELIVERY_ID = 'a'.repeat(64);

function validMessage(overrides: Record<string, unknown> = {}) {
  return {
    data: {
      notificationType: 'new_signs',
      notificationId: DELIVERY_ID,
      languageId: 'lsc-co',
      signCount: '1',
      signNames: '["HOLA"]',
      ...overrides,
    },
  };
}

function makeHarness(options: {
  state?: Partial<{
    preferences: NotificationPreferences;
    registeredFcmToken?: string;
    registrationState: 'off' | 'pending' | 'active';
    inboxDirty?: boolean;
  }>;
  permissionGranted?: boolean;
  appCheckError?: Error;
} = {}) {
  const initialPreferences = options.state?.preferences ?? defaultNotificationPreferences('America/Bogota');
  let state: {
    schema: 'vozual.notification-local-state';
    schemaVersion: 1;
    preferences: NotificationPreferences;
    registrationState: 'off' | 'pending' | 'active';
    registeredFcmToken?: string;
    inboxDirty?: boolean;
  } = {
    schema: 'vozual.notification-local-state',
    schemaVersion: 1,
    preferences: initialPreferences,
    registrationState: options.state?.registrationState ?? 'off',
    ...(options.state?.registeredFcmToken ? {registeredFcmToken: options.state.registeredFcmToken} : {}),
    ...(options.state?.inboxDirty === undefined ? {} : {inboxDirty: options.state.inboxDirty}),
  };
  const messageListeners: Array<(message: unknown) => void> = [];
  const openListeners: Array<(message: unknown) => void> = [];
  const tokenListeners: Array<(token: string) => void> = [];
  const registrations: unknown[] = [];
  const removals: unknown[] = [];
  const autoInitChanges: boolean[] = [];
  const permissionRequest = jest.fn(async () => options.permissionGranted ?? true);
  const getToken = jest.fn(async () => FCM_TOKEN);
  const deleteToken = jest.fn(async () => undefined);
  const setAutoInitEnabled = jest.fn(async (enabled: boolean) => { autoInitChanges.push(enabled); });
  const ensureAppCheck = jest.fn(async () => {
    if (options.appCheckError) throw options.appCheckError;
  });
  let initialMessage: unknown = null;
  const setSubscription = jest.fn(async (request: unknown) => { registrations.push(request); });
  const client = createNotificationClient({
    permission: {
      request: permissionRequest,
      hasPermission: async () => options.permissionGranted ?? true,
    },
    messaging: {
      getToken,
      deleteToken,
      setAutoInitEnabled,
      onTokenRefresh: listener => { tokenListeners.push(listener); return jest.fn(); },
      onMessage: listener => { messageListeners.push(listener); return jest.fn(); },
      onNotificationOpenedApp: listener => { openListeners.push(listener); return jest.fn(); },
      getInitialNotification: async () => initialMessage,
    },
    getInstallationId: async () => 'installation-1234567890',
    ensureAppCheck,
    setSubscription,
    removeSubscription: async (installationId, fcmToken) => { removals.push({installationId, fcmToken}); },
    store: {
      read: async () => structuredClone(state),
      write: async next => { state = structuredClone(next); },
    },
  });
  return {
    client, registrations, removals, permissionRequest, ensureAppCheck,
    getToken, deleteToken, setSubscription, setAutoInitEnabled, autoInitChanges,
    messageListeners, openListeners, tokenListeners,
    setInitialMessage: (message: unknown) => { initialMessage = message; },
    state: () => structuredClone(state),
  };
}

async function flushLifecyclePromises() {
  for (let step = 0; step < 12; step += 1) await Promise.resolve();
  await new Promise(resolve => setTimeout(resolve, 0));
}

describe('NotificationService', () => {
  it('does not request permission at lifecycle startup and registers only after explicit opt-in', async () => {
    const harness = makeHarness();
    harness.client.startLifecycle();
    await flushLifecyclePromises();
    expect(harness.permissionRequest).not.toHaveBeenCalled();
    expect(harness.getToken).not.toHaveBeenCalled();
    expect(harness.autoInitChanges).toEqual([false]);

    const preferences = {
      ...defaultNotificationPreferences('America/Bogota'),
      consented: true,
    };
    await expect(harness.client.savePreferences(preferences)).resolves.toBe('registered');
    expect(harness.permissionRequest).toHaveBeenCalledTimes(1);
    expect(harness.ensureAppCheck).toHaveBeenCalledTimes(1);
    expect(harness.autoInitChanges).toEqual([false, true]);
    expect(harness.getToken).toHaveBeenCalledTimes(1);
    expect(harness.registrations).toEqual([expect.objectContaining({
      installationId: 'installation-1234567890',
      fcmToken: FCM_TOKEN,
      previousFcmToken: FCM_TOKEN,
      preferences,
    })]);
    expect(harness.state().registrationState).toBe('active');
  });

  it('passes the old token when FCM rotates and removes the registered token on opt-out', async () => {
    const preferences = {...defaultNotificationPreferences('America/Bogota'), consented: true};
    const harness = makeHarness({state: {
      preferences,
      registeredFcmToken: FCM_TOKEN,
      registrationState: 'active',
    }});
    harness.client.startLifecycle();
    await flushLifecyclePromises();
    harness.tokenListeners[0](ROTATED_TOKEN);
    await flushLifecyclePromises();
    expect(harness.registrations.at(-1)).toEqual(expect.objectContaining({
      fcmToken: ROTATED_TOKEN,
      previousFcmToken: FCM_TOKEN,
    }));

    await expect(harness.client.savePreferences({
      ...preferences,
      consented: false,
      frequencyByType: {new_signs: 'off'},
    })).resolves.toBe('off');
    expect(harness.permissionRequest).not.toHaveBeenCalled();
    expect(harness.removals.at(-1)).toEqual({
      installationId: 'installation-1234567890',
      fcmToken: ROTATED_TOKEN,
    });
    expect(harness.deleteToken).toHaveBeenCalledTimes(1);
    expect(harness.state().registrationState).toBe('off');
    expect(harness.setAutoInitEnabled).toHaveBeenLastCalledWith(false);
  });

  it('renews an FCM token once when server preflight marks it unregistered', async () => {
    const harness = makeHarness();
    const preferences = {...defaultNotificationPreferences('America/Bogota'), consented: true};
    const invalidTokenError = Object.assign(new Error('notification-fcm-token-invalid'), {
      code: 'functions/failed-precondition',
    });
    harness.getToken.mockResolvedValueOnce(FCM_TOKEN).mockResolvedValueOnce(ROTATED_TOKEN);
    harness.setSubscription.mockImplementationOnce(async () => { throw invalidTokenError; });

    await expect(harness.client.savePreferences(preferences)).resolves.toBe('registered');
    expect(harness.deleteToken).toHaveBeenCalledTimes(1);
    expect(harness.getToken).toHaveBeenCalledTimes(2);
    expect(harness.setSubscription).toHaveBeenCalledTimes(2);
    expect(harness.setSubscription).toHaveBeenNthCalledWith(2, expect.objectContaining({
      fcmToken: ROTATED_TOKEN,
      previousFcmToken: ROTATED_TOKEN,
      preferences,
    }));
    expect(harness.state()).toEqual(expect.objectContaining({
      registeredFcmToken: ROTATED_TOKEN,
      registrationState: 'active',
    }));
  });

  it('stops after one token renewal when FCM returns the same invalid token', async () => {
    const harness = makeHarness();
    const preferences = {...defaultNotificationPreferences('America/Bogota'), consented: true};
    const invalidTokenError = Object.assign(new Error('notification-fcm-token-invalid'), {
      code: 'functions/failed-precondition',
    });
    harness.setSubscription.mockImplementationOnce(async () => { throw invalidTokenError; });

    await expect(harness.client.savePreferences(preferences)).rejects.toBe(invalidTokenError);
    expect(harness.deleteToken).toHaveBeenCalledTimes(1);
    expect(harness.getToken).toHaveBeenCalledTimes(2);
    expect(harness.setSubscription).toHaveBeenCalledTimes(1);
    expect(harness.state().registrationState).toBe('pending');
    expect(harness.state().registeredFcmToken).toBeUndefined();
  });

  it('keeps consent disabled when operating-system permission is denied', async () => {
    const harness = makeHarness({permissionGranted: false});
    const preferences = {...defaultNotificationPreferences('America/Bogota'), consented: true};
    await expect(harness.client.savePreferences(preferences)).resolves.toBe('permission-denied');
    expect(harness.registrations).toHaveLength(0);
    expect(harness.state().preferences.consented).toBe(false);
    expect(harness.getToken).not.toHaveBeenCalled();
    expect(harness.setAutoInitEnabled).toHaveBeenLastCalledWith(false);
  });

  it('waits for App Check and preserves a pending local opt-in when App Check fails', async () => {
    const harness = makeHarness({appCheckError: new Error('appCheck/token-error')});
    const preferences = {...defaultNotificationPreferences('America/Bogota'), consented: true};
    await expect(harness.client.savePreferences(preferences)).rejects.toThrow('appCheck/token-error');
    expect(harness.ensureAppCheck).toHaveBeenCalledTimes(1);
    expect(harness.registrations).toHaveLength(0);
    expect(harness.state().registrationState).toBe('pending');
  });

  it('routes validated messages and sends unknown taps to the safe inbox fallback', async () => {
    expect(parseNotificationMessage(validMessage())).toEqual({
      type: 'new_signs', deliveryId: DELIVERY_ID, languageId: 'lsc-co',
    });
    expect(parseNotificationMessage(validMessage({notificationId: 'event-123'}))).toBeNull();
    expect(parseNotificationMessage(validMessage({languageId: '../other'}))).toBeNull();
    expect(parseNotificationMessage(validMessage({notificationType: 'announcement'}))).toBeNull();
    expect(parseNotificationOpenRequest(validMessage({notificationType: 'announcement'}))).toEqual({
      type: 'unsupported', languageId: 'lsc-co', fallback: true,
    });
    expect(parseNotificationOpenRequest({notification: {title: 'untrusted text'}})).toEqual({
      type: 'unsupported', fallback: true,
    });

    const harness = makeHarness();
    harness.setInitialMessage(validMessage());
    const refreshed = jest.fn();
    const opened = jest.fn();
    harness.client.subscribeToInboxEvents({onRefresh: refreshed, onOpen: opened});
    harness.client.startLifecycle();
    await flushLifecyclePromises();
    expect(opened).toHaveBeenCalledWith({
      type: 'new_signs', deliveryId: DELIVERY_ID, languageId: 'lsc-co',
    });
    expect(harness.client.consumePendingOpenRequest()).toEqual({
      type: 'new_signs', deliveryId: DELIVERY_ID, languageId: 'lsc-co',
    });

    harness.openListeners[0](validMessage());
    harness.openListeners[0](validMessage({notificationId: 'bad-id'}));
    harness.messageListeners[0](validMessage());
    expect(opened).toHaveBeenCalledTimes(3);
    expect(opened).toHaveBeenLastCalledWith({type: 'unsupported', languageId: 'lsc-co', fallback: true});
    expect(refreshed).toHaveBeenCalledTimes(4);
  });

  it('marks the inbox dirty for valid background messages without logging or routing UI work', async () => {
    const harness = makeHarness();
    await harness.client.handleBackgroundMessage(validMessage());
    expect(harness.state().inboxDirty).toBe(true);
    await expect(harness.client.consumeInboxDirty()).resolves.toBe(true);
    expect(harness.state().inboxDirty).toBe(false);
    await harness.client.handleBackgroundMessage(validMessage({notificationId: 'invalid'}));
    expect(harness.state().inboxDirty).toBe(false);
  });
});
