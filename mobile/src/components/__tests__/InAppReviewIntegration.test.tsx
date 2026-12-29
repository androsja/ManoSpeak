const mockFiles = new Map<string, string>();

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
    AppState: {
      addEventListener: (_event: string, callback: (state: string) => void) =>
        emitter.addListener('appState', value => callback(String(value))),
    },
    DeviceEventEmitter: emitter,
    Image: 'Image',
    Keyboard: {
      addListener: jest.fn(() => ({remove: jest.fn()})),
      dismiss: jest.fn(),
    },
    Linking: {
      openURL: jest.fn(async () => undefined),
      canOpenURL: jest.fn(async () => true),
      openSettings: jest.fn(async () => undefined),
    },
    Modal: 'Modal',
    NativeEventEmitter: jest.fn(() => emitter),
    NativeModules: {
      VozualSpeechRecognizer: {
        getPermissionsStatus: jest.fn().mockResolvedValue('granted'),
        start: jest.fn().mockResolvedValue(true),
        stop: jest.fn().mockResolvedValue(true),
        isListening: jest.fn().mockResolvedValue(false),
      },
      VozualInAppReview: {
        requestReview: jest.fn().mockResolvedValue(true),
      },
    },
    PermissionsAndroid: {
      check: jest.fn().mockResolvedValue(true),
      request: jest.fn().mockResolvedValue('granted'),
      PERMISSIONS: {RECORD_AUDIO: 'android.permission.RECORD_AUDIO'},
      RESULTS: {GRANTED: 'granted'},
    },
    Platform: {OS: 'ios', select: (spec: Record<string, unknown>) => spec.ios ?? spec.default},
    Pressable: 'Pressable',
    ScrollView: 'ScrollView',
    StyleSheet: {create: (styles: unknown) => styles},
    Text: 'Text',
    TextInput: 'TextInput',
    View: 'View',
    useWindowDimensions: () => ({width: 390, height: 844}),
  };
});

jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/mock-docs',
  exists: jest.fn(async (filePath: string) => mockFiles.has(filePath)),
  readFile: jest.fn(async (filePath: string) => {
    const value = mockFiles.get(filePath);
    if (value === undefined) throw new Error('ENOENT');
    return value;
  }),
  writeFile: jest.fn(async (filePath: string, content: string) => {
    mockFiles.set(filePath, content);
  }),
}));

jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Circle: 'Circle',
  Path: 'Path',
  Rect: 'Rect',
  Line: 'Line',
  Polyline: 'Polyline',
}));

jest.mock('../../services/AndroidSpeechModelService', () => ({
  ensureAndroidSpeechModel: jest.fn(async () => undefined),
}));
jest.mock('../../services/ActivationErrorMessage', () => ({}));
jest.mock('../../services/PlayBillingService', () => ({isPlayBillingSupported: false}));
jest.mock('../../services/AppleBillingService', () => ({isAppleBillingSupported: false}));
jest.mock('../../services/AccountUsageService', () => ({
  syncAccountAccess: jest.fn(),
  syncAccountUsage: jest.fn(),
}));
jest.mock('../../services/AnalyticsService', () => ({
  analyticsDurationBucket: () => '0-1s',
  logBreadcrumb: jest.fn(),
  logScreenBreadcrumb: jest.fn(),
  speechStartupDurationBucket: () => '0-1s',
}));
jest.mock('../../services/CrashlyticsService', () => ({
  logCrashlyticsBreadcrumb: jest.fn(),
  recordNonFatalError: jest.fn(),
  setCrashlyticsContext: jest.fn(),
}));
jest.mock('../SkeletalAvatar', () => ({
  SkeletalAvatar: (props: Record<string, unknown>) => {
    const React = require('react');
    const {View} = require('react-native');
    return React.createElement(View, {testID: 'mock-avatar', ...props});
  },
}));
jest.mock('../PipSkeletalAvatar', () => ({PipSkeletalAvatar: 'PipSkeletalAvatar'}));
jest.mock('../BillingSandboxSheet', () => ({BillingSandboxSheet: () => null}));
jest.mock('../PlayBillingSheet', () => ({PlayBillingSheet: () => null}));
jest.mock('../AppUpdateCard', () => ({AppUpdateCard: () => null}));
jest.mock('../AccessPolicyGuide', () => ({AccessPolicyGuide: () => null}));

