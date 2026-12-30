import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  DeviceEventEmitter,
  Image,
  Linking,
  Modal,
  NativeEventEmitter,
  NativeModules,
  Pressable,
  PermissionsAndroid,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import RNFS from 'react-native-fs';
import {NOTIFICATIONS_ENABLED} from '../config/featureFlags';
import {ensureAndroidSpeechModel} from '../services/AndroidSpeechModelService';
import {
  getAndroidLocalContextAiStatus,
  prepareAndroidLocalContextAi,
  selectAndroidLocalSignGlosses,
  type AndroidLocalContextAiStatus,
} from '../services/AndroidLocalContextAiService';
import {
  advanceIncrementalSpeechMatches,
  androidDirectSignVocabulary,
  classifyIosSpeechError,
  extractKnownSpeechWords,
  extractTimedSpeechMatches,
  mergeSpeechSegments,
  resolvePictureInPictureTransition,
  selectKnownSpeechAlternative,
  splitContextualSpeech,
  standaloneSpeechMatches,
  shouldDeferSpeechMatch,
  normalizeSpeech,
  type TimedSpeechMatch,
  type TimedSpeechSegment,
} from '../services/VoiceCommandService';
import {IosSpeechMatchCache} from '../services/IosSpeechMatchCache';
import type {InstalledPhrase, InstalledSign} from '../services/SignLanguageService';
import {resolveRuntimeLscPlayback} from '../services/LscRuntimePlaybackService';
import {
  deriveListenerFlowState,
  listenerFlowAccessibilityLabel,
} from '../services/ListenerFlowState';
import {PHRASE_CONTINUATION_GRACE_MS} from '../services/SignPhraseContinuity';
import { AvatarClip, AvatarRenderMode, SkeletalAvatar } from './SkeletalAvatar';
import {PipSkeletalAvatar} from './PipSkeletalAvatar';
import {SpeechPlaybackProgress, type SpeechPlaybackPosition} from './SpeechPlaybackProgress';
import type {ActivationAccount} from '../services/ActivationService';
import {messageForAccountDeletionError} from '../services/ActivationErrorMessage';
import type {AppAccessConfig} from '../services/AppAccessConfigService';
import {
  VOZUAL_ACCOUNT_DELETION_URL,
  VOZUAL_PRIVACY_POLICY_URL,
} from '../services/PrivacyPolicyService';
import {resolveAccessPolicy} from '../services/AccessPolicyService';
import {syncAccountAccess, syncAccountUsage} from '../services/AccountUsageService';
import {formatAccessDuration} from '../services/AccessTimeFormatter';
import {
  getOrCreateAccessPolicyTestTrialStart,
  resetAccessPolicyTestTrialStart,
} from '../services/AccessPolicyTestService';
import {
  clearLocalUsage,
  emptyUsagePeriod,
  loadLocalUsage,
  millisecondsUntilNextUsageDay,
  recordActiveListeningSeconds,
  mergeRemoteUsage,
  type UsagePeriod,
} from '../services/UsageMeterService';
import {BillingSandboxSheet} from './BillingSandboxSheet';
import {PlayBillingSheet} from './PlayBillingSheet';
import {AppUpdateCard} from './AppUpdateCard';
import {AccessPolicyGuide, type AccessGuideStage} from './AccessPolicyGuide';
import {
  analyticsDurationBucket,
  logBreadcrumb,
  logScreenBreadcrumb,
  speechStartupDurationBucket,
} from '../services/AnalyticsService';
import {
  completeTranslationAndMaybeRequestReview,
  maybeRequestInAppReview,
  openStoreReviewPage,
  recordInAppReviewError,
} from '../services/InAppReviewService';
import {
  logCrashlyticsBreadcrumb,
  recordNonFatalError,
  setCrashlyticsContext,
} from '../services/CrashlyticsService';
import {isPlayBillingSupported} from '../services/PlayBillingService';
import {isAppleBillingSupported} from '../services/AppleBillingService';
import {
  checkForAppUpdate,
  completeAndroidAppUpdate,
  startAppUpdate,
  type AppUpdateStatus,
} from '../services/AppUpdateService';
import {
  activateBillingSandboxEntitlement,
  clearBillingSandboxEntitlement,
  emptyBillingSandboxEntitlement,
  loadBillingSandboxEntitlement,
  type BillingPlan,
  type BillingSandboxEntitlement,
} from '../services/BillingSandboxService';

import {
  AVATAR_ZOOM_MAX,
  AVATAR_ZOOM_MIN,
  AVATAR_ZOOM_STEP,
  DEFAULT_AVATAR_ZOOM,
  DEFAULT_PLAYBACK_SPEED,
  PLAYBACK_PREFERENCES_PATH,
  type PlaybackListeningMode,
  type PlaybackSpeed,
} from '../services/PlaybackPreferencesService';
import {SUPPORTED_APP_LOCALES, useI18n} from '../i18n/I18n';

const isBillingSupported = isPlayBillingSupported || isAppleBillingSupported;
// The shared linguistic catalog controls what speech can activate a published
// avatar clip. A clip may stay in VOZUAL without entering this vocabulary.
const PLAYBACK_SPEEDS = [0.5, 1, 2, 3, 4] as const;
const PLAYBACK_SPEED_PREFERENCE_PATH = PLAYBACK_PREFERENCES_PATH;
const CONTINUOUS_PREFIX_WAIT_MS = 1200;
const MIN_FINAL_SPEECH_CONFIDENCE = 0.55;
type ListeningMode = PlaybackListeningMode;
// Reviewed LSC playback requires a person to confirm the transcript first.
// Continuous mode remains unavailable until it can preserve that boundary.
const LISTENING_MODES: readonly ListeningMode[] = ['phrase'];
type KnownWord = string;

type SpeechEvent = {
  value?: string[];
  segments?: TimedSpeechSegment[];
  confidence?: number[];
  error?: string | {code?: string | number; message?: string};
};
type IosNativeSpeechEndEvent = {
  willRestart?: boolean;
  reason?: string;
};
type PipSpeechEvent = SpeechEvent & {
  type?: 'start' | 'foregroundPromoted' | 'partialResults' | 'results' | 'end' | 'error' | 'stopped';
};
const OFFLINE_SPEECH_ERRORS = new Set([
  'offline_speech_unavailable',
  'offline_es_co_unavailable',
  'sherpa_model_missing',
]);
const OFFLINE_SPEECH_MESSAGE = 'El modelo de reconocimiento local de VOZUAL no está instalado. Descarga el paquete de voz sin conexión y vuelve a intentarlo.';
const MICROPHONE_PERMISSION_ERROR = 'microphone_permission_denied';
function speechDebug(event: string, details?: unknown): void {
  if (__DEV__) console.info(`[VozualSpeech] ${event}`, details ?? '');
}
function speechErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const message = (error as {message?: unknown}).message;
    if (typeof message === 'string') return message;
  }
  return '';
}

function isOfflineSpeechUnavailable(error: unknown): boolean {
  const message = speechErrorMessage(error).toLocaleLowerCase('es-CO');
  return message.includes('reconocimiento local') || message.includes('no admite reconocimiento de voz local');
}
type NativeVoiceModule = {
  startSpeech: (locale: string, options: Record<string, unknown>, callback: (error?: string) => void) => void;
  stopSpeech: (callback: (error?: string) => void) => void;
  cancelSpeech: (callback: (error?: string) => void) => void;
  destroySpeech: (callback: (error?: string) => void) => void;
};
type SpeechAudioModule = {
  silenceRecognitionPrompts: () => Promise<void>;
  restoreAudioAfter: (delayMillis: number) => void;
};
type IosPermissionsStatus = 'checking' | 'undetermined' | 'denied' | 'granted';
type IosSpeechRecognizerModule = {
  getPermissionsStatus?: () => Promise<'granted' | 'denied' | 'undetermined'>;
  requestPermissions?: () => Promise<'granted' | 'denied' | 'undetermined'>;
  start: (locale: string, mode: ListeningMode, contextualStrings?: string[]) => Promise<boolean>;
  stop: () => Promise<boolean>;
  finishPhrase: () => Promise<boolean>;
  isListening: () => Promise<boolean>;
  addListener: (eventName: string) => void;
  removeListeners: (count: number) => void;
};
const nativeVoice = NativeModules.RCTVoice as NativeVoiceModule | undefined;
const speechAudio = NativeModules.SpeechAudio as SpeechAudioModule | undefined;
const iosSpeechRecognizer = NativeModules.VozualSpeechRecognizer as IosSpeechRecognizerModule | undefined;
const pictureInPicture = NativeModules.VozualPictureInPicture as {
  enter: () => Promise<boolean>;
  isActive: () => Promise<boolean>;
  startListeningService: () => Promise<boolean>;
  isListeningServiceReady?: () => Promise<boolean>;
  stopListeningService: () => Promise<boolean>;
  finishListeningPhrase: () => Promise<boolean>;
  enqueueSigns: (glosses: string[]) => void;
  resetPlayback: () => void;
  setPlaybackPaused: (paused: boolean) => void;
  setListeningMode: (mode: ListeningMode, microphoneActive: boolean) => void;
  openSpeechSettings?: () => Promise<boolean>;
  setAvatarPresentation: (renderMode: AvatarRenderMode, avatarZoom: number, playbackSpeed: number) => void;
  reportPlaybackEvent: (event: string, publishedGloss: string) => void;
} | undefined;

type ListenerScreenProps = {
  isActiveTab?: boolean;
  shellHeaderManaged?: boolean;
  externalPlaybackSpeed?: PlaybackSpeed;
  onPlaybackSpeedChange?: (speed: PlaybackSpeed) => void;
  openSettingsTrigger?: number;
  onCompactModeChange?: (compact: boolean) => void;
  onAppUpdateAvailableChange?: (available: boolean) => void;
  onNavigateToListenTab?: () => void;
  account?: ActivationAccount | null;
  accessConfig: AppAccessConfig;
  hasPlusEntitlement?: boolean;
  openPlusAfterAccount?: boolean;
  installedSigns?: readonly InstalledSign[];
  installedPhrases?: readonly InstalledPhrase[];
  availableSignChangeCount?: number;
  notificationUnreadCount?: number;
  onOpenNotificationInbox?: () => void;
  onManageAccount?: (forPlus?: boolean) => void;
  onPlusActivationFlowOpened?: () => void;
  onAccessStageChange?: (stage: AccessGuideStage) => void;
  onManageSignLanguages?: () => void;
  onSignOut?: () => Promise<void>;
  onDeleteAccount?: () => Promise<void>;
};

