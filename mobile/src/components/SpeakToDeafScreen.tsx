import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  DeviceEventEmitter,
  Keyboard,
  NativeEventEmitter,
  NativeModules,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import {useI18n} from '../i18n/I18n';
import {logBreadcrumb} from '../services/AnalyticsService';
import {ensureAndroidSpeechModel} from '../services/AndroidSpeechModelService';
import {logCrashlyticsBreadcrumb, recordNonFatalError} from '../services/CrashlyticsService';
import {
  completeTranslationAndMaybeRequestReview,
  recordInAppReviewError,
} from '../services/InAppReviewService';
import type {InstalledPhrase, InstalledSign} from '../services/SignLanguageService';
import {
  DEFAULT_PLAYBACK_SPEED,
  type PlaybackSpeed,
} from '../services/PlaybackSpeed';
import {selectRandomQuickPhrases} from '../services/PhraseSuggestionService';
import {
  androidDirectSignVocabulary,
  extractKnownSpeechWords,
  normalizeSpeech,
} from '../services/VoiceCommandService';
import {SkeletalAvatar} from './SkeletalAvatar';
import {SignUpdateBanner} from './SignUpdateBanner';
import {MicIcon, RepeatIcon, SpeakTabIcon, StopIcon} from './TabIcons';

type AndroidPipSpeechModule = {
  startListeningService: () => Promise<boolean>;
  stopListeningService: () => Promise<boolean>;
  finishListeningPhrase: () => Promise<boolean>;
  isListeningServiceReady?: () => Promise<boolean>;
};

type PipSpeechEvent = {
  type?: string;
  value?: string[];
  error?: string;
};

type IosSpeechRecognizerModule = {
  getPermissionsStatus?: () => Promise<string>;
  requestPermissions?: () => Promise<string>;
  start: (locale: string, mode?: string) => Promise<void>;
  stop: () => Promise<void>;
  finishPhrase?: () => Promise<boolean>;
};

type MicPhase = 'idle' | 'preparing' | 'listening' | 'finalizing';

const QUICK_PHRASE_COUNT = 3;
const STATUS_MESSAGE_TIMEOUT_MS = 4000;
/** Widest reach of a published sign from the body midline, relative to the stage height at 1x zoom. */
const WIDEST_SIGN_REACH = 0.52;

/** Zooms out on tall stages so that wide signs such as OYENTE never lose a hand at the edge. */
export function avatarZoomForStage(width: number, height: number): number {
  if (!(width > 0) || !(height > 0)) return 1;
  return Math.min(1, Math.max(0.55, width / height / 2 / WIDEST_SIGN_REACH));
}

type Props = {
  installedSigns: readonly InstalledSign[];
  installedPhrases: readonly InstalledPhrase[];
  playbackSpeed?: PlaybackSpeed;
  availableSignChangeCount?: number;
  onReviewSignUpdates?: () => void;
  onDismissSignUpdates?: () => void;
  appUpdateBanner?: React.ReactNode;
};

export function resolveSpanishToInstalledGlosses(
  rawText: string,
  installedSigns: readonly InstalledSign[],
  installedPhrases: readonly InstalledPhrase[],
): string[] {
  const normalizedInput = normalizeSpeech(rawText);
  if (!normalizedInput) return [];

  const installedSet = new Set(installedSigns.map(sign => sign.gloss));
  const matchedPhrase = installedPhrases.find(
    phrase => normalizeSpeech(phrase.spanish) === normalizedInput,
  );
  if (matchedPhrase) {
    const playable = matchedPhrase.glossSequence.filter(gloss => installedSet.has(gloss));
    if (playable.length > 0) return playable;
  }

  const vocabulary = androidDirectSignVocabulary(
    installedSigns.map(sign => ({
      gloss: sign.gloss,
      speechAliases: sign.speechAliases,
      categories: sign.categories ?? [],
      lexicalClass: sign.lexicalClass ?? 'other',
    })),
  );
  return extractKnownSpeechWords(rawText, vocabulary).filter(gloss => installedSet.has(gloss));
}

