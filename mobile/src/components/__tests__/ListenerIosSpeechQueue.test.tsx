import React from 'react';
import {DeviceEventEmitter, NativeModules} from 'react-native';
import type {AppAccessConfig} from '../../services/AppAccessConfigService';
import type {InstalledSign} from '../../services/SignLanguageService';
import {ListenerScreen} from '../ListenerScreen';
import {BillingSandboxSheet} from '../BillingSandboxSheet';
import {usagePeriodId} from '../../services/UsageMeterService';

const {act, create} = require('react-test-renderer');
const mockUsageFiles = new Map<string, string>();

jest.mock('react-native', () => {
  const listeners = new Map<string, Set<(event?: unknown) => void>>();
  const emitter = {
    addListener: (name: string, callback: (event?: unknown) => void) => {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name)?.add(callback);
      return {remove: () => listeners.get(name)?.delete(callback)};
    },
    emit: (name: string, event?: unknown) => {
      listeners.get(name)?.forEach(callback => callback(event));
    },
  };
  return {
    ActivityIndicator: 'ActivityIndicator',
    Alert: {alert: jest.fn()},
    AppState: {addEventListener: (_event: string, callback: (state: string) => void) => (
      emitter.addListener('appState', value => callback(String(value)))
    )},
    DeviceEventEmitter: emitter,
    Image: 'Image',
    Linking: {openURL: jest.fn()},
    Modal: 'Modal',
    NativeEventEmitter: jest.fn(() => emitter),
    NativeModules: {
      VozualSpeechRecognizer: {
        getPermissionsStatus: jest.fn().mockResolvedValue('granted'),
        start: jest.fn().mockResolvedValue(true),
        stop: jest.fn().mockResolvedValue(true),
        isListening: jest.fn().mockResolvedValue(true),
      },
    },
    Platform: {OS: 'ios'},
    Pressable: 'Pressable',
    ScrollView: 'ScrollView',
    StyleSheet: {create: (styles: unknown) => styles},
    Text: 'Text',
    TextInput: 'TextInput',
    View: 'View',
  };
});

jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/tmp',
  readFile: jest.fn((path: string) => mockUsageFiles.has(path)
    ? Promise.resolve(mockUsageFiles.get(path))
    : Promise.reject(new Error('No saved preferences'))),
  writeFile: jest.fn((path: string, contents: string) => {
    mockUsageFiles.set(path, contents);
    return Promise.resolve(undefined);
  }),
}));
jest.mock('../../services/AndroidSpeechModelService', () => ({}));
jest.mock('../../services/ActivationErrorMessage', () => ({}));
jest.mock('../SkeletalAvatar', () => ({SkeletalAvatar: 'SkeletalAvatar'}));
jest.mock('../PipSkeletalAvatar', () => ({PipSkeletalAvatar: 'PipSkeletalAvatar'}));
jest.mock('../BillingSandboxSheet', () => ({BillingSandboxSheet: () => null}));
jest.mock('../../i18n/I18n', () => ({
  SUPPORTED_APP_LOCALES: ['es-CO'],
  useI18n: () => ({
    locale: 'es-CO',
    setLocale: jest.fn(),
    t: (key: string, values?: Record<string, string | number>) => (
      values?.words !== undefined
        ? String(values.words)
        : values === undefined ? key : `${key}:${Object.values(values).join(':')}`
    ),
  }),
}));

const accessConfig: AppAccessConfig = {
  activationRequired: false,
  googleAuthEnabled: false,
  appleAuthEnabled: false,
  monetizationEnabled: false,
  quotaEnforcementEnabled: false,
  accessPolicyTestMode: false,
  freeTrialMinutes: 0,
  freeTrialDays: 7,
  freeDailyMinutes: 60,
  freeDailySignPreviewLimit: 30,
  trialDailySignPreviewLimit: 30,
  freeAllSigns: true,
  continuousModeEnabled: true,
  continuousModeRequiresPlus: false,
  pictureInPictureEnabled: false,
  pipRequiresPlus: false,
  phraseModeRequiresPlus: false,
  freeUsageMeasurement: 'active_listening_seconds',
  usageWarningMinutes: [],
  initialModeTab: 'learn',
  welcomeHookEnabled: true,
  dailyChallengeFirst: true,
  googleWebClientId: '',
  supportEmail: '',
};
const installedSigns: InstalledSign[] = ['HOLA', 'MAMÁ', 'PAPÁ', 'COMER', '¿CÓMO ESTÁS?'].map(gloss => ({
  id: gloss,
  languageId: 'lsc-co',
  gloss,
  version: 1,
  assetName: `${gloss}.motion.json`,
  sizeBytes: 100,
  storagePath: `motions/${gloss}.motion.json`,
  localPath: `/tmp/${gloss}.motion.json`,
  installedAt: '2026-11-28T00:00:00.000Z',
  sha256: 'a'.repeat(64),
  speechAliases: gloss === 'COMER' ? ['comer', 'como'] : [gloss],
  categories: [],
  lexicalClass: 'noun',
  verbType: 'none',
  requiresSubjectMarker: false,
}));