export function ListenerScreen({
  isActiveTab = true,
  shellHeaderManaged = false,
  externalPlaybackSpeed,
  onPlaybackSpeedChange,
  openSettingsTrigger = 0,
  onCompactModeChange,
  onAppUpdateAvailableChange,
  onNavigateToListenTab,
  account,
  accessConfig,
  hasPlusEntitlement = false,
  openPlusAfterAccount = false,
  installedSigns = [],
  installedPhrases: _installedPhrases = [],
  availableSignChangeCount = 0,
  notificationUnreadCount = 0,
  onOpenNotificationInbox,
  onManageAccount,
  onPlusActivationFlowOpened,
  onAccessStageChange,
  onManageSignLanguages,
  onSignOut,
  onDeleteAccount,
}: ListenerScreenProps) {
  const {locale, setLocale, t} = useI18n();
  const phraseContinuationTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const phraseFinalizeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const deferredSpeechTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const deferredSpeechPrefix = useRef('');
  const directSpeechContextTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const androidSpeechContextPrefix = useRef('');
  const speechResultsHandler = useRef<(event: SpeechEvent, isFinal?: boolean, contextSettled?: boolean) => void>(() => undefined);
  const iosRecognitionRestartTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const iosStartRetryCount = useRef(0);
  const startActivityRecognitionRef = useRef<() => Promise<void>>(async () => undefined);
  const iosLastSpeechEvent = useRef<SpeechEvent | undefined>(undefined);
  const iosFinalResultHandled = useRef(false);
  const iosSpeechMatchCache = useRef(new IosSpeechMatchCache());
  const androidLocalAiQueue = useRef<Promise<void>>(Promise.resolve());
  const recognitionGeneration = useRef(0);
  const recognitionReadyRef = useRef(false);
  const nativeSpeechStartupStartedAtRef = useRef<number | undefined>(undefined);
  const nativeSpeechStartupAttemptRef = useRef<1 | 2>(1);
  const lastRecognitionActivity = useRef(0);
  const nativeStartInFlight = useRef(false);
  const listeningStartInFlight = useRef(false);
  const listeningRef = useRef(false);
  const listeningModeRef = useRef<ListeningMode>('phrase');
  const phrasePartialTextRef = useRef('');
  const playingRef = useRef(false);
  const phraseInProgressRef = useRef(false);
  const lastStartedSignRef = useRef<KnownWord | undefined>(undefined);
  const pictureInPictureModeRef = useRef(false);
  const nativePictureInPictureEventRef = useRef(false);
  const usageRemainderMillisRef = useRef(0);
  const lastCloudUsageSyncAtRef = useRef(0);
  // One Android-owned foreground service owns the microphone in both Home
  // and PiP. React Native only renders state and forwards recognized text.
  const nativePipSpeechActiveRef = useRef(false);
  const signQueue = useRef<KnownWord[]>([]);
  const playbackHistory = useRef<KnownWord[]>([]);
  const [speechPlaybackPosition, setSpeechPlaybackPosition] = useState<SpeechPlaybackPosition>({words: [], activeIndex: null});
  const recognizedWords = useRef<KnownWord[]>([]);
  const [listening, setListening] = useState(false);
  const listeningStartedAtRef = useRef<number | null>(null);
  const listeningMatchedSignsRef = useRef(0);
  const wasListeningForAnalyticsRef = useRef(false);
  const prevSettingsScreenRef = useRef(false);
  const lastSpeechErrorAnalyticsRef = useRef('');
  const [listeningMode, setListeningMode] = useState<ListeningMode>('phrase');
  const [phraseFinalizing, setPhraseFinalizing] = useState(false);
  const [recognitionReady, setRecognitionReady] = useState(false);
  const [starting, setStarting] = useState(false);
  const [speechModelDownloadProgress, setSpeechModelDownloadProgress] = useState<number | null>(null);
  const [localContextAiStatus, setLocalContextAiStatus] = useState<AndroidLocalContextAiStatus>(
    Platform.OS === 'android' ? 'checking' : 'unsupported',
  );
  const [transcript, setTranscript] = useState('');
  const [transcriptDraft, setTranscriptDraft] = useState('');
  const [transcriptConfirmationVisible, setTranscriptConfirmationVisible] = useState(false);
  const [ambiguousTranscript, setAmbiguousTranscript] = useState('');
  const [ambiguousCandidates, setAmbiguousCandidates] = useState<Array<{
    id: string;
    intendedMeaning: string;
  }>>([]);
  const [plannedLsc, setPlannedLsc] = useState('');
  const [playingSign, setPlayingSign] = useState(false);
  const [playbackPaused, setPlaybackPaused] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<PlaybackSpeed>(
    externalPlaybackSpeed ?? DEFAULT_PLAYBACK_SPEED,
  );
  const [speedMenuVisible, setSpeedMenuVisible] = useState(false);
  const [avatarZoom, setAvatarZoom] = useState(DEFAULT_AVATAR_ZOOM);
  const avatarRenderMode: AvatarRenderMode = 'rigged';
  const [activeClip, setActiveClip] = useState<AvatarClip>('IDLE');
  const [playbackId, setPlaybackId] = useState(0);
  const [continuePhrase, setContinuePhrase] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [microphonePermissionBlocked, setMicrophonePermissionBlocked] = useState(false);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [quotaBlockedModalVisible, setQuotaBlockedModalVisible] = useState(false);
  const [settingsActiveTab, setSettingsActiveTab] = useState<'plus' | 'preferences'>('plus');
  const [appUpdateStatus, setAppUpdateStatus] = useState<AppUpdateStatus>({
    available: false,
    downloaded: false,
    downloading: false,
  });
  const [appUpdateActionPending, setAppUpdateActionPending] = useState(false);
  const [appUpdateActionError, setAppUpdateActionError] = useState(false);
  const [settingsAccountPage, setSettingsAccountPage] = useState(false);
  const [settingsAccessGuide, setSettingsAccessGuide] = useState(false);
  const [licensesVisible, setLicensesVisible] = useState(false);
  const [accountActionPending, setAccountActionPending] = useState(false);
  const [accountActionError, setAccountActionError] = useState('');
  const [tutorialVisible, setTutorialVisible] = useState(false);
  const [pictureInPictureMode, setPictureInPictureMode] = useState(false);
  const [avatarReady, setAvatarReady] = useState(false);
  const [iosPermissionsStatus, setIosPermissionsStatus] = useState<IosPermissionsStatus>(() => (
    Platform.OS !== 'ios'
      ? 'granted'
      : iosSpeechRecognizer
        ? 'undetermined'
        : 'denied'
  ));
  // Remount the full WebView after leaving PiP. Android can keep the compact
  // surface dimensions during the first layout pass when returning from PiP.
  const [avatarLayoutEpoch, setAvatarLayoutEpoch] = useState(0);
  const [usagePeriod, setUsagePeriod] = useState<UsagePeriod>(() => emptyUsagePeriod());
  const usagePeriodRef = useRef(usagePeriod);
  usagePeriodRef.current = usagePeriod;
  const [accountTrialStartedAt, setAccountTrialStartedAt] = useState<number | null>(null);
  const [accountTrialAccountUid, setAccountTrialAccountUid] = useState<string | null>(null);
  const [accountTrialClockNow, setAccountTrialClockNow] = useState(() => Date.now());
  const [accessTestTrialStartedAt, setAccessTestTrialStartedAt] = useState<number | null>(null);
  const [accessTestTrialAccountUid, setAccessTestTrialAccountUid] = useState<string | null>(null);
  const [accessTestClockNow, setAccessTestClockNow] = useState(() => Date.now());
  const [billingSandboxVisible, setBillingSandboxVisible] = useState(false);
  const [playBillingVisible, setPlayBillingVisible] = useState(false);
  const [billingSandboxFeedback, setBillingSandboxFeedback] = useState('');
  const [billingSandboxEntitlement, setBillingSandboxEntitlement] = useState<BillingSandboxEntitlement>(
    () => emptyBillingSandboxEntitlement(),
  );
  const updateLocalContextAiStatus = useCallback((status: AndroidLocalContextAiStatus) => {
    setLocalContextAiStatus(status);
  }, []);
  const accessTestLoadErrorRef = useRef('');
  accessTestLoadErrorRef.current = t('settings.accessTestLoadError');
  const compactMode = pictureInPictureMode;
  const pendingReviewAfterListeningRef = useRef(false);
  const compactModeRef = useRef(compactMode);
  compactModeRef.current = compactMode;
  const errorMessageRef = useRef(errorMessage);
  errorMessageRef.current = errorMessage;
  const settingsModalOpenRef = useRef(false);
  settingsModalOpenRef.current =
    settingsVisible ||
    playBillingVisible ||
    billingSandboxVisible ||
    licensesVisible ||
    tutorialVisible ||
    speedMenuVisible ||
    quotaBlockedModalVisible ||
    transcriptConfirmationVisible ||
    ambiguousCandidates.length > 0;
  const microphonePreparing = listening && !recognitionReady;
  // Android may report a terminal recognition error while the asynchronous
  // start request is still unwinding. A terminal session must never leave the
  // primary action visually busy: only render its spinner while a session is
  // still active.
  const iosPermissionsReady = Platform.OS !== 'ios' || iosPermissionsStatus !== 'checking';
  const speechActionBusy = starting || microphonePreparing || (listening && phraseFinalizing);
  const listenerFlowState = useMemo(() => deriveListenerFlowState({
    listening,
    starting,
    phraseFinalizing,
    transcriptConfirmationVisible,
    ambiguousCandidateCount: ambiguousCandidates.length,
    playingSign,
    microphonePermissionBlocked,
    hasError: Boolean(errorMessage),
  }), [
    ambiguousCandidates.length,
    errorMessage,
    listening,
    microphonePermissionBlocked,
    phraseFinalizing,
    playingSign,
    starting,
    transcriptConfirmationVisible,
  ]);
  const reportPlaybackDiagnostic = useCallback((event: string, _value: string) => {
    pictureInPicture?.reportPlaybackEvent(event, '');
    if (event.includes('error') || event.includes('fail')) {
      logCrashlyticsBreadcrumb(`playback_diag:${event}`);
    }
  }, []);
  const androidAutoVocabulary = useMemo(
    () => androidDirectSignVocabulary(installedSigns),
    [installedSigns],
  );
  const androidAutoSignsAvailable = Platform.OS === 'android' && androidAutoVocabulary.length > 0;
  const knownWords = androidAutoVocabulary;
  const iosDirectSignsAvailable = Platform.OS === 'ios' && knownWords.length > 0;
  const iosSpeechContextualStrings = useMemo(() => {
    const unique = new Map<string, string>();
    const phrases = installedSigns.flatMap(sign => [sign.gloss, ...sign.speechAliases]);
    for (const phrase of phrases) {
      const cleaned = phrase.trim().replace(/\s+/g, ' ');
      const normalized = normalizeSpeech(cleaned);
      if (!normalized || normalized.split(' ').length > 2 || unique.has(normalized)) continue;
      unique.set(normalized, cleaned);
      if (unique.size >= 100) break;
    }
    return [...unique.values()];
  }, [installedSigns]);
  const directSignListeningAvailable = androidAutoSignsAvailable || iosDirectSignsAvailable;
  const installedSignCount = installedSigns.length;
  const accessPolicyTestMode = accessConfig.accessPolicyTestMode;
  const accessTestUsageUid = account?.uid ? `access-policy-test:${account.uid}` : undefined;
  const testTrialDurationMillis = accessConfig.freeTrialMinutes * 60 * 1000;
  const currentAccountTrialStart = accessTestTrialAccountUid === account?.uid
    ? accessTestTrialStartedAt
    : null;
  const testTrialEndsAt = currentAccountTrialStart === null
    ? null
    : currentAccountTrialStart + testTrialDurationMillis;
  const activeTestTrial = accessPolicyTestMode
    && Boolean(account?.uid)
    && testTrialEndsAt !== null
    && accessTestClockNow < testTrialEndsAt;
  const accessTestTrialRemainingSeconds = activeTestTrial && testTrialEndsAt !== null
    ? Math.ceil((testTrialEndsAt - accessTestClockNow) / 1000)
    : 0;
  const accountCreationTime = account?.createdAt ? Date.parse(account.createdAt) : null;
  const accountTrialStart = accountTrialAccountUid === account?.uid
    ? accountTrialStartedAt
    : accountCreationTime;
  const accountTrialEndsAt = accountTrialStart === null || !Number.isFinite(accountTrialStart)
    ? null
    : accountTrialStart + accessConfig.freeTrialDays * 24 * 60 * 60 * 1000;
  // Development builds exercise the complete Plus flow without contacting a
  // store or charging a real payment method. Release builds always use the
  // remotely configured production policy and verified store entitlements.
  const billingSandboxEnabled = __DEV__;
  const effectiveAccessConfig = accessPolicyTestMode
    ? {
      ...accessConfig,
      monetizationEnabled: Boolean(account?.uid),
      quotaEnforcementEnabled: Boolean(account?.uid),
    }
    : billingSandboxEnabled
    ? {
      ...accessConfig,
      monetizationEnabled: true,
      quotaEnforcementEnabled: true,
    }
    : accessConfig;
  const activeAccountTrial = !accessPolicyTestMode
    && Boolean(account?.uid)
    && effectiveAccessConfig.monetizationEnabled
    && effectiveAccessConfig.quotaEnforcementEnabled
    && accountTrialEndsAt !== null
    && accountTrialClockNow < accountTrialEndsAt;
  const accountTrialRemainingSeconds = activeAccountTrial && accountTrialEndsAt !== null
    ? Math.ceil((accountTrialEndsAt - accountTrialClockNow) / 1000)
    : 0;
  const accessPolicy = resolveAccessPolicy(
    effectiveAccessConfig,
    usagePeriod,
    hasPlusEntitlement || (billingSandboxEnabled && billingSandboxEntitlement.active),
    activeTestTrial || activeAccountTrial,
  );
  const quotaBlockedMessageRef = useRef('');
  quotaBlockedMessageRef.current = t(accessPolicyTestMode ? 'listener.quotaBlocked.test' : 'listener.quotaBlocked.daily', {
    minutes: effectiveAccessConfig.freeDailyMinutes,
    dailyTime: formatAccessDuration(effectiveAccessConfig.freeDailyMinutes * 60, t),
  });
  const quotaBlockedRef = useRef(accessPolicy.quotaBlocked);
  quotaBlockedRef.current = accessPolicy.quotaBlocked;
  const speechButtonDisabled = speechActionBusy
    || !iosPermissionsReady
    || (!listening && !accessPolicy.quotaBlocked && (!avatarReady || playingSign));
  const availableListeningModes = useMemo(
    () => LISTENING_MODES.filter(mode => (
      mode === 'continuous'
        ? accessPolicy.canUseContinuousMode
        : accessPolicy.canUsePhraseMode
    )),
    [accessPolicy.canUseContinuousMode, accessPolicy.canUsePhraseMode],
  );
  const accountEmail = account?.email?.trim() ?? '';
  const accountDisplayName = account?.displayName?.trim();
  const visibleAccountName = accountDisplayName && accountDisplayName.toLowerCase() !== accountEmail.toLowerCase()
    ? accountDisplayName
    : account?.providerIds.includes('apple.com')
      ? t('settings.appleAccount')
      : account?.providerIds.includes('google.com')
        ? t('settings.googleAccount')
        : t('settings.noAccount');
  const visibleAccountDetail = account?.providerIds.includes('apple.com')
    ? t('settings.privateAppleEmail')
    : accountEmail || t('settings.protectedAccount');
  const hasActivePlus = hasPlusEntitlement || (billingSandboxEnabled && billingSandboxEntitlement.active);
  const accessGuideCanShowCurrentStage = effectiveAccessConfig.monetizationEnabled
    && effectiveAccessConfig.quotaEnforcementEnabled
    && !accessPolicyTestMode;
  const currentAccessGuideStage: AccessGuideStage | undefined = accessPolicyTestMode
    ? undefined
    : hasActivePlus
      ? 'plus'
      : accessGuideCanShowCurrentStage
        ? activeAccountTrial
          ? 'trial'
          : account?.uid
            ? 'free'
            : 'guest'
        : undefined;
  const signPreviewAccessStage: AccessGuideStage = hasActivePlus
    ? 'plus'
    : activeTestTrial || activeAccountTrial
      ? 'trial'
      : account?.uid
        ? 'free'
        : 'guest';
  useEffect(() => {
    onAccessStageChange?.(signPreviewAccessStage);
  }, [onAccessStageChange, signPreviewAccessStage]);
  const accessGuideStages: AccessGuideStage[] = accessGuideCanShowCurrentStage
    ? accessConfig.freeTrialDays > 0
      ? ['guest', 'trial', 'free', 'plus']
      : ['guest', 'free', 'plus']
    : ['guest', 'plus'];
  const accessGuideStageLabels: Record<AccessGuideStage, string> = {
    guest: t('accessGuide.stageGuest'),
    trial: t('accessGuide.stageTrial'),
    free: t('accessGuide.stageFree'),
    plus: t('accessGuide.stagePlus'),
  };
  const accessTitle = hasActivePlus
    ? t('settings.plusAccess')
    : t('settings.freeAccount');
  const hasDailyUsageLimit = !hasActivePlus
    && effectiveAccessConfig.monetizationEnabled
    && effectiveAccessConfig.quotaEnforcementEnabled
    && !activeTestTrial
    && !activeAccountTrial;
  const testDailyAllowanceSeconds = effectiveAccessConfig.freeDailyMinutes * 60;
  const remainingDailySeconds = Math.max(0, testDailyAllowanceSeconds - usagePeriod.consumedSeconds);
  const dailyAllowanceTime = formatAccessDuration(testDailyAllowanceSeconds, t);
  const remainingDailyTime = formatAccessDuration(remainingDailySeconds, t);
  const consumedListeningTime = formatAccessDuration(usagePeriod.consumedSeconds, t);
  const accessTimeValue = hasDailyUsageLimit
    ? remainingDailyTime
    : hasActivePlus
      ? billingSandboxEnabled && billingSandboxEntitlement.active && !hasPlusEntitlement
        ? t('listener.accessTime.unlimitedTestPlus')
        : t('listener.accessTime.unlimitedPlus')
    : activeTestTrial
      ? t('listener.accessTime.testTrial', {remaining: formatAccessDuration(accessTestTrialRemainingSeconds, t)})
    : activeAccountTrial
      ? t('listener.accessTime.accountTrial', {remaining: formatAccessDuration(accountTrialRemainingSeconds, t)})
      : t('listener.accessTime.free');
  const canPreviewPlus = billingSandboxEnabled && hasDailyUsageLimit;
  const refreshAppUpdate = useCallback(async () => {
    try {
      setAppUpdateStatus(await checkForAppUpdate());
      setAppUpdateActionError(false);
    } catch {
      // Store availability checks are optional and should not interrupt app use.
    }
  }, []);
  const handleAppUpdatePress = useCallback(async () => {
    setAppUpdateActionPending(true);
    setAppUpdateActionError(false);
    try {
      if (appUpdateStatus.downloading) return;
      if (appUpdateStatus.downloaded) {
        await completeAndroidAppUpdate();
        return;
      }
      await startAppUpdate();
      await refreshAppUpdate();
    } catch {
      setAppUpdateActionError(true);
    } finally {
      setAppUpdateActionPending(false);
    }
  }, [appUpdateStatus.downloaded, appUpdateStatus.downloading, refreshAppUpdate]);
  const openPlayBilling = useCallback((source: 'settings' | 'quota_modal' | 'account_flow' = 'settings') => {
    logBreadcrumb('plus_sheet_opened', {source});
    setSettingsAccessGuide(false);
    setSettingsVisible(false);
    setPlayBillingVisible(true);
  }, []);
  const openSettings = useCallback(() => {
    refreshAppUpdate().catch(() => undefined);
    setSettingsAccessGuide(false);
    setSettingsActiveTab('plus');
    setSettingsAccountPage(false);
    setSettingsVisible(true);
  }, [refreshAppUpdate]);
  const prevSettingsTriggerRef = useRef(openSettingsTrigger);
  useEffect(() => {
    if (openSettingsTrigger > prevSettingsTriggerRef.current) {
      prevSettingsTriggerRef.current = openSettingsTrigger;
      openSettings();
    }
  }, [openSettings, openSettingsTrigger]);

  useEffect(() => {
    onAppUpdateAvailableChange?.(appUpdateStatus.available);
  }, [appUpdateStatus.available, onAppUpdateAvailableChange]);

  useEffect(() => {
    onCompactModeChange?.(compactMode);
  }, [compactMode, onCompactModeChange]);

  const showQuotaBlockedModal = useCallback(() => {
    logBreadcrumb('quota_blocked_shown', {
      has_account: Boolean(account?.uid),
      has_plus: hasActivePlus,
    });
    setQuotaBlockedModalVisible(true);
  }, [account?.uid, hasActivePlus]);

  useEffect(() => {
    refreshAppUpdate().catch(() => undefined);
    const updateSubscription = DeviceEventEmitter.addListener(
      'VozualAppUpdateState',
      (event: {downloaded?: unknown; downloading?: unknown}) => {
        if (event.downloaded === true || event.downloading === true) {
          setAppUpdateStatus(current => ({
            ...current,
            available: true,
            downloaded: event.downloaded === true,
            downloading: event.downloading === true,
          }));
        }
      },
    );
    const appStateSubscription = AppState.addEventListener('change', nextState => {
      if (nextState === 'active') refreshAppUpdate().catch(() => undefined);
    });
    return () => {
      updateSubscription.remove();
      appStateSubscription.remove();
    };
  }, [refreshAppUpdate]);

  useEffect(() => {
    let active = true;
    if (!accessPolicyTestMode || !account?.uid) return () => { active = false; };
    getOrCreateAccessPolicyTestTrialStart(account.uid)
      .then(startedAt => {
        if (!active) return;
        usageRemainderMillisRef.current = 0;
        setAccessTestTrialAccountUid(account.uid);
        setAccessTestTrialStartedAt(startedAt);
        setAccessTestClockNow(Date.now());
      })
      .catch((error: unknown) => {
        recordNonFatalError('usage_sync', error, {stage: 'access_test_trial'});
        if (active) setErrorMessage(accessTestLoadErrorRef.current);
      });
    return () => { active = false; };
  }, [accessPolicyTestMode, account?.uid]);

  useEffect(() => {
    if (!accessPolicyTestMode || accessTestTrialStartedAt === null) return undefined;
    const clock = setInterval(() => setAccessTestClockNow(Date.now()), 250);
    return () => clearInterval(clock);
  }, [accessPolicyTestMode, accessTestTrialStartedAt]);

  useEffect(() => {
    if (accessPolicyTestMode || !account?.uid) return undefined;
    setAccountTrialClockNow(Date.now());
    const clock = setInterval(() => setAccountTrialClockNow(Date.now()), 1000);
    return () => clearInterval(clock);
  }, [accessConfig.freeTrialDays, accessPolicyTestMode, account?.uid]);

  const resetAccessPolicyTest = useCallback(async () => {
    if (!accessPolicyTestMode || !account?.uid || !accessTestUsageUid) return;
    const now = Date.now();
    try {
      const startedAt = await resetAccessPolicyTestTrialStart(account.uid, now);
      await clearLocalUsage(accessTestUsageUid);
      usageRemainderMillisRef.current = 0;
      quotaBlockedRef.current = false;
      setUsagePeriod(emptyUsagePeriod());
      setAccessTestTrialAccountUid(account.uid);
      setAccessTestTrialStartedAt(startedAt);
      setAccessTestClockNow(now);
      setErrorMessage('');
    } catch {
      setErrorMessage(t('settings.accessTestResetError'));
    }
  }, [accessPolicyTestMode, accessTestUsageUid, account?.uid, t]);

  const requireAccessTestAccount = useCallback(() => {
    if (!accessPolicyTestMode || account?.uid) return false;
    setErrorMessage(t('settings.accessTestSignIn', {
      trialMinutes: accessConfig.freeTrialMinutes,
      dailyTime: formatAccessDuration(accessConfig.freeDailyMinutes * 60, t),
      trialSignPreviewLimit: accessConfig.trialDailySignPreviewLimit,
    }));
    setSettingsActiveTab('plus');
    setSettingsVisible(true);
    return true;
  }, [accessConfig.freeDailyMinutes, accessConfig.freeTrialMinutes, accessConfig.trialDailySignPreviewLimit, accessPolicyTestMode, account?.uid, t]);

  useEffect(() => {
    if (!openPlusAfterAccount || !account) return;
    setSettingsActiveTab('plus');
    setSettingsAccountPage(false);
    setSettingsVisible(false);
    logBreadcrumb('plus_sheet_opened', {source: 'account_flow'});
    setPlayBillingVisible(true);
    onPlusActivationFlowOpened?.();
  }, [account, onPlusActivationFlowOpened, openPlusAfterAccount]);
  const compactAccessTime = hasDailyUsageLimit
    ? t('listener.accessTime.shortRemaining', {time: remainingDailyTime})
    : hasActivePlus
      ? t('listener.accessTime.shortPlus')
      : activeTestTrial
        ? t('listener.accessTime.testTrialShort', {remaining: formatAccessDuration(accessTestTrialRemainingSeconds, t)})
        : activeAccountTrial
          ? t('listener.accessTime.accountTrialShort', {remaining: formatAccessDuration(accountTrialRemainingSeconds, t)})
          : t('listener.accessTime.shortFree');

  useEffect(() => {
    if (availableListeningModes.includes(listeningMode)) return;
    const fallbackMode = availableListeningModes[0] ?? 'phrase';
    setListeningMode(fallbackMode);
    listeningModeRef.current = fallbackMode;
  }, [availableListeningModes, listeningMode]);

  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    let active = true;
    getAndroidLocalContextAiStatus().then(status => {
      if (active) updateLocalContextAiStatus(status);
    });
    return () => { active = false; };
  }, [updateLocalContextAiStatus]);

  useEffect(() => {
    if (Platform.OS !== 'android' || localContextAiStatus !== 'downloading') return undefined;
    const statusTimer = setInterval(() => {
      getAndroidLocalContextAiStatus().then(updateLocalContextAiStatus);
    }, 2500);
    return () => clearInterval(statusTimer);
  }, [localContextAiStatus, updateLocalContextAiStatus]);

  useEffect(() => {
    let active = true;
    let dayTimer: ReturnType<typeof setTimeout>;
    let refreshing = false;
    const refreshUsage = () => {
      clearTimeout(dayTimer);
      if (refreshing) return;
      refreshing = true;
      let refreshDelayMs = millisecondsUntilNextUsageDay();
      const usageUid = accessTestUsageUid ?? account?.uid;
      loadLocalUsage(usageUid)
        .then(async localPeriod => {
          if (!active) return;
          setUsagePeriod(localPeriod);
          if (!accessPolicyTestMode && account?.uid) {
            try {
              const cloudState = await syncAccountAccess(account.uid, localPeriod);
              const mergedPeriod = await mergeRemoteUsage(account.uid, cloudState.usage);
              if (!active) return;
              refreshDelayMs = Math.max(1, cloudState.nextResetAt - cloudState.serverTime);
              setAccountTrialAccountUid(account.uid);
              setAccountTrialStartedAt(cloudState.trialStartedAt);
              setUsagePeriod(mergedPeriod);
            } catch {
              // Keep local enforcement available while offline; the next app
              // activation will reconcile this same account and date again.
            }
          }
        })
        .catch(() => undefined)
        .finally(() => {
          refreshing = false;
          if (active) dayTimer = setTimeout(refreshUsage, refreshDelayMs + 50);
        });
    };
    refreshUsage();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') refreshUsage();
    });
    return () => {
      active = false;
      clearTimeout(dayTimer);
      subscription.remove();
    };
  }, [accessPolicyTestMode, accessTestUsageUid, account?.uid]);

  useEffect(() => {
    if (!__DEV__) return undefined;
    let active = true;
    loadBillingSandboxEntitlement(account?.uid)
      .then(entitlement => {
        if (active) setBillingSandboxEntitlement(entitlement);
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [account?.uid]);

  const openBillingSandbox = useCallback((message = '') => {
    if (!__DEV__) return;
    setSettingsVisible(false);
    setBillingSandboxFeedback(message);
    setBillingSandboxVisible(true);
  }, []);

  const simulateBillingPurchase = useCallback((plan: BillingPlan) => {
    if (!__DEV__) return;
    Alert.alert(
      'Simular compra de VOZUAL Plus',
      'Esta operación es solo una prueba local. No se usará una tarjeta ni habrá ningún cobro.',
      [
        {
          text: 'Cancelar',
          style: 'cancel',
          onPress: () => setBillingSandboxFeedback('Compra de prueba cancelada.'),
        },
        {
          text: 'Simular rechazo',
          style: 'destructive',
          onPress: () => setBillingSandboxFeedback('El pago de prueba fue rechazado. Plus continúa inactivo.'),
        },
        {
          text: 'Aprobar prueba',
          onPress: () => {
            activateBillingSandboxEntitlement(account?.uid, plan)
              .then(entitlement => {
                setBillingSandboxEntitlement(entitlement);
                setBillingSandboxFeedback('Compra de prueba aprobada. VOZUAL Plus está activo.');
              })
              .catch(() => setBillingSandboxFeedback('No se pudo guardar la compra de prueba.'));
          },
        },
      ],
    );
  }, [account?.uid]);

  const restoreBillingSandbox = useCallback(() => {
    if (!__DEV__) return;
    loadBillingSandboxEntitlement(account?.uid)
      .then(entitlement => {
        setBillingSandboxEntitlement(entitlement);
        setBillingSandboxFeedback(entitlement.active
          ? 'Compra de prueba restaurada correctamente.'
          : 'No hay una compra de prueba activa para esta cuenta.');
      })
      .catch(() => setBillingSandboxFeedback('No se pudo restaurar la compra de prueba.'));
  }, [account?.uid]);

  const resetBillingSandbox = useCallback(() => {
    if (!__DEV__) return;
    clearBillingSandboxEntitlement(account?.uid)
      .then(entitlement => {
        setBillingSandboxEntitlement(entitlement);
        setBillingSandboxFeedback('Estado de compra reiniciado. La cuenta volvió al plan gratuito.');
      })
      .catch(() => setBillingSandboxFeedback('No se pudo reiniciar el estado de prueba.'));
  }, [account?.uid]);

  const openAccountResource = useCallback((url: string) => {
    Linking.openURL(url).catch(() => {
      setAccountActionError('No pudimos abrir el enlace. Escríbenos a androsjapps@gmail.com.');
    });
  }, []);

  const confirmAccountDeletion = useCallback(() => {
    if (!account || !onDeleteAccount || accountActionPending) return;
    const isAppleAccount = account.providerIds.includes('apple.com');
    const confirmationKey = Platform.OS === 'ios'
      ? isAppleAccount
        ? 'settings.deleteAccountConfirmApple'
        : 'settings.deleteAccountConfirmIosOther'
      : isAppleAccount
        ? 'settings.deleteAccountConfirmApple'
        : 'settings.deleteAccountConfirmGoogle';
    Alert.alert(
      t('settings.deleteAccount'),
      t(confirmationKey),
      [
        {text: t('settings.deleteAccountConfirmCancel'), style: 'cancel'},
        {
          text: t('settings.deleteAccountConfirmAction'),
          style: 'destructive',
          onPress: () => {
            setAccountActionPending(true);
            setAccountActionError('');
            onDeleteAccount()
              .then(() => {
                setSettingsVisible(false);
              })
              .catch(error => {
                setAccountActionError(messageForAccountDeletionError(error));
              })
              .finally(() => setAccountActionPending(false));
          },
        },
      ],
    );
  }, [account, accountActionPending, onDeleteAccount, t]);

  useEffect(() => {
    // The free allowance measures the active listening session, including silence.
    if (!listening || !hasDailyUsageLimit) return undefined;
    const monotonicNow = () => (
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now()
    );
    let lastSampleAt = monotonicNow();
    let cloudSyncInFlight = false;
    let pendingCloudPeriod: UsagePeriod | null = null;
    lastCloudUsageSyncAtRef.current = lastSampleAt;
    const syncCloudUsage = (period: UsagePeriod) => {
      if (accessPolicyTestMode || !account?.uid) return;
      if (cloudSyncInFlight) {
        pendingCloudPeriod = period;
        return;
      }
      cloudSyncInFlight = true;
      syncAccountUsage(account.uid, period)
        .then(async cloudState => {
          const mergedPeriod = await mergeRemoteUsage(account.uid, cloudState.usage);
          setUsagePeriod(current => current.periodId === mergedPeriod.periodId
            ? {
              ...current,
              consumedSeconds: Math.max(current.consumedSeconds, mergedPeriod.consumedSeconds),
              updatedAt: mergedPeriod.updatedAt,
            }
            : mergedPeriod);
        })
        .catch(() => undefined)
        .finally(() => {
          cloudSyncInFlight = false;
          lastCloudUsageSyncAtRef.current = monotonicNow();
          const pending = pendingCloudPeriod;
          pendingCloudPeriod = null;
          if (pending) syncCloudUsage(pending);
        });
    };
    const flushUsage = (forceCloudSync = false) => {
      const now = monotonicNow();
      const totalMillis = usageRemainderMillisRef.current + (now - lastSampleAt);
      const seconds = Math.floor(totalMillis / 1000);
      usageRemainderMillisRef.current = totalMillis - seconds * 1000;
      lastSampleAt = now;
      if (seconds <= 0) {
        if (forceCloudSync && account?.uid && !accessPolicyTestMode) {
          loadLocalUsage(account.uid)
            .then(syncCloudUsage)
            .catch(() => undefined);
        }
        return;
      }
      const serverConfirmedPeriodId = account?.uid && !accessPolicyTestMode
        ? usagePeriodRef.current.periodId
        : undefined;
      recordActiveListeningSeconds(
        accessTestUsageUid ?? account?.uid,
        seconds,
        new Date(),
        serverConfirmedPeriodId,
      )
        .then(period => {
          setUsagePeriod(period);
          const quotaReached = period.consumedSeconds >= effectiveAccessConfig.freeDailyMinutes * 60;
          if (
            hasDailyUsageLimit
            && quotaReached
          ) quotaBlockedRef.current = true;
          if (forceCloudSync || quotaReached
              || monotonicNow() - lastCloudUsageSyncAtRef.current >= 30_000) {
            syncCloudUsage(period);
          }
        })
        .catch(() => undefined);
    };
    const timer = setInterval(flushUsage, 250);
    return () => {
      clearInterval(timer);
      flushUsage(true);
    };
  }, [
    accessPolicyTestMode,
    accessTestUsageUid,
    account?.uid,
    effectiveAccessConfig.freeDailyMinutes,
    hasDailyUsageLimit,
    listening,
  ]);

  useEffect(() => {
    if (externalPlaybackSpeed !== undefined) {
      setPlaybackSpeed(externalPlaybackSpeed);
    }
  }, [externalPlaybackSpeed]);

  useEffect(() => {
    let active = true;
    RNFS.readFile(PLAYBACK_SPEED_PREFERENCE_PATH, 'utf8')
      .then((raw) => {
        const preferences = JSON.parse(raw) as {speed?: unknown; zoom?: unknown; listeningMode?: unknown};
        const storedSpeed = Number(preferences.speed);
        const storedZoom = Number(preferences.zoom);
        if (
          active
          && externalPlaybackSpeed === undefined
          && PLAYBACK_SPEEDS.includes(storedSpeed as (typeof PLAYBACK_SPEEDS)[number])
        ) {
          setPlaybackSpeed(storedSpeed as (typeof PLAYBACK_SPEEDS)[number]);
        }
        if (active && Number.isFinite(storedZoom) && storedZoom >= AVATAR_ZOOM_MIN && storedZoom <= AVATAR_ZOOM_MAX) {
          setAvatarZoom(storedZoom);
        }
        const storedMode = preferences.listeningMode;
        if (active && (storedMode === 'phrase' || storedMode === 'continuous')) {
          const permittedMode = storedMode === 'continuous' && !accessPolicy.canUseContinuousMode
            ? 'phrase'
            : storedMode;
          listeningModeRef.current = permittedMode;
          setListeningMode(permittedMode);
        }
      })
      // A first launch has no preference file. Playback starts at 2×.
      .catch(() => undefined);
    return () => { active = false; };
  }, [accessPolicy.canUseContinuousMode, externalPlaybackSpeed]);

  useEffect(() => {
    if (accessPolicy.canUseContinuousMode || listeningModeRef.current !== 'continuous') return;
    listeningModeRef.current = 'phrase';
    phrasePartialTextRef.current = '';
    setListeningMode('phrase');
    setTranscript('');
    setPlannedLsc('');
    RNFS.writeFile(
      PLAYBACK_SPEED_PREFERENCE_PATH,
      JSON.stringify({speed: playbackSpeed, zoom: avatarZoom, listeningMode: 'phrase'}),
      'utf8',
    ).catch(() => undefined);
  }, [accessPolicy.canUseContinuousMode, avatarZoom, playbackSpeed]);

  const choosePlaybackSpeed = useCallback((speed: (typeof PLAYBACK_SPEEDS)[number]) => {
    logBreadcrumb('playback_speed_changed', {speed});
    setPlaybackSpeed(speed);
    onPlaybackSpeedChange?.(speed);
    RNFS.writeFile(PLAYBACK_SPEED_PREFERENCE_PATH, JSON.stringify({speed, zoom: avatarZoom, listeningMode: listeningModeRef.current}), 'utf8')
      .catch(() => undefined);
  }, [avatarZoom, onPlaybackSpeedChange]);

  const chooseAvatarZoom = useCallback((direction: -1 | 1) => {
    setAvatarZoom((current) => {
      const next = Math.min(AVATAR_ZOOM_MAX, Math.max(AVATAR_ZOOM_MIN, Math.round((current + direction * AVATAR_ZOOM_STEP) * 100) / 100));
      RNFS.writeFile(PLAYBACK_SPEED_PREFERENCE_PATH, JSON.stringify({speed: playbackSpeed, zoom: next, listeningMode: listeningModeRef.current}), 'utf8')
        .catch(() => undefined);
      return next;
    });
  }, [playbackSpeed]);

  const chooseListeningMode = useCallback((mode: ListeningMode) => {
    if (listeningRef.current || playingRef.current || phraseFinalizing) return;
    if (mode === 'phrase' && !accessPolicy.canUsePhraseMode) {
      openBillingSandbox('El modo Por frase es una función de VOZUAL Plus. Puedes simular su compra aquí.');
      return;
    }
    if (mode === 'continuous' && !accessPolicy.canUseContinuousMode) {
      openBillingSandbox('El modo En vivo es una función de VOZUAL Plus. Puedes simular su compra aquí.');
      return;
    }
    listeningModeRef.current = mode;
    logBreadcrumb('listening_mode_changed', {mode});
    phrasePartialTextRef.current = '';
    setListeningMode(mode);
    setTranscript('');
    setPlannedLsc('');
    setErrorMessage('');
    RNFS.writeFile(
      PLAYBACK_SPEED_PREFERENCE_PATH,
      JSON.stringify({speed: playbackSpeed, zoom: avatarZoom, listeningMode: mode}),
      'utf8',
    ).catch(() => undefined);
  }, [accessPolicy.canUseContinuousMode, accessPolicy.canUsePhraseMode, avatarZoom, openBillingSandbox, phraseFinalizing, playbackSpeed]);

  useEffect(() => {
    pictureInPicture?.setAvatarPresentation(avatarRenderMode, avatarZoom, playbackSpeed);
  }, [avatarRenderMode, avatarZoom, playbackSpeed]);

  useEffect(() => {
    const nativeMode = directSignListeningAvailable ? 'continuous' : listeningMode;
    pictureInPicture?.setListeningMode(nativeMode, listening);
  }, [androidAutoSignsAvailable, directSignListeningAvailable, listening, listeningMode]);

  useEffect(() => {
    if (listening && !wasListeningForAnalyticsRef.current) {
      wasListeningForAnalyticsRef.current = true;
      listeningStartedAtRef.current = Date.now();
      listeningMatchedSignsRef.current = 0;
      logBreadcrumb('listening_started', {
        mode: listeningModeRef.current,
        speed: playbackSpeed,
        installed_signs: installedSignCount,
        has_account: Boolean(account?.uid),
        has_plus: hasActivePlus,
      });
    } else if (!listening && wasListeningForAnalyticsRef.current) {
      wasListeningForAnalyticsRef.current = false;
      const startedAt = listeningStartedAtRef.current;
      listeningStartedAtRef.current = null;
      const durationSeconds = startedAt === null ? 0 : Math.max(0, (Date.now() - startedAt) / 1000);
      logBreadcrumb('listening_stopped', {
        mode: listeningModeRef.current,
        duration_bucket: analyticsDurationBucket(durationSeconds),
        matched_signs: listeningMatchedSignsRef.current,
        has_plus: hasActivePlus,
      });
    }
  }, [account?.uid, hasActivePlus, installedSignCount, listening, playbackSpeed]);

  useEffect(() => {
    if (settingsVisible) {
      prevSettingsScreenRef.current = true;
      logScreenBreadcrumb(
        settingsActiveTab === 'plus' && settingsAccessGuide ? 'AccessPolicyGuide' : 'Settings',
      );
    } else if (prevSettingsScreenRef.current) {
      prevSettingsScreenRef.current = false;
      logScreenBreadcrumb('Listener');
    }
  }, [settingsAccessGuide, settingsActiveTab, settingsVisible]);

  useEffect(() => {
    const trimmed = errorMessage.trim();
    if (!trimmed) {
      lastSpeechErrorAnalyticsRef.current = '';
      return;
    }
    pendingReviewAfterListeningRef.current = false;
    recordInAppReviewError();
    if (trimmed === lastSpeechErrorAnalyticsRef.current) return;
    if (
      trimmed === quotaBlockedMessageRef.current
      || trimmed === accessTestLoadErrorRef.current
      || trimmed === t('settings.accessTestResetError')
      || trimmed === t('listener.confirmation.empty')
    ) {
      return;
    }
    lastSpeechErrorAnalyticsRef.current = trimmed;
    const normalized = trimmed.toLowerCase();
    const reason = normalized.includes('micrófono') && (normalized.includes('ajustes') || normalized.includes('permítelo'))
      ? 'mic_permission'
      : isOfflineSpeechUnavailable(trimmed)
        ? 'offline_speech'
        : normalized.includes('no entendí') || normalized.includes('no hay una seña')
          ? 'no_speech'
          : normalized.includes('escuchador nativo no está disponible')
            ? 'native_unavailable'
            : 'other';
    logBreadcrumb('speech_error_shown', {reason});
    if (reason === 'native_unavailable' || reason === 'other') {
      recordNonFatalError('speech_recognition', new Error('Speech recognition error shown'), {
        reason,
        platform: Platform.OS,
      });
    }
  }, [errorMessage, t]);

  useEffect(() => {
    setCrashlyticsContext({
      installed_signs: installedSignCount,
      has_plus: hasActivePlus,
      listening_mode: listeningMode,
    });
  }, [hasActivePlus, installedSignCount, listeningMode]);

  const applyPictureInPictureState = useCallback((compact: boolean) => {
    const wasCompact = pictureInPictureModeRef.current;
    pictureInPictureModeRef.current = compact;
    setPictureInPictureMode(compact);
    if (wasCompact && !compact) {
      setAvatarReady(false);
      setAvatarLayoutEpoch((value) => value + 1);
    }
  }, []);

  const syncPictureInPictureState = useCallback(async () => {
    if (!pictureInPicture) return;
    try {
      const active = Boolean(await pictureInPicture.isActive());
      // Android replaces the full WebView with its compact native renderer.
      // iOS captures that same WebView into AVPictureInPictureController, so
      // it must remain mounted as the live source while the app is floating.
      if (Platform.OS === 'android') applyPictureInPictureState(active);
    } catch {
      // Native PiP state events remain the fallback on older Android builds.
    }
  }, [applyPictureInPictureState]);

  const clearPhraseContinuationTimer = useCallback(() => {
    if (!phraseContinuationTimer.current) return;
    clearTimeout(phraseContinuationTimer.current);
    phraseContinuationTimer.current = undefined;
  }, []);

  const preloadClips = useMemo(() => {
    const upcoming = speechPlaybackPosition.activeIndex === null
      ? speechPlaybackPosition.words
      : speechPlaybackPosition.words.slice(speechPlaybackPosition.activeIndex + 1);
    return upcoming.slice(0, 3);
  }, [speechPlaybackPosition]);
  const installedSignsSignature = useMemo(
    () => installedSigns.map(sign => `${sign.gloss}:${sign.version}:${sign.sha256}`).join('|'),
    [installedSigns],
  );

  const refreshSpeechPlaybackPosition = useCallback(() => {
    setSpeechPlaybackPosition({
      words: [...playbackHistory.current, ...signQueue.current],
      activeIndex: playingRef.current ? playbackHistory.current.length - 1 : null,
    });
  }, []);

  const resetSpeechPlaybackPosition = useCallback(() => {
    playbackHistory.current = [];
    setSpeechPlaybackPosition({words: [], activeIndex: null});
  }, []);

  const startSign = useCallback((word: KnownWord, continuation: boolean) => {
    if (quotaBlockedRef.current) return;
    pendingReviewAfterListeningRef.current = false;
    clearPhraseContinuationTimer();
    if (!phraseInProgressRef.current) playbackHistory.current = [];
    playbackHistory.current.push(word);
    if (listeningRef.current) listeningMatchedSignsRef.current += 1;
    speechDebug('avatar-sign-requested', word);
    lastStartedSignRef.current = word;
    playingRef.current = true;
    phraseInProgressRef.current = true;
    pictureInPicture?.reportPlaybackEvent('play-sign', word);
    setContinuePhrase(continuation);
    setPlaybackPaused(false);
    setActiveClip(word.toUpperCase() as AvatarClip);
    setPlaybackId((value) => value + 1);
    setPlayingSign(true);
    refreshSpeechPlaybackPosition();
  }, [clearPhraseContinuationTimer, refreshSpeechPlaybackPosition]);

  const finishPhrase = useCallback((completedSuccessfully = true) => {
    clearPhraseContinuationTimer();
    const playedSignsCount = playbackHistory.current.length;
    const phraseCompletedCleanly =
      completedSuccessfully &&
      phraseInProgressRef.current &&
      playedSignsCount > 0 &&
      !errorMessageRef.current.trim() &&
      !quotaBlockedRef.current;
    if (phraseInProgressRef.current && playedSignsCount > 0) {
      logBreadcrumb('sign_playback_completed', {
        source: 'voice',
        sign_count: playedSignsCount,
      });
    }
    phraseInProgressRef.current = false;
    lastStartedSignRef.current = undefined;
    playingRef.current = false;
    refreshSpeechPlaybackPosition();
    setContinuePhrase(false);
    setPlaybackPaused(false);
    setPlayingSign(false);
    setActiveClip('IDLE');
    setPlaybackId((value) => value + 1);
    pictureInPicture?.reportPlaybackEvent('play-sign', 'IDLE');
    if (phraseCompletedCleanly) {
      if (listeningRef.current) {
        pendingReviewAfterListeningRef.current = true;
        void completeTranslationAndMaybeRequestReview({
          hasError: false,
          isTranslating: true,
          deferPrompt: true,
        });
      } else {
        pendingReviewAfterListeningRef.current = false;
        void completeTranslationAndMaybeRequestReview({
          hasError: false,
          isTranslating: false,
          deferPrompt: compactModeRef.current || settingsModalOpenRef.current,
        });
      }
    }
  }, [clearPhraseContinuationTimer, refreshSpeechPlaybackPosition]);

  const playNextSign = useCallback(() => {
    if (quotaBlockedRef.current) return;
    if (playingRef.current) return;
    const word = signQueue.current.shift();
    if (!word) {
      return;
    }
    const continuation = phraseInProgressRef.current
      && normalizeSpeech(word) !== normalizeSpeech(lastStartedSignRef.current ?? '');
    startSign(word, continuation);
  }, [startSign]);

  const queueIosSpeechMatches = useCallback((
    recognizedSigns: readonly KnownWord[],
    isFinal: boolean,
    hasTranscript = false,
    timedMatches?: readonly TimedSpeechMatch[],
  ) => {
    if (quotaBlockedRef.current) return;
    const newWords = iosSpeechMatchCache.current.advance(recognizedSigns, timedMatches);
    speechDebug('ios-direct-sign-match-check', {
      final: isFinal,
      matchedOccurrences: recognizedSigns.length,
      newlyMatchedOccurrences: newWords.length,
    });
    if (newWords.length > 0) {
      signQueue.current.push(...newWords.map(word => word.toUpperCase()));
      refreshSpeechPlaybackPosition();
      playNextSign();
      setErrorMessage('');
    } else if (recognizedSigns.length > 0) {
      setErrorMessage('');
    } else if (isFinal && hasTranscript) {
      setErrorMessage('No hay una seña descargada que coincida con esa palabra.');
    }
    if (isFinal) recognizedWords.current = [];
  }, [playNextSign, refreshSpeechPlaybackPosition]);

  const handleText = useCallback((text: string, isFinal = false, selectedEntryId?: string) => {
    if (quotaBlockedRef.current) return;
    setTranscript(text);
    const resolution = resolveRuntimeLscPlayback(text, installedSigns, undefined, selectedEntryId);
    const words = resolution.glosses as KnownWord[];
    speechDebug('speech-resolution', {
      final: isFinal,
      status: resolution.status,
      resolvedGlossCount: words.length,
      hasRecoveryMessage: resolution.message.length > 0,
    });
    setPlannedLsc(words.join(' · '));
    setErrorMessage(resolution.message);
    if (resolution.status === 'ambiguous') {
      setAmbiguousTranscript(text);
      setAmbiguousCandidates(resolution.candidates);
      return;
    }
    setAmbiguousTranscript('');
    setAmbiguousCandidates([]);
    const {newWords, nextRecognizedWords} = advanceIncrementalSpeechMatches(
      recognizedWords.current,
      words,
      isFinal,
    );
    recognizedWords.current = nextRecognizedWords;
    if (newWords.length > 0) {
      if (pictureInPictureModeRef.current) {
        pictureInPicture?.enqueueSigns(newWords);
        setPlayingSign(true);
      } else {
        signQueue.current.push(...newWords);
        refreshSpeechPlaybackPosition();
        playNextSign();
      }
    }
  }, [installedSigns, playNextSign, refreshSpeechPlaybackPosition]);

  const requestTranscriptConfirmation = useCallback((text: string) => {
    const draft = text.trim();
    if (!draft) return;
    recognizedWords.current = [];
    signQueue.current = [];
    setTranscript(draft);
    setTranscriptDraft(draft);
    setPlannedLsc('');
    setErrorMessage('');
    setAmbiguousTranscript('');
    setAmbiguousCandidates([]);
    setTranscriptConfirmationVisible(true);
  }, []);

  const confirmTranscript = useCallback(() => {
    const confirmedText = transcriptDraft.trim();
    if (!confirmedText) {
      setErrorMessage(t('listener.confirmation.empty'));
      return;
    }
    recognizedWords.current = [];
    signQueue.current = [];
    setTranscriptConfirmationVisible(false);
    handleText(confirmedText, true);
  }, [handleText, t, transcriptDraft]);

  const cancelTranscriptConfirmation = useCallback(() => {
    recognizedWords.current = [];
    signQueue.current = [];
    setTranscriptConfirmationVisible(false);
    setTranscriptDraft('');
    setTranscript('');
    setPlannedLsc('');
    setErrorMessage('');
    setAmbiguousTranscript('');
    setAmbiguousCandidates([]);
  }, []);

  const clearDeferredSpeech = useCallback(() => {
    if (directSpeechContextTimer.current) clearTimeout(directSpeechContextTimer.current);
    directSpeechContextTimer.current = undefined;
    androidSpeechContextPrefix.current = '';
    if (deferredSpeechTimer.current) clearTimeout(deferredSpeechTimer.current);
    deferredSpeechTimer.current = undefined;
    deferredSpeechPrefix.current = '';
  }, []);

  const enqueueAndroidFinalSpeech = useCallback((text: string) => {
    const generation = recognitionGeneration.current;
    const resolveAndQueue = async () => {
      if (quotaBlockedRef.current || generation !== recognitionGeneration.current) return;
      let selectedGlosses = extractKnownSpeechWords(text, knownWords);
      let selectedByAi = false;
      const status = await getAndroidLocalContextAiStatus();
      updateLocalContextAiStatus(status);
      if (status === 'available') {
        const contextualGlosses = await selectAndroidLocalSignGlosses(text, installedSigns);
        if (contextualGlosses !== null) {
          selectedGlosses = contextualGlosses;
          selectedByAi = true;
        }
      }
      if (quotaBlockedRef.current || generation !== recognitionGeneration.current) return;

      const {newWords} = standaloneSpeechMatches(selectedGlosses, true);
      speechDebug('android-context-resolution', {
        selectedByAi,
        matchedOccurrences: newWords.length,
        aiAvailable: status === 'available',
      });
      if (newWords.length === 0) {
        setPlannedLsc('');
        setErrorMessage(text ? '' : 'No entendí la frase. Toca HABLAR para intentarlo nuevamente.');
        return;
      }

      setPlannedLsc(newWords.join(' · '));
      if (pictureInPictureModeRef.current) {
        pictureInPicture?.enqueueSigns(newWords);
        setPlayingSign(true);
      } else {
        signQueue.current.push(...newWords);
        refreshSpeechPlaybackPosition();
        playNextSign();
      }
      setErrorMessage('');
    };

    androidLocalAiQueue.current = androidLocalAiQueue.current
      .then(resolveAndQueue, resolveAndQueue);
  }, [installedSigns, knownWords, playNextSign, refreshSpeechPlaybackPosition, updateLocalContextAiStatus]);

  const onSpeechResults = useCallback((event: SpeechEvent, isFinal = false, contextSettled = false) => {
    const selectedText = selectKnownSpeechAlternative(event.value, knownWords);
    const currentText = Platform.OS === 'android' && androidSpeechContextPrefix.current && !contextSettled
      ? `${androidSpeechContextPrefix.current} ${selectedText}`.trim()
      : selectedText;
    const combinedText = listeningModeRef.current === 'continuous' && deferredSpeechPrefix.current
      ? mergeSpeechSegments(deferredSpeechPrefix.current, currentText)
      : currentText;
    const bestText = selectKnownSpeechAlternative(
      combinedText === currentText ? [currentText] : [combinedText, currentText],
      knownWords,
    );
    const confidence = event.confidence?.[0];
    const hasMeasuredConfidence = typeof confidence === 'number' && Number.isFinite(confidence);
    const lowConfidenceFinal = isFinal && hasMeasuredConfidence && confidence < MIN_FINAL_SPEECH_CONFIDENCE;
    speechDebug('speech-text-selected', {
      final: isFinal,
      alternativeCount: event.value?.length ?? 0,
      hasCandidate: bestText.length > 0,
      hasMeasuredConfidence,
      lowConfidenceFinal,
    });
    if (bestText) setTranscript(bestText);
    let directText = bestText;
    if ((androidAutoSignsAvailable && isFinal) || iosDirectSignsAvailable) {
      if (directSpeechContextTimer.current) clearTimeout(directSpeechContextTimer.current);
      directSpeechContextTimer.current = undefined;
      androidSpeechContextPrefix.current = '';
      if (!contextSettled && !(Platform.OS === 'ios' && isFinal)) {
        const contextual = splitContextualSpeech(bestText, knownWords);
        directText = contextual.ready;
        if (contextual.pending) {
          if (Platform.OS === 'android') androidSpeechContextPrefix.current = contextual.pending;
          const settledEvent = {...event, value: [Platform.OS === 'android' ? contextual.pending : bestText]};
          directSpeechContextTimer.current = setTimeout(() => {
            directSpeechContextTimer.current = undefined;
            androidSpeechContextPrefix.current = '';
            if (listeningRef.current) speechResultsHandler.current(settledEvent, true, true);
          }, Platform.OS === 'android' ? 2600 : 1000);
        }
      }
    }
    if (Platform.OS === 'android') {
      if (!androidAutoSignsAvailable) return;
      if (isFinal && directText) {
        recognizedWords.current = [];
        enqueueAndroidFinalSpeech(directText);
      }
      return;
    }
    if (iosDirectSignsAvailable) {
      const recognizedSigns = directText ? extractKnownSpeechWords(directText, knownWords) : [];
      setPlannedLsc(recognizedSigns.join(' · '));
      // Cache each occurrence as soon as it is displayed. A later revision
      // or native session restart must never erase an unplayed batch.
      queueIosSpeechMatches(
        recognizedSigns, isFinal, Boolean(bestText),
        extractTimedSpeechMatches(event.segments, knownWords),
      );
      return;
    }
    if (listeningModeRef.current === 'phrase' && !isFinal) {
      if (bestText) {
        phrasePartialTextRef.current = bestText;
        setTranscript(bestText);
        const previewResolution = resolveRuntimeLscPlayback(bestText, installedSigns);
        const preview = previewResolution.glosses;
        setPlannedLsc(preview.length > 0 ? preview.join(' · ') : '');
      }
      return;
    }
    const phraseText = listeningModeRef.current === 'phrase'
      ? bestText || phrasePartialTextRef.current
      : bestText;
    if (!phraseText) {
      handleText('', isFinal);
      if (listeningModeRef.current === 'phrase' && isFinal) {
        if (phraseFinalizeTimer.current) clearTimeout(phraseFinalizeTimer.current);
        phraseFinalizeTimer.current = undefined;
        listeningRef.current = false;
        nativePipSpeechActiveRef.current = false;
        recognitionReadyRef.current = false;
        setRecognitionReady(false);
        setListening(false);
        setPhraseFinalizing(false);
        setErrorMessage('No entendí la frase. Toca HABLAR para intentarlo nuevamente.');
        void pictureInPicture?.stopListeningService();
      }
      return;
    }
    if (lowConfidenceFinal) {
      // Never resolve or queue a low-confidence final result. Preserve the
      // draft so the person can correct it, then make confirmation explicit.
      recognizedWords.current = [];
      signQueue.current = [];
      setTranscript(phraseText);
      setTranscriptDraft(phraseText);
      setPlannedLsc('');
      setErrorMessage('El reconocimiento tuvo baja confianza. Revisa o corrige la frase antes de confirmarla.');
      setTranscriptConfirmationVisible(true);
      return;
    }
    if (shouldDeferSpeechMatch(
      phraseText,
      knownWords,
      isFinal,
      listeningModeRef.current === 'continuous',
    )) {
      setTranscript(phraseText);
      if (isFinal && listeningModeRef.current === 'continuous') {
        if (deferredSpeechTimer.current) clearTimeout(deferredSpeechTimer.current);
        deferredSpeechPrefix.current = phraseText;
        deferredSpeechTimer.current = setTimeout(() => {
          const pendingText = deferredSpeechPrefix.current;
          deferredSpeechTimer.current = undefined;
          deferredSpeechPrefix.current = '';
          if (pendingText && listeningRef.current) {
            requestTranscriptConfirmation(pendingText);
          }
        }, CONTINUOUS_PREFIX_WAIT_MS);
      }
      return;
    }
    if (listeningModeRef.current === 'continuous') clearDeferredSpeech();
    if (isFinal) requestTranscriptConfirmation(phraseText);
    if (listeningModeRef.current === 'phrase' && isFinal) {
      if (phraseFinalizeTimer.current) clearTimeout(phraseFinalizeTimer.current);
      phraseFinalizeTimer.current = undefined;
      phrasePartialTextRef.current = '';
      listeningRef.current = false;
      nativePipSpeechActiveRef.current = false;
      recognitionReadyRef.current = false;
      setRecognitionReady(false);
      setListening(false);
      setPhraseFinalizing(false);
      void pictureInPicture?.stopListeningService();
    }
  }, [androidAutoSignsAvailable, clearDeferredSpeech, enqueueAndroidFinalSpeech, handleText, installedSigns, iosDirectSignsAvailable, knownWords, queueIosSpeechMatches, requestTranscriptConfirmation]);
  speechResultsHandler.current = onSpeechResults;

  const markRecognitionUnavailable = useCallback(() => {
    recognitionReadyRef.current = false;
    nativeStartInFlight.current = false;
    setRecognitionReady(false);
  }, []);

  const reportNativeSpeechStartup = useCallback((
    outcome: 'ready' | 'ready_after_retry' | 'failed',
  ) => {
    const startedAt = nativeSpeechStartupStartedAtRef.current;
    if (Platform.OS !== 'android' || startedAt === undefined) return;
    const attemptCount = nativeSpeechStartupAttemptRef.current;
    const durationBucket = speechStartupDurationBucket(
      Math.max(0, (Date.now() - startedAt) / 1000),
    );
    nativeSpeechStartupStartedAtRef.current = undefined;
    logBreadcrumb('speech_service_start_result', {
      outcome,
      attempt_count: attemptCount,
      duration_bucket: durationBucket,
    });
    if (outcome === 'failed') {
      recordNonFatalError(
        'speech_recognition',
        new Error('Speech service did not become ready'),
        {stage: 'service_start', attempt_count: attemptCount, duration_bucket: durationBucket},
      );
    }
  }, []);

  const startActivityRecognition = useCallback(async () => {
    const nativeMode = iosDirectSignsAvailable ? 'continuous' : listeningModeRef.current;
    speechDebug('start-request', {
      platform: Platform.OS,
      mode: nativeMode,
      listening: listeningRef.current,
      ready: recognitionReadyRef.current,
    });
    if (
      !listeningRef.current ||
      nativePipSpeechActiveRef.current ||
      nativeStartInFlight.current ||
      recognitionReadyRef.current
    ) return;
    const generation = recognitionGeneration.current;
    nativeStartInFlight.current = true;
    recognitionReadyRef.current = false;
    setRecognitionReady(false);
    lastRecognitionActivity.current = Date.now();
    if (Platform.OS === 'ios') {
      try {
        if (!iosSpeechRecognizer) {
          throw new Error(OFFLINE_SPEECH_MESSAGE);
        }
        await iosSpeechRecognizer.start(
          'es-CO',
          nativeMode,
          iosDirectSignsAvailable ? iosSpeechContextualStrings : undefined,
        );
        nativeStartInFlight.current = false;
        iosStartRetryCount.current = 0;
        if (
          listeningRef.current &&
          generation === recognitionGeneration.current &&
          !recognitionReadyRef.current
        ) {
          // Native onSpeechStart normally arrives first. This fallback keeps
          // the UI out of an indefinite preparing state if event delivery is
          // delayed even though the audio engine started successfully.
          recognitionReadyRef.current = true;
          setRecognitionReady(true);
        }
      } catch (error) {
        nativeStartInFlight.current = false;
        markRecognitionUnavailable();
        const classified = classifyIosSpeechError(error);
        if (isOfflineSpeechUnavailable(error) || classified.action === 'offline_unavailable') {
          listeningRef.current = false;
          setListening(false);
          setErrorMessage(OFFLINE_SPEECH_MESSAGE);
          return;
        }
        if (classified.action === 'permission') {
          listeningRef.current = false;
          setListening(false);
          setMicrophonePermissionBlocked(true);
          setErrorMessage(classified.message);
          return;
        }
        if (
          listeningRef.current &&
          generation === recognitionGeneration.current &&
          listeningModeRef.current === 'continuous' &&
          iosStartRetryCount.current < 4
        ) {
          iosStartRetryCount.current += 1;
          if (iosRecognitionRestartTimer.current) clearTimeout(iosRecognitionRestartTimer.current);
          iosRecognitionRestartTimer.current = setTimeout(() => {
            iosRecognitionRestartTimer.current = undefined;
            if (listeningRef.current && !recognitionReadyRef.current) {
              void startActivityRecognitionRef.current();
            }
          }, 650);
        } else if (listeningRef.current && generation === recognitionGeneration.current) {
          listeningRef.current = false;
          setListening(false);
          setErrorMessage(classified.message || speechErrorMessage(error) || 'No se pudo iniciar el reconocimiento de voz en este iPhone.');
        }
      }
      return;
    }
    nativeSpeechStartupStartedAtRef.current = Date.now();
    nativeSpeechStartupAttemptRef.current = 1;
    nativePipSpeechActiveRef.current = true;
    if (!pictureInPicture) {
      reportNativeSpeechStartup('failed');
      nativePipSpeechActiveRef.current = false;
      nativeStartInFlight.current = false;
      if (listeningRef.current && generation === recognitionGeneration.current) {
        listeningRef.current = false;
        setListening(false);
        setErrorMessage('El escuchador nativo no está disponible en este dispositivo.');
      }
      return;
    }
    try {
      logCrashlyticsBreadcrumb('speech_service_start_requested');
      await pictureInPicture.startListeningService();
      logCrashlyticsBreadcrumb('speech_service_start_accepted');
      speechDebug('android-service-requested');
      nativeStartInFlight.current = false;

      // Android can keep the foreground recognizer alive while React Native
      // is recreated. In that case the native `ready` event happened before
      // this screen subscribed to it. Confirm the service state explicitly so
      // the UI cannot remain on "preparing microphone" forever.
      const waitForReady = async (attempts: number): Promise<boolean> => {
        for (let attempt = 0; attempt < attempts; attempt += 1) {
          if (
            !listeningRef.current ||
            generation !== recognitionGeneration.current
          ) return false;
          if (recognitionReadyRef.current) return true;
          const nativeReady = pictureInPicture.isListeningServiceReady
            ? await pictureInPicture.isListeningServiceReady().catch(() => false)
            : attempt >= 5;
          if (nativeReady) {
            recognitionReadyRef.current = true;
            setRecognitionReady(true);
            setErrorMessage('');
            logCrashlyticsBreadcrumb('speech_service_ready_confirmed');
            reportNativeSpeechStartup(
              nativeSpeechStartupAttemptRef.current === 2 ? 'ready_after_retry' : 'ready',
            );
            return true;
          }
          await new Promise<void>((resolve) => setTimeout(resolve, 160));
        }
        return false;
      };

      // Older Android devices can take several seconds to load the local ASR
      // model after the foreground service has already been promoted. Keep
      // that service alive long enough for capture to become ready.
      if (await waitForReady(60)) return;
      if (!listeningRef.current || generation !== recognitionGeneration.current) return;

      // A recognizer provider can occasionally accept the service request but
      // never reach onReadyForSpeech. Recreate it once; after that, fail with
      // a recoverable message instead of leaving an endless progress state.
      logCrashlyticsBreadcrumb('speech_service_ready_timeout');
      await pictureInPicture.stopListeningService().catch(() => false);
      await new Promise<void>((resolve) => setTimeout(resolve, 300));
      if (!listeningRef.current || generation !== recognitionGeneration.current) return;
      nativeSpeechStartupAttemptRef.current = 2;
      logCrashlyticsBreadcrumb('speech_service_retry_requested');
      await pictureInPicture.startListeningService();
      if (await waitForReady(60)) return;

      reportNativeSpeechStartup('failed');
      logCrashlyticsBreadcrumb('speech_service_retry_timeout');
      nativePipSpeechActiveRef.current = false;
      listeningRef.current = false;
      recognitionReadyRef.current = false;
      setRecognitionReady(false);
      setListening(false);
      setErrorMessage('El micrófono no logró quedar listo. Toca ACTIVAR MICRÓFONO para intentarlo de nuevo.');
      await pictureInPicture.stopListeningService().catch(() => false);
    } catch (error) {
      logCrashlyticsBreadcrumb('speech_service_start_failed');
      if (listeningRef.current && generation === recognitionGeneration.current) {
        reportNativeSpeechStartup('failed');
      }
      nativePipSpeechActiveRef.current = false;
      nativeStartInFlight.current = false;
      if (listeningRef.current && generation === recognitionGeneration.current) {
        listeningRef.current = false;
        setListening(false);
        setErrorMessage(
          isOfflineSpeechUnavailable(error)
            ? OFFLINE_SPEECH_MESSAGE
            : 'No se pudo iniciar el escuchador nativo. Intenta activarlo nuevamente.',
        );
      }
    }
  }, [iosDirectSignsAvailable, iosSpeechContextualStrings, markRecognitionUnavailable, reportNativeSpeechStartup]);
  startActivityRecognitionRef.current = startActivityRecognition;

  const startListening = useCallback(async () => {
    if (listeningRef.current || listeningStartInFlight.current) return;
    if (requireAccessTestAccount()) return;
    if (quotaBlockedRef.current) {
      setErrorMessage(quotaBlockedMessageRef.current);
      return;
    }
    if (iosDirectSignsAvailable) listeningModeRef.current = 'continuous';
    listeningStartInFlight.current = true;
    nativePipSpeechActiveRef.current = false;
    setStarting(true);
    setSpeechModelDownloadProgress(null);
    if (Platform.OS === 'android') {
      setTranscript('');
      setPlannedLsc('');
    }
    setErrorMessage('');
    setMicrophonePermissionBlocked(false);
    try {
      if (Platform.OS === 'android') {
        prepareAndroidLocalContextAi().then(updateLocalContextAiStatus);
        await ensureAndroidSpeechModel(setSpeechModelDownloadProgress);
        setSpeechModelDownloadProgress(null);
        const permission = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
          {
            title: 'Permiso para usar el micrófono',
            message: 'VOZUAL necesita escuchar el habla para activar las señas del avatar.',
            buttonPositive: 'Permitir',
            buttonNegative: 'No permitir',
          },
        );
        if (permission !== PermissionsAndroid.RESULTS.GRANTED) {
          setMicrophonePermissionBlocked(true);
          setErrorMessage('Debes permitir el micrófono en los ajustes del teléfono.');
          return;
        }
      } else if (Platform.OS === 'ios') {
        setIosPermissionsStatus('checking');
        const currentStatus = await iosSpeechRecognizer?.getPermissionsStatus?.()
          .catch(() => 'denied' as const) ?? 'denied';
        const permission = currentStatus === 'undetermined'
          ? await iosSpeechRecognizer?.requestPermissions?.().catch(() => 'denied' as const) ?? 'denied'
          : currentStatus;
        setIosPermissionsStatus(permission);
        if (permission !== 'granted') {
          setMicrophonePermissionBlocked(true);
          setErrorMessage('Debes permitir el micrófono y el reconocimiento de voz en los ajustes del iPhone.');
          return;
        }
      }
      if (Platform.OS === 'android' && !pictureInPicture) {
        setErrorMessage('El escuchador nativo no está disponible en este dispositivo.');
        return;
      }
      recognitionGeneration.current += 1;
      listeningRef.current = true;
      setListening(true);
      await startActivityRecognition();
    } catch (error) {
      listeningRef.current = false;
      markRecognitionUnavailable();
      setListening(false);
      setErrorMessage(error instanceof Error
        ? `No se pudo preparar la voz sin conexión: ${error.message}. Toca HABLAR para reintentar.`
        : 'No se pudo preparar la voz sin conexión. Toca HABLAR para reintentar.');
    } finally {
      listeningStartInFlight.current = false;
      setStarting(false);
      setSpeechModelDownloadProgress(null);
    }
  }, [
    iosDirectSignsAvailable,
    markRecognitionUnavailable,
    requireAccessTestAccount,
    startActivityRecognition,
    updateLocalContextAiStatus,
  ]);

  const startPhraseListening = useCallback(async () => {
    if (listeningRef.current || playingRef.current) return;
    if (requireAccessTestAccount()) return;
    if (quotaBlockedRef.current) {
      setErrorMessage(quotaBlockedMessageRef.current);
      return;
    }
    resetSpeechPlaybackPosition();
    iosSpeechMatchCache.current.reset();
    iosStartRetryCount.current = 0;
    if (phraseFinalizeTimer.current) clearTimeout(phraseFinalizeTimer.current);
    phraseFinalizeTimer.current = undefined;
    phrasePartialTextRef.current = '';
    recognizedWords.current = [];
    signQueue.current = [];
    setPhraseFinalizing(false);
    setTranscript('');
    setPlannedLsc('');
    setErrorMessage('');
    if (pictureInPictureModeRef.current) pictureInPicture?.resetPlayback();
    await startListening();
  }, [
    requireAccessTestAccount,
    resetSpeechPlaybackPosition,
    startListening,
  ]);

  const finishPhraseListening = useCallback(async () => {
    if (!listeningRef.current || listeningModeRef.current !== 'phrase' || phraseFinalizing) return;
    setPhraseFinalizing(true);
    setRecognitionReady(false);
    const requested = Platform.OS === 'ios'
      ? await iosSpeechRecognizer?.finishPhrase().catch(() => false) ?? false
      : await pictureInPicture?.finishListeningPhrase().catch(() => false);
    if (!requested) {
      setPhraseFinalizing(false);
      setErrorMessage('No se pudo terminar la frase. Intenta nuevamente.');
      return;
    }
    if (phraseFinalizeTimer.current) clearTimeout(phraseFinalizeTimer.current);
    phraseFinalizeTimer.current = setTimeout(() => {
      phraseFinalizeTimer.current = undefined;
      if (!listeningRef.current) return;
      const fallbackText = phrasePartialTextRef.current;
      listeningRef.current = false;
      nativePipSpeechActiveRef.current = false;
      recognitionReadyRef.current = false;
      setRecognitionReady(false);
      setListening(false);
      setPhraseFinalizing(false);
      if (fallbackText) {
        handleText(fallbackText, true);
        phrasePartialTextRef.current = '';
      } else {
        setErrorMessage('No entendí la frase. Toca HABLAR para intentarlo nuevamente.');
      }
      void pictureInPicture?.stopListeningService();
    }, 3000);
  }, [handleText, phraseFinalizing]);

  const finishPictureInPictureSession = useCallback(async (reason: string) => {
    pictureInPicture?.reportPlaybackEvent('speech-fallback', reason);
    await pictureInPicture?.stopListeningService();
    nativePipSpeechActiveRef.current = false;
    recognitionReadyRef.current = false;
    setRecognitionReady(false);
    setPlayingSign(false);
    if (listeningRef.current) {
      await new Promise<void>((resolve) => setTimeout(resolve, 500));
      await startActivityRecognition();
    }
  }, [startActivityRecognition]);

  const scheduleIosRecognitionRestart = useCallback(() => {
    if (Platform.OS !== 'ios' || !listeningRef.current || listeningModeRef.current !== 'continuous') return;
    if (iosRecognitionRestartTimer.current) clearTimeout(iosRecognitionRestartTimer.current);
    iosRecognitionRestartTimer.current = setTimeout(() => {
      iosRecognitionRestartTimer.current = undefined;
      if (
        listeningRef.current &&
        listeningModeRef.current === 'continuous' &&
        !recognitionReadyRef.current &&
        !nativeStartInFlight.current
      ) {
        void startActivityRecognitionRef.current();
      }
    }, 350);
  }, []);

  const finalizeIosSpeechResult = useCallback(() => {
    if (iosFinalResultHandled.current) return;
    iosFinalResultHandled.current = true;
    const finalEvent = iosLastSpeechEvent.current;
    if (finalEvent?.value?.length) {
      onSpeechResults(finalEvent, true);
    }
  }, [onSpeechResults]);

  const ensureIosRecognitionHealth = useCallback(async () => {
    if (
      Platform.OS !== 'ios' ||
      !listeningRef.current ||
      listeningModeRef.current !== 'continuous' ||
      listeningStartInFlight.current ||
      nativeStartInFlight.current ||
      iosRecognitionRestartTimer.current !== undefined
    ) return;
    const isRecognizing = await iosSpeechRecognizer?.isListening().catch(() => false) ?? false;
    if (!listeningRef.current || listeningModeRef.current !== 'continuous') return;
    if (!isRecognizing) {
      markRecognitionUnavailable();
      scheduleIosRecognitionRestart();
    }
  }, [markRecognitionUnavailable, scheduleIosRecognitionRestart]);

  useEffect(() => {
    if (Platform.OS !== 'ios') return undefined;
    const healthTimer = setInterval(() => {
      void ensureIosRecognitionHealth();
    }, 1500);
    return () => clearInterval(healthTimer);
  }, [ensureIosRecognitionHealth]);

  useEffect(() => {
    const subscription = DeviceEventEmitter.addListener(
      'onVozualPictureInPictureChanged',
      (isInPictureInPictureMode: boolean) => {
        if (Platform.OS === 'ios') {
          // The iOS bridge mirrors the live full-size avatar. It does not own
          // speech or playback state and therefore must not restart either.
          return;
        }
        const compact = Boolean(isInPictureInPictureMode);
        const transition = resolvePictureInPictureTransition(
          nativePictureInPictureEventRef.current,
          compact,
        );
        nativePictureInPictureEventRef.current = compact;
        applyPictureInPictureState(compact);
        if (transition === 'entered') {
          nativePipSpeechActiveRef.current = true;
          if (!listeningRef.current) {
            if (listeningModeRef.current === 'phrase') void startPhraseListening();
            else void startListening();
          }
        } else if (transition === 'left') {
          void finishPictureInPictureSession('left-pip');
        }
      },
    );
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      if (Platform.OS === 'ios') void ensureIosRecognitionHealth();
      void syncPictureInPictureState();
      setTimeout(() => void syncPictureInPictureState(), 250);
      setTimeout(() => void syncPictureInPictureState(), 750);
    });
    void syncPictureInPictureState();
    return () => {
      subscription.remove();
      appStateSubscription.remove();
    };
  }, [applyPictureInPictureState, ensureIosRecognitionHealth, finishPictureInPictureSession, startListening, startPhraseListening, syncPictureInPictureState]);

  const stopListening = useCallback(async () => {
    // Disable the session before calling the native module: stop/cancel emit
    // end and error events, and those events must not resurrect recognition.
    listeningRef.current = false;
    iosSpeechMatchCache.current.reset();
    listeningStartInFlight.current = false;
    nativePipSpeechActiveRef.current = false;
    recognitionGeneration.current += 1;
    markRecognitionUnavailable();
    recognizedWords.current = [];
    signQueue.current = [];
    resetSpeechPlaybackPosition();
    phrasePartialTextRef.current = '';
    clearDeferredSpeech();
    if (iosRecognitionRestartTimer.current) clearTimeout(iosRecognitionRestartTimer.current);
    iosRecognitionRestartTimer.current = undefined;
    if (phraseFinalizeTimer.current) clearTimeout(phraseFinalizeTimer.current);
    phraseFinalizeTimer.current = undefined;
    clearPhraseContinuationTimer();
    phraseInProgressRef.current = false;
    playingRef.current = false;
    setContinuePhrase(false);
    setTranscript('');
    setPlannedLsc('');
    setListening(false);
    setPhraseFinalizing(false);
    setMicrophonePermissionBlocked(false);
    const shouldPromptAfterStop =
      pendingReviewAfterListeningRef.current &&
      !errorMessageRef.current.trim() &&
      !quotaBlockedRef.current &&
      !compactModeRef.current &&
      !settingsModalOpenRef.current;
    pendingReviewAfterListeningRef.current = false;
    setErrorMessage('');
    try {
      await pictureInPicture?.stopListeningService();
      pictureInPicture?.resetPlayback();
      await speechAudio?.silenceRecognitionPrompts();
      if (Platform.OS === 'ios') {
        await iosSpeechRecognizer?.stop().catch(() => undefined);
      } else {
        nativeVoice?.cancelSpeech(() => undefined);
        nativeVoice?.stopSpeech(() => undefined);
      }
      speechAudio?.restoreAudioAfter(900);
    } finally {
      // UI and lifecycle state were already cleared synchronously above.
      if (shouldPromptAfterStop) {
        void maybeRequestInAppReview({
          hasError: Boolean(errorMessageRef.current.trim()),
          isTranslating: listeningRef.current || playingRef.current,
        });
      }
    }
  }, [clearDeferredSpeech, clearPhraseContinuationTimer, markRecognitionUnavailable, resetSpeechPlaybackPosition]);

  useEffect(() => {
    if (isActiveTab || pictureInPictureModeRef.current) return;
    if (listeningRef.current) {
      void stopListening();
    } else {
      clearDeferredSpeech();
      clearPhraseContinuationTimer();
    }
    signQueue.current = [];
    playingRef.current = false;
    phraseInProgressRef.current = false;
    setPlayingSign(false);
    setActiveClip('IDLE');
    setAvatarReady(false);
  }, [clearDeferredSpeech, clearPhraseContinuationTimer, isActiveTab, stopListening]);

  useEffect(() => {
    if (!accessPolicy.quotaBlocked) return undefined;
    let active = true;
    const blockExhaustedAccount = async () => {
      await stopListening();
      if (!active) return;
      signQueue.current = [];
      playingRef.current = false;
      phraseInProgressRef.current = false;
      setPlayingSign(false);
      setActiveClip('IDLE');
      setPlaybackId(value => value + 1);
      setErrorMessage(quotaBlockedMessageRef.current);
    };
    void blockExhaustedAccount();
    return () => { active = false; };
  }, [accessPolicy.quotaBlocked, stopListening]);

  useEffect(() => {
    const subscription = DeviceEventEmitter.addListener('onVozualPipPrimaryAction', () => {
      if (!pictureInPictureModeRef.current) return;
      if (directSignListeningAvailable) {
        if (listeningRef.current) stopListening().catch(() => undefined);
        else startPhraseListening().catch(() => undefined);
        return;
      }
      if (listeningModeRef.current === 'phrase') {
        if (listeningRef.current) void finishPhraseListening();
        else void startPhraseListening();
        return;
      }
      if (listeningRef.current) void stopListening();
      else void startListening();
    });
    return () => subscription.remove();
  }, [directSignListeningAvailable, finishPhraseListening, startListening, startPhraseListening, stopListening]);

  useEffect(() => {
    if (Platform.OS === 'ios') {
      if (iosSpeechRecognizer) {
        const emitter = new NativeEventEmitter(iosSpeechRecognizer);
        const startSubscription = emitter.addListener('onVozualIosSpeechStart', () => {
          speechDebug('ios-start');
          // Close a preceding task even if iOS restarted without a final
          // callback. The playback queue survives recognition task changes.
          if (listeningRef.current) finalizeIosSpeechResult();
          iosSpeechMatchCache.current.reset();
          nativeStartInFlight.current = false;
          recognitionReadyRef.current = true;
          iosLastSpeechEvent.current = undefined;
          iosFinalResultHandled.current = false;
          recognizedWords.current = [];
          lastRecognitionActivity.current = Date.now();
          setRecognitionReady(true);
          setErrorMessage('');
        });
        const partialSubscription = emitter.addListener(
          'onVozualIosSpeechPartialResults',
          (event: SpeechEvent) => {
            if (!listeningRef.current || iosFinalResultHandled.current) return;
            lastRecognitionActivity.current = Date.now();
            if (event.value?.length) iosLastSpeechEvent.current = event;
            onSpeechResults(event, false);
          },
        );
        const resultsSubscription = emitter.addListener(
          'onVozualIosSpeechResults',
          (event: SpeechEvent) => {
            if (!listeningRef.current || iosFinalResultHandled.current) return;
            lastRecognitionActivity.current = Date.now();
            if (event.value?.length) iosLastSpeechEvent.current = event;
            iosFinalResultHandled.current = true;
            onSpeechResults(event, true);
          },
        );
        const errorSubscription = emitter.addListener('onVozualIosSpeechError', (event: SpeechEvent) => {
          speechDebug('ios-error', event.error);
          nativeStartInFlight.current = false;
          if (listeningModeRef.current === 'phrase') {
            finalizeIosSpeechResult();
          }
          const classified = classifyIosSpeechError(event.error);
          if (isOfflineSpeechUnavailable(event.error) || classified.action === 'offline_unavailable') {
            listeningRef.current = false;
            markRecognitionUnavailable();
            setListening(false);
            setPhraseFinalizing(false);
            setErrorMessage(OFFLINE_SPEECH_MESSAGE);
            void iosSpeechRecognizer.stop();
            return;
          }
          if (classified.action === 'permission' || classified.action === 'fatal') {
            listeningRef.current = false;
            markRecognitionUnavailable();
            setListening(false);
            setPhraseFinalizing(false);
            if (classified.action === 'permission') setMicrophonePermissionBlocked(true);
            setErrorMessage(classified.message);
            void iosSpeechRecognizer.stop();
            return;
          }
          // Benign single-task errors in continuous mode are restarted natively.
        });
        const endSubscription = emitter.addListener(
          'onVozualIosSpeechEnd',
          (event: IosNativeSpeechEndEvent) => {
            speechDebug('ios-end', event);
            nativeStartInFlight.current = false;
            if (listeningModeRef.current === 'phrase') {
              finalizeIosSpeechResult();
              return;
            }
            if (listeningRef.current) {
              finalizeIosSpeechResult();
            }
            if (!event.willRestart) markRecognitionUnavailable();
          },
        );
        return () => {
          listeningRef.current = false;
          recognitionGeneration.current += 1;
          startSubscription.remove();
          partialSubscription.remove();
          resultsSubscription.remove();
          errorSubscription.remove();
          endSubscription.remove();
          void iosSpeechRecognizer.stop();
          if (phraseFinalizeTimer.current) clearTimeout(phraseFinalizeTimer.current);
          clearDeferredSpeech();
          clearPhraseContinuationTimer();
        };
      }
      setErrorMessage(OFFLINE_SPEECH_MESSAGE);
      return undefined;
    }
    if (!pictureInPicture) {
      setErrorMessage('El escuchador nativo no está disponible en este dispositivo.');
      return undefined;
    }
    const emitter = DeviceEventEmitter;
    const startSubscription = emitter.addListener('onSpeechStart', () => {
      speechDebug('android-start');
      if (nativePipSpeechActiveRef.current) return;
      nativeStartInFlight.current = false;
      recognitionReadyRef.current = true;
      lastRecognitionActivity.current = Date.now();
      setRecognitionReady(true);
      recognizedWords.current = [];
      setErrorMessage('');
    });
    const partialResultsSubscription = emitter.addListener(
      'onSpeechPartialResults',
      (event: SpeechEvent) => {
        if (nativePipSpeechActiveRef.current) return;
        lastRecognitionActivity.current = Date.now();
        onSpeechResults(event, false);
      },
    );
    const finalResultsSubscription = emitter.addListener('onSpeechResults', (event: SpeechEvent) => {
      if (nativePipSpeechActiveRef.current) return;
      lastRecognitionActivity.current = Date.now();
      onSpeechResults(event, true);
      markRecognitionUnavailable();
    });
    const errorSubscription = emitter.addListener('onSpeechError', (event: SpeechEvent) => {
      speechDebug('android-error', event.error);
      if (nativePipSpeechActiveRef.current) return;
      markRecognitionUnavailable();
      if (event.error) setErrorMessage('');
    });
    const endSubscription = emitter.addListener('onSpeechEnd', () => {
      speechDebug('android-end', {listening: listeningRef.current, mode: listeningModeRef.current});
      if (nativePipSpeechActiveRef.current) return;
      // Android recognition is phrase-based: it normally ends after silence
      // even when the user still wants continuous listening.
      markRecognitionUnavailable();
    });
    const volumeSubscription = emitter.addListener('onSpeechVolumeChanged', () => {
      if (nativePipSpeechActiveRef.current) return;
      lastRecognitionActivity.current = Date.now();
    });
    const pipSpeechSubscription = emitter.addListener(
      'onVozualPipSpeechEvent',
      (event: PipSpeechEvent) => {
        speechDebug('android-service-event', {
          type: event.type,
          error: event.error,
          resultCount: event.value?.length ?? 0,
          listening: listeningRef.current,
        });
        if (event.type === 'foregroundPromoted') {
          logCrashlyticsBreadcrumb('speech_service_foreground_promoted');
          return;
        }
        if (!listeningRef.current || !nativePipSpeechActiveRef.current) {
          pictureInPicture?.reportPlaybackEvent('ignored-speech-event', event.type ?? '');
          return;
        }
        lastRecognitionActivity.current = Date.now();
        if (event.type === 'start') {
          logCrashlyticsBreadcrumb('speech_service_ready_event');
          reportNativeSpeechStartup(
            nativeSpeechStartupAttemptRef.current === 2 ? 'ready_after_retry' : 'ready',
          );
          recognitionReadyRef.current = true;
          setRecognitionReady(true);
          recognizedWords.current = [];
          setMicrophonePermissionBlocked(false);
          setErrorMessage('');
          return;
        }
        if (event.type === 'error') reportNativeSpeechStartup('failed');
        if (event.type === 'partialResults' || event.type === 'results') {
          pictureInPicture?.reportPlaybackEvent(
            event.type === 'results' ? 'js-final-results' : 'js-partial-results',
            '',
          );
          onSpeechResults(event, event.type === 'results');
          return;
        }
        if (
          event.type === 'error'
          && typeof event.error === 'string'
          && (OFFLINE_SPEECH_ERRORS.has(event.error) || event.error === 'local_capture_failed')
        ) {
          logCrashlyticsBreadcrumb(
            event.error === 'local_capture_failed'
              ? 'speech_service_error_capture'
              : 'speech_service_error_offline_model',
          );
          if (phraseFinalizeTimer.current) clearTimeout(phraseFinalizeTimer.current);
          phraseFinalizeTimer.current = undefined;
          listeningRef.current = false;
          nativePipSpeechActiveRef.current = false;
          recognitionReadyRef.current = false;
          setRecognitionReady(false);
          setListening(false);
          setPhraseFinalizing(false);
          setErrorMessage(event.error === 'local_capture_failed'
            ? 'Se interrumpió la escucha. Toca HABLAR para volver a activarla.'
            : OFFLINE_SPEECH_MESSAGE);
          pictureInPicture?.stopListeningService().catch(() => false);
          return;
        }
        if (event.type === 'stopped') {
          if (phraseFinalizeTimer.current) clearTimeout(phraseFinalizeTimer.current);
          phraseFinalizeTimer.current = undefined;
          listeningRef.current = false;
          nativePipSpeechActiveRef.current = false;
          recognitionReadyRef.current = false;
          setRecognitionReady(false);
          setListening(false);
          setPhraseFinalizing(false);
          setErrorMessage('La escucha se detuvo desde el control de Android.');
          return;
        }
        if (
          event.type === 'error'
          && event.error === MICROPHONE_PERMISSION_ERROR
        ) {
          if (phraseFinalizeTimer.current) clearTimeout(phraseFinalizeTimer.current);
          phraseFinalizeTimer.current = undefined;
          listeningRef.current = false;
          nativePipSpeechActiveRef.current = false;
          recognitionReadyRef.current = false;
          setRecognitionReady(false);
          setListening(false);
          setPhraseFinalizing(false);
          setMicrophonePermissionBlocked(true);
          setErrorMessage('Android retiró el permiso del micrófono. Permítelo nuevamente en los ajustes.');
          pictureInPicture?.stopListeningService().catch(() => false);
          return;
        }
        if (
          event.type === 'error'
          && listeningModeRef.current === 'phrase'
          && !(Platform.OS === 'android' && androidAutoSignsAvailable)
        ) {
          if (phraseFinalizeTimer.current) clearTimeout(phraseFinalizeTimer.current);
          phraseFinalizeTimer.current = undefined;
          listeningRef.current = false;
          nativePipSpeechActiveRef.current = false;
          recognitionReadyRef.current = false;
          setRecognitionReady(false);
          setListening(false);
          setPhraseFinalizing(false);
          setErrorMessage('No entendí la frase. Toca HABLAR para intentarlo nuevamente.');
          void pictureInPicture?.stopListeningService();
          return;
        }
        if (event.type === 'end' || event.type === 'error') {
          // Android SpeechRecognizer is phrase-based: a normal pause closes
          // one request and the foreground service immediately starts the
          // next. Keep the listening UI stable during that tiny handoff so it
          // never looks as if VOZUAL stopped listening between phrases.
          return;
        }
      },
    );

    return () => {
      startSubscription.remove();
      partialResultsSubscription.remove();
      finalResultsSubscription.remove();
      errorSubscription.remove();
      endSubscription.remove();
      volumeSubscription.remove();
      pipSpeechSubscription.remove();
    };
  }, [androidAutoSignsAvailable, clearDeferredSpeech, clearPhraseContinuationTimer, finalizeIosSpeechResult, markRecognitionUnavailable, onSpeechResults, reportNativeSpeechStartup, scheduleIosRecognitionRestart]);

  useEffect(() => () => {
    if (Platform.OS !== 'android') return;
    listeningRef.current = false;
    recognitionGeneration.current += 1;
    nativeVoice?.destroySpeech(() => undefined);
    void pictureInPicture?.stopListeningService();
    speechAudio?.restoreAudioAfter(900);
    if (phraseFinalizeTimer.current) clearTimeout(phraseFinalizeTimer.current);
    clearDeferredSpeech();
    clearPhraseContinuationTimer();
  }, [clearDeferredSpeech, clearPhraseContinuationTimer]);

  const onSignEnd = useCallback(() => {
    if (quotaBlockedRef.current) {
      signQueue.current = [];
      finishPhrase(false);
      return;
    }
    const nextWord = signQueue.current.shift();
    if (nextWord) {
      const continuation = normalizeSpeech(nextWord)
        !== normalizeSpeech(lastStartedSignRef.current ?? '');
      startSign(nextWord, continuation);
      return;
    }
    playingRef.current = false;
    if (!listeningRef.current) {
      finishPhrase();
      return;
    }
    refreshSpeechPlaybackPosition();

    // SpeechRecognizer can deliver one fast sentence in several partial
    // results. Keep the hands coasting through a partial return while waiting
    // so a newly recognized word joins the phrase without a frozen pose or a
    // complete trip through IDLE.
    setContinuePhrase(true);
    setActiveClip('PHRASE_WAIT');
    setPlaybackId((value) => value + 1);
    pictureInPicture?.reportPlaybackEvent('play-sign', 'PHRASE_WAIT');
    clearPhraseContinuationTimer();
    phraseContinuationTimer.current = setTimeout(() => {
      phraseContinuationTimer.current = undefined;
      const queuedWord = signQueue.current.shift();
      if (queuedWord) {
        startSign(queuedWord, true);
        return;
      }
      finishPhrase();
    }, PHRASE_CONTINUATION_GRACE_MS);
  }, [clearPhraseContinuationTimer, finishPhrase, refreshSpeechPlaybackPosition, startSign]);

  const showListenerUi = !shellHeaderManaged || isActiveTab || compactMode;

  return (
    <View
      pointerEvents={showListenerUi ? 'auto' : 'box-none'}
      style={showListenerUi ? styles.safeArea : styles.hiddenOverlayHost}>
      {!shellHeaderManaged && (
        <>
      {!compactMode && <View style={styles.header}>
        <View style={styles.headerRow}>
          <Text style={styles.logo}>VOZUAL</Text>
          <View style={styles.headerActions}>
            <Pressable
              testID="listener-speed-button"
              accessibilityRole="button"
              accessibilityLabel={t('listener.speedLabel', {speed: playbackSpeed})}
              accessibilityHint={t('listener.changeSpeed')}
              accessibilityState={{expanded: speedMenuVisible}}
              onPress={() => setSpeedMenuVisible(true)}
              style={styles.speedSelectorButton}
            >
              <Text style={styles.speedSelectorText}>{playbackSpeed}×</Text>
              <Text accessible={false} style={styles.speedSelectorChevron}>⌄</Text>
            </Pressable>
            {NOTIFICATIONS_ENABLED && <Pressable
              testID="listener-notification-inbox-button"
              accessibilityRole="button"
              accessibilityLabel={t('listener.openNotifications', {count: notificationUnreadCount})}
              accessibilityState={{disabled: !onOpenNotificationInbox}}
              disabled={!onOpenNotificationInbox}
              onPress={onOpenNotificationInbox}
              style={styles.notificationInboxButton}
            >
              <Text accessible={false} style={styles.notificationBell}>🔔</Text>
              {notificationUnreadCount > 0 && (
                <View style={styles.notificationUnreadBadge}>
                  <Text style={styles.notificationUnreadCount}>
                    {notificationUnreadCount > 99 ? '99+' : notificationUnreadCount}
                  </Text>
                </View>
              )}
            </Pressable>}
          </View>
        </View>
        <Text style={styles.subtitle}>{t('listener.subtitle')}</Text>
      </View>}
        </>
      )}

      {showListenerUi && <>
      <View style={[styles.avatarCard, compactMode && styles.avatarCardCompact]}>
        {!compactMode && <View pointerEvents="box-none" style={styles.avatarToolbar}>
          {!shellHeaderManaged && <Pressable
            testID="listener-settings-button"
            accessibilityRole="button"
            accessibilityLabel={appUpdateStatus.available
              ? t('listener.openSettingsUpdate')
              : t('listener.openSettings')}
            onPress={openSettings}
            style={styles.avatarSettingsButton}
          >
            <Text style={styles.avatarSettingsIcon}>⚙</Text>
            <Text style={styles.avatarSettingsText}>{t('listener.settings')}</Text>
            {appUpdateStatus.available && <View testID="app-update-dot" style={styles.appUpdateDot} />}
          </Pressable>}
          <Pressable
            testID="listener-access-time-button"
            accessibilityRole="button"
            accessibilityLabel={canPreviewPlus && !accessPolicyTestMode
              ? t('listener.accessTime.label', {time: remainingDailyTime})
              : t('listener.accessTime.detailsLabel', {time: accessTimeValue})}
            onPress={() => canPreviewPlus ? openBillingSandbox() : openSettings()}
            hitSlop={6}
            style={styles.avatarTimeButton}
          >
            <Text testID="listener-access-time" numberOfLines={1} style={styles.avatarTimeText}>
              {compactAccessTime} ›
            </Text>
          </Pressable>
        </View>}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('listener.downloadedSigns', {count: installedSignCount})}
          onPress={() => {
            logBreadcrumb('library_opened', {source: 'header_badge'});
            onManageSignLanguages?.();
          }}
          style={styles.avatarSignCountBadge}
        >
          <Text style={styles.signCountText}>{installedSignCount}</Text>
        </Pressable>
        {compactMode ? (
          <PipSkeletalAvatar
            clip={activeClip}
            playbackId={playbackId}
            playbackSpeed={playbackSpeed}
            continuePhrase={continuePhrase}
            renderMode={avatarRenderMode}
            onClipEnd={onSignEnd}
          />
        ) : (isActiveTab || !shellHeaderManaged) ? (
          <SkeletalAvatar
            key={`full-avatar-${avatarLayoutEpoch}`}
            clip={activeClip}
            playbackId={playbackId}
            playbackSpeed={playbackSpeed}
            paused={playbackPaused}
            continuePhrase={continuePhrase}
            preloadClips={preloadClips}
            installedSignsSignature={installedSignsSignature}
            avatarZoom={avatarZoom}
            renderMode={avatarRenderMode}
            onClipEnd={onSignEnd}
            onReady={() => setAvatarReady(true)}
            onUnavailable={() => setAvatarReady(false)}
            onPlaybackDiagnostic={reportPlaybackDiagnostic}
          />
        ) : null}
      </View>

      {!compactMode && <View style={styles.panel}>
        {availableListeningModes.length > 1 && (
          <Text style={styles.modeHeading}>{t('listener.translationMode')}</Text>
        )}
        {availableSignChangeCount > 0 && <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('listener.newSignsLabel', {count: availableSignChangeCount})}
          onPress={() => {
            logBreadcrumb('library_opened', {source: 'update_banner'});
            onManageSignLanguages?.();
          }}
          style={styles.signUpdateCard}
        >
          <View style={styles.signUpdateCopy}>
            <Text style={styles.signUpdateTitle}>
              {t('listener.newSignsTitle', {count: availableSignChangeCount})}
            </Text>
            <Text style={styles.signUpdateDetail}>{t('listener.newSignsDetail')}</Text>
          </View>
          <Text style={styles.signUpdateAction}>{t('listener.download')}</Text>
        </Pressable>}
        {availableListeningModes.length > 1 && <View style={styles.listeningModeControl}>
          {availableListeningModes.map(mode => {
            const selected = listeningMode === mode;
            const disabled = listening || playingSign || phraseFinalizing;
            const label = t(`listener.mode.${mode}.label`);
            const detail = t(`listener.mode.${mode}.detail`);
            return (
              <Pressable
                key={mode}
                accessibilityRole="button"
                accessibilityState={{selected, disabled}}
                accessibilityLabel={`${label}. ${detail}`}
                disabled={disabled}
                onPress={() => chooseListeningMode(mode)}
                style={[
                  styles.listeningModeOption,
                  selected && styles.listeningModeOptionActive,
                  disabled && styles.listeningModeOptionDisabled,
                ]}
              >
                <Text style={[styles.listeningModeLabel, selected && styles.listeningModeLabelActive]}>
                  {label}
                </Text>
                <Text style={[styles.listeningModeDetail, selected && styles.listeningModeDetailActive]}>
                  {detail}
                </Text>
              </Pressable>
            );
          })}
        </View>}
        {tutorialVisible && (
          <View style={styles.tutorialCard} accessibilityLabel={t('listener.tutorial.label')}>
            <View style={styles.tutorialHeader}>
              <Text style={styles.tutorialTitle}>{t('listener.tutorial.title')}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('listener.tutorial.close')}
                onPress={() => setTutorialVisible(false)}
                style={styles.tutorialDismissButton}
              >
                <Text style={styles.tutorialDismissText}>×</Text>
              </Pressable>
            </View>
            <Text style={styles.tutorialText}>{t('listener.tutorial.instructions')}</Text>
          </View>
        )}
        {(Platform.OS !== 'android' || androidAutoSignsAvailable) && <Pressable
          testID="listener-speech-button"
          accessibilityRole="button"
          style={[styles.button, listening && styles.buttonActive, speechButtonDisabled && styles.buttonDisabled]}
          accessibilityHint={accessPolicy.quotaBlocked ? t('listener.quotaBlocked.hint') : undefined}
          onPress={() => {
            if (accessPolicy.quotaBlocked) {
              showQuotaBlockedModal();
              return;
            }
            if (directSignListeningAvailable) {
              if (listening) void stopListening();
              else void startPhraseListening();
              return;
            }
            if (listeningMode === 'phrase') {
              if (listening) void finishPhraseListening();
              else void startPhraseListening();
              return;
            }
            if (listening) void stopListening();
            else void startListening();
          }}
          disabled={speechButtonDisabled}
        >
          {speechActionBusy
            ? <ActivityIndicator color="#07111F" />
            : <Text style={styles.buttonText}>
              {listening ? t('listener.stopListening') : t('listener.speak')}
            </Text>}
        </Pressable>}
        {Platform.OS === 'android' && speechModelDownloadProgress !== null && (
          <Text style={styles.status}>Descargando voz sin conexión: {speechModelDownloadProgress}%</Text>
        )}
        {Platform.OS === 'ios' && iosPermissionsStatus === 'checking' ? (
          <View style={styles.microphoneProgress} accessibilityLabel="Autorizando micrófono y voz">
            <ActivityIndicator size="small" color="#16D9D1" />
            <Text style={styles.microphoneProgressText}>Autorizando micrófono y reconocimiento de voz…</Text>
          </View>
        ) : phraseFinalizing ? (
          <View style={styles.microphoneProgress} accessibilityLabel={t('listener.preparingTranslation')}>
            <ActivityIndicator size="small" color="#16D9D1" />
            <Text style={styles.microphoneProgressText}>{t('listener.preparingSign')}</Text>
          </View>
        ) : starting || microphonePreparing ? (
          <View style={styles.microphoneProgress} accessibilityLabel={t('listener.preparingMicrophone')}>
            <ActivityIndicator size="small" color="#16D9D1" />
            <Text style={styles.microphoneProgressText}>{t('listener.preparingMicrophoneDetail')}</Text>
          </View>
        ) : (
          <View
            style={styles.liveListeningStatus}
            accessibilityLabel={listening
              ? t('listener.liveListening')
              : installedSignCount > 0 ? t('listener.liveIdle') : t('listener.liveRequiresDownload')}
            accessibilityLiveRegion="polite"
          >
            <View
              style={[
                styles.liveListeningIndicator,
                listening && styles.liveListeningIndicatorActive,
                !listening && styles.liveListeningIndicatorIdle,
              ]}
            />
            <Text style={styles.liveListeningText}>
              {listening
                ? t('listener.liveListening')
                : installedSignCount > 0 ? t('listener.liveIdle') : t('listener.liveRequiresDownload')}
            </Text>
          </View>
        )}
        {directSignListeningAvailable && (
          <View style={styles.detectedWordsCard}>
            <Text
              accessibilityLiveRegion="polite"
              numberOfLines={3}
              ellipsizeMode="tail"
              style={styles.detectedWordsText}
            >
              {t('listener.detectedWords', {words: transcript || '—'})}
            </Text>
            <SpeechPlaybackProgress {...speechPlaybackPosition} />
          </View>
        )}
        {directSignListeningAvailable && !compactMode && (
          <Text style={styles.localAiMode} accessibilityLiveRegion="polite">
            {localContextAiStatus === 'available'
              ? t('listener.localAi.status.available')
              : localContextAiStatus === 'downloadable' || localContextAiStatus === 'downloading'
                ? t('listener.localAi.status.pending')
                : t('listener.localAi.status.basic')}
          </Text>
        )}
        {!!errorMessage && (
          <Text style={styles.error}>
            {errorMessage}
          </Text>
        )}
        {Platform.OS === 'android' && isOfflineSpeechUnavailable(errorMessage) && (
          <View style={styles.permissionGuidance}>
            <Text style={styles.permissionGuidanceText}>
              La conexión se usa para descargar el idioma; después VOZUAL reconoce la voz sin enviar audio.
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Abrir ajustes de reconocimiento de voz sin conexión"
              style={styles.permissionSettingsButton}
              onPress={() => {
                pictureInPicture?.openSpeechSettings?.().catch(() => {
                  setErrorMessage('No fue posible abrir los ajustes de voz. Búscalos en la configuración de Android.');
                });
              }}
            >
              <Text style={styles.permissionSettingsButtonText}>CONFIGURAR VOZ SIN CONEXIÓN</Text>
            </Pressable>
          </View>
        )}
        {microphonePermissionBlocked && (
          <View style={styles.permissionGuidance}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Abrir los ajustes de permisos de VOZUAL"
              style={styles.permissionSettingsButton}
              onPress={() => {
                Linking.openSettings().catch(() => {
                  setErrorMessage(Platform.OS === 'ios'
                    ? 'No fue posible abrir los ajustes. Ábrelos desde Configuración del iPhone.'
                    : 'No fue posible abrir los ajustes. Ábrelos desde la configuración de Android.');
                });
              }}
            >
              <Text style={styles.permissionSettingsButtonText}>ABRIR AJUSTES</Text>
            </Pressable>
          </View>
        )}
        {Platform.OS !== 'android' && !iosDirectSignsAvailable && transcript ? (
          <View
            testID={`listener-flow-${listenerFlowState}`}
            style={styles.recognizedCard}
          >
            <Text accessibilityLiveRegion="polite" style={styles.flowStatus}>
              {listenerFlowAccessibilityLabel(listenerFlowState)}
            </Text>
            {transcriptConfirmationVisible ? <>
              <Text style={styles.confirmationTitle}>{t('listener.confirmation.title')}</Text>
              <TextInput
                accessibilityLabel={t('listener.confirmation.inputLabel')}
                value={transcriptDraft}
                onChangeText={setTranscriptDraft}
                style={styles.transcriptInput}
                autoCapitalize="sentences"
                autoCorrect
              />
              <View style={styles.confirmationActions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('listener.confirmation.cancelLabel')}
                  onPress={cancelTranscriptConfirmation}
                  style={styles.confirmationSecondary}
                >
                  <Text style={styles.confirmationSecondaryText}>{t('listener.confirmation.cancel')}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('listener.confirmation.confirmLabel')}
                  onPress={confirmTranscript}
                  style={styles.confirmationPrimary}
                >
                  <Text style={styles.confirmationPrimaryText}>{t('listener.confirmation.confirm')}</Text>
                </Pressable>
              </View>
            </> : <>
              <Text style={styles.transcript} numberOfLines={1} ellipsizeMode="tail">
                {transcript}
              </Text>
              <Text style={styles.lscPlan} numberOfLines={1} ellipsizeMode="tail">
                {plannedLsc ? `LSC: ${plannedLsc}` : t('listener.lscEmpty')}
              </Text>
            </>}
          </View>
        ) : null}
        {ambiguousCandidates.length > 0 && (
          <View style={styles.ambiguityCard}>
            <Text style={styles.ambiguityTitle}>{t('listener.ambiguity.title')}</Text>
            <Text style={styles.ambiguityDetail}>{t('listener.ambiguity.detail')}</Text>
            {ambiguousCandidates.map(candidate => (
              <Pressable
                key={candidate.id}
                accessibilityRole="button"
                accessibilityLabel={t('listener.ambiguity.choiceLabel', {meaning: candidate.intendedMeaning})}
                onPress={() => handleText(ambiguousTranscript, true, candidate.id)}
                style={styles.ambiguityChoice}
              >
                <Text style={styles.ambiguityChoiceText}>{candidate.intendedMeaning}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>}
      </>}

      <Modal
        animationType="fade"
        transparent
        visible={quotaBlockedModalVisible}
        onRequestClose={() => setQuotaBlockedModalVisible(false)}
      >
        <View style={styles.quotaModalOverlay}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('listener.quotaBlocked.dismiss')}
            onPress={() => setQuotaBlockedModalVisible(false)}
            style={StyleSheet.absoluteFill}
          />
          <View testID="quota-blocked-modal" accessibilityRole="alert" style={styles.quotaModalCard}>
            <ScrollView style={styles.settingsScroll} showsVerticalScrollIndicator alwaysBounceVertical={false}>
              <View style={styles.quotaModalAccent} />
              <Text style={styles.quotaModalTitle}>{t('listener.quotaBlocked.title')}</Text>
              <Text style={styles.quotaModalMessage}>{quotaBlockedMessageRef.current}</Text>
              <View style={styles.quotaModalPlusCard}>
                <Text style={styles.quotaModalPlusTitle}>VOZUAL PLUS</Text>
                <Text style={styles.quotaModalPlusMessage}>{t('listener.quotaBlocked.plus')}</Text>
              </View>
              <Pressable
                testID="quota-blocked-plus"
                accessibilityRole="button"
                onPress={() => {
                  setQuotaBlockedModalVisible(false);
                  // Android native Modals need one frame to finish dismissing
                  // before another Modal can be presented over the same screen.
                  setTimeout(() => {
                    if (isBillingSupported) openPlayBilling('quota_modal');
                    else openSettings();
                  }, Platform.OS === 'android' ? 300 : 0);
                }}
                style={styles.quotaModalPrimaryButton}
              >
                <Text style={styles.quotaModalPrimaryText}>{t('listener.quotaBlocked.openPlus')}</Text>
              </Pressable>
              <Pressable
                testID="quota-blocked-close"
                accessibilityRole="button"
                onPress={() => setQuotaBlockedModalVisible(false)}
                style={styles.quotaModalSecondaryButton}
              >
                <Text style={styles.quotaModalSecondaryText}>{t('listener.quotaBlocked.dismiss')}</Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>
      {!compactMode && <Modal
        animationType="fade"
        transparent
        visible={speedMenuVisible}
        onRequestClose={() => setSpeedMenuVisible(false)}
      >
        <View style={styles.speedPickerOverlay}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('listener.closeSpeedMenu')}
            onPress={() => setSpeedMenuVisible(false)}
            style={StyleSheet.absoluteFill}
          />
          <View testID="listener-speed-picker" style={styles.speedPickerCard}>
            <View style={styles.speedPickerHeader}>
              <Text style={styles.speedPickerTitle}>{t('listener.speed')}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('listener.closeSpeedMenu')}
                onPress={() => setSpeedMenuVisible(false)}
                style={styles.speedPickerCloseButton}
              >
                <Text accessible={false} style={styles.speedPickerCloseText}>×</Text>
              </Pressable>
            </View>
            <ScrollView
              style={styles.speedPickerScroll}
              contentContainerStyle={styles.speedPickerOptions}
              showsVerticalScrollIndicator
              alwaysBounceVertical={false}
            >
              {PLAYBACK_SPEEDS.map((speed) => (
                <Pressable
                  key={speed}
                  testID={`listener-speed-option-${speed}`}
                  accessibilityRole="button"
                  accessibilityLabel={t('listener.speedLabel', {speed})}
                  accessibilityState={{selected: playbackSpeed === speed}}
                  onPress={() => {
                    choosePlaybackSpeed(speed);
                    setSpeedMenuVisible(false);
                  }}
                  style={[styles.speedPickerOption, playbackSpeed === speed && styles.speedPickerOptionActive]}
                >
                  <Text style={[styles.speedPickerOptionText, playbackSpeed === speed && styles.speedPickerOptionTextActive]}>{speed}×</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>}
      {!compactMode && <Modal
        animationType="fade"
        transparent
        visible={settingsVisible}
        onRequestClose={() => setSettingsVisible(false)}
      >
        <View style={styles.settingsOverlay}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('settings.close')}
            onPress={() => setSettingsVisible(false)}
            style={StyleSheet.absoluteFill}
          />
          <View testID="settings-sheet" style={styles.settingsSheet}>
            <View style={styles.settingsHeader}>
              <View style={styles.settingsHeaderCopy}>
                <Text style={styles.settingsTitle}>
                  {settingsAccountPage ? t('settings.accountPrivacy') : t('settings.title')}
                </Text>
                <Text style={styles.settingsSubtitle}>
                  {settingsAccountPage ? t('settings.accountPrivacySubtitle') : t('settings.subtitle')}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('settings.close')}
                onPress={() => setSettingsVisible(false)}
                style={styles.settingsCloseButton}
              >
                <Text style={styles.settingsCloseText}>×</Text>
              </Pressable>
            </View>

            <View accessibilityRole="tablist" style={styles.settingsTabs}>
              {([
                ['plus', 'settings.tabPlus'],
                ['preferences', 'settings.preferences'],
              ] as const).map(([tab, label]) => (
                <Pressable
                  key={tab}
                  testID={`settings-tab-${tab}`}
                  accessibilityRole="tab"
                  accessibilityState={{selected: settingsActiveTab === tab}}
                  onPress={() => {
                    setSettingsAccountPage(false);
                    setSettingsAccessGuide(false);
                    setSettingsActiveTab(tab);
                  }}
                  style={[styles.settingsTab, settingsActiveTab === tab && styles.settingsTabActive]}
                >
                  <Text style={[styles.settingsTabText, settingsActiveTab === tab && styles.settingsTabTextActive]}>
                    {t(label)}
                  </Text>
                </Pressable>
              ))}
            </View>
            {appUpdateStatus.available && !settingsAccountPage && !settingsAccessGuide && (
              <AppUpdateCard
                title={appUpdateStatus.downloaded
                  ? t('settings.update.downloadedTitle')
                  : appUpdateStatus.downloading
                    ? t('settings.update.downloadingTitle')
                    : t('settings.update.availableTitle')}
                detail={appUpdateActionError
                  ? t('settings.update.error')
                  : appUpdateStatus.downloaded
                    ? t('settings.update.downloadedDetail')
                    : appUpdateStatus.downloading
                      ? t('settings.update.downloadingDetail')
                    : appUpdateStatus.versionName
                      ? t('settings.update.availableVersion', {version: appUpdateStatus.versionName})
                      : t('settings.update.availableDetail')}
                actionLabel={appUpdateActionPending
                  ? t('settings.update.opening')
                  : appUpdateStatus.downloaded
                    ? t('settings.update.install')
                    : appUpdateStatus.downloading
                      ? t('settings.update.downloadingAction')
                    : t('settings.update.action')}
                disabled={appUpdateActionPending || appUpdateStatus.downloading}
                onPress={() => { handleAppUpdatePress().catch(() => undefined); }}
              />
            )}
            <View style={styles.settingsTabContent}>
              {settingsActiveTab === 'plus' && settingsAccessGuide && (
                <View style={styles.settingsGuidePanel}>
                  <Pressable accessibilityRole="button" testID="settings-access-guide-back"
                    onPress={() => setSettingsAccessGuide(false)} style={styles.settingsGuideButton}>
                    <Text style={styles.settingsGuideButtonText}>{t('accessGuide.back')}</Text>
                  </Pressable>
                  <ScrollView
                    style={styles.settingsScroll}
                    contentContainerStyle={styles.settingsGuideContent}
                    showsVerticalScrollIndicator
                    nestedScrollEnabled
                  >
                    <AccessPolicyGuide
                      config={effectiveAccessConfig}
                      currentStage={signPreviewAccessStage}
                    />
                  </ScrollView>
                </View>
              )}
              {settingsActiveTab === 'plus' && !settingsAccessGuide && (
                <ScrollView
                  testID="settings-plus-scroll"
                  style={styles.settingsScroll}
                  contentContainerStyle={styles.settingsScrollContent}
                  showsVerticalScrollIndicator
                  keyboardShouldPersistTaps="handled"
                  nestedScrollEnabled
                >
                  <View style={styles.settingsPanel}>
              <View testID="settings-plus-card" style={styles.settingsPlusCard}>
                <View style={styles.settingsPlusIdentity}>
                  <Image
                    accessibilityElementsHidden
                    importantForAccessibility="no"
                    source={require('../../assets/images/vozual/plus/vozual-plus-branding-v1-512.png')}
                    style={styles.settingsPlusIcon}
                    resizeMode="cover"
                  />
                  <View style={styles.settingsPlusIdentityCopy}>
                    <Text style={styles.settingsPlusName}>VOZUAL Plus</Text>
                    <Text style={styles.settingsPlusBenefit}>{t('plus.unlimitedBenefit')}</Text>
                  </View>
                </View>
                <View style={styles.settingsPlusStatusCard}>
                  <Text accessibilityLiveRegion="polite" style={styles.settingsPlusStatus}>
                    {hasActivePlus ? t('playBilling.active') : accessTitle}
                  </Text>
                  <Text style={styles.settingsPlusStatusDetail}>
                    {hasActivePlus
                      ? t('settings.unlimitedMinutes')
                      : accessPolicyTestMode
                        ? !account
                          ? t('settings.accessTestSignIn', {
                            trialMinutes: accessConfig.freeTrialMinutes,
                            dailyTime: dailyAllowanceTime,
                            trialSignPreviewLimit: accessConfig.trialDailySignPreviewLimit,
                          })
                          : activeTestTrial
                            ? t('settings.accessTestTrial', {
                              remaining: formatAccessDuration(accessTestTrialRemainingSeconds, t),
                              dailyTime: dailyAllowanceTime,
                              trialSignPreviewLimit: accessConfig.trialDailySignPreviewLimit,
                            })
                            : t('settings.accessTestDailyTime', {
                              remaining: remainingDailyTime,
                              dailyTime: dailyAllowanceTime,
                            })
                      : activeAccountTrial
                        ? t('settings.accountTrial', {
                          remaining: formatAccessDuration(accountTrialRemainingSeconds, t),
                          dailyTime: dailyAllowanceTime,
                          trialSignPreviewLimit: accessConfig.trialDailySignPreviewLimit,
                          signPreviewLimit: accessConfig.freeDailySignPreviewLimit,
                        })
                      : hasDailyUsageLimit
                        ? t('settings.remainingTime', {
                          remaining: remainingDailyTime,
                          dailyTime: formatAccessDuration(accessConfig.freeDailyMinutes * 60, t),
                        })
                        : t('accessGuide.unlimitedDetail')}
                  </Text>
                  {!hasActivePlus && hasDailyUsageLimit && (
                    <Text style={styles.settingsPlusUsage}>
                      {usagePeriod.consumedSeconds === 0
                        ? t('settings.noConsumedMinutes')
                        : t(accessPolicyTestMode ? 'settings.accessTestConsumedTime' : 'settings.consumedTime', {
                          time: consumedListeningTime,
                        })}
                    </Text>
                  )}
                  {!hasActivePlus && hasDailyUsageLimit && (
                    <Text testID="settings-minute-explanation" style={styles.settingsPlusUsage}>
                      {t('settings.minuteExplanation')}
                    </Text>
                  )}
                  <Pressable accessibilityRole="button" testID="settings-access-guide"
                    accessibilityLabel={currentAccessGuideStage
                      ? `${t('accessGuide.open')}. ${t('accessGuide.currentStage')}: ${accessGuideStageLabels[currentAccessGuideStage]}`
                      : t('accessGuide.open')}
                    onPress={() => setSettingsAccessGuide(true)} style={styles.settingsRouteCard}>
                    <View style={styles.settingsRouteHeader}>
                      <View style={styles.settingsRouteHeading}>
                        <Text style={styles.settingsRouteEyebrow}>{t('accessGuide.routeLabel')}</Text>
                        <Text style={styles.settingsRouteTitle}>{t('accessGuide.open')}</Text>
                      </View>
                      <View style={styles.settingsRouteArrowCircle}>
                        <Text style={styles.settingsRouteArrow}>↗</Text>
                      </View>
                    </View>
                    <Text style={styles.settingsRouteDetail}>{t('accessGuide.openDetail')}</Text>
                    <View style={styles.settingsRoutePreview}>
                      <View pointerEvents="none" style={styles.settingsRouteTrack} />
                      {accessGuideStages.map(stage => {
                        const isCurrent = stage === currentAccessGuideStage;
                        return (
                          <View key={stage} style={styles.settingsRouteStep}>
                            <View style={[styles.settingsRouteNode, isCurrent && styles.settingsRouteNodeCurrent]}>
                              {isCurrent && <View style={styles.settingsRouteNodeCore} />}
                            </View>
                            <Text numberOfLines={1} style={[
                              styles.settingsRouteLabel,
                              isCurrent && styles.settingsRouteLabelCurrent,
                            ]}>
                              {accessGuideStageLabels[stage]}
                            </Text>
                          </View>
                        );
                      })}
                    </View>
                  </Pressable>
                </View>
                {accessPolicyTestMode && (
                  <View testID="settings-access-test-card" style={styles.settingsPlusAccountNotice}>
                    <Text style={styles.settingsPlusAccountNoticeText}>{t('settings.accessTestBadge')}</Text>
                    {!account ? (
                      <Pressable
                        accessibilityRole="button"
                        testID="settings-access-test-sign-in"
                        onPress={() => onManageAccount?.()}
                      >
                        <Text style={styles.settingsPolicyLink}>{t('settings.accessTestSignInAction')}</Text>
                      </Pressable>
                    ) : (
                      <Pressable
                        accessibilityRole="button"
                        testID="settings-access-test-reset"
                        onPress={() => { void resetAccessPolicyTest(); }}
                      >
                        <Text style={styles.settingsPolicyLink}>{t('settings.accessTestReset', {
                          trialMinutes: accessConfig.freeTrialMinutes,
                          dailyTime: dailyAllowanceTime,
                        })}</Text>
                      </Pressable>
                    )}
                  </View>
                )}
                {isBillingSupported && !accessPolicyTestMode && (
                  <View style={styles.settingsPlusAccountNotice}>
                    <Text style={styles.settingsPlusAccountNoticeText}>
                      {t(account
                        ? 'settings.plus.accountLinked'
                        : accessPolicyTestMode
                          ? 'settings.accessTestAccountRequired'
                          : hasDailyUsageLimit
                            ? 'settings.plus.accountRequiredWithLimit'
                            : 'settings.plus.accountRequired', {
                          dailyTime: dailyAllowanceTime,
                          trialDays: accessConfig.freeTrialDays,
                          trialSignPreviewLimit: accessConfig.trialDailySignPreviewLimit,
                          signPreviewLimit: accessConfig.freeDailySignPreviewLimit,
                        })}
                    </Text>
                  </View>
                )}
                {isBillingSupported && !(accessPolicyTestMode && !account) ? (
                  <Pressable
                    testID="settings-plus-action"
                    accessibilityRole="button"
                    onPress={() => {
                      if (account) {
                        openPlayBilling('settings');
                      } else {
                        setSettingsVisible(false);
                        onManageAccount?.(true);
                      }
                    }}
                    style={styles.settingsPlusPrimaryButton}
                  >
                    <Text style={styles.settingsPlusPrimaryButtonText}>
                      {hasPlusEntitlement
                        ? t('playBilling.manage')
                        : account
                          ? t('playBilling.viewPlans')
                          : t(accessPolicyTestMode
                            ? 'settings.accessTestSignInAction'
                            : 'settings.plus.continueWithAccount')}
                    </Text>
                  </Pressable>
                ) : !billingSandboxEnabled && !accessPolicyTestMode ? (
                  <Text style={styles.settingsPlusUnavailable}>
                    {hasPlusEntitlement
                      ? t('settings.plus.manageOnAndroid')
                      : t('settings.plus.storeUnavailable')}
                  </Text>
                ) : null}
                {billingSandboxEnabled && (
                  <View style={styles.settingsSandboxArea}>
                    <Text style={styles.settingsSandboxLabel}>{t('settings.sandbox')}</Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('settings.sandboxOpen')}
                      onPress={() => openBillingSandbox()}
                      style={styles.settingsPlusSecondaryButton}
                    >
                      <Text style={styles.settingsPlusSecondaryButtonText}>
                        {billingSandboxEntitlement.active ? t('settings.sandboxManage') : t('settings.sandboxTry')}
                      </Text>
                    </Pressable>
                  </View>
                )}
              </View>
                  </View>
                </ScrollView>
              )}

              {settingsActiveTab === 'preferences' && !settingsAccountPage && (
                <ScrollView
                  testID="settings-preferences-scroll"
                  style={styles.settingsScroll}
                  contentContainerStyle={styles.settingsScrollContent}
                  showsVerticalScrollIndicator
                  keyboardShouldPersistTaps="handled"
                  nestedScrollEnabled
                >
                  <View testID="settings-preferences-content" style={styles.settingsPreferencesPanel}>
                  <Text style={styles.settingsLabel}>{t('settings.interfaceLanguage')}</Text>
                  <View style={styles.settingsRenderModes}>
                    {SUPPORTED_APP_LOCALES.map(candidate => (
                      <Pressable
                        key={candidate}
                        accessibilityRole="button"
                        accessibilityState={{selected: locale === candidate}}
                        onPress={() => { setLocale(candidate).catch(() => undefined); }}
                        style={[styles.settingsRenderMode, locale === candidate && styles.settingsRenderModeActive]}
                      >
                        <Text style={[styles.settingsRenderModeText, locale === candidate && styles.settingsRenderModeTextActive]}>
                          {t(`language.name.${candidate}`)}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <Text style={styles.settingsLanguageDetail}>{t('language.interface.detail')}</Text>

                  <View style={styles.settingsZoomControl}>
                    <Text style={styles.settingsZoomLabel}>{t('settings.avatarSize')}</Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('settings.zoomOut')}
                      onPress={() => chooseAvatarZoom(-1)}
                      disabled={avatarZoom <= AVATAR_ZOOM_MIN}
                      style={[styles.settingsZoomButton, avatarZoom <= AVATAR_ZOOM_MIN && styles.avatarZoomButtonDisabled]}
                    >
                      <Text style={styles.settingsZoomButtonText}>−</Text>
                    </Pressable>
                    <Text style={styles.settingsZoomValue}>{Math.round(avatarZoom * 100)}%</Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('settings.zoomIn')}
                      onPress={() => chooseAvatarZoom(1)}
                      disabled={avatarZoom >= AVATAR_ZOOM_MAX}
                      style={[styles.settingsZoomButton, avatarZoom >= AVATAR_ZOOM_MAX && styles.avatarZoomButtonDisabled]}
                    >
                      <Text style={styles.settingsZoomButtonText}>+</Text>
                    </Pressable>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('settings.signLanguagesLabel')}
                    onPress={() => {
                      setSettingsVisible(false);
                      logBreadcrumb('library_opened', {source: 'app'});
                      onManageSignLanguages?.();
                    }}
                    style={styles.settingsLibraryRow}
                  >
                    <View style={styles.settingsLibraryCopy}>
                      <Text style={styles.settingsLibraryCount}>
                        {t('settings.signLanguages', {count: installedSignCount})}
                      </Text>
                      <Text style={styles.settingsLibraryAction}>{t('settings.manageLanguages')}</Text>
                    </View>
                    <Text style={styles.settingsActionChevron}>›</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('settings.userGuideLabel')}
                    onPress={() => {
                      setSettingsVisible(false);
                      setTutorialVisible(true);
                      onNavigateToListenTab?.();
                    }}
                    style={styles.settingsTutorialRow}
                  >
                    <Text style={styles.settingsTutorialButtonText}>{t('settings.userGuide')}</Text>
                    <Text style={styles.settingsActionChevron}>›</Text>
                  </Pressable>
                  <Pressable
                    testID="settings-rate-app-button"
                    accessibilityRole="button"
                    accessibilityLabel={t('settings.rateAppLabel')}
                    onPress={() => {
                      openStoreReviewPage().catch(() => undefined);
                    }}
                    style={styles.settingsTutorialRow}
                  >
                    <Text style={styles.settingsTutorialButtonText}>{t('settings.rateApp')}</Text>
                    <Text style={styles.settingsActionChevron}>›</Text>
                  </Pressable>

                  <View style={styles.settingsLocalAiCard}>
                    <Text style={styles.settingsLocalAiTitle}>{t('settings.localAi.title')}</Text>
                    <Text style={styles.settingsLocalAiDetail}>
                      {t(`settings.localAi.${localContextAiStatus === 'available'
                        ? 'available'
                        : localContextAiStatus === 'downloadable'
                          ? 'downloadable'
                          : localContextAiStatus === 'downloading'
                            ? 'downloading'
                            : localContextAiStatus === 'checking'
                              ? 'checking'
                              : 'basic'}`)}
                    </Text>
                    {localContextAiStatus !== 'available' && (
                      <Pressable
                        accessibilityRole="link"
                        accessibilityLabel={t('settings.localAi.models')}
                        onPress={() => Linking.openURL('https://developers.google.com/ml-kit/genai').catch(() => undefined)}
                        style={styles.settingsLocalAiLinkButton}
                      >
                        <Text style={styles.settingsLocalAiLink}>{t('settings.localAi.models')}</Text>
                      </Pressable>
                    )}
                  </View>
                  <Pressable
                    testID="settings-account-entry"
                    accessibilityRole="button"
                    accessibilityLabel={t('settings.accountPrivacy')}
                    onPress={() => setSettingsAccountPage(true)}
                    style={styles.settingsAccountEntry}
                  >
                    <View style={styles.settingsAccountEntryCopy}>
                      <Text style={styles.settingsAccountEntryTitle}>{t('settings.accountPrivacy')}</Text>
                      <Text style={styles.settingsAccountEntryDetail} numberOfLines={2}>
                        {account ? visibleAccountName : t('settings.accountPrompt', {
                          trialDays: accessConfig.freeTrialDays,
                          dailyTime: dailyAllowanceTime,
                          trialSignPreviewLimit: accessConfig.trialDailySignPreviewLimit,
                          signPreviewLimit: accessConfig.freeDailySignPreviewLimit,
                        })}
                      </Text>
                    </View>
                    <Text style={styles.settingsActionChevron}>›</Text>
                  </Pressable>
                  </View>
                </ScrollView>
              )}

              {settingsActiveTab === 'preferences' && settingsAccountPage && (
                <ScrollView
                  testID="settings-account-scroll"
                  style={styles.settingsScroll}
                  contentContainerStyle={styles.settingsScrollContent}
                  showsVerticalScrollIndicator
                  keyboardShouldPersistTaps="handled"
                  nestedScrollEnabled
                >
                  <View testID="settings-account-content" style={styles.settingsAccountPanel}>
                  <Pressable
                    testID="settings-account-back"
                    accessibilityRole="button"
                    accessibilityLabel={t('settings.backToSettings')}
                    onPress={() => setSettingsAccountPage(false)}
                    style={styles.settingsAccountBack}
                  >
                    <Text style={styles.settingsActionChevron}>‹</Text>
                    <Text style={styles.settingsAccountBackText}>{t('settings.preferences')}</Text>
                  </Pressable>
                  <View style={styles.settingsAccountRow}>
                    <View style={styles.settingsAccountCopy}>
                      <Text style={styles.settingsAccountTitle} numberOfLines={1}>
                        {visibleAccountName}
                      </Text>
                      <Text style={styles.settingsAccountDetail} numberOfLines={1}>
                        {account ? visibleAccountDetail : t('settings.accountPrompt', {
                          trialDays: accessConfig.freeTrialDays,
                          dailyTime: dailyAllowanceTime,
                          trialSignPreviewLimit: accessConfig.trialDailySignPreviewLimit,
                          signPreviewLimit: accessConfig.freeDailySignPreviewLimit,
                        })}
                      </Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={account ? t('settings.signOut') : t('settings.activateAccount')}
                      disabled={accountActionPending}
                      onPress={() => {
                        if (account) {
                          onSignOut?.().catch(() => undefined);
                        } else {
                          setSettingsVisible(false);
                          onManageAccount?.(false);
                        }
                      }}
                      style={styles.settingsAccountButton}
                    >
                      <Text style={styles.settingsAccountButtonText}>
                        {account ? t('settings.signOutAction') : t('settings.activateAction')}
                      </Text>
                    </Pressable>
                  </View>
                  {account && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('settings.deleteAccount')}
                      disabled={accountActionPending}
                      onPress={confirmAccountDeletion}
                      style={styles.settingsDeleteAccountButton}
                    >
                      {accountActionPending
                        ? <ActivityIndicator color="#F06275" />
                        : <Text style={styles.settingsDeleteAccountText}>{t('settings.deleteAccountAction')}</Text>}
                    </Pressable>
                  )}
                  {!!accountActionError && (
                    <Text style={styles.settingsAccountError}>{accountActionError}</Text>
                  )}
                  {!!accountActionError && account && (
                    <Pressable
                      accessibilityRole="link"
                      accessibilityLabel={t('settings.webDeletion')}
                      onPress={() => openAccountResource(VOZUAL_ACCOUNT_DELETION_URL)}
                      style={styles.settingsAccountLinkButton}
                    >
                      <Text style={styles.settingsAccountLink}>{t('settings.webDeletionAction')}</Text>
                    </Pressable>
                  )}
                  <View style={styles.settingsPolicyLinks}>
                    <Pressable
                      accessibilityRole="link"
                      accessibilityLabel={t('activation.openPrivacyLabel')}
                      onPress={() => openAccountResource(VOZUAL_PRIVACY_POLICY_URL)}
                      style={styles.settingsPolicyLinkButton}
                    >
                      <Text style={styles.settingsPolicyLink}>{t('settings.privacy')}</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="link"
                      accessibilityLabel={t('settings.webDeletion')}
                      onPress={() => openAccountResource(VOZUAL_ACCOUNT_DELETION_URL)}
                      style={styles.settingsPolicyLinkButton}
                    >
                      <Text style={styles.settingsPolicyLink}>{t('settings.deleteData')}</Text>
                    </Pressable>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('settings.openSourceLicenses')}
                    onPress={() => setLicensesVisible(true)}
                    style={styles.settingsLicensesButton}
                  >
                    <Text style={styles.settingsPolicyLink}>{t('settings.openSourceLicenses')}</Text>
                  </Pressable>
                  </View>
                </ScrollView>
              )}
            </View>
          </View>
        </View>
      </Modal>}
      <Modal
        animationType="slide"
        transparent
        visible={licensesVisible}
        onRequestClose={() => setLicensesVisible(false)}
      >
        <View style={styles.settingsOverlay}>
          <View style={styles.licensesSheet}>
            <View style={styles.settingsHeader}>
              <View style={styles.settingsHeaderCopy}>
                <Text style={styles.settingsTitle}>{t('settings.openSourceLicenses')}</Text>
                <Text style={styles.settingsSubtitle}>{t('settings.openSourceLicensesSubtitle')}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('settings.closeLicenses')}
                onPress={() => setLicensesVisible(false)}
                style={styles.settingsCloseButton}
              >
                <Text style={styles.settingsCloseText}>×</Text>
              </Pressable>
            </View>
            <ScrollView style={styles.settingsScroll} contentContainerStyle={styles.licensesContent} showsVerticalScrollIndicator nestedScrollEnabled>
              <Text style={styles.licenseName}>NVIDIA FastConformer Spanish ASR model</Text>
              <Text style={styles.licenseDetail}>{t('settings.licenseNvidia')}</Text>
              <Pressable accessibilityRole="link" onPress={() => Linking.openURL('https://huggingface.co/nvidia/stt_es_fastconformer_hybrid_large_pc').catch(() => undefined)}>
                <Text style={styles.licenseLink}>{t('settings.licenseModelSource')}</Text>
              </Pressable>
              <Pressable accessibilityRole="link" onPress={() => Linking.openURL('https://creativecommons.org/licenses/by/4.0/').catch(() => undefined)}>
                <Text style={styles.licenseLink}>Creative Commons Attribution 4.0 (CC BY 4.0)</Text>
              </Pressable>

              <View style={styles.settingsDivider} />
              <Text style={styles.licenseName}>Sherpa‑ONNX</Text>
              <Text style={styles.licenseDetail}>{t('settings.licenseSherpa')}</Text>
              <Pressable accessibilityRole="link" onPress={() => Linking.openURL('https://github.com/k2-fsa/sherpa-onnx/blob/master/LICENSE').catch(() => undefined)}>
                <Text style={styles.licenseLink}>Apache License 2.0</Text>
              </Pressable>

              <View style={styles.settingsDivider} />
              <Text style={styles.licenseName}>Silero VAD</Text>
              <Text style={styles.licenseDetail}>{t('settings.licenseSilero')}</Text>
              <Pressable accessibilityRole="link" onPress={() => Linking.openURL('https://github.com/snakers4/silero-vad/blob/master/LICENSE').catch(() => undefined)}>
                <Text style={styles.licenseLink}>MIT License</Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>
      {isBillingSupported && (
        <PlayBillingSheet
          visible={playBillingVisible}
          uid={account?.uid}
          active={hasPlusEntitlement}
          freeTrialMinutes={accessConfig.freeTrialMinutes}
          freeTrialDays={accessConfig.freeTrialDays}
          freeDailyMinutes={accessConfig.freeDailyMinutes}
          freeDailySignPreviewLimit={accessConfig.freeDailySignPreviewLimit}
          trialDailySignPreviewLimit={accessConfig.trialDailySignPreviewLimit}
          accessPolicyTestMode={accessPolicyTestMode}
          quotaEnabled={effectiveAccessConfig.monetizationEnabled && effectiveAccessConfig.quotaEnforcementEnabled}
          onClose={() => setPlayBillingVisible(false)}
          onSignIn={() => onManageAccount?.(true)}
        />
      )}
      {billingSandboxEnabled && (
        <BillingSandboxSheet
          visible={billingSandboxVisible}
          entitlement={billingSandboxEntitlement}
          feedback={billingSandboxFeedback}
          onClose={() => setBillingSandboxVisible(false)}
          onPurchase={simulateBillingPurchase}
          onRestore={restoreBillingSandbox}
          onReset={resetBillingSandbox}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, alignSelf: 'center', width: '100%', maxWidth: 1024, backgroundColor: '#07111F' },
  hiddenOverlayHost: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'transparent' },
  // App.tsx owns the system inset. Keeping a second SafeAreaView and adding
  // StatusBar.currentHeight here stacked the top inset on Android phones.
  header: { paddingHorizontal: 24, paddingTop: 14, paddingBottom: 8 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 },
  logo: { color: '#F7F9FC', fontSize: 26, fontWeight: '800', letterSpacing: 1, flexShrink: 1 },
  headerActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 8, marginLeft: 'auto', flexShrink: 1 },
  subtitle: { color: '#16D9D1', fontSize: 10, fontWeight: '700', letterSpacing: 1, marginTop: 5 },
  avatarCard: { flex: 1, margin: 16, borderRadius: 24, overflow: 'hidden', backgroundColor: '#202A38', alignItems: 'center', justifyContent: 'center', position: 'relative' },
  avatarCardCompact: { margin: 0, borderRadius: 0 },
  avatarToolbar: { position: 'absolute', left: 13, top: 13, right: 58, zIndex: 3, flexDirection: 'row', alignItems: 'center', gap: 8 },
  avatarSettingsButton: { minHeight: 44, paddingHorizontal: 12, borderRadius: 22, flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: '#102337D9', borderWidth: 1, borderColor: '#31506A', flexShrink: 1, position: 'relative' },
  appUpdateDot: {position: 'absolute', width: 9, height: 9, top: 2, right: 2, borderRadius: 5, backgroundColor: '#FFCE4A', borderWidth: 1, borderColor: '#07111F'},
  avatarTimeButton: { minHeight: 44, paddingHorizontal: 8, justifyContent: 'center', flexShrink: 1 },
  avatarTimeText: { color: '#69DDD9', fontSize: 12, fontWeight: '800' },
  avatarSettingsIcon: { color: '#D8E1EC', fontSize: 17, lineHeight: 21 },
  avatarSettingsText: { color: '#D8E1EC', fontSize: 11, fontWeight: '900', letterSpacing: 0.35 },
  avatarAccountButton: {borderColor: '#69DDD9', backgroundColor: '#15394BEF'},
  avatarAccountButtonText: {color: '#69DDD9'},
  avatarZoomButtonDisabled: { opacity: 0.38 },
  panel: { paddingHorizontal: 24, paddingTop: 6, paddingBottom: 12 },
  notificationInboxButton: {width: 44, height: 44, position: 'relative', borderRadius: 22, borderWidth: 1, borderColor: '#31506A', backgroundColor: '#102337', alignItems: 'center', justifyContent: 'center'},
  notificationBell: {fontSize: 16},
  notificationUnreadBadge: {position: 'absolute', top: -3, right: -4, minWidth: 19, minHeight: 19, paddingHorizontal: 4, borderWidth: 2, borderColor: '#07111F', borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: '#16D9D1'},
  notificationUnreadCount: {color: '#07111F', fontSize: 11, fontWeight: '900'},
  modeHeading: { color: '#7F91A6', fontSize: 10, fontWeight: '800', letterSpacing: 0.7, marginBottom: 7 },
  listeningModeControl: { flexDirection: 'row', gap: 8, marginBottom: 2 },
  listeningModeOption: { flex: 1, minHeight: 48, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: '#31506A', backgroundColor: '#102337', alignItems: 'center', justifyContent: 'center' },
  listeningModeOptionActive: { borderColor: '#16D9D1', backgroundColor: '#15394B' },
  listeningModeOptionDisabled: { opacity: 0.62 },
  listeningModeLabel: { color: '#A9B8C9', fontSize: 12, fontWeight: '900', letterSpacing: 0.3 },
  listeningModeLabelActive: { color: '#69DDD9' },
  listeningModeDetail: { color: '#7F91A6', fontSize: 10, fontWeight: '700', marginTop: 3, textAlign: 'center' },
  listeningModeDetailActive: { color: '#D8E1EC' },
  speedSelectorButton: {minHeight: 44, minWidth: 60, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: 22, borderWidth: 1, borderColor: '#31506A', backgroundColor: '#102337'},
  speedSelectorText: {color: '#D8E1EC', fontSize: 12, fontWeight: '900'},
  speedSelectorChevron: {color: '#69DDD9', fontSize: 14, fontWeight: '900'},
  avatarSignCountBadge: { position: 'absolute', top: 14, right: 14, zIndex: 3, minWidth: 44, minHeight: 44, paddingHorizontal: 10, borderRadius: 22, backgroundColor: '#16D9D1', alignItems: 'center', justifyContent: 'center' },
  signCountText: { color: '#07111F', fontSize: 14, fontWeight: '900' },
  avatarSignCountHint: { position: 'absolute', right: 14, top: 52, borderRadius: 8, backgroundColor: '#102337', borderWidth: 1, borderColor: '#1A4960', paddingVertical: 7, paddingHorizontal: 10, zIndex: 3 },
  signCountHintText: { color: '#D8E1EC', fontSize: 11, fontWeight: '700' },
  tutorialCard: { marginTop: 8, marginBottom: 2, padding: 12, borderRadius: 12, backgroundColor: '#15394B', borderWidth: 1, borderColor: '#16D9D1' },
  tutorialHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  tutorialTitle: { flex: 1, color: '#69DDD9', fontSize: 11, fontWeight: '900', letterSpacing: 0.35 },
  tutorialDismissButton: { minWidth: 44, minHeight: 44, borderRadius: 22, backgroundColor: '#20344B', alignItems: 'center', justifyContent: 'center' },
  tutorialDismissText: { color: '#F7F9FC', fontSize: 19, lineHeight: 22 },
  tutorialText: { color: '#D8E1EC', fontSize: 12, fontWeight: '700', lineHeight: 18, marginTop: 6 },
  button: { marginTop: 10, borderRadius: 14, backgroundColor: '#16D9D1', paddingVertical: 14, alignItems: 'center' },
  buttonActive: { backgroundColor: '#FF5470' },
  buttonDisabled: { opacity: 0.62 },
  buttonText: { color: '#07111F', fontWeight: '800', letterSpacing: 0.4 },
  status: { color: '#16D9D1', textAlign: 'center', fontSize: 11, fontWeight: '700', marginTop: 12 },
  liveListeningStatus: { minHeight: 24, marginTop: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  liveListeningIndicator: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#E4A83A' },
  liveListeningIndicatorActive: { backgroundColor: '#16D9D1', shadowColor: '#16D9D1', shadowOpacity: 0.8, shadowRadius: 6, elevation: 3 },
  liveListeningIndicatorIdle: { backgroundColor: '#7F91A6' },
  liveListeningText: { color: '#D8E1EC', textAlign: 'center', fontSize: 12, fontWeight: '800' },
  detectedWordsCard: { minHeight: 56, marginTop: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: '#102337', justifyContent: 'center', flexShrink: 0 },
  detectedWordsText: { color: '#D8E1EC', fontSize: 12, lineHeight: 16, textAlign: 'center' },
  localAiMode: { color: '#7F91A6', textAlign: 'center', fontSize: 8, fontWeight: '800', letterSpacing: 0.4, marginTop: 4 },
  microphoneProgress: { height: 32, marginTop: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  microphoneProgressText: { color: '#16D9D1', fontSize: 11, fontWeight: '800', letterSpacing: 0.25 },
  recognizedCard: { minHeight: 58, marginTop: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: '#102337', justifyContent: 'center' },
  flowStatus: { color: '#86A6BF', textAlign: 'center', fontSize: 11, lineHeight: 15, marginBottom: 3 },
  transcript: { color: '#D8E1EC', textAlign: 'center', fontSize: 14, lineHeight: 18 },
  lscPlan: { color: '#69DDD9', textAlign: 'center', marginTop: 3, fontSize: 12, fontWeight: '700', lineHeight: 16 },
  confirmationTitle: { color: '#69DDD9', textAlign: 'center', fontSize: 10, fontWeight: '900', letterSpacing: 0.25, lineHeight: 14 },
  transcriptInput: { color: '#F7F9FC', minHeight: 44, marginTop: 8, paddingHorizontal: 10, borderWidth: 1, borderColor: '#31506A', borderRadius: 8, backgroundColor: '#07111F', fontSize: 15 },
  confirmationActions: { flexDirection: 'row', gap: 8, marginTop: 8 },
  confirmationPrimary: { flex: 1, minHeight: 48, paddingHorizontal: 10, borderRadius: 8, backgroundColor: '#16D9D1', alignItems: 'center', justifyContent: 'center' },
  confirmationPrimaryText: { color: '#07111F', fontSize: 12, fontWeight: '900', letterSpacing: 0.25 },
  confirmationSecondary: { flex: 1, minHeight: 48, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: '#31506A', alignItems: 'center', justifyContent: 'center' },
  confirmationSecondaryText: { color: '#D8E1EC', fontSize: 12, fontWeight: '900', letterSpacing: 0.25 },
  ambiguityCard: { marginTop: 8, padding: 12, borderRadius: 10, backgroundColor: '#15394B', borderWidth: 1, borderColor: '#16D9D1' },
  ambiguityTitle: { color: '#69DDD9', textAlign: 'center', fontSize: 10, fontWeight: '900', letterSpacing: 0.3 },
  ambiguityDetail: { color: '#D8E1EC', marginTop: 5, textAlign: 'center', fontSize: 12, lineHeight: 16 },
  ambiguityChoice: { minHeight: 44, marginTop: 8, paddingHorizontal: 12, borderRadius: 8, backgroundColor: '#16D9D1', alignItems: 'center', justifyContent: 'center' },
  ambiguityChoiceText: { color: '#07111F', fontSize: 12, fontWeight: '900', textAlign: 'center' },
  signUpdateCard: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8, padding: 12, borderRadius: 12, backgroundColor: '#15394B', borderWidth: 1, borderColor: '#16D9D1' },
  signUpdateCopy: { flex: 1 },
  signUpdateTitle: { color: '#69DDD9', fontSize: 10, fontWeight: '900', letterSpacing: 0.4 },
  signUpdateDetail: { color: '#D8E1EC', marginTop: 3, fontSize: 11, fontWeight: '700', lineHeight: 15 },
  signUpdateAction: { minHeight: 44, color: '#07111F', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 8, backgroundColor: '#16D9D1', fontSize: 12, fontWeight: '900', letterSpacing: 0.25, overflow: 'hidden', textAlignVertical: 'center' },
  error: { color: '#A9B8C9', textAlign: 'center', marginTop: 8, fontSize: 12 },
  permissionGuidance: { alignItems: 'center', marginTop: 8, gap: 7 },
  permissionGuidanceText: { color: '#A9B8C9', textAlign: 'center', fontSize: 11, lineHeight: 15 },
  permissionSettingsButton: { minHeight: 44, paddingHorizontal: 16, borderRadius: 10, borderWidth: 1, borderColor: '#69DDD9', alignItems: 'center', justifyContent: 'center' },
  permissionSettingsButtonText: { color: '#69DDD9', fontSize: 12, fontWeight: '900', letterSpacing: 0.35 },
  draftWarning: { color: '#FBBF24', textAlign: 'center', marginTop: 8, fontSize: 12, fontWeight: '700' },
  settingsOverlay: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', paddingHorizontal: 12, backgroundColor: '#020812B8' },
  quotaModalOverlay: {flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, backgroundColor: '#020812CC'},
  quotaModalCard: {width: '100%', maxWidth: 420, maxHeight: '90%', flexShrink: 1, padding: 22, borderRadius: 24, backgroundColor: '#102337', borderWidth: 1, borderColor: '#31506A', shadowColor: '#000000', shadowOpacity: 0.3, shadowRadius: 24, shadowOffset: {width: 0, height: 12}, elevation: 18},
  quotaModalAccent: {width: 42, height: 4, alignSelf: 'center', marginBottom: 18, borderRadius: 2, backgroundColor: '#16D9D1'},
  quotaModalTitle: {color: '#F7F9FC', fontSize: 21, lineHeight: 27, fontWeight: '900', textAlign: 'center'},
  quotaModalMessage: {color: '#C4D1DE', fontSize: 14, lineHeight: 21, marginTop: 12, textAlign: 'center'},
  quotaModalPlusCard: {marginTop: 18, padding: 14, borderRadius: 14, backgroundColor: '#0B1B2B', borderWidth: 1, borderColor: '#31506A'},
  quotaModalPlusTitle: {color: '#69DDD9', fontSize: 11, fontWeight: '900', letterSpacing: 1, textAlign: 'center'},
  quotaModalPlusMessage: {color: '#E2EAF2', fontSize: 13, lineHeight: 19, marginTop: 6, textAlign: 'center'},
  quotaModalPrimaryButton: {minHeight: 50, marginTop: 18, paddingHorizontal: 16, borderRadius: 13, backgroundColor: '#16D9D1', alignItems: 'center', justifyContent: 'center'},
  quotaModalPrimaryText: {color: '#07111F', fontSize: 13, fontWeight: '900', letterSpacing: 0.3, textAlign: 'center'},
  quotaModalSecondaryButton: {minHeight: 44, marginTop: 5, alignItems: 'center', justifyContent: 'center'},
  quotaModalSecondaryText: {color: '#A9B8C9', fontSize: 12, fontWeight: '800', letterSpacing: 0.2},
  speedPickerOverlay: {flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, backgroundColor: '#020812CC'},
  speedPickerCard: {width: '100%', maxWidth: 400, maxHeight: '85%', padding: 20, borderRadius: 22, backgroundColor: '#102337', borderWidth: 1, borderColor: '#31506A', shadowColor: '#000000', shadowOpacity: 0.3, shadowRadius: 24, shadowOffset: {width: 0, height: 12}, elevation: 18},
  speedPickerHeader: {minHeight: 48, marginBottom: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10},
  speedPickerTitle: {flex: 1, color: '#F7F9FC', fontSize: 18, fontWeight: '900'},
  speedPickerCloseButton: {minWidth: 44, minHeight: 44, borderRadius: 22, backgroundColor: '#20344B', alignItems: 'center', justifyContent: 'center'},
  speedPickerCloseText: {color: '#D8E1EC', fontSize: 24, lineHeight: 28},
  speedPickerScroll: {flexShrink: 1, maxHeight: 330},
  speedPickerOptions: {flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10},
  speedPickerOption: {flexGrow: 1, flexBasis: '28%', minWidth: 84, maxWidth: 120, minHeight: 58, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: '#31506A', backgroundColor: '#20344B', alignItems: 'center', justifyContent: 'center'},
  speedPickerOptionActive: {borderColor: '#16D9D1', backgroundColor: '#16D9D1'},
  speedPickerOptionText: {color: '#D8E1EC', fontSize: 16, fontWeight: '900'},
  speedPickerOptionTextActive: {color: '#07111F'},
  settingsSheet: { width: '100%', maxWidth: 720, maxHeight: '92%', flexShrink: 1, margin: 8, paddingTop: 18, paddingHorizontal: 18, paddingBottom: 12, borderRadius: 24, backgroundColor: '#102337', borderWidth: 1, borderColor: '#31506A' },
  settingsHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, minHeight: 48 },
  settingsHeaderCopy: { flex: 1, flexShrink: 1, paddingRight: 12 },
  settingsTabs: {flexDirection: 'row', gap: 6, padding: 5, borderRadius: 15, backgroundColor: '#081929'},
  settingsTab: {flex: 1, minHeight: 46, paddingHorizontal: 6, paddingVertical: 8, borderRadius: 11, alignItems: 'center', justifyContent: 'center'},
  settingsTabActive: {backgroundColor: '#16D9D1'},
  settingsTabText: {color: '#B8C9D9', fontSize: 12, fontWeight: '800', textAlign: 'center'},
  settingsTabTextActive: {color: '#07111F'},
  settingsTabContent: {marginTop: 14, flexShrink: 1, minHeight: 0},
  settingsScroll: {flexGrow: 0, flexShrink: 1},
  settingsScrollContent: {paddingBottom: 12},
  settingsGuidePanel: {flexShrink: 1, minHeight: 0},
  settingsGuideContent: {paddingBottom: 12},
  settingsGuideButton: {minHeight: 44, justifyContent: 'center'},
  settingsGuideButtonText: {color: '#8DE8DE', fontSize: 13, fontWeight: '800', textDecorationLine: 'underline'},
  settingsRouteCard: {marginTop: 12, paddingHorizontal: 14, paddingVertical: 13, borderRadius: 17, backgroundColor: '#0A1B2C', borderWidth: 1, borderColor: '#31506A'},
  settingsRouteHeader: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10},
  settingsRouteHeading: {flex: 1},
  settingsRouteEyebrow: {color: '#8DE8DE', fontSize: 9, lineHeight: 12, fontWeight: '900', letterSpacing: 1.2},
  settingsRouteTitle: {color: '#F7F9FC', fontSize: 15, lineHeight: 21, fontWeight: '900', marginTop: 2},
  settingsRouteArrowCircle: {width: 30, height: 30, alignItems: 'center', justifyContent: 'center', borderRadius: 15, backgroundColor: '#123B4A', borderWidth: 1, borderColor: '#3B8F91'},
  settingsRouteArrow: {color: '#8DE8DE', fontSize: 17, lineHeight: 20, fontWeight: '800'},
  settingsRouteDetail: {color: '#B9CCDB', fontSize: 11, lineHeight: 16, marginTop: 5},
  settingsRoutePreview: {position: 'relative', flexDirection: 'row', alignItems: 'flex-start', marginTop: 13},
  settingsRouteTrack: {position: 'absolute', left: '12%', right: '12%', top: 8, height: 2, borderRadius: 1, backgroundColor: '#31506A'},
  settingsRouteStep: {flex: 1, alignItems: 'center', minWidth: 0},
  settingsRouteNode: {width: 18, height: 18, alignItems: 'center', justifyContent: 'center', borderRadius: 9, backgroundColor: '#142B3C', borderWidth: 1.5, borderColor: '#547186'},
  settingsRouteNodeCurrent: {backgroundColor: '#69DDD9', borderColor: '#B2FFF4', shadowColor: '#69DDD9', shadowOpacity: 0.45, shadowRadius: 7, elevation: 3},
  settingsRouteNodeCore: {width: 5, height: 5, borderRadius: 3, backgroundColor: '#07111F'},
  settingsRouteLabel: {color: '#8FA6BA', fontSize: 9, lineHeight: 12, marginTop: 5, textAlign: 'center'},
  settingsRouteLabelCurrent: {color: '#8DE8DE', fontWeight: '900'},
  settingsPanel: {},
  settingsPreferencesPanel: {},
  settingsAccountPanel: {marginTop: 2},
  settingsAccountEntry: {minHeight: 60, marginTop: 10, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: '#31506A', backgroundColor: '#0B1B2B', flexDirection: 'row', alignItems: 'center', gap: 12},
  settingsAccountEntryCopy: {flex: 1},
  settingsAccountEntryTitle: {color: '#F0F4F8', fontSize: 14, fontWeight: '800'},
  settingsAccountEntryDetail: {color: '#A9B8C9', fontSize: 12, lineHeight: 17, marginTop: 3},
  settingsAccountBack: {minHeight: 44, marginBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 8},
  settingsAccountBackText: {color: '#69DDD9', fontSize: 13, fontWeight: '800'},
  settingsTitle: { color: '#F7F9FC', fontSize: 18, fontWeight: '900', letterSpacing: 0.2 },
  settingsSubtitle: { color: '#A9B8C9', fontSize: 12, marginTop: 4 },
  settingsPlusCard: { padding: 16, borderRadius: 20, backgroundColor: '#0B1B2B', borderWidth: 1.5, borderColor: '#16D9D1' },
  settingsPlusIdentity: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  settingsPlusIcon: { width: 56, height: 56, borderRadius: 14 },
  settingsPlusIdentityCopy: { flex: 1 },
  settingsPlusName: { color: '#F7F9FC', fontSize: 20, fontWeight: '900' },
  settingsPlusBenefit: { color: '#D8E1EC', fontSize: 13, lineHeight: 18, marginTop: 3 },
  settingsPlusStatusCard: { marginTop: 14, padding: 12, borderRadius: 12, backgroundColor: '#102A3D' },
  settingsPlusStatus: { color: '#69DDD9', fontSize: 15, fontWeight: '900' },
  settingsPlusStatusDetail: { color: '#F0F4F8', fontSize: 13, lineHeight: 18, marginTop: 4 },
  settingsPlusUsage: { color: '#A9B8C9', fontSize: 12, lineHeight: 17, marginTop: 4 },
  settingsPlusAccountNotice: {marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: '#162B40', borderWidth: 1, borderColor: '#31506A'},
  settingsPlusAccountNoticeText: {color: '#D8E1EC', fontSize: 13, lineHeight: 19},
  settingsPlusPrimaryButton: { minHeight: 50, marginTop: 14, paddingHorizontal: 16, borderRadius: 12, backgroundColor: '#16D9D1', alignItems: 'center', justifyContent: 'center' },
  settingsPlusPrimaryButtonText: { color: '#07111F', fontSize: 14, fontWeight: '900', letterSpacing: 0.15, textAlign: 'center' },
  settingsPlusUnavailable: { color: '#A9B8C9', fontSize: 12, lineHeight: 17, marginTop: 12 },
  settingsSandboxArea: { marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#31506A' },
  settingsPlusSecondaryButton: { minHeight: 44, marginTop: 6, paddingHorizontal: 14, borderRadius: 10, backgroundColor: '#20344B', alignItems: 'center', justifyContent: 'center' },
  settingsPlusSecondaryButtonText: { color: '#FFE29A', fontSize: 12, fontWeight: '900', letterSpacing: 0.2 },
  settingsDivider: {height: 1, backgroundColor: '#31506A', marginVertical: 14},
  settingsLocalAiCard: { marginTop: 12, padding: 14, borderRadius: 12, backgroundColor: '#0B1B2B', borderWidth: 1, borderColor: '#31506A' },
  settingsLocalAiTitle: { color: '#69DDD9', fontSize: 13, fontWeight: '900', letterSpacing: 0.3 },
  settingsLocalAiDetail: { color: '#D8E1EC', marginTop: 5, fontSize: 13, lineHeight: 18 },
  settingsLocalAiLink: { color: '#69DDD9', fontSize: 12, fontWeight: '800', letterSpacing: 0.1 },
  settingsLocalAiLinkButton: { minHeight: 44, justifyContent: 'center', marginTop: 4 },
  settingsCloseButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#20344B', alignItems: 'center', justifyContent: 'center' },
  settingsCloseText: { color: '#D8E1EC', fontSize: 26, lineHeight: 29 },
  settingsLabel: { color: '#A9B8C9', fontSize: 12, fontWeight: '900', letterSpacing: 0.4, marginTop: 16, marginBottom: 8 },
  settingsRenderModes: { flexDirection: 'row', gap: 8, marginBottom: 5 },
  settingsRenderMode: { flex: 1, minHeight: 48, paddingHorizontal: 10, paddingVertical: 10, borderRadius: 10, backgroundColor: '#20344B', alignItems: 'center', justifyContent: 'center' },
  settingsRenderModeActive: { backgroundColor: '#16D9D1' },
  settingsRenderModeText: { color: '#D8E1EC', fontSize: 13, fontWeight: '800', textAlign: 'center' },
  settingsRenderModeTextActive: { color: '#07111F' },
  settingsLanguageDetail: { color: '#A9B8C9', fontSize: 12, lineHeight: 17, marginTop: 4, marginBottom: 8 },
  settingsZoomControl: { flexDirection: 'row', alignItems: 'center', gap: 5, padding: 5, borderRadius: 12, backgroundColor: '#071829' },
  settingsZoomLabel: {flex: 1, color: '#A9B8C9', fontSize: 11, fontWeight: '900'},
  settingsZoomButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#20344B', alignItems: 'center', justifyContent: 'center' },
  settingsZoomButtonText: { color: '#F7F9FC', fontSize: 23, fontWeight: '700', lineHeight: 27 },
  settingsZoomValue: { color: '#F7F9FC', fontSize: 16, fontWeight: '900' },
  settingsLibraryRow: { minHeight: 56, marginTop: 12, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 12, backgroundColor: '#0B1B2B', borderWidth: 1, borderColor: '#29445D', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  settingsLibraryCopy: { flex: 1 },
  settingsLibraryCount: { color: '#F7F9FC', fontSize: 13, fontWeight: '800' },
  settingsLibraryAction: { color: '#69DDD9', fontSize: 12, fontWeight: '900', letterSpacing: 0.2, marginTop: 4 },
  settingsActionChevron: { color: '#69DDD9', fontSize: 22, lineHeight: 24, marginLeft: 10 },
  settingsTutorialRow: { minHeight: 44, marginTop: 7, paddingHorizontal: 12, borderRadius: 12, backgroundColor: '#162B40', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  settingsTutorialButtonText: { color: '#D8E1EC', fontSize: 13, fontWeight: '800', letterSpacing: 0.1 },
  settingsSandboxLabel: { color: '#FFE29A', fontSize: 11, fontWeight: '900', letterSpacing: 0.25 },
  settingsAccountRow: {flexDirection: 'row', alignItems: 'center', gap: 12},
  settingsAccountCopy: {flex: 1},
  settingsAccountTitle: {color: '#F7F9FC', fontSize: 13, fontWeight: '800'},
  settingsAccountDetail: {color: '#A9B8C9', fontSize: 12, lineHeight: 17, marginTop: 4},
  settingsAccountButton: {minWidth: 84, minHeight: 44, paddingHorizontal: 12, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: '#20344B', borderWidth: 1, borderColor: '#69DDD9'},
  settingsAccountButtonText: {color: '#69DDD9', fontSize: 12, fontWeight: '900', letterSpacing: 0.2},
  settingsDeleteAccountButton: {minHeight: 44, marginTop: 12, borderRadius: 11, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#F06275'},
  settingsDeleteAccountText: {color: '#F06275', fontSize: 12, fontWeight: '900', letterSpacing: 0.2},
  settingsAccountError: {color: '#F8A6B1', fontSize: 12, lineHeight: 17, textAlign: 'center', marginTop: 9},
  settingsAccountLink: {color: '#F8A6B1', fontSize: 12, lineHeight: 17, textAlign: 'center'},
  settingsAccountLinkButton: {minHeight: 44, alignItems: 'center', justifyContent: 'center'},
  settingsPolicyLinks: {flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12, marginTop: 8},
  settingsPolicyLinkButton: {minHeight: 44, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center'},
  settingsPolicyLink: {color: '#A9B8C9', fontSize: 12, fontWeight: '800', textDecorationLine: 'underline', textAlign: 'center'},
  settingsLicensesButton: {minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 8},
  licensesSheet: {width: '100%', maxWidth: 720, maxHeight: '78%', flexShrink: 1, margin: 16, padding: 20, borderRadius: 22, backgroundColor: '#102337', borderWidth: 1, borderColor: '#31506A'},
  licensesContent: {paddingBottom: 8},
  licenseName: {color: '#EAF2FA', fontSize: 13, fontWeight: '800', marginTop: 8},
  licenseDetail: {color: '#A9B8C9', fontSize: 11, lineHeight: 17, marginTop: 6},
  licenseLink: {color: '#69DDD9', fontSize: 11, lineHeight: 17, textDecorationLine: 'underline', marginTop: 5},
});