import React from 'react';
import {DeviceEventEmitter, Linking, NativeModules, Platform} from 'react-native';
import renderer, {act} from 'react-test-renderer';
import {I18nProvider} from '../../i18n/I18n';
import type {AppAccessConfig} from '../../services/AppAccessConfigService';
import {
  APP_STORE_REVIEW_URL,
  getInAppReviewStatePath,
  initializeInAppReview,
  PLAY_STORE_MARKET_URL,
  resetInAppReviewForTests,
} from '../../services/InAppReviewService';
import type {InstalledPhrase, InstalledSign} from '../../services/SignLanguageService';
import {ListenerScreen} from '../ListenerScreen';
import {SpeakToDeafScreen} from '../SpeakToDeafScreen';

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
  googleWebClientId: '',
  supportEmail: '',
};

const SIGNS: InstalledSign[] = ['HOLA', 'GRACIAS'].map(gloss => ({
  id: gloss.toLowerCase(),
  languageId: 'lsc-co',
  gloss,
  version: 1,
  assetName: `${gloss}.motion.json`,
  sizeBytes: 100,
  storagePath: `motions/${gloss}.motion.json`,
  localPath: `/mock-docs/${gloss}.motion.json`,
  installedAt: '2026-12-01T00:00:00.000Z',
  sha256: 'a'.repeat(64),
  motionFormat: 'legacy-json-v2',
  speechAliases: [gloss.toLowerCase()],
  categories: [],
  lexicalClass: 'other',
  verbType: 'none',
  requiresSubjectMarker: false,
}));

const PHRASES: InstalledPhrase[] = [
  {
    id: 'hola-gracias',
    spanish: 'Hola, gracias.',
    glossSequence: ['HOLA', 'GRACIAS'],
  } as InstalledPhrase,
];