describe('iOS recognized speech playback queue', () => {
  let screen: ReturnType<typeof create>;

  const avatar = () => screen.root.findByType('SkeletalAvatar');
  const emit = async (name: string, value?: string, start?: number) => {
    await act(async () => {
      DeviceEventEmitter.emit(name, value === undefined ? {willRestart: true} : {
        value: [value],
        segments: start === undefined ? undefined : value.split(' ').map((text, index) => ({
          text, timestamp: start + index * 0.4, duration: 0.3,
        })),
      });
    });
  };
  const finishSign = async () => {
    const clip = avatar().props.clip;
    await act(async () => { avatar().props.onClipEnd(); });
    return clip;
  };
  const progressWords = () => screen.root.findAllByType('Text').filter(
    (node: {props: {testID?: string}}) => node.props.testID?.startsWith('speech-playback-word-'),
  );
  const selectedWords = () => progressWords().filter(
    (node: {props: {accessibilityState?: {selected?: boolean}}}) => node.props.accessibilityState?.selected,
  );

  beforeEach(async () => {
    mockUsageFiles.clear();
    jest.useFakeTimers();
    jest.spyOn(console, 'info').mockImplementation(() => undefined);
    (globalThis as {IS_REACT_ACT_ENVIRONMENT?: boolean}).IS_REACT_ACT_ENVIRONMENT = true;
    await act(async () => {
      screen = create(<ListenerScreen accessConfig={accessConfig} installedSigns={installedSigns} />);
    });
    await act(async () => { avatar().props.onReady(); });
    expect(NativeModules.VozualSpeechRecognizer.start).not.toHaveBeenCalled();
    const initialStatus = screen.root.findAllByType('Text').map(
      (node: {props: {children?: unknown}}) => node.props.children,
    );
    expect(initialStatus).not.toContain('Autorizando micrófono y reconocimiento de voz…');
    expect(initialStatus).toContain('listener.liveIdle');

    let resolveNativeStart: ((value: boolean) => void) | undefined;
    (NativeModules.VozualSpeechRecognizer.start as jest.Mock).mockImplementationOnce(
      () => new Promise<boolean>(resolve => { resolveNativeStart = resolve; }),
    );
    await act(async () => {
      screen.root.findByProps({testID: 'listener-speech-button'}).props.onPress();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(NativeModules.VozualSpeechRecognizer.start).toHaveBeenCalledTimes(1);
    expect(resolveNativeStart).toBeDefined();
    expect(screen.root.findByProps({testID: 'listener-speech-button'}).findByType('ActivityIndicator')).toBeTruthy();
    await act(async () => {
      DeviceEventEmitter.emit('onVozualIosSpeechStart');
      resolveNativeStart?.(true);
      await Promise.resolve();
    });
    expect(screen.root.findByProps({testID: 'listener-speech-button'}).findByType('Text').props.children)
      .toBe('listener.stopListening');
  });

  afterEach(async () => {
    await act(async () => { screen.unmount(); });
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('changes and saves playback speed through the compact selector', async () => {
    const speedButton = screen.root.findByProps({testID: 'listener-speed-button'});
    expect(speedButton.props.accessibilityState.expanded).toBe(false);

    await act(async () => { speedButton.props.onPress(); });
    expect(screen.root.findByProps({testID: 'listener-speed-picker'})).toBeTruthy();
    expect(screen.root.findByProps({testID: 'listener-speed-option-2'}).props.accessibilityState.selected).toBe(true);

    await act(async () => {
      screen.root.findByProps({testID: 'listener-speed-option-3'}).props.onPress();
    });

    expect(avatar().props.playbackSpeed).toBe(3);
    expect(JSON.parse(mockUsageFiles.get('/tmp/vozual-playback-speed.json') ?? '{}').speed).toBe(3);
    expect(screen.root.findByProps({testID: 'listener-speed-button'}).props.accessibilityState.expanded).toBe(false);
    expect(screen.root.findAllByType('Modal').filter((modal: {props: {visible: boolean}}) => modal.props.visible)).toHaveLength(0);
  });

  it('opens notifications from the compact header button and exposes unread count', async () => {
    const onOpenNotificationInbox = jest.fn();
    await act(async () => {
      screen.update(<ListenerScreen
        accessConfig={accessConfig}
        installedSigns={installedSigns}
        notificationUnreadCount={12}
        onOpenNotificationInbox={onOpenNotificationInbox}
      />);
    });

    const notificationButton = screen.root.findByProps({testID: 'listener-notification-inbox-button'});
    expect(notificationButton.props.style).toMatchObject({width: 44, height: 44});
    expect(screen.root.findAllByType('Text').some((node: {props: {children?: unknown}}) => node.props.children === 12)).toBe(true);
    await act(async () => { notificationButton.props.onPress(); });
    expect(onOpenNotificationInbox).toHaveBeenCalledTimes(1);
  });

  it('renews the displayed allowance at local midnight while the screen stays open', async () => {
    const date = new Date(2026, 7, 25, 23, 59, 59);
    jest.setSystemTime(date);
    mockUsageFiles.set('/tmp/vozual-usage.json', JSON.stringify({
      anonymous: {periodId: '2026-08-25', consumedSeconds: 3600, updatedAt: date.toISOString()},
    }));
    await act(async () => {
      screen.update(<ListenerScreen
        accessConfig={{...accessConfig, monetizationEnabled: true, quotaEnforcementEnabled: true}}
        installedSigns={installedSigns}
      />);
    });
    const remaining = () => screen.root.findByProps({testID: 'listener-access-time-button'}).props.accessibilityLabel;
    await act(async () => { DeviceEventEmitter.emit('appState', 'active'); });
    expect(remaining()).toBe('listener.accessTime.label:listener.accessTime.unitSeconds:0');
    await act(async () => { jest.advanceTimersByTime(1100); });
    expect(remaining()).toBe('listener.accessTime.label:listener.accessTime.unitHours:1');
  });

  it('expires a two-minute account trial and grants its one-minute daily allowance', async () => {
    jest.setSystemTime(new Date(2026, 7, 26, 12));
    await act(async () => {
      screen.update(<ListenerScreen
        account={{
          uid: 'trial-account',
          email: 'trial@example.com',
          displayName: null,
          photoURL: null,
          createdAt: null,
          providerIds: ['google.com'],
        }}
        accessConfig={{
          ...accessConfig,
          monetizationEnabled: true,
          quotaEnforcementEnabled: true,
          accessPolicyTestMode: true,
          freeTrialMinutes: 2,
          freeDailyMinutes: 1,
        }}
        installedSigns={installedSigns}
      />);
      await Promise.resolve();
      await Promise.resolve();
    });

    const compactTime = () => screen.root.findByProps({testID: 'listener-access-time'}).props.children[0];
    expect(compactTime()).toBe('listener.accessTime.testTrialShort:listener.accessTime.unitMinutes:2');
    await act(async () => { jest.advanceTimersByTime(119_000); });
    expect(compactTime()).toBe('listener.accessTime.testTrialShort:listener.accessTime.unitSeconds:1');
    await act(async () => { jest.advanceTimersByTime(1_000); });
    expect(compactTime()).toBe('listener.accessTime.shortRemaining:listener.accessTime.unitSeconds:60');
    expect(screen.root.findByProps({testID: 'listener-speech-button'}).props.disabled).toBe(false);
  });

  it.each(['google.com', 'apple.com'] as const)('uses the same seven-day trial boundary for %s accounts', async provider => {
    const createdAt = new Date('2026-08-20T12:00:00Z');
    jest.setSystemTime(new Date(createdAt.getTime() + 7 * 24 * 60 * 60 * 1000 - 1000));
    await act(async () => {
      screen.update(<ListenerScreen
        account={{uid: `normal-${provider}`, email: null, displayName: null, photoURL: null,
          createdAt: createdAt.toISOString(), providerIds: [provider]}}
        accessConfig={{...accessConfig, monetizationEnabled: true, quotaEnforcementEnabled: true}}
        installedSigns={installedSigns}
      />);
    });
    const compactTime = () => screen.root.findByProps({testID: 'listener-access-time'}).props.children[0];
    expect(compactTime()).toBe('listener.accessTime.accountTrialShort:listener.accessTime.unitSeconds:1');
    await act(async () => { jest.advanceTimersByTime(1000); });
    expect(compactTime()).toBe('listener.accessTime.shortRemaining:listener.accessTime.unitHours:1');
  });

  it('keeps unsigned use on the daily allowance and opens a separate guide panel without starting checkout', async () => {
    const manageAccount = jest.fn();
    await act(async () => {
      screen.update(<ListenerScreen
        accessConfig={{...accessConfig, monetizationEnabled: true, quotaEnforcementEnabled: true}}
        installedSigns={installedSigns} onManageAccount={manageAccount}
      />);
    });
    expect(screen.root.findByProps({testID: 'listener-access-time'}).props.children[0])
      .toBe('listener.accessTime.shortRemaining:listener.accessTime.unitHours:1');
    await act(async () => { screen.root.findByProps({testID: 'listener-access-time-button'}).props.onPress(); });
    await act(async () => { screen.root.findByProps({testID: 'settings-access-guide'}).props.onPress(); });
    expect(screen.root.findAllByProps({testID: 'access-policy-guide'})).toHaveLength(1);
    expect(screen.root.findAllByProps({testID: 'settings-plus-action'})).toHaveLength(0);
    expect(manageAccount).not.toHaveBeenCalled();
    await act(async () => { screen.root.findByProps({testID: 'settings-access-guide-back'}).props.onPress(); });
    expect(screen.root.findAllByProps({testID: 'access-policy-guide'})).toHaveLength(0);
    expect(screen.root.findAllByProps({testID: 'settings-plus-card'})).toHaveLength(1);
  });

  it('shows seconds, charges active listening including silence, pauses on stop and blocks at the test boundary', async () => {
    jest.setSystemTime(new Date(2026, 7, 26, 12));
    const uid = 'quota-test-account';
    mockUsageFiles.set('/tmp/vozual-access-policy-test.json', JSON.stringify({
      [uid]: Date.now() - 180_000,
    }));
    const quotaConfig = {
      ...accessConfig,
      monetizationEnabled: true,
      quotaEnforcementEnabled: true,
      accessPolicyTestMode: true,
      freeTrialMinutes: 2,
      freeDailyMinutes: 1,
    };
    await act(async () => {
      screen.update(<ListenerScreen
        account={{uid, email: null, displayName: null, photoURL: null, createdAt: null, providerIds: []}}
        accessConfig={quotaConfig}
        installedSigns={installedSigns}
      />);
      await Promise.resolve();
      await Promise.resolve();
      await DeviceEventEmitter.emit('appState', 'active');
    });
    const remaining = () => screen.root.findByProps({testID: 'listener-access-time'}).props.children[0];
    expect(remaining()).toBe('listener.accessTime.shortRemaining:listener.accessTime.unitSeconds:60');
    await act(async () => { await jest.advanceTimersByTimeAsync(5_000); });
    expect(remaining()).toBe('listener.accessTime.shortRemaining:listener.accessTime.unitSeconds:55');
    const usage = JSON.parse(mockUsageFiles.get('/tmp/vozual-usage.json') ?? '{}');
    expect(usage[`access-policy-test:${uid}`].consumedSeconds).toBe(5);

    await act(async () => { screen.root.findByProps({testID: 'listener-speech-button'}).props.onPress(); });
    await act(async () => { await jest.advanceTimersByTimeAsync(6_000); });
    expect(remaining()).toBe('listener.accessTime.shortRemaining:listener.accessTime.unitSeconds:55');

    await act(async () => { screen.root.findByProps({testID: 'listener-speech-button'}).props.onPress(); });
    await act(async () => { await jest.advanceTimersByTimeAsync(54_000); });
    expect(remaining()).toBe('listener.accessTime.shortRemaining:listener.accessTime.unitSeconds:1');
    const usageAtThreshold = JSON.parse(mockUsageFiles.get('/tmp/vozual-usage.json') ?? '{}');
    expect(usageAtThreshold[`access-policy-test:${uid}`].consumedSeconds).toBe(59);

    await act(async () => { await jest.advanceTimersByTimeAsync(1_000); });
    expect(remaining()).toBe('listener.accessTime.shortRemaining:listener.accessTime.unitSeconds:0');
    expect(screen.root.findByProps({testID: 'listener-speech-button'}).props.disabled).toBe(false);
    await act(async () => { screen.root.findByProps({testID: 'listener-speech-button'}).props.onPress(); });
    expect(screen.root.findByProps({testID: 'quota-blocked-modal'})).toBeTruthy();
  });


  it('formats a one-hour test allowance as hours instead of raw seconds', async () => {
    const uid = 'hourly-quota-test-account';
    mockUsageFiles.set('/tmp/vozual-access-policy-test.json', JSON.stringify({
      [uid]: Date.now() - 180_000,
    }));
    await act(async () => {
      screen.update(<ListenerScreen
        account={{uid, email: null, displayName: null, photoURL: null, createdAt: null, providerIds: []}}
        accessConfig={{
          ...accessConfig,
          monetizationEnabled: true,
          quotaEnforcementEnabled: true,
          accessPolicyTestMode: true,
          freeTrialMinutes: 2,
          freeDailyMinutes: 60,
        }}
        installedSigns={installedSigns}
      />);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.root.findByProps({testID: 'listener-access-time'}).props.children[0]).toBe(
      'listener.accessTime.shortRemaining:listener.accessTime.unitHours:1',
    );
  });

  it('explains active-listening usage in Settings', async () => {
    const uid = 'metering-explanation-account';
    mockUsageFiles.set('/tmp/vozual-access-policy-test.json', JSON.stringify({
      [uid]: Date.now() - 180_000,
    }));
    await act(async () => {
      screen.update(<ListenerScreen
        account={{uid, email: null, displayName: null, photoURL: null, createdAt: null, providerIds: []}}
        accessConfig={{
          ...accessConfig,
          monetizationEnabled: true,
          quotaEnforcementEnabled: true,
          accessPolicyTestMode: true,
          freeTrialMinutes: 2,
          freeDailyMinutes: 1,
        }}
        installedSigns={installedSigns}
      />);
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      screen.root.findByProps({accessibilityLabel: 'listener.openSettings'}).props.onPress();
    });

    expect(screen.root.findByProps({testID: 'settings-minute-explanation'}).props.children)
      .toBe('settings.minuteExplanation');
  });

  it('renews yesterday\'s allowance when the app resumes without running background timers', async () => {
    const date = new Date(2026, 7, 25, 23);
    jest.setSystemTime(date);
    mockUsageFiles.set('/tmp/vozual-usage.json', JSON.stringify({
      anonymous: {periodId: '2026-08-25', consumedSeconds: 3000, updatedAt: date.toISOString()},
    }));
    const remaining = () => screen.root.findByProps({testID: 'listener-access-time-button'}).props.accessibilityLabel;
    await act(async () => { DeviceEventEmitter.emit('appState', 'active'); });
    expect(remaining()).toBe('listener.accessTime.label:listener.accessTime.unitMinutes:10');
    jest.setSystemTime(new Date(2026, 7, 26, 12));
    await act(async () => { DeviceEventEmitter.emit('appState', 'active'); });
    expect(remaining()).toBe('listener.accessTime.label:listener.accessTime.unitHours:1');
  });

  it('renews an exhausted test account the next day without restarting its expired trial', async () => {
    const uid = 'expired-trial-account';
    const yesterday = new Date(2026, 7, 25, 23, 59, 59);
    jest.setSystemTime(yesterday);
    mockUsageFiles.set('/tmp/vozual-access-policy-test.json', JSON.stringify({
      [uid]: new Date(2026, 7, 25, 12).getTime(),
    }));
    mockUsageFiles.set('/tmp/vozual-usage.json', JSON.stringify({
      [`access-policy-test:${uid}`]: {
        periodId: usagePeriodId(yesterday),
        consumedSeconds: 60,
        updatedAt: yesterday.toISOString(),
      },
    }));

    await act(async () => {
      screen.update(<ListenerScreen
        account={{uid, email: null, displayName: null, photoURL: null, createdAt: null, providerIds: []}}
        accessConfig={{
          ...accessConfig,
          monetizationEnabled: true,
          quotaEnforcementEnabled: true,
          accessPolicyTestMode: true,
          freeTrialMinutes: 2,
          freeDailyMinutes: 1,
        }}
        installedSigns={installedSigns}
      />);
      await Promise.resolve();
      await Promise.resolve();
    });
    const remaining = () => screen.root.findByProps({testID: 'listener-access-time'}).props.children[0];
    await act(async () => { DeviceEventEmitter.emit('appState', 'active'); });
    expect(remaining()).toBe('listener.accessTime.shortRemaining:listener.accessTime.unitSeconds:0');

    jest.setSystemTime(new Date(2026, 7, 26, 0, 0, 1));
    await act(async () => { DeviceEventEmitter.emit('appState', 'active'); });
    expect(remaining()).toBe('listener.accessTime.shortRemaining:listener.accessTime.unitSeconds:60');
  });

  it('does not offer a floating window even with Plus and an older enabled rollout value', async () => {
    await act(async () => {
      screen.update(<ListenerScreen accessConfig={{...accessConfig, pictureInPictureEnabled: true}} hasPlusEntitlement installedSigns={installedSigns} />);
    });
    expect(screen.root.findAllByProps({accessibilityLabel: 'listener.openFloating'})).toHaveLength(0);
  });

  it('keeps available time visible with Plus and opens access settings', async () => {
    await act(async () => {
      screen.update(<ListenerScreen accessConfig={accessConfig} hasPlusEntitlement installedSigns={installedSigns} />);
    });
    expect(screen.root.findByProps({testID: 'listener-access-time'}).props.children).toEqual(['listener.accessTime.shortPlus', ' ›']);
    await act(async () => {
      screen.root.findByProps({testID: 'listener-access-time-button'}).props.onPress();
    });
    expect(screen.root.findAllByType('Modal').filter((node: {props: {visible: boolean}}) => node.props.visible)).toHaveLength(1);
  });

  it('shows free access in release builds and opens settings without a simulator', async () => {
    const runtime = globalThis as typeof globalThis & {__DEV__: boolean};
    const originalDev = runtime.__DEV__;
    try {
      runtime.__DEV__ = false;
      await act(async () => {
        screen.update(<ListenerScreen accessConfig={accessConfig} installedSigns={installedSigns} />);
      });
      expect(screen.root.findByProps({testID: 'listener-access-time'}).props.children).toEqual(['listener.accessTime.shortFree', ' ›']);
      await act(async () => {
        screen.root.findByProps({testID: 'listener-access-time-button'}).props.onPress();
      });
      expect(screen.root.findAllByType('Modal').filter((node: {props: {visible: boolean}}) => node.props.visible)).toHaveLength(1);
    } finally {
      runtime.__DEV__ = originalDev;
    }
  });

  it('uses two visible settings tabs, nests account management under Settings, and scrolls all panels for large text', async () => {
    const gear = screen.root.findByProps({accessibilityLabel: 'listener.openSettings'});
    await act(async () => { gear.props.onPress(); });

    expect(screen.root.findByProps({testID: 'settings-plus-card'})).toBeDefined();
    expect(screen.root.findAllByProps({testID: 'settings-tab-account'})).toHaveLength(0);
    expect(screen.root.findAllByProps({testID: 'settings-preferences-content'})).toHaveLength(0);
    expect(screen.root.findAllByProps({testID: 'settings-account-content'})).toHaveLength(0);
    expect(screen.root.findByProps({testID: 'settings-plus-card'}).props.children).toBeDefined();
    expect(screen.root.findByProps({testID: 'settings-tab-plus'}).props.accessibilityState.selected).toBe(true);
    const plusScroll = screen.root.findByProps({testID: 'settings-plus-scroll'});
    expect(plusScroll.props.style).toEqual(expect.objectContaining({flexGrow: 0, flexShrink: 1}));

    await act(async () => {
      screen.root.findByProps({testID: 'settings-tab-preferences'}).props.onPress();
    });
    expect(screen.root.findByProps({testID: 'settings-preferences-content'})).toBeDefined();
    expect(screen.root.findByProps({testID: 'settings-preferences-scroll'}).props.style)
      .toEqual(expect.objectContaining({flexGrow: 0, flexShrink: 1}));
    expect(screen.root.findByProps({testID: 'settings-tab-preferences'}).props.accessibilityState.selected).toBe(true);
    expect(screen.root.findByProps({testID: 'settings-account-entry'})).toBeDefined();
    expect(screen.root.findAllByProps({testID: 'settings-account-content'})).toHaveLength(0);

    await act(async () => {
      screen.root.findByProps({testID: 'settings-account-entry'}).props.onPress();
    });
    expect(screen.root.findAllByProps({testID: 'settings-preferences-content'})).toHaveLength(0);
    expect(screen.root.findByProps({testID: 'settings-account-content'})).toBeDefined();
    expect(screen.root.findByProps({testID: 'settings-account-scroll'}).props.style)
      .toEqual(expect.objectContaining({flexGrow: 0, flexShrink: 1}));
    expect(screen.root.findByProps({testID: 'settings-tab-preferences'}).props.accessibilityState.selected).toBe(true);
    expect(screen.root.findByProps({accessibilityLabel: 'settings.activateAccount'})).toBeDefined();

    await act(async () => {
      screen.root.findByProps({testID: 'settings-account-back'}).props.onPress();
    });
    expect(screen.root.findByProps({testID: 'settings-preferences-content'})).toBeDefined();
  });

  it('ignores an existing simulated Plus purchase in a fresh production screen', async () => {
    const runtime = globalThis as typeof globalThis & {__DEV__: boolean};
    const originalDev = runtime.__DEV__;
    mockUsageFiles.set('/tmp/vozual-billing-sandbox.json', JSON.stringify({
      anonymous: {active: true, plan: 'annual', purchasedAt: new Date().toISOString(), expiresAt: '2099-01-01T00:00:00.000Z'},
    }));
    try {
      await act(async () => { screen.unmount(); });
      runtime.__DEV__ = false;
      await act(async () => {
        screen = create(<ListenerScreen accessConfig={{...accessConfig, monetizationEnabled: true, quotaEnforcementEnabled: true}} installedSigns={installedSigns} />);
      });
      expect(screen.root.findByProps({testID: 'listener-access-time'}).props.children).toEqual(['listener.accessTime.shortRemaining:listener.accessTime.unitHours:1', ' ›']);
      expect(screen.root.findAllByType(BillingSandboxSheet)).toHaveLength(0);
      expect(screen.root.findAllByProps({accessibilityLabel: 'settings.sandboxOpen'})).toHaveLength(0);
    } finally {
      runtime.__DEV__ = originalDev;
    }
  });

  it('keeps the speech button tappable at quota and shows the custom VOZUAL Plus dialog', async () => {
    const now = new Date();
    mockUsageFiles.set('/tmp/vozual-usage.json', JSON.stringify({
      anonymous: {
        periodId: usagePeriodId(now),
        consumedSeconds: 60,
        updatedAt: now.toISOString(),
      },
    }));
    await act(async () => {
      screen.update(<ListenerScreen
        accessConfig={{
          ...accessConfig,
          monetizationEnabled: true,
          quotaEnforcementEnabled: true,
          freeDailyMinutes: 1,
        }}
        installedSigns={installedSigns}
      />);
    });
    await act(async () => { DeviceEventEmitter.emit('appState', 'active'); });

    const speechButton = screen.root.findByProps({testID: 'listener-speech-button'});
    expect(speechButton.props.disabled).toBe(false);
    const hasVisibleModal = () => screen.root.findAllByType('Modal').some((node: {props: {visible: boolean}}) => node.props.visible);
    await act(async () => { speechButton.props.onPress(); });
    expect(screen.root.findByProps({testID: 'quota-blocked-modal'})).toBeTruthy();
    await act(async () => { screen.root.findByProps({testID: 'quota-blocked-close'}).props.onPress(); });
    expect(hasVisibleModal()).toBe(false);

    await act(async () => { speechButton.props.onPress(); });
    const dismissBackdrop = screen.root.findByProps({accessibilityLabel: 'listener.quotaBlocked.dismiss'});
    await act(async () => { dismissBackdrop.props.onPress(); });
    expect(hasVisibleModal()).toBe(false);

    await act(async () => { speechButton.props.onPress(); });
    await act(async () => { screen.root.findByProps({testID: 'quota-blocked-plus'}).props.onPress(); });
    await act(async () => { jest.advanceTimersByTime(350); });
    expect(hasVisibleModal()).toBe(true);
  });

  it.each(['hola mamá', ''])('keeps all displayed repetitions when the final revises to "%s"', async finalText => {
    await emit('onVozualIosSpeechPartialResults', 'hola mamá hola mamá');
    expect(screen.root.findAllByType('Text').some(
      (node: {props: {children?: unknown}}) => node.props.children === 'hola mamá hola mamá',
    )).toBe(true);
    // No timer advances: a revision arriving within the former batch delay
    // must not erase the complete phrase that was just displayed.
    await emit('onVozualIosSpeechPartialResults', '');
    await emit('onVozualIosSpeechResults', finalText);
    const played = [];
    for (let index = 0; index < 4; index += 1) played.push(await finishSign());
    expect(played).toEqual(['HOLA', 'MAMÁ', 'HOLA', 'MAMÁ']);
    expect(avatar().props.clip).toBe('PHRASE_WAIT');
  });

  it('keeps duplicate callbacks out of the queue and allows a new identical session', async () => {
    await emit('onVozualIosSpeechPartialResults', 'hola mamá');
    await emit('onVozualIosSpeechPartialResults', 'hola mamá');
    await emit('onVozualIosSpeechResults', 'hola mamá');
    await emit('onVozualIosSpeechResults', 'hola mamá');
    await emit('onVozualIosSpeechEnd');
    await emit('onVozualIosSpeechStart');
    await emit('onVozualIosSpeechPartialResults', 'hola mamá');
    const played = [];
    for (let index = 0; index < 4; index += 1) played.push(await finishSign());
    expect(played).toEqual(['HOLA', 'MAMÁ', 'HOLA', 'MAMÁ']);
    expect(avatar().props.clip).toBe('PHRASE_WAIT');
  });

  it('preserves speech across native restarts without a final result', async () => {
    await emit('onVozualIosSpeechPartialResults', 'hola mamá');
    await emit('onVozualIosSpeechEnd');
    await emit('onVozualIosSpeechStart');
    await emit('onVozualIosSpeechPartialResults', 'hola mamá');
    const played = [];
    for (let index = 0; index < 4; index += 1) played.push(await finishSign());
    expect(played).toEqual(['HOLA', 'MAMÁ', 'HOLA', 'MAMÁ']);
    expect(avatar().props.clip).toBe('PHRASE_WAIT');
  });

  it('plays a second identical phrase after the first completes without an iOS task restart', async () => {
    const phrase = 'hola mamá hola mamá hola mamá';
    const expected = ['HOLA', 'MAMÁ', 'HOLA', 'MAMÁ', 'HOLA', 'MAMÁ'];
    await emit('onVozualIosSpeechPartialResults', phrase, 1);
    const first = [];
    for (let index = 0; index < 6; index += 1) first.push(await finishSign());
    expect(first).toEqual(expected);
    await act(async () => { jest.advanceTimersByTime(600); });
    expect(avatar().props.clip).toBe('IDLE');
    // Apple may replace its transcript window without ending the native task.
    await emit('onVozualIosSpeechPartialResults', phrase, 10);
    await emit('onVozualIosSpeechPartialResults', phrase, 10);
    const second = [];
    for (let index = 0; index < 6; index += 1) second.push(await finishSign());
    expect(second).toEqual(expected);
    expect(avatar().props.clip).toBe('PHRASE_WAIT');
  });

  it('highlights only the occurrence currently animated while repeated words wait in the queue', async () => {
    await emit('onVozualIosSpeechPartialResults', 'hola mamá hola mamá', 1);
    expect(progressWords().map((node: {props: {children: string}}) => node.props.children)).toEqual([
      'HOLA', 'MAMÁ', 'HOLA', 'MAMÁ',
    ]);
    expect(selectedWords()).toHaveLength(1);
    expect(selectedWords()[0].props.testID).toBe('speech-playback-word-0');
    await finishSign();
    expect(selectedWords()[0].props.testID).toBe('speech-playback-word-1');
    await finishSign();
    expect(selectedWords()[0].props.testID).toBe('speech-playback-word-2');
    expect(selectedWords()[0].props.children).toBe('HOLA');
    await finishSign();
    expect(selectedWords()[0].props.testID).toBe('speech-playback-word-3');
    await finishSign();
    expect(selectedWords()).toHaveLength(0);
    await act(async () => { jest.advanceTimersByTime(600); });
    expect(selectedWords()).toHaveLength(0);
  });

  it('keeps highlighting playback when recognition runs ahead and starts a fresh position after rest', async () => {
    await emit('onVozualIosSpeechPartialResults', 'hola mamá', 1);
    await emit('onVozualIosSpeechPartialResults', 'hola mamá hola mamá', 1);
    expect(progressWords()).toHaveLength(4);
    expect(selectedWords()[0].props.testID).toBe('speech-playback-word-0');
    for (let index = 0; index < 4; index += 1) await finishSign();
    await act(async () => { jest.advanceTimersByTime(600); });
    await emit('onVozualIosSpeechPartialResults', 'hola mamá', 10);
    expect(progressWords()).toHaveLength(2);
    expect(selectedWords()[0].props.testID).toBe('speech-playback-word-0');
    expect(avatar().props.clip).toBe('HOLA');
  });

  it('waits for ESTAS before playing a greeting instead of the provisional COMER match', async () => {
    await emit('onVozualIosSpeechPartialResults', 'como', 1);
    expect(avatar().props.clip).toBe('IDLE');
    await emit('onVozualIosSpeechPartialResults', 'como estas', 1);
    expect(avatar().props.clip).toBe('¿CÓMO ESTÁS?');
    await act(async () => { jest.advanceTimersByTime(1200); });
    await finishSign();
    expect(avatar().props.clip).toBe('PHRASE_WAIT');
  });

  it('does not play COMER for a settled isolated como after a greeting', async () => {
    await emit('onVozualIosSpeechPartialResults', 'hola como', 1);
    expect(avatar().props.clip).toBe('HOLA');
    await act(async () => { jest.advanceTimersByTime(1200); });
    await finishSign();
    expect(avatar().props.clip).toBe('PHRASE_WAIT');
  });
});
jest.mock('../../services/PlayBillingService', () => ({isPlayBillingSupported: false}));
jest.mock('../../services/AccountUsageService', () => ({
  syncAccountAccess: jest.fn(),
  syncAccountUsage: jest.fn(),
}));
jest.mock('../../services/AppleBillingService', () => ({isAppleBillingSupported: false}));