export const SpeakToDeafScreen: React.FC<Props> = ({
  installedSigns,
  installedPhrases,
  playbackSpeed = DEFAULT_PLAYBACK_SPEED,
  availableSignChangeCount = 0,
  onReviewSignUpdates,
  onDismissSignUpdates,
  appUpdateBanner,
}) => {
  const {t} = useI18n();
  const {width: windowWidth} = useWindowDimensions();
  const isWideScreen = windowWidth >= 600;

  const [textInput, setTextInput] = useState('');
  const [spokenText, setSpokenText] = useState('');
  const [partialText, setPartialText] = useState('');
  const [activeGlosses, setActiveGlosses] = useState<string[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [playbackId, setPlaybackId] = useState(0);
  const [micPhase, setMicPhase] = useState<MicPhase>('idle');
  const [statusMessage, setStatusMessage] = useState('');
  const [statusSeq, setStatusSeq] = useState(0);
  const [keyboardInset, setKeyboardInset] = useState(0);
  const [avatarZoom, setAvatarZoom] = useState(1);

  const micPhaseRef = useRef<MicPhase>('idle');
  const partialTextRef = useRef('');
  const finalizeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keyboardEventSeqRef = useRef(0);
  const rootRef = useRef<React.ComponentRef<typeof View> | null>(null);
  const inputRef = useRef<React.ComponentRef<typeof TextInput> | null>(null);
  const subscriptionRef = useRef<{remove: () => void}[]>([]);
  const pendingTranslationReviewRef = useRef(false);
  const statusMessageRef = useRef(statusMessage);
  statusMessageRef.current = statusMessage;

  const dismissKeyboard = useCallback(() => {
    inputRef.current?.blur?.();
    Keyboard.dismiss?.();
  }, []);

  const showStatusMessage = useCallback((message: string) => {
    setStatusMessage(message);
    setStatusSeq(seq => seq + 1);
  }, []);

  const clearStatusMessage = useCallback(() => {
    setStatusMessage(current => (current ? '' : current));
  }, []);

  const handleChangeText = useCallback((value: string) => {
    setTextInput(value);
    setStatusMessage(current => (current ? '' : current));
  }, []);

  useEffect(() => {
    if (!statusMessage.trim()) return undefined;
    pendingTranslationReviewRef.current = false;
    recordInAppReviewError();
    const timer = setTimeout(() => {
      setStatusMessage('');
    }, STATUS_MESSAGE_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [statusMessage, statusSeq]);

  useEffect(() => {
    if (typeof Keyboard?.addListener !== 'function') return undefined;
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSubscription = Keyboard.addListener(showEvent, event => {
      const eventSeq = ++keyboardEventSeqRef.current;
      const keyboardScreenY = event?.endCoordinates?.screenY;
      const fallbackHeight = Math.max(0, (event?.endCoordinates?.height ?? 0) - 64);
      const node = rootRef.current;
      if (typeof keyboardScreenY === 'number' && typeof node?.measureInWindow === 'function') {
        node.measureInWindow((_x, y, _width, height) => {
          if (keyboardEventSeqRef.current !== eventSeq) return;
          const overlap = height > 0 ? Math.max(0, y + height - keyboardScreenY) : fallbackHeight;
          setKeyboardInset(overlap);
        });
      } else {
        setKeyboardInset(fallbackHeight);
      }
    });

    const hideSubscription = Keyboard.addListener(hideEvent, () => {
      keyboardEventSeqRef.current += 1;
      inputRef.current?.blur?.();
      setKeyboardInset(0);
    });

    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  const updateMicPhase = useCallback((next: MicPhase) => {
    micPhaseRef.current = next;
    setMicPhase(next);
  }, []);

  const playablePhrases = useMemo(() => {
    const installedSet = new Set(installedSigns.map(sign => sign.gloss));
    return installedPhrases.filter(
      phrase => phrase.glossSequence.every(gloss => installedSet.has(gloss)),
    );
  }, [installedPhrases, installedSigns]);

  const playableSignature = useMemo(
    () => playablePhrases.map(phrase => phrase.id).join('|'),
    [playablePhrases],
  );
  const [quickPhrases, setQuickPhrases] = useState<readonly InstalledPhrase[]>(() =>
    selectRandomQuickPhrases(playablePhrases, QUICK_PHRASE_COUNT),
  );
  const prevPlayableSignatureRef = useRef(playableSignature);

  useEffect(() => {
    if (prevPlayableSignatureRef.current === playableSignature) return;
    prevPlayableSignatureRef.current = playableSignature;
    setQuickPhrases(selectRandomQuickPhrases(playablePhrases, QUICK_PHRASE_COUNT));
  }, [playablePhrases, playableSignature]);

  const handleRefreshQuickPhrases = useCallback(() => {
    dismissKeyboard();
    setQuickPhrases(current =>
      selectRandomQuickPhrases(
        playablePhrases,
        QUICK_PHRASE_COUNT,
        new Set(current.map(phrase => phrase.id)),
      ),
    );
  }, [dismissKeyboard, playablePhrases]);

  const cleanupSubscriptions = useCallback(() => {
    if (finalizeTimerRef.current) {
      clearTimeout(finalizeTimerRef.current);
      finalizeTimerRef.current = null;
    }
    for (const sub of subscriptionRef.current) {
      sub.remove();
    }
    subscriptionRef.current = [];
  }, []);

  const stopNativeSpeech = useCallback(async () => {
    cleanupSubscriptions();
    updateMicPhase('idle');
    const pip = NativeModules.VozualPictureInPicture as AndroidPipSpeechModule | undefined;
    const iosSpeech = NativeModules.VozualSpeechRecognizer as IosSpeechRecognizerModule | undefined;
    try {
      if (Platform.OS === 'ios') {
        await iosSpeech?.stop();
      } else {
        await pip?.stopListeningService();
      }
    } catch (error) {
      recordNonFatalError('speech_recognition', error, {stage: 'speak_stop_native_speech'});
    }
  }, [cleanupSubscriptions, updateMicPhase]);

  useEffect(() => {
    return () => {
      if (micPhaseRef.current !== 'idle') {
        stopNativeSpeech().catch(() => undefined);
      } else {
        cleanupSubscriptions();
      }
    };
  }, [cleanupSubscriptions, stopNativeSpeech]);

  const playGlossSequence = useCallback((
    glosses: string[],
    displayText: string,
    source: 'voice' | 'text' | 'quick_phrase',
  ) => {
    if (glosses.length === 0) {
      showStatusMessage(t('speak.noMatches'));
      return;
    }
    logBreadcrumb('speak_phrase_played', {
      source,
      sign_count: glosses.length,
      slow_mode: playbackSpeed < 1,
    });
    clearStatusMessage();
    pendingTranslationReviewRef.current = true;
    setSpokenText(displayText);
    setTextInput('');
    setActiveGlosses(glosses);
    setCurrentIndex(0);
    setPlaybackId(id => id + 1);
  }, [clearStatusMessage, playbackSpeed, showStatusMessage, t]);

  const completeUtterance = useCallback((finalText: string) => {
    const trimmed = finalText.trim();
    stopNativeSpeech().catch(() => undefined);
    setPartialText('');
    partialTextRef.current = '';
    if (!trimmed) {
      showStatusMessage(t('speak.noSpeechHeard'));
      return;
    }
    setTextInput(trimmed);
    const glosses = resolveSpanishToInstalledGlosses(trimmed, installedSigns, installedPhrases);
    playGlossSequence(glosses, trimmed, 'voice');
  }, [installedPhrases, installedSigns, playGlossSequence, showStatusMessage, stopNativeSpeech, t]);

  const handleSubmitText = useCallback(() => {
    const trimmed = textInput.trim();
    if (!trimmed) return;
    dismissKeyboard();
    const glosses = resolveSpanishToInstalledGlosses(trimmed, installedSigns, installedPhrases);
    playGlossSequence(glosses, trimmed, 'text');
  }, [dismissKeyboard, installedPhrases, installedSigns, playGlossSequence, textInput]);

  const handleQuickPhrase = useCallback((phrase: InstalledPhrase) => {
    dismissKeyboard();
    playGlossSequence([...phrase.glossSequence], phrase.spanish, 'quick_phrase');
  }, [dismissKeyboard, playGlossSequence]);

  const handleRepeat = useCallback(() => {
    if (activeGlosses.length === 0) return;
    setCurrentIndex(0);
    setPlaybackId(id => id + 1);
  }, [activeGlosses.length]);

  const handleEditPhrase = useCallback(() => {
    setTextInput(spokenText);
    inputRef.current?.focus?.();
  }, [spokenText]);

  const handleFinishSpeaking = useCallback(async () => {
    if (micPhaseRef.current === 'finalizing') return;
    logBreadcrumb('speak_mic_action', {action: 'finish'});
    logCrashlyticsBreadcrumb('speak_mic_finish_requested');
    updateMicPhase('finalizing');
    const pip = NativeModules.VozualPictureInPicture as AndroidPipSpeechModule | undefined;
    const iosSpeech = NativeModules.VozualSpeechRecognizer as IosSpeechRecognizerModule | undefined;

    try {
      if (Platform.OS === 'ios') {
        await iosSpeech?.finishPhrase?.();
      } else {
        await pip?.finishListeningPhrase();
      }
    } catch (error) {
      recordNonFatalError('speech_recognition', error, {stage: 'speak_finish_phrase'});
    }

    if (finalizeTimerRef.current) clearTimeout(finalizeTimerRef.current);
    finalizeTimerRef.current = setTimeout(() => {
      finalizeTimerRef.current = null;
      if (micPhaseRef.current === 'idle') return;
      completeUtterance(partialTextRef.current);
    }, 2500);
  }, [completeUtterance, updateMicPhase]);

  const handleMicPress = useCallback(async () => {
    if (micPhaseRef.current === 'listening') {
      await handleFinishSpeaking();
      return;
    }
    if (micPhaseRef.current === 'preparing' || micPhaseRef.current === 'finalizing') {
      logBreadcrumb('speak_mic_action', {action: 'cancel'});
      await stopNativeSpeech();
      return;
    }

    clearStatusMessage();
    setPartialText('');
    partialTextRef.current = '';

    if (Platform.OS === 'android') {
      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
      );
      if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
        logBreadcrumb('speak_mic_action', {action: 'permission_denied'});
        showStatusMessage(t('speak.micPermissionDenied'));
        return;
      }

      const pip = NativeModules.VozualPictureInPicture as AndroidPipSpeechModule | undefined;
      if (!pip) {
        logBreadcrumb('speak_mic_action', {action: 'unavailable'});
        showStatusMessage(t('speak.micUnavailable'));
        return;
      }

      logBreadcrumb('speak_mic_action', {action: 'start'});
      logCrashlyticsBreadcrumb('speak_mic_start_android');
      updateMicPhase('preparing');
      try {
        await ensureAndroidSpeechModel(() => undefined);
        if (micPhaseRef.current === 'idle') return;

        const sub = DeviceEventEmitter.addListener(
          'onVozualPipSpeechEvent',
          (event: PipSpeechEvent) => {
            if (micPhaseRef.current === 'idle') return;
            if (event.type === 'start') {
              updateMicPhase('listening');
              return;
            }
            if (event.type === 'partialResults') {
              const nextPartial = event.value?.[0]?.trim() ?? '';
              if (nextPartial) {
                partialTextRef.current = nextPartial;
                setPartialText(nextPartial);
              }
              return;
            }
            if (event.type === 'results') {
              const finalText = event.value?.[0]?.trim() || partialTextRef.current;
              completeUtterance(finalText);
              return;
            }
            if (event.type === 'error' || event.type === 'stopped') {
              if (event.type === 'error') {
                recordNonFatalError(
                  'speech_recognition',
                  new Error(event.error || 'speak_android_speech_error'),
                  {stage: 'speak_android_event'},
                );
              }
              const fallback = partialTextRef.current;
              if (fallback) {
                completeUtterance(fallback);
              } else {
                stopNativeSpeech().catch(() => undefined);
                showStatusMessage(t('speak.noSpeechHeard'));
              }
            }
          },
        );
        subscriptionRef.current.push(sub);

        await pip.startListeningService();
        for (let attempt = 0; attempt < 40; attempt += 1) {
          if (micPhaseRef.current !== 'preparing') break;
          const ready = pip.isListeningServiceReady
            ? await pip.isListeningServiceReady().catch(() => false)
            : attempt >= 4;
          if (ready) {
            updateMicPhase('listening');
            break;
          }
          await new Promise<void>(resolve => setTimeout(resolve, 150));
        }
      } catch (error) {
        recordNonFatalError('speech_recognition', error, {stage: 'speak_android_start'});
        await stopNativeSpeech();
        showStatusMessage(t('speak.micUnavailable'));
      }
      return;
    }

    const iosSpeech = NativeModules.VozualSpeechRecognizer as IosSpeechRecognizerModule | undefined;
    if (!iosSpeech) {
      logBreadcrumb('speak_mic_action', {action: 'unavailable'});
      showStatusMessage(t('speak.micUnavailable'));
      return;
    }

    const status = await iosSpeech.getPermissionsStatus?.() ?? 'granted';
    if (status !== 'granted') {
      const nextStatus = await iosSpeech.requestPermissions?.() ?? 'denied';
      if (nextStatus !== 'granted') {
        logBreadcrumb('speak_mic_action', {action: 'permission_denied'});
        showStatusMessage(t('speak.micPermissionDenied'));
        return;
      }
    }

    logBreadcrumb('speak_mic_action', {action: 'start'});
    logCrashlyticsBreadcrumb('speak_mic_start_ios');
    updateMicPhase('preparing');
    try {
      const emitter = new NativeEventEmitter(NativeModules.VozualSpeechRecognizer);
      subscriptionRef.current.push(
        emitter.addListener('onVozualIosSpeechStart', () => {
          if (micPhaseRef.current !== 'idle') updateMicPhase('listening');
        }),
        emitter.addListener('onVozualIosSpeechPartialResults', (event: {value?: string[]}) => {
          const nextPartial = event?.value?.[0]?.trim() ?? '';
          if (nextPartial) {
            partialTextRef.current = nextPartial;
            setPartialText(nextPartial);
          }
        }),
        emitter.addListener('onVozualIosSpeechResults', (event: {value?: string[]}) => {
          const finalText = event?.value?.[0]?.trim() || partialTextRef.current;
          completeUtterance(finalText);
        }),
        emitter.addListener('onVozualIosSpeechError', (event: {error?: string}) => {
          recordNonFatalError(
            'speech_recognition',
            new Error(event?.error || 'speak_ios_speech_error'),
            {stage: 'speak_ios_event'},
          );
          if (partialTextRef.current) {
            completeUtterance(partialTextRef.current);
          } else {
            stopNativeSpeech().catch(() => undefined);
            showStatusMessage(t('speak.noSpeechHeard'));
          }
        }),
      );
      await iosSpeech.start('es-CO', 'phrase');
      if ((micPhaseRef.current as MicPhase) === 'preparing') {
        updateMicPhase('listening');
      }
    } catch (error) {
      recordNonFatalError('speech_recognition', error, {stage: 'speak_ios_start'});
      await stopNativeSpeech();
      showStatusMessage(t('speak.micUnavailable'));
    }
  }, [clearStatusMessage, completeUtterance, handleFinishSpeaking, showStatusMessage, stopNativeSpeech, t, updateMicPhase]);

  const currentClip = activeGlosses[currentIndex] ?? '';
  const isMicActive = micPhase !== 'idle';
  const isKeyboardOpen = keyboardInset > 0;
  const hasPhrase = activeGlosses.length > 0;
  const showSubmit = isKeyboardOpen || textInput.trim().length > 0;
  const showWideMic = isMicActive || (!hasPhrase && !isKeyboardOpen);
  const showRoundMic = !showWideMic && !isKeyboardOpen;
  const micLabel = micPhase === 'preparing'
    ? t('speak.micPreparing')
    : micPhase === 'finalizing'
    ? t('speak.micFinalizing')
    : micPhase === 'listening'
    ? t('speak.micListening')
    : t('speak.micTapToSpeak');
  const onMicPress = () => {
    handleMicPress().catch(() => undefined);
  };

  return (
    <View
      ref={rootRef}
      style={[styles.screenRoot, keyboardInset > 0 && {paddingBottom: keyboardInset}]}
      testID="speak-to-deaf-screen">
      {!isKeyboardOpen && (
        <View style={[styles.topArea, isWideScreen && styles.contentWide]}>
          {!hasPhrase && (
            <View style={styles.headerCard}>
              <Text style={styles.title}>{t('speak.headerTitle')}</Text>
              <Text style={styles.subtitle}>{t('speak.headerSubtitle')}</Text>
            </View>
          )}
          {appUpdateBanner ? <View style={styles.notice}>{appUpdateBanner}</View> : null}
          {availableSignChangeCount > 0 && (
            <View style={styles.notice}>
              <SignUpdateBanner
                compact
                count={availableSignChangeCount}
                onReview={() => {
                  logBreadcrumb('library_opened', {source: 'update_banner'});
                  onReviewSignUpdates?.();
                }}
                onDismiss={() => onDismissSignUpdates?.()}
              />
            </View>
          )}
        </View>
      )}

      <Pressable
        testID="speak-dismiss-keyboard-area"
        accessible={false}
        importantForAccessibility="no"
        disabled={!isKeyboardOpen}
        style={styles.stage}
        onLayout={event => {
          const {width, height} = event.nativeEvent.layout;
          setAvatarZoom(avatarZoomForStage(width, height));
        }}
        onPress={dismissKeyboard}>
        <View style={styles.stage} pointerEvents={isKeyboardOpen ? 'none' : 'auto'}>
          {currentClip ? (
            <SkeletalAvatar
              clip={currentClip}
              playbackId={playbackId}
              playbackSpeed={playbackSpeed}
              paused={false}
              continuePhrase={currentIndex < activeGlosses.length - 1}
              avatarZoom={avatarZoom}
              renderMode="rigged"
              onClipEnd={() => {
                if (currentIndex < activeGlosses.length - 1) {
                  setCurrentIndex(index => index + 1);
                  setPlaybackId(id => id + 1);
                  return;
                }
                if (pendingTranslationReviewRef.current) {
                  pendingTranslationReviewRef.current = false;
                  void completeTranslationAndMaybeRequestReview({
                    hasError: Boolean(statusMessageRef.current.trim()),
                    isTranslating: micPhaseRef.current !== 'idle',
                  });
                }
              }}
            />
          ) : (
            <View style={styles.emptyAvatar}>
              <View style={styles.emptyIconCircle}>
                <SpeakTabIcon color="#38BDF8" size={28} active />
              </View>
              <Text style={styles.emptyAvatarText}>{t('speak.emptyAvatarHint')}</Text>
            </View>
          )}

          {hasPhrase && (
            <View style={styles.controlsBar} testID="speak-controls-bar">
              <Pressable
                testID="speak-repeat-button"
                accessibilityRole="button"
                accessibilityLabel={t('speak.repeat')}
                style={styles.repeatButton}
                onPress={handleRepeat}>
                <RepeatIcon color="#F8FAFC" size={20} />
              </Pressable>
            </View>
          )}

          {isMicActive ? (
            <View style={[styles.caption, styles.listeningBanner]} testID="speak-listening-banner">
              <Text style={styles.listeningBannerTitle}>
                {micPhase === 'listening' ? t('speak.micListeningBanner') : micLabel}
              </Text>
              {partialText ? (
                <Text style={styles.partialText} testID="speak-partial-text">
                  “{partialText}”
                </Text>
              ) : null}
            </View>
          ) : hasPhrase && !isKeyboardOpen ? (
            <Pressable
              testID="speak-gloss-bar"
              accessibilityRole="button"
              accessibilityLabel={`${spokenText}. ${t('speak.glossLabel')} ${activeGlosses.join(', ')}`}
              accessibilityHint={t('speak.editPhraseHint')}
              style={styles.caption}
              onPress={handleEditPhrase}>
              <Text style={styles.spokenCaption} numberOfLines={2}>
                {spokenText}
              </Text>
              <View style={styles.glossPillRow}>
                {activeGlosses.map((gloss, idx) => (
                  <View
                    key={`${gloss}-${idx}`}
                    style={[
                      styles.glossChip,
                      idx === currentIndex && styles.glossChipActive,
                    ]}>
                    <Text style={styles.glossChipText}>{gloss}</Text>
                  </View>
                ))}
              </View>
            </Pressable>
          ) : null}
        </View>
      </Pressable>

      <View style={[styles.dock, isWideScreen && styles.contentWide]}>
        {statusMessage ? (
          <View style={styles.statusBanner}>
            <Text style={styles.statusMessage} testID="speak-status-message">
              {statusMessage}
            </Text>
            <Pressable
              testID="speak-status-dismiss"
              accessibilityRole="button"
              accessibilityLabel={t('speak.dismissStatusLabel')}
              hitSlop={8}
              style={styles.statusDismissButton}
              onPress={clearStatusMessage}>
              <Text style={styles.statusDismissText}>×</Text>
            </Pressable>
          </View>
        ) : null}

        {!isMicActive && quickPhrases.length > 0 && (
          <View
            style={styles.quickPhrasesRow}
            testID="speak-quick-phrases-card"
            accessibilityLabel={t('speak.quickPhrases')}>
            <ScrollView
              horizontal
              style={styles.quickPhrasesScroll}
              contentContainerStyle={styles.quickPhrasesContent}
              keyboardShouldPersistTaps="handled"
              showsHorizontalScrollIndicator={false}>
              {quickPhrases.map(phrase => (
                <Pressable
                  key={phrase.id}
                  testID={`speak-quick-phrase-${phrase.id}`}
                  accessibilityRole="button"
                  hitSlop={{top: 4, bottom: 4}}
                  style={styles.quickChip}
                  onPress={() => handleQuickPhrase(phrase)}>
                  <Text style={styles.quickChipText} numberOfLines={1}>
                    {phrase.spanish}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            {playablePhrases.length > QUICK_PHRASE_COUNT && (
              <Pressable
                testID="speak-shuffle-quick-phrases"
                accessibilityRole="button"
                accessibilityLabel={t('speak.shuffleQuickPhrasesLabel')}
                hitSlop={6}
                style={styles.shuffleButton}
                onPress={handleRefreshQuickPhrases}>
                <Text style={styles.shuffleButtonText}>{t('speak.shuffleQuickPhrases')}</Text>
              </Pressable>
            )}
          </View>
        )}

        {!isMicActive && (
          <View style={styles.inputRow}>
            <TextInput
              ref={inputRef}
              testID="speak-text-input"
              style={styles.input}
              value={textInput}
              onChangeText={handleChangeText}
              placeholder={t('speak.inputPlaceholder')}
              placeholderTextColor="#94A3B8"
              returnKeyType="send"
              onSubmitEditing={handleSubmitText}
            />
            {showSubmit && (
              <Pressable
                testID="speak-text-submit"
                accessibilityRole="button"
                style={styles.sendButton}
                onPress={handleSubmitText}>
                <Text style={styles.sendButtonText}>{t('speak.playText')}</Text>
              </Pressable>
            )}
            {showRoundMic && (
              <Pressable
                testID="speak-mic-button"
                accessibilityRole="button"
                accessibilityLabel={micLabel}
                style={styles.micRound}
                onPress={onMicPress}>
                <MicIcon color="#0F172A" size={24} />
              </Pressable>
            )}
          </View>
        )}

        {showWideMic && (
          <Pressable
            testID="speak-mic-button"
            accessibilityRole="button"
            style={[styles.micButton, isMicActive && styles.micButtonActive]}
            onPress={onMicPress}>
            {isMicActive ? <StopIcon color="#FFFFFF" /> : <MicIcon color="#0F172A" />}
            <Text style={[styles.micButtonText, isMicActive && styles.micButtonTextActive]}>
              {micLabel}
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  topArea: {
    paddingHorizontal: 14,
  },
  contentWide: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  headerCard: {
    paddingTop: 8,
    paddingBottom: 8,
  },
  title: {
    color: '#F8FAFC',
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  subtitle: {
    color: '#94A3B8',
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
  },
  stage: {
    flex: 1,
    minHeight: 100,
    overflow: 'hidden',
    backgroundColor: '#111C33',
  },
  controlsBar: {
    position: 'absolute',
    top: 12,
    right: 12,
  },
  emptyAvatar: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    gap: 12,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.28)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyAvatarText: {
    color: '#CBD5E1',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  listeningBanner: {
    backgroundColor: 'rgba(127, 29, 29, 0.94)',
  },
  listeningBannerTitle: {
    color: '#FEE2E2',
    fontSize: 13,
    fontWeight: '700',
  },
  partialText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    marginTop: 6,
  },
  spokenCaption: {
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  glossPillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
    marginTop: 6,
  },
  glossChip: {
    backgroundColor: '#0F172A',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: '#334155',
  },
  glossChipActive: {
    backgroundColor: '#0C4A6E',
    borderColor: '#38BDF8',
  },
  glossChipText: {
    color: '#E0F2FE',
    fontSize: 12,
    fontWeight: '700',
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(251, 191, 36, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.35)',
  },
  statusMessage: {
    flex: 1,
    color: '#FDE68A',
    fontSize: 13,
    fontWeight: '600',
  },
  statusDismissButton: {
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  statusDismissText: {
    color: '#FDE68A',
    fontSize: 16,
    fontWeight: '800',
    lineHeight: 18,
  },
  quickPhrasesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    overflow: 'hidden',
  },
  shuffleButton: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.38)',
    backgroundColor: 'rgba(56, 189, 248, 0.1)',
  },
  shuffleButtonText: {
    color: '#38BDF8',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  quickChip: {
    backgroundColor: '#1E293B',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#334155',
    justifyContent: 'center',
    minHeight: 38,
    paddingHorizontal: 14,
  },
  quickChipText: {
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '600',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  input: {
    flex: 1,
    minHeight: 48,
    backgroundColor: '#1E293B',
    color: '#F8FAFC',
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingVertical: 10,
    fontSize: 14,
    borderWidth: 1,
    borderColor: '#334155',
  },
  sendButton: {
    backgroundColor: '#38BDF8',
    minHeight: 48,
    borderRadius: 24,
    paddingHorizontal: 18,
    justifyContent: 'center',
  },
  sendButtonText: {
    color: '#0F172A',
    fontSize: 14,
    fontWeight: '800',
  },
  dock: {
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 8,
    backgroundColor: '#0F172A',
  },
  micButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 52,
    borderRadius: 14,
    backgroundColor: '#38BDF8',
  },
  micButtonActive: {
    backgroundColor: '#EF4444',
  },
  micButtonText: {
    color: '#0F172A',
    fontSize: 15,
    fontWeight: '800',
  },
  micButtonTextActive: {
    color: '#FFFFFF',
  },
  notice: {
    paddingVertical: 8,
  },
  repeatButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
  },
  caption: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
  },
  quickPhrasesScroll: {
    flex: 1,
  },
  quickPhrasesContent: {
    gap: 8,
  },
  micRound: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#38BDF8',
  },
});
