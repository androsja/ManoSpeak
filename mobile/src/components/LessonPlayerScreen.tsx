import React, {useMemo, useState} from 'react';
import {Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {useI18n} from '../i18n/I18n';
import type {
  LearningExercise,
  LearningLesson,
} from '../services/LearningCurriculumService';
import {SkeletalAvatar} from './SkeletalAvatar';

type Props = {
  lesson: LearningLesson;
  initialRealSpeed?: boolean;
  onComplete: (result: {
    lesson: LearningLesson;
    practicedGlosses: string[];
    builtPhrase: boolean;
    realSpeed: boolean;
  }) => void;
  onClose: () => void;
};

export const LessonPlayerScreen: React.FC<Props> = ({
  lesson,
  initialRealSpeed = false,
  onComplete,
  onClose,
}) => {
  const {t} = useI18n();
  const [queue, setQueue] = useState<LearningExercise[]>(lesson.exercises);
  const [cursor, setCursor] = useState(0);
  const [clipIndex, setClipIndex] = useState(0);
  const [playbackId, setPlaybackId] = useState(1);
  const [speed, setSpeed] = useState<number>(initialRealSpeed ? 1.25 : 1);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [sequenceChoice, setSequenceChoice] = useState<string[]>([]);
  const [selectedPairGloss, setSelectedPairGloss] = useState<string | null>(null);
  const [matchedGlosses, setMatchedGlosses] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<'none' | 'correct' | 'retry'>('none');
  const [builtPhrase, setBuiltPhrase] = useState(false);

  const exercise = queue[cursor];
  const currentClip = exercise?.glossSequence[clipIndex] ?? '';

  const sequenceBank = useMemo(() => {
    if (!exercise || exercise.type !== 'build_sequence') return [];
    return [...exercise.glossSequence].sort();
  }, [exercise]);

  if (!exercise) {
    return null;
  }

  const resetExerciseUi = () => {
    setClipIndex(0);
    setPlaybackId(id => id + 1);
    setSelectedOption(null);
    setSequenceChoice([]);
    setSelectedPairGloss(null);
    setMatchedGlosses([]);
    setFeedback('none');
  };

  const advanceNext = (wasPhraseBuilt = false) => {
    const nextBuilt = builtPhrase || wasPhraseBuilt;
    if (wasPhraseBuilt) setBuiltPhrase(true);

    if (cursor + 1 >= queue.length) {
      onComplete({
        lesson,
        practicedGlosses: lesson.glosses,
        builtPhrase: nextBuilt,
        realSpeed: speed >= 1.25,
      });
      return;
    }
    setCursor(c => c + 1);
    resetExerciseUi();
  };

  const handleCheck = () => {
    if (exercise.type === 'discover' || exercise.type === 'mirror_practice') {
      advanceNext(false);
      return;
    }

    if (feedback === 'correct') {
      advanceNext(exercise.type === 'build_sequence');
      return;
    }

    if (feedback === 'retry') {
      // Non-punitive: re-queue at the end of the lesson instead of locking out with hearts.
      setQueue(q => [...q, exercise]);
      advanceNext(false);
      return;
    }

    if (exercise.type === 'recognize_meaning') {
      setFeedback(selectedOption === exercise.promptSpanish ? 'correct' : 'retry');
      return;
    }

    if (exercise.type === 'build_sequence') {
      const ok =
        sequenceChoice.length === exercise.glossSequence.length &&
        sequenceChoice.every((g, idx) => g === exercise.glossSequence[idx]);
      setFeedback(ok ? 'correct' : 'retry');
      return;
    }

    if (exercise.type === 'match_pairs') {
      const allMatched = (exercise.pairs ?? []).every(p => matchedGlosses.includes(p.gloss));
      setFeedback(allMatched ? 'correct' : 'retry');
    }
  };

  const handleSelectPairSpanish = (spanish: string) => {
    if (!selectedPairGloss || !exercise.pairs) return;
    const match = exercise.pairs.find(
      p => p.gloss === selectedPairGloss && p.spanish === spanish,
    );
    if (match && !matchedGlosses.includes(match.gloss)) {
      const next = [...matchedGlosses, match.gloss];
      setMatchedGlosses(next);
      setSelectedPairGloss(null);
      if (next.length === exercise.pairs.length) {
        setFeedback('correct');
      }
    } else {
      setSelectedPairGloss(null);
    }
  };

  const promptTitle =
    exercise.type === 'discover'
      ? t('lesson.discoverPrompt')
      : exercise.type === 'recognize_meaning'
      ? t('lesson.recognizePrompt')
      : exercise.type === 'build_sequence'
      ? t('lesson.sequencePrompt')
      : t('lesson.pairsPrompt');

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      testID="lesson-player-screen">
      <View style={styles.topBar}>
        <Pressable testID="lesson-close-button" onPress={onClose} style={styles.closeBtn}>
          <Text style={styles.closeText}>✕</Text>
        </Pressable>
        <Text style={styles.progressText}>
          {cursor + 1} / {queue.length}
        </Text>
        <View style={styles.speedRow}>
          <Pressable
            testID="lesson-speed-toggle"
            style={styles.smallChip}
            onPress={() => setSpeed(s => (s === 0.5 ? 1 : 0.5))}>
            <Text style={styles.smallChipText}>{speed === 0.5 ? '1.0x' : '0.5x'}</Text>
          </Pressable>
          <Pressable
            testID="lesson-repeat-button"
            style={styles.smallChip}
            onPress={() => {
              setClipIndex(0);
              setPlaybackId(id => id + 1);
            }}>
            <Text style={styles.smallChipText}>🔁</Text>
          </Pressable>
        </View>
      </View>

      <Text style={styles.promptTitle}>{promptTitle}</Text>

      <View style={styles.avatarBox}>
        <SkeletalAvatar
          clip={currentClip}
          playbackId={playbackId}
          playbackSpeed={speed}
          paused={false}
          continuePhrase={clipIndex < exercise.glossSequence.length - 1}
          avatarZoom={1}
          renderMode="rigged"
          onClipEnd={() => {
            if (clipIndex < exercise.glossSequence.length - 1) {
              setClipIndex(i => i + 1);
              setPlaybackId(id => id + 1);
            }
          }}
        />
      </View>

      {exercise.type === 'discover' && (
        <View style={styles.discoverCard} testID="lesson-discover-card">
          <Text style={styles.discoverGloss}>{exercise.targetGloss}</Text>
          <Text style={styles.discoverSpanish}>{exercise.promptSpanish}</Text>
          {exercise.facialCue && (
            <View style={styles.facialCuePill} testID="lesson-facial-cue">
              <Text style={styles.facialCueText}>
                😊 {t('lesson.facialCueLabel')} {exercise.facialCue}
              </Text>
            </View>
          )}
        </View>
      )}

      {exercise.type === 'recognize_meaning' && (
        <View style={styles.optionsList}>
          {(exercise.options ?? []).map((option, idx) => (
            <Pressable
              key={option}
              testID={`lesson-option-${idx}`}
              style={[
                styles.optionBtn,
                selectedOption === option && styles.optionBtnSelected,
              ]}
              onPress={() => setSelectedOption(option)}>
              <Text style={styles.optionText}>{option}</Text>
            </Pressable>
          ))}
        </View>
      )}

      {exercise.type === 'build_sequence' && (
        <View style={styles.sequenceBox}>
          <Text style={styles.sequencePrompt}>{exercise.promptSpanish}</Text>
          <View style={styles.chosenRow}>
            {sequenceChoice.map((gloss, idx) => (
              <View key={`${gloss}-${idx}`} style={styles.chosenChip}>
                <Text style={styles.chosenChipText}>{gloss}</Text>
              </View>
            ))}
          </View>
          <View style={styles.bankRow}>
            {sequenceBank.map((gloss, idx) => (
              <Pressable
                key={`${gloss}-bank-${idx}`}
                testID={`lesson-seq-chip-${idx}`}
                style={styles.bankChip}
                onPress={() => setSequenceChoice(prev => [...prev, gloss])}>
                <Text style={styles.bankChipText}>{gloss}</Text>
              </Pressable>
            ))}
            <Pressable
              testID="lesson-seq-clear"
              style={styles.clearChip}
              onPress={() => setSequenceChoice([])}>
              <Text style={styles.clearChipText}>{t('lesson.clearSequence')}</Text>
            </Pressable>
          </View>
        </View>
      )}

      {exercise.type === 'match_pairs' && (
        <View style={styles.pairsGrid}>
          <View style={styles.pairsCol}>
            {(exercise.pairs ?? []).map(pair => {
              const matched = matchedGlosses.includes(pair.gloss);
              return (
                <Pressable
                  key={pair.gloss}
                  testID={`lesson-pair-gloss-${pair.gloss}`}
                  disabled={matched}
                  style={[
                    styles.pairBtn,
                    selectedPairGloss === pair.gloss && styles.optionBtnSelected,
                    matched && styles.pairMatched,
                  ]}
                  onPress={() => setSelectedPairGloss(pair.gloss)}>
                  <Text style={styles.optionText}>{pair.gloss}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.pairsCol}>
            {(exercise.pairs ?? []).map(pair => {
              const matched = matchedGlosses.includes(pair.gloss);
              return (
                <Pressable
                  key={pair.spanish}
                  testID={`lesson-pair-spanish-${pair.gloss}`}
                  disabled={matched}
                  style={[styles.pairBtn, matched && styles.pairMatched]}
                  onPress={() => handleSelectPairSpanish(pair.spanish)}>
                  <Text style={styles.optionText}>{pair.spanish}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}

      {feedback !== 'none' && (
        <Text
          testID="lesson-feedback"
          style={[
            styles.feedbackText,
            feedback === 'correct' ? styles.feedbackOk : styles.feedbackRetry,
          ]}>
          {feedback === 'correct' ? t('lesson.correctHint') : t('lesson.retryHint')}
        </Text>
      )}

      <Pressable
        testID="lesson-primary-action"
        style={styles.primaryBtn}
        onPress={handleCheck}>
        <Text style={styles.primaryBtnText}>
          {exercise.type === 'discover' || feedback !== 'none'
            ? t('lesson.continue')
            : t('lesson.check')}
        </Text>
      </Pressable>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#0F172A'},
  content: {padding: 16, paddingBottom: 28},
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  closeBtn: {padding: 6},
  closeText: {color: '#CBD5E1', fontSize: 18, fontWeight: '700'},
  progressText: {color: '#94A3B8', fontSize: 13, fontWeight: '700'},
  speedRow: {flexDirection: 'row', gap: 6},
  smallChip: {
    backgroundColor: '#1E293B',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  smallChipText: {color: '#E2E8F0', fontSize: 12, fontWeight: '700'},
  promptTitle: {color: '#F8FAFC', fontSize: 18, fontWeight: '800', marginTop: 10},
  avatarBox: {
    height: 210,
    marginVertical: 12,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#111C33',
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  discoverCard: {
    backgroundColor: '#1E293B',
    borderRadius: 14,
    padding: 14,
    alignItems: 'center',
  },
  discoverGloss: {color: '#38BDF8', fontSize: 20, fontWeight: '800'},
  discoverSpanish: {color: '#F8FAFC', fontSize: 16, fontWeight: '600', marginTop: 4},
  facialCuePill: {
    marginTop: 10,
    backgroundColor: '#0C4A6E',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  facialCueText: {color: '#BAE6FD', fontSize: 12, fontWeight: '600'},
  optionsList: {gap: 8},
  optionBtn: {
    backgroundColor: '#1E293B',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#334155',
  },
  optionBtnSelected: {borderColor: '#38BDF8', backgroundColor: '#0C4A6E'},
  optionText: {color: '#F8FAFC', fontSize: 14, fontWeight: '600'},
  sequenceBox: {gap: 10},
  sequencePrompt: {color: '#E2E8F0', fontSize: 15, fontWeight: '700'},
  chosenRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    minHeight: 40,
    backgroundColor: '#111C33',
    borderRadius: 12,
    padding: 8,
  },
  chosenChip: {
    backgroundColor: '#0EA5E9',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  chosenChipText: {color: '#0F172A', fontWeight: '800', fontSize: 12},
  bankRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  bankChip: {
    backgroundColor: '#1E293B',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  bankChipText: {color: '#F8FAFC', fontWeight: '700', fontSize: 13},
  clearChip: {
    backgroundColor: '#334155',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  clearChipText: {color: '#CBD5E1', fontSize: 12, fontWeight: '600'},
  pairsGrid: {flexDirection: 'row', gap: 10},
  pairsCol: {flex: 1, gap: 8},
  pairBtn: {
    backgroundColor: '#1E293B',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#334155',
  },
  pairMatched: {opacity: 0.45, borderColor: '#34D399'},
  feedbackText: {marginTop: 12, fontSize: 14, fontWeight: '700', textAlign: 'center'},
  feedbackOk: {color: '#34D399'},
  feedbackRetry: {color: '#FBBF24'},
  primaryBtn: {
    marginTop: 16,
    backgroundColor: '#0EA5E9',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryBtnText: {color: '#0F172A', fontSize: 15, fontWeight: '800'},
});
