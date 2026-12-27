import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {useI18n} from '../i18n/I18n';

type Props = {
  practicedCount: number;
  streakDays: number;
  onUseInSpeak: () => void;
  onBackToLearn: () => void;
};

export const LessonSummaryScreen: React.FC<Props> = ({
  practicedCount,
  streakDays,
  onUseInSpeak,
  onBackToLearn,
}) => {
  const {t} = useI18n();

  return (
    <View style={styles.container} testID="lesson-summary-screen">
      <Text style={styles.emoji}>🎉</Text>
      <Text style={styles.title}>{t('summary.title')}</Text>
      <Text style={styles.stat}>{t('summary.signsPracticed', {count: practicedCount})}</Text>
      <Text style={styles.stat}>🔥 {t('summary.streak', {days: streakDays})}</Text>

      <Pressable
        testID="summary-use-in-speak"
        style={styles.primaryBtn}
        onPress={onUseInSpeak}>
        <Text style={styles.primaryBtnText}>{t('summary.useInSpeak')}</Text>
      </Pressable>

      <Pressable
        testID="summary-back-to-learn"
        style={styles.secondaryBtn}
        onPress={onBackToLearn}>
        <Text style={styles.secondaryBtnText}>{t('summary.backToLearn')}</Text>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F172A',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  emoji: {fontSize: 48, marginBottom: 12},
  title: {color: '#F8FAFC', fontSize: 24, fontWeight: '800', marginBottom: 10},
  stat: {color: '#BAE6FD', fontSize: 15, fontWeight: '600', marginBottom: 6},
  primaryBtn: {
    marginTop: 22,
    width: '100%',
    backgroundColor: '#0EA5E9',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryBtnText: {color: '#0F172A', fontSize: 15, fontWeight: '800'},
  secondaryBtn: {
    marginTop: 10,
    width: '100%',
    backgroundColor: '#1E293B',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  secondaryBtnText: {color: '#E2E8F0', fontSize: 15, fontWeight: '700'},
});