describe('In-app review UI and translation integration', () => {
  const originalPlatform = Platform.OS;

  beforeEach(() => {
    jest.useFakeTimers();
    mockFiles.clear();
    (Linking.openURL as jest.Mock).mockClear();
    (Linking.canOpenURL as jest.Mock).mockClear().mockResolvedValue(true);
    resetInAppReviewForTests();
    NativeModules.VozualInAppReview = {
      requestReview: jest.fn().mockResolvedValue(true),
    };
    (globalThis as {IS_REACT_ACT_ENVIRONMENT?: boolean}).IS_REACT_ACT_ENVIRONMENT = true;
    jest.spyOn(console, 'info').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
    Object.defineProperty(Platform, 'OS', {value: originalPlatform, configurable: true});
    jest.restoreAllMocks();
  });

  it('renders "Califica Vozual" in Settings Preferences and opens the official store review URL', async () => {
    let screen: renderer.ReactTestRenderer;
    Object.defineProperty(Platform, 'OS', {value: 'ios', configurable: true});

    await act(async () => {
      screen = renderer.create(
        <I18nProvider>
          <ListenerScreen accessConfig={accessConfig} installedSigns={SIGNS} />
        </I18nProvider>,
      );
    });

    const settingsButton = screen!.root.findAllByType('Pressable' as React.ElementType).find(node =>
      String(node.props.accessibilityLabel ?? '').toLowerCase().includes('ajustes'),
    );
    expect(settingsButton).toBeDefined();

    await act(async () => {
      settingsButton!.props.onPress();
    });

    const preferencesTab = screen!.root.findByProps({testID: 'settings-tab-preferences'});

    await act(async () => {
      preferencesTab!.props.onPress();
    });

    const rateButton = screen!.root.findByProps({testID: 'settings-rate-app-button'});
    const rateText = rateButton.findAllByType('Text' as React.ElementType).map((t: {props: {children?: unknown}}) => t.props.children);
    expect(rateText).toContain('Califica Vozual');

    await act(async () => {
      rateButton.props.onPress();
      await Promise.resolve();
    });
    expect(Linking.openURL).toHaveBeenCalledWith(APP_STORE_REVIEW_URL);

    Object.defineProperty(Platform, 'OS', {value: 'android', configurable: true});
    await act(async () => {
      rateButton.props.onPress();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(Linking.openURL).toHaveBeenCalledWith(PLAY_STORE_MARKET_URL);

    await act(async () => {
      screen!.unmount();
    });
  });

  it('requests official review only when SpeakToDeafScreen finishes a full clean translation', async () => {
    const statePath = getInAppReviewStatePath()!;
    mockFiles.set(
      statePath,
      JSON.stringify({
        firstOpenedAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
        successfulTranslations: 4,
        lastPromptAttemptAt: null,
      }),
    );
    await initializeInAppReview();
    Object.defineProperty(Platform, 'OS', {value: 'ios', configurable: true});

    let screen: renderer.ReactTestRenderer;
    await act(async () => {
      screen = renderer.create(
        <I18nProvider>
          <SpeakToDeafScreen installedSigns={SIGNS} installedPhrases={PHRASES} />
        </I18nProvider>,
      );
    });

    // Submitting an unmatched phrase produces an error status and never prompts.
    act(() => {
      screen!.root.findByProps({testID: 'speak-text-input'}).props.onChangeText('desconocida');
    });
    act(() => {
      screen!.root.findByProps({testID: 'speak-text-submit'}).props.onPress();
    });
    expect(NativeModules.VozualInAppReview.requestReview).not.toHaveBeenCalled();

    // Even after a quick valid phrase finishes during the 60s error cooldown, prompt stays suppressed.
    act(() => {
      screen!.root.findByProps({testID: 'speak-quick-phrase-hola-gracias'}).props.onPress();
    });
    const avatar1 = screen!.root.findByProps({testID: 'mock-avatar'});
    await act(async () => {
      avatar1.props.onClipEnd();
    });
    await act(async () => {
      screen!.root.findByProps({testID: 'mock-avatar'}).props.onClipEnd();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(NativeModules.VozualInAppReview.requestReview).not.toHaveBeenCalled();

    // Once cooldown has passed, completing the whole phrase triggers official StoreKit review.
    const futureMs = Date.now() + 120_000;
    jest.setSystemTime(futureMs);

    act(() => {
      screen!.root.findByProps({testID: 'speak-quick-phrase-hola-gracias'}).props.onPress();
    });
    await act(async () => {
      screen!.root.findByProps({testID: 'mock-avatar'}).props.onClipEnd();
    });
    expect(NativeModules.VozualInAppReview.requestReview).not.toHaveBeenCalled();

    await act(async () => {
      screen!.root.findByProps({testID: 'mock-avatar'}).props.onClipEnd();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(NativeModules.VozualInAppReview.requestReview).toHaveBeenCalledTimes(1);
    expect(NativeModules.VozualInAppReview.requestReview).toHaveBeenCalledWith(false);

    await act(async () => {
      screen!.unmount();
    });
  });

  it('defers ListenerScreen review prompt during active voice capture until listening stops cleanly', async () => {
    const statePath = getInAppReviewStatePath()!;
    mockFiles.set(
      statePath,
      JSON.stringify({
        firstOpenedAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
        successfulTranslations: 4,
        lastPromptAttemptAt: null,
      }),
    );
    await initializeInAppReview();
    Object.defineProperty(Platform, 'OS', {value: 'ios', configurable: true});

    let screen: renderer.ReactTestRenderer;
    await act(async () => {
      screen = renderer.create(
        <I18nProvider>
          <ListenerScreen accessConfig={accessConfig} installedSigns={SIGNS} />
        </I18nProvider>,
      );
    });
    const avatar = () => screen!.root.findByProps({testID: 'mock-avatar'});
    await act(async () => {
      avatar().props.onReady();
    });

    await act(async () => {
      screen!.root.findByProps({testID: 'listener-speech-button'}).props.onPress();
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      DeviceEventEmitter.emit('onVozualIosSpeechStart');
      await Promise.resolve();
    });
    await act(async () => {
      DeviceEventEmitter.emit('onVozualIosSpeechPartialResults', {value: ['hola']});
      DeviceEventEmitter.emit('onVozualIosSpeechResults', {value: ['hola']});
    });
    await act(async () => {
      jest.advanceTimersByTime(1500);
    });
    await act(async () => {
      avatar().props.onClipEnd();
    });
    await act(async () => {
      jest.advanceTimersByTime(1000);
      await Promise.resolve();
    });

    // While listening is still active, the prompt must not appear yet.
    expect(NativeModules.VozualInAppReview.requestReview).not.toHaveBeenCalled();

    // Stopping listening finishes cleanly and requests the official StoreKit review once.
    await act(async () => {
      screen!.root.findByProps({testID: 'listener-speech-button'}).props.onPress();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(NativeModules.VozualInAppReview.requestReview).toHaveBeenCalledTimes(1);
    expect(NativeModules.VozualInAppReview.requestReview).toHaveBeenCalledWith(false);

    await act(async () => {
      screen!.unmount();
    });
  });
});
