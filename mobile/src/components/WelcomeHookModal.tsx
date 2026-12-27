import React, {useState} from 'react';
import {Modal, Pressable, StyleSheet, Text, View} from 'react-native';
import {useI18n} from '../i18n/I18n';
import {logBreadcrumb} from '../services/AnalyticsService';
import {recordNonFatalError} from '../services/CrashlyticsService';
import {SkeletalAvatar} from './SkeletalAvatar';
import type {VozualMode} from './ThreeModeTabBar';

const WELCOME_HOOK_FILE = 'vozual-welcome-hook-v1.json';

type LocalFileSystem = {
  DocumentDirectoryPath: string;
  readFile: (path: string, encoding: string) => Promise<string>;
  writeFile: (path: string, contents: string, encoding: string) => Promise<void>;
};

function localFileSystem(): LocalFileSystem {
  return require('react-native-fs') as LocalFileSystem;
}

function welcomeHookPath(): string {
  return `${localFileSystem().DocumentDirectoryPath}/${WELCOME_HOOK_FILE}`;
}

export async function hasSeenWelcomeHook(): Promise<boolean> {
  try {
    const raw = await localFileSystem().readFile(welcomeHookPath(), 'utf8');
    const parsed = JSON.parse(raw) as {seen?: unknown};
    return parsed.seen === true;
  } catch {
    return false;
  }
}

export async function markWelcomeHookSeen(): Promise<void> {
  try {
    await localFileSystem().writeFile(
      welcomeHookPath(),
      JSON.stringify({seen: true, seenAt: new Date().toISOString()}),
      'utf8',
    );
  } catch (error) {
    recordNonFatalError('learning', error, {stage: 'mark_welcome_seen'});
  }
}

type Props = {
  visible: boolean;
  onSelectMode: (mode: VozualMode) => void;
  onSkip: () => void;
};

export const WelcomeHookModal: React.FC<Props> = ({visible, onSelectMode, onSkip}) => {
  const {t} = useI18n();
  const [playbackId, setPlaybackId] = useState(1);

  return (
    <Modal visible={visible} animationType="fade" transparent={false} onRequestClose={onSkip}>
      <View style={styles.container} testID="welcome-hook-modal">
        <View style={styles.topRow}>
          <Text style={styles.brand}>VOZUAL</Text>
          <Pressable
            testID="welcome-hook-skip"
            accessibilityRole="button"
            onPress={onSkip}
            style={styles.skipButton}>
            <Text style={styles.skipText}>{t('welcome.skip')}</Text>
          </Pressable>
        </View>

        <View style={styles.avatarBox}>
          <SkeletalAvatar
            clip="HOLA"
            playbackId={playbackId}
            playbackSpeed={1}
            paused={!visible}
            continuePhrase={false}
            avatarZoom={1}
            renderMode="rigged"
            onClipEnd={() => setPlaybackId(id => id + 1)}
          />
        </View>

        <Text style={styles.title}>{t('welcome.greetingTitle')}</Text>
        <Text style={styles.subtitle}>{t('welcome.greetingSubtitle')}</Text>

        <View style={styles.actions}>
          <Pressable
            testID="welcome-choice-learn"
            style={[styles.choiceButton, styles.choicePrimary]}
            onPress={() => {
              logBreadcrumb('welcome_hook_action', {action: 'select_mode'});
              onSelectMode('learn');
            }}>
            <Text style={styles.choiceTitle}>🎓 {t('welcome.optionLearnTitle')}</Text>
            <Text style={styles.choiceDetail}>{t('welcome.optionLearnDetail')}</Text>
          </Pressable>

          <Pressable
            testID="welcome-choice-speak"
            style={styles.choiceButton}
            onPress={() => onSelectMode('speak')}>
            <Text style={styles.choiceTitle}>💬 {t('welcome.optionSpeakTitle')}</Text>
            <Text style={styles.choiceDetail}>{t('welcome.optionSpeakDetail')}</Text>
          </Pressable>

          <Pressable
            testID="welcome-choice-listen"
            style={styles.choiceButton}
            onPress={() => onSelectMode('listen')}>
            <Text style={styles.choiceTitle}>👂 {t('welcome.optionListenTitle')}</Text>
            <Text style={styles.choiceDetail}>{t('welcome.optionListenDetail')}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F172A',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 24,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brand: {
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  skipButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: '#1E293B',
  },
  skipText: {
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: '600',
  },
  avatarBox: {
    height: 220,
    marginVertical: 14,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#111C33',
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  title: {
    color: '#F8FAFC',
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
  subtitle: {
    color: '#94A3B8',
    fontSize: 14,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 16,
  },
  actions: {
    gap: 10,
  },
  choiceButton: {
    backgroundColor: '#1E293B',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: '#334155',
  },
  choicePrimary: {
    backgroundColor: '#0C4A6E',
    borderColor: '#38BDF8',
  },
  choiceTitle: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '700',
  },
  choiceDetail: {
    color: '#CBD5E1',
    fontSize: 12,
    marginTop: 2,
  },
});
