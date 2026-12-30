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
import {selectRandomQuickPhrases} from '../services/PhraseSuggestionService';
import {
  androidDirectSignVocabulary,
  extractKnownSpeechWords,
  normalizeSpeech,
} from '../services/VoiceCommandService';
import {SkeletalAvatar} from './SkeletalAvatar';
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

type PlaybackSpeed = 0.5 | 1 | 2 | 3 | 4;
const PLAYBACK_SPEEDS: readonly PlaybackSpeed[] = [0.5, 1, 2, 3, 4];
const QUICK_PHRASE_COUNT = 3;
const STATUS_MESSAGE_TIMEOUT_MS = 4000;

type Props = {
  installedSigns: readonly InstalledSign[];
  installedPhrases: readonly InstalledPhrase[];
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
  const [playbackSpeed, setPlaybackSpeed] = useState<PlaybackSpeed>(1);
  const [micPhase, setMicPhase] = useState<MicPhase>('idle');
  const [statusMessage, setStatusMessage] = useState('');
  const [statusSeq, setStatusSeq] = useState(0);
  const [keyboardInset, setKeyboardInset] = useState(0);

  const micPhaseRef = useRef<MicPhase>('idle');
  const partialTextRef = useRef('');
  const finalizeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keyboardEventSeqRef = useRef(0);
  const rootRef = useRef<React.ComponentRef<typeof View> | null>(null);
  const scrollViewRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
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
    const scheduleScrollToInput = () => {
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = setTimeout(() => {
        scrollViewRef.current?.scrollToEnd({animated: true});
      }, 60);
    };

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
          scheduleScrollToInput();
        });
      } else {
        setKeyboardInset(fallbackHeight);
        scheduleScrollToInput();
      }
    });

    const hideSubscription = Keyboard.addListener(hideEvent, () => {
      keyboardEventSeqRef.current += 1;
      if (scrollTimerRef.current) {
        clearTimeout(scrollTimerRef.current);
        scrollTimerRef.current = null;
      }
      inputRef.current?.blur?.();
      setKeyboardInset(0);
      scrollViewRef.current?.scrollTo?.({y: 0, animated: false});
    });

    return () => {
      if (scrollTimerRef.current) {
        clearTimeout(scrollTimerRef.current);
        scrollTimerRef.current = null;
      }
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
    setTextInput(phrase.spanish);
    playGlossSequence([...phrase.glossSequence], phrase.spanish, 'quick_phrase');
  }, [dismissKeyboard, playGlossSequence]);

  const handleRepeat = useCallback(() => {
    if (activeGlosses.length === 0) return;
    setCurrentIndex(0);
    setPlaybackId(id => id + 1);
  }, [activeGlosses.length]);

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

  return (
    <View
      ref={rootRef}
      style={[styles.screenRoot, keyboardInset > 0 && {paddingBottom: keyboardInset}]}
      testID="speak-to-deaf-screen">
      <View style={[styles.workspaceArea, isWideScreen && styles.contentWide]}>
        <Pressable
          testID="speak-dismiss-keyboard-area"
          accessible={false}
          importantForAccessibility="no"
          disabled={!isKeyboardOpen}
          style={[styles.upperStage, isKeyboardOpen && styles.upperStageKeyboard]}
          onPress={dismissKeyboard}>
          <View style={styles.headerCard}>
            <Text style={styles.title}>{t('speak.headerTitle')}</Text>
            {!isKeyboardOpen && (
              <Text style={styles.subtitle} numberOfLines={2}>
                {t('speak.headerSubtitle')}
              </Text>
            )}
          </View>

          <View style={[styles.avatarCard, isKeyboardOpen && styles.avatarCardCompact]}>
            <View
              style={styles.avatarTouchLayer}
              pointerEvents={isKeyboardOpen ? 'none' : 'auto'}>
              {currentClip ? (
                <SkeletalAvatar
                  clip={currentClip}
                  playbackId={playbackId}
                  playbackSpeed={playbackSpeed}
                  paused={false}
                  continuePhrase={currentIndex < activeGlosses.length - 1}
                  avatarZoom={1}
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
            </View>
          </View>

          <View style={styles.controlsBar} testID="speak-controls-bar">
            <View style={styles.speedChipsRow}>
              {PLAYBACK_SPEEDS.map(speed => {
                const active = playbackSpeed === speed;
                return (
                  <Pressable
                    key={speed}
                    testID={`speak-speed-${speed}`}
                    style={[styles.speedChip, active && styles.speedChipActive]}
                    onPress={() => {
                      logBreadcrumb('playback_speed_changed', {speed});
                      setPlaybackSpeed(speed);
                    }}>
                    <Text style={[styles.speedChipText, active && styles.speedChipTextActive]}>
                      {speed}x
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {activeGlosses.length > 0 && (
              <Pressable
                testID="speak-repeat-button"
                style={styles.repeatChip}
                onPress={handleRepeat}>
                <View style={styles.inlineRow}>
                  <RepeatIcon color="#E2E8F0" />
                  <Text style={styles.controlChipText}>{t('speak.repeat')}</Text>
                </View>
              </Pressable>
            )}
          </View>
        </Pressable>

        <ScrollView
          ref={scrollViewRef}
          style={[
            styles.lowerScroll,
            isKeyboardOpen ? styles.lowerScrollKeyboard : styles.lowerScrollIdle,
          ]}
          contentContainerStyle={[
            styles.lowerContent,
            isKeyboardOpen && styles.lowerContentKeyboard,
          ]}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          {isMicActive && (
            <View style={styles.listeningBanner} testID="speak-listening-banner">
              <Text style={styles.listeningBannerTitle}>
                {micPhase === 'preparing'
                  ? t('speak.micPreparing')
                  : micPhase === 'finalizing'
                  ? t('speak.micFinalizing')
                  : t('speak.micListeningBanner')}
              </Text>
              {partialText ? (
                <Text style={styles.partialText} testID="speak-partial-text">
                  “{partialText}”
                </Text>
              ) : null}
            </View>
          )}

          {activeGlosses.length > 0 && (
            <View style={styles.glossBar} testID="speak-gloss-bar">
              <Text style={styles.spokenCaption} numberOfLines={1}>
                {spokenText}
              </Text>
              <View style={styles.glossPillRow}>
                <Text style={styles.glossLabel}>{t('speak.glossLabel')}</Text>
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
            </View>
          )}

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

          {quickPhrases.length > 0 && (
            <View style={styles.quickPhrasesCard} testID="speak-quick-phrases-card">
              <View style={styles.quickPhrasesHeaderRow}>
                <Text style={styles.sectionLabel}>{t('speak.quickPhrases')}</Text>
                {playablePhrases.length > QUICK_PHRASE_COUNT && (
                  <Pressable
                    testID="speak-shuffle-quick-phrases"
                    accessibilityRole="button"
                    accessibilityLabel={t('speak.shuffleQuickPhrasesLabel')}
                    style={styles.shuffleButton}
                    onPress={handleRefreshQuickPhrases}>
                    <Text style={styles.shuffleButtonText}>
                      {t('speak.shuffleQuickPhrases')}
                    </Text>
                  </Pressable>
                )}
              </View>
              <View style={styles.chipsWrap}>
                {quickPhrases.map(phrase => (
                  <Pressable
                    key={phrase.id}
                    testID={`speak-quick-phrase-${phrase.id}`}
                    style={styles.quickChip}
                    onPress={() => handleQuickPhrase(phrase)}>
                    <Text style={styles.quickChipText} numberOfLines={2}>
                      {phrase.spanish}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          )}

          <View style={styles.inputRow}>
            <TextInput
              ref={inputRef}
              testID="speak-text-input"
              style={styles.input}
              value={textInput}
              onChangeText={handleChangeText}
              placeholder={t('speak.inputPlaceholder')}
              placeholderTextColor="#64748B"
              returnKeyType="send"
              onSubmitEditing={handleSubmitText}
              onFocus={() => {
                if (!isKeyboardOpen) return;
                if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
                scrollTimerRef.current = setTimeout(() => {
                  scrollViewRef.current?.scrollToEnd({animated: true});
                }, 60);
              }}
            />
            <Pressable
              testID="speak-text-submit"
              style={styles.sendButton}
              onPress={handleSubmitText}>
              <Text style={styles.sendButtonText}>{t('speak.playText')}</Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>

      {!isKeyboardOpen && (
        <View style={[styles.fixedMicFooter, isWideScreen && styles.contentWide]}>
          <Pressable
            testID="speak-mic-button"
            style={[styles.micButton, isMicActive && styles.micButtonActive]}
            onPress={() => {
              handleMicPress().catch(() => undefined);
            }}>
            <View style={styles.inlineRow}>
              {isMicActive ? <StopIcon color="#FFFFFF" /> : <MicIcon color="#0F172A" />}
              <Text style={[styles.micButtonText, isMicActive && styles.micButtonTextActive]}>
                {micPhase === 'preparing'
                  ? t('speak.micPreparing')
                  : micPhase === 'finalizing'
                  ? t('speak.micFinalizing')
                  : micPhase === 'listening'
                  ? t('speak.micListening')
                  : t('speak.micTapToSpeak')}
              </Text>
            </View>
          </Pressable>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  workspaceArea: {
    flex: 1,
    overflow: 'hidden',
    paddingHorizontal: 14,
    paddingTop: 8,
  },
  upperStage: {
    flex: 1,
    minHeight: 230,
    overflow: 'hidden',
  },
  upperStageKeyboard: {
    minHeight: 175,
  },
  lowerScroll: {
    flexGrow: 0,
    flexShrink: 1,
    overflow: 'hidden',
  },
  lowerScrollIdle: {
    maxHeight: '50%',
  },
  lowerScrollKeyboard: {
    maxHeight: '58%',
  },
  lowerContent: {
    paddingTop: 6,
    paddingBottom: 10,
  },
  lowerContentKeyboard: {
    paddingBottom: 12,
  },
  avatarTouchLayer: {
    flex: 1,
  },
  contentWide: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  headerCard: {
    marginBottom: 6,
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
  avatarCard: {
    flex: 1,
    minHeight: 130,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#111C33',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.22)',
  },
  avatarCardCompact: {
    minHeight: 100,
  },
  controlsBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    paddingBottom: 4,
    gap: 8,
  },
  speedChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  speedChip: {
    backgroundColor: '#1E293B',
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: '#334155',
  },
  speedChipActive: {
    backgroundColor: '#0C4A6E',
    borderColor: '#38BDF8',
  },
  speedChipText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '700',
  },
  speedChipTextActive: {
    color: '#38BDF8',
  },
  repeatChip: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#334155',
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
    marginTop: 12,
    padding: 12,
    borderRadius: 14,
    backgroundColor: '#7F1D1D',
    borderWidth: 1,
    borderColor: '#EF4444',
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
  glossBar: {
    marginTop: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
  },
  spokenCaption: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '700',
  },
  glossPillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
  },
  glossLabel: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '700',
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
  playbackControls: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  controlChip: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#334155',
  },
  controlChipActive: {
    borderColor: '#38BDF8',
    backgroundColor: '#0C4A6E',
  },
  controlChipText: {
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '600',
  },
  statusBanner: {
    marginTop: 10,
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
  quickPhrasesCard: {
    marginTop: 10,
    padding: 10,
    borderRadius: 14,
    backgroundColor: '#162238',
    borderWidth: 1,
    borderColor: '#283548',
    overflow: 'hidden',
  },
  quickPhrasesHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    gap: 8,
  },
  sectionLabel: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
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
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    gap: 8,
  },
  quickChip: {
    backgroundColor: '#1E293B',
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: '#334155',
    maxWidth: '100%',
  },
  quickChipText: {
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '600',
  },
  inputRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  input: {
    flex: 1,
    backgroundColor: '#1E293B',
    color: '#F8FAFC',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    borderWidth: 1,
    borderColor: '#334155',
  },
  sendButton: {
    backgroundColor: '#38BDF8',
    borderRadius: 12,
    paddingHorizontal: 18,
    justifyContent: 'center',
  },
  sendButtonText: {
    color: '#0F172A',
    fontSize: 14,
    fontWeight: '800',
  },
  fixedMicFooter: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
    backgroundColor: '#0F172A',
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
  },
  micButton: {
    backgroundColor: '#38BDF8',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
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
  inlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
});
