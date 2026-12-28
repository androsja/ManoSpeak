import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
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
import type {InstalledPhrase, InstalledSign} from '../services/SignLanguageService';
import {
  androidDirectSignVocabulary,
  extractKnownSpeechWords,
  normalizeSpeech,
} from '../services/VoiceCommandService';
import {SkeletalAvatar} from './SkeletalAvatar';
import {MicIcon, RepeatIcon, StopIcon} from './TabIcons';

type NativeVoiceModule = {
  startSpeech: (locale: string, options: Record<string, unknown>, callback: (error?: string) => void) => void;
  stopSpeech: (callback: (error?: string) => void) => void;
};

type IosSpeechRecognizerModule = {
  getPermissionsStatus?: () => Promise<string>;
  requestPermissions?: () => Promise<string>;
  start: (locale: string, options?: Record<string, unknown>) => Promise<void>;
  stop: () => Promise<void>;
};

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
  const [activeGlosses, setActiveGlosses] = useState<string[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [playbackId, setPlaybackId] = useState(0);
  const [slowMode, setSlowMode] = useState(false);
  const [listening, setListening] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const listeningRef = useRef(false);

  const quickPhrases = useMemo(() => {
    const installedSet = new Set(installedSigns.map(sign => sign.gloss));
    return installedPhrases
      .filter(phrase => phrase.glossSequence.every(gloss => installedSet.has(gloss)))
      .slice(0, 6);
  }, [installedPhrases, installedSigns]);

  const stopSingleUtteranceMic = useCallback(async () => {
    listeningRef.current = false;
    setListening(false);
    const iosSpeech = NativeModules.VozualSpeechRecognizer as IosSpeechRecognizerModule | undefined;
    const nativeVoice = NativeModules.RCTVoice as NativeVoiceModule | undefined;
    try {
      if (Platform.OS === 'ios' && iosSpeech) {
        await iosSpeech.stop();
      } else if (nativeVoice) {
        nativeVoice.stopSpeech(() => undefined);
      }
    } catch {
      // Stopping mic is best-effort.
    }
  }, []);

  useEffect(() => {
    return () => {
      if (listeningRef.current) {
        stopSingleUtteranceMic().catch(() => undefined);
      }
    };
  }, [stopSingleUtteranceMic]);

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

  const handleToggleMic = useCallback(async () => {
    if (listeningRef.current) {
      await stopSingleUtteranceMic();
      return;
    }

    const iosSpeech = NativeModules.VozualSpeechRecognizer as IosSpeechRecognizerModule | undefined;
    const nativeVoice = NativeModules.RCTVoice as NativeVoiceModule | undefined;

    if (Platform.OS === 'android') {
      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
      );
      if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
        setStatusMessage(t('speak.noMatches'));
        return;
      }
      if (!nativeVoice) return;
      listeningRef.current = true;
      setListening(true);
      const emitter = new NativeEventEmitter(NativeModules.RCTVoice);
      const sub = emitter.addListener('onSpeechResults', (event: {value?: string[]}) => {
        const resultText = event?.value?.[0]?.trim() ?? '';
        sub.remove();
        stopSingleUtteranceMic().catch(() => undefined);
        if (resultText) {
          setTextInput(resultText);
          const glosses = resolveSpanishToInstalledGlosses(
            resultText,
            installedSigns,
            installedPhrases,
          );
          playGlossSequence(glosses, resultText);
        }
      });
      nativeVoice.startSpeech('es-CO', {EXTRA_MAX_RESULTS: 1}, error => {
        if (error) {
          sub.remove();
          stopSingleUtteranceMic().catch(() => undefined);
        }
      });
      return;
    }

    if (iosSpeech) {
      const status = await iosSpeech.getPermissionsStatus?.() ?? 'granted';
      if (status !== 'granted') {
        const nextStatus = await iosSpeech.requestPermissions?.() ?? 'denied';
        if (nextStatus !== 'granted') return;
      }
      listeningRef.current = true;
      setListening(true);
      const emitter = new NativeEventEmitter(NativeModules.VozualSpeechRecognizer);
      const sub = emitter.addListener('onSpeechResult', (event: {text?: string; isFinal?: boolean}) => {
        if (!event?.isFinal) return;
        const resultText = event.text?.trim() ?? '';
        sub.remove();
        stopSingleUtteranceMic().catch(() => undefined);
        if (resultText) {
          setTextInput(resultText);
          const glosses = resolveSpanishToInstalledGlosses(
            resultText,
            installedSigns,
            installedPhrases,
          );
          playGlossSequence(glosses, resultText);
        }
      });
      await iosSpeech.start('es-CO', {singleUtterance: true});
    }
  }, [installedPhrases, installedSigns, playGlossSequence, stopSingleUtteranceMic, t]);

  const currentClip = activeGlosses[currentIndex] ?? '';

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      testID="speak-to-deaf-screen">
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

      <Pressable
        testID="speak-mic-button"
        style={[styles.micButton, listening && styles.micButtonActive]}
        onPress={() => {
          handleToggleMic().catch(() => undefined);
        }}>
        <View style={styles.inlineRow}>
          {listening ? <StopIcon color="#FFFFFF" /> : <MicIcon color="#0F172A" />}
          <Text style={[styles.micButtonText, listening && styles.micButtonTextActive]}>
            {listening ? t('speak.micListening') : t('speak.micTapToSpeak')}
          </Text>
        </View>
      </Pressable>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  content: {
    padding: 16,
    paddingBottom: 24,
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
    marginTop: 12,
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
