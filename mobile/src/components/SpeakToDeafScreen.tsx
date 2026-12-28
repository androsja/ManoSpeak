import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  DeviceEventEmitter,
  NativeEventEmitter,
  NativeModules,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {useI18n} from '../i18n/I18n';
import {ensureAndroidSpeechModel} from '../services/AndroidSpeechModelService';
import type {InstalledPhrase, InstalledSign} from '../services/SignLanguageService';
import {
  androidDirectSignVocabulary,
  extractKnownSpeechWords,
  normalizeSpeech,
} from '../services/VoiceCommandService';
import {SkeletalAvatar} from './SkeletalAvatar';
import {MicIcon, RepeatIcon, StopIcon} from './TabIcons';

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
  const [textInput, setTextInput] = useState('');
  const [spokenText, setSpokenText] = useState('');
  const [partialText, setPartialText] = useState('');
  const [activeGlosses, setActiveGlosses] = useState<string[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [playbackId, setPlaybackId] = useState(0);
  const [slowMode, setSlowMode] = useState(false);
  const [micPhase, setMicPhase] = useState<MicPhase>('idle');
  const [statusMessage, setStatusMessage] = useState('');

  const micPhaseRef = useRef<MicPhase>('idle');
  const partialTextRef = useRef('');
  const finalizeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const subscriptionRef = useRef<{remove: () => void}[]>([]);

  const updateMicPhase = useCallback((next: MicPhase) => {
    micPhaseRef.current = next;
    setMicPhase(next);
  }, []);

  const quickPhrases = useMemo(() => {
    const installedSet = new Set(installedSigns.map(sign => sign.gloss));
    return installedPhrases
      .filter(phrase => phrase.glossSequence.every(gloss => installedSet.has(gloss)))
      .slice(0, 3);
  }, [installedPhrases, installedSigns]);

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
    } catch {
      // Stopping mic is best-effort.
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

  const playGlossSequence = useCallback((glosses: string[], displayText: string) => {
    if (glosses.length === 0) {
      setStatusMessage(t('speak.noMatches'));
      return;
    }
    setStatusMessage('');
    setSpokenText(displayText);
    setActiveGlosses(glosses);
    setCurrentIndex(0);
    setPlaybackId(id => id + 1);
  }, [t]);

  const completeUtterance = useCallback((finalText: string) => {
    const trimmed = finalText.trim();
    stopNativeSpeech().catch(() => undefined);
    setPartialText('');
    partialTextRef.current = '';
    if (!trimmed) {
      setStatusMessage(t('speak.noMatches'));
      return;
    }
    setTextInput(trimmed);
    const glosses = resolveSpanishToInstalledGlosses(trimmed, installedSigns, installedPhrases);
    playGlossSequence(glosses, trimmed);
  }, [installedPhrases, installedSigns, playGlossSequence, stopNativeSpeech, t]);

  const handleSubmitText = useCallback(() => {
    const trimmed = textInput.trim();
    if (!trimmed) return;
    const glosses = resolveSpanishToInstalledGlosses(trimmed, installedSigns, installedPhrases);
    playGlossSequence(glosses, trimmed);
  }, [installedPhrases, installedSigns, playGlossSequence, textInput]);

  const handleQuickPhrase = useCallback((phrase: InstalledPhrase) => {
    setTextInput(phrase.spanish);
    playGlossSequence([...phrase.glossSequence], phrase.spanish);
  }, [playGlossSequence]);

  const handleRepeat = useCallback(() => {
    if (activeGlosses.length === 0) return;
    setCurrentIndex(0);
    setPlaybackId(id => id + 1);
  }, [activeGlosses.length]);

  const handleFinishSpeaking = useCallback(async () => {
    if (micPhaseRef.current === 'finalizing') return;
    updateMicPhase('finalizing');
    const pip = NativeModules.VozualPictureInPicture as AndroidPipSpeechModule | undefined;
    const iosSpeech = NativeModules.VozualSpeechRecognizer as IosSpeechRecognizerModule | undefined;

    try {
      if (Platform.OS === 'ios') {
        await iosSpeech?.finishPhrase?.();
      } else {
        await pip?.finishListeningPhrase();
      }
    } catch {
      // Fallback timer below will still resolve partialText if finishPhrase fails.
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
      await stopNativeSpeech();
      return;
    }

    setStatusMessage('');
    setPartialText('');
    partialTextRef.current = '';

    if (Platform.OS === 'android') {
      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
      );
      if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
        setStatusMessage(t('speak.micPermissionDenied'));
        return;
      }

      const pip = NativeModules.VozualPictureInPicture as AndroidPipSpeechModule | undefined;
      if (!pip) {
        setStatusMessage(t('speak.micUnavailable'));
        return;
      }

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
              const fallback = partialTextRef.current;
              if (fallback) {
                completeUtterance(fallback);
              } else {
                stopNativeSpeech().catch(() => undefined);
                setStatusMessage(t('speak.noMatches'));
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
      } catch {
        await stopNativeSpeech();
        setStatusMessage(t('speak.micUnavailable'));
      }
      return;
    }

    const iosSpeech = NativeModules.VozualSpeechRecognizer as IosSpeechRecognizerModule | undefined;
    if (!iosSpeech) {
      setStatusMessage(t('speak.micUnavailable'));
      return;
    }

    const status = await iosSpeech.getPermissionsStatus?.() ?? 'granted';
    if (status !== 'granted') {
      const nextStatus = await iosSpeech.requestPermissions?.() ?? 'denied';
      if (nextStatus !== 'granted') {
        setStatusMessage(t('speak.micPermissionDenied'));
        return;
      }
    }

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
        emitter.addListener('onVozualIosSpeechError', () => {
          if (partialTextRef.current) {
            completeUtterance(partialTextRef.current);
          } else {
            stopNativeSpeech().catch(() => undefined);
            setStatusMessage(t('speak.noMatches'));
          }
        }),
      );
      await iosSpeech.start('es-CO', 'phrase');
      if ((micPhaseRef.current as MicPhase) === 'preparing') {
        updateMicPhase('listening');
      }
    } catch {
      await stopNativeSpeech();
      setStatusMessage(t('speak.micUnavailable'));
    }
  }, [completeUtterance, handleFinishSpeaking, stopNativeSpeech, t, updateMicPhase]);

  const currentClip = activeGlosses[currentIndex] ?? '';
  const isMicActive = micPhase !== 'idle';

  return (
    <View style={styles.screenRoot} testID="speak-to-deaf-screen">
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}>
        <Text style={styles.title}>{t('speak.headerTitle')}</Text>
      <Text style={styles.subtitle}>{t('speak.headerSubtitle')}</Text>

      <View style={styles.avatarCard}>
        {currentClip ? (
          <SkeletalAvatar
            clip={currentClip}
            playbackId={playbackId}
            playbackSpeed={slowMode ? 0.5 : 1}
            paused={false}
            continuePhrase={currentIndex < activeGlosses.length - 1}
            avatarZoom={1}
            renderMode="rigged"
            onClipEnd={() => {
              if (currentIndex < activeGlosses.length - 1) {
                setCurrentIndex(index => index + 1);
                setPlaybackId(id => id + 1);
              }
            }}
          />
        ) : (
          <View style={styles.emptyAvatar}>
            <Text style={styles.emptyAvatarText}>{t('speak.emptyAvatarHint')}</Text>
          </View>
        )}
      </View>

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
          <Text style={styles.spokenCaption}>{spokenText}</Text>
          <Text style={styles.glossText}>
            {t('speak.glossLabel')} {activeGlosses.join(' · ')}
          </Text>
          <View style={styles.playbackControls}>
            <Pressable
              testID="speak-speed-toggle"
              style={[styles.controlChip, slowMode && styles.controlChipActive]}
              onPress={() => setSlowMode(v => !v)}>
              <Text style={styles.controlChipText}>
                {slowMode ? t('speak.normalSpeed') : t('speak.slowSpeed')}
              </Text>
            </Pressable>
            <Pressable
              testID="speak-repeat-button"
              style={styles.controlChip}
              onPress={handleRepeat}>
              <View style={styles.inlineRow}>
                <RepeatIcon color="#E2E8F0" />
                <Text style={styles.controlChipText}>{t('speak.repeat')}</Text>
              </View>
            </Pressable>
          </View>
        </View>
      )}

      {statusMessage ? (
        <Text style={styles.statusMessage} testID="speak-status-message">
          {statusMessage}
        </Text>
      ) : null}

      {quickPhrases.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>{t('speak.quickPhrases')}</Text>
          <View style={styles.chipsRow}>
            {quickPhrases.map(phrase => (
              <Pressable
                key={phrase.id}
                testID={`speak-quick-phrase-${phrase.id}`}
                style={styles.quickChip}
                onPress={() => handleQuickPhrase(phrase)}>
                <Text style={styles.quickChipText}>{phrase.spanish}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}

      <View style={styles.inputRow}>
        <TextInput
          testID="speak-text-input"
          style={styles.input}
          value={textInput}
          onChangeText={setTextInput}
          placeholder={t('speak.inputPlaceholder')}
          placeholderTextColor="#64748B"
          returnKeyType="send"
          onSubmitEditing={handleSubmitText}
        />
        <Pressable
          testID="speak-text-submit"
          style={styles.sendButton}
          onPress={handleSubmitText}>
          <Text style={styles.sendButtonText}>{t('speak.playText')}</Text>
        </Pressable>
      </View>
      </ScrollView>

      <View style={styles.fixedMicFooter}>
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
    </View>
  );
};

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  container: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  content: {
    padding: 16,
    paddingBottom: 16,
  },
  fixedMicFooter: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
    backgroundColor: '#0F172A',
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
  },
  title: {
    color: '#F8FAFC',
    fontSize: 20,
    fontWeight: '800',
  },
  subtitle: {
    color: '#94A3B8',
    fontSize: 13,
    marginTop: 4,
    marginBottom: 12,
  },
  avatarCard: {
    height: 230,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#111C33',
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  emptyAvatar: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  emptyAvatarText: {
    color: '#94A3B8',
    fontSize: 14,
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
    padding: 12,
    borderRadius: 14,
    backgroundColor: '#1E293B',
  },
  spokenCaption: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '700',
  },
  glossText: {
    color: '#38BDF8',
    fontSize: 13,
    fontWeight: '700',
    marginTop: 4,
  },
  playbackControls: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  controlChip: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 12,
    paddingVertical: 7,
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
  statusMessage: {
    color: '#FBBF24',
    fontSize: 13,
    marginTop: 10,
  },
  section: {
    marginTop: 14,
  },
  sectionLabel: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  quickChip: {
    backgroundColor: '#1E293B',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#334155',
  },
  quickChipText: {
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '600',
  },
  inputRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
  },
  input: {
    flex: 1,
    backgroundColor: '#1E293B',
    color: '#F8FAFC',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    borderWidth: 1,
    borderColor: '#334155',
  },
  sendButton: {
    backgroundColor: '#38BDF8',
    borderRadius: 12,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  sendButtonText: {
    color: '#0F172A',
    fontSize: 14,
    fontWeight: '700',
  },
  micButton: {
    backgroundColor: '#0EA5E9',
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
