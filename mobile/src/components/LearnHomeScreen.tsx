import React, {useMemo, useState} from 'react';
import {Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {useI18n} from '../i18n/I18n';
import {logBreadcrumb} from '../services/AnalyticsService';
import {
  buildDailyChallengeLesson,
  buildDynamicCurriculum,
  buildNovedadesLesson,
  buildSmartReviewLesson,
  type LearningLesson,
} from '../services/LearningCurriculumService';
import {
  toUtcDateKey,
  type LearningMilestoneId,
  type LearningProgressState,
} from '../services/LearningProgressService';
import type {InstalledPhrase, InstalledSign} from '../services/SignLanguageService';

type Props = {
  installedSigns: readonly InstalledSign[];
  installedPhrases: readonly InstalledPhrase[];
  progress: LearningProgressState;
  hasAccount: boolean;
  dailyChallengeFirst?: boolean;
  onStartLesson: (lesson: LearningLesson, options: {realSpeed: boolean}) => void;
  onOpenDictionary: () => void;
  onOpenHandGuide?: () => void;
  onOpenAccount?: () => void;
};

const MILESTONE_LABELS: Record<LearningMilestoneId, string> = {
  first_greeting: 'Primer saludo',
  ten_signs_mastered: '10 señas',
  first_phrase_built: 'Primera frase',
  seven_day_streak: '7 días seguidos',
  novedades_explorer: 'Explorador',
};

export const LearnHomeScreen: React.FC<Props> = ({
  installedSigns,
  installedPhrases,
  progress,
  hasAccount,
  dailyChallengeFirst = true,
  onStartLesson,
  onOpenDictionary,
  onOpenHandGuide,
  onOpenAccount,
}) => {
  const {locale, t} = useI18n();
  const [realSpeed, setRealSpeed] = useState(false);

  const todayKey = toUtcDateKey();
  const units = useMemo(
    () => buildDynamicCurriculum(installedSigns, installedPhrases),
    [installedPhrases, installedSigns],
  );
  const novedadesLesson = useMemo(
    () => buildNovedadesLesson(installedSigns, installedPhrases),
    [installedPhrases, installedSigns],
  );
  const dailyLesson = useMemo(
    () => buildDailyChallengeLesson(installedSigns, installedPhrases, todayKey),
    [installedPhrases, installedSigns, todayKey],
  );
  const weakGlosses = useMemo(
    () =>
      Object.entries(progress.signMastery)
        .filter(([, record]) => record.status !== 'mastered')
        .map(([gloss]) => gloss),
    [progress.signMastery],
  );
  const smartReviewLesson = useMemo(
    () => buildSmartReviewLesson(installedSigns, installedPhrases, weakGlosses),
    [installedPhrases, installedSigns, weakGlosses],
  );

  const masteredCount = useMemo(
    () =>
      Object.values(progress.signMastery).filter(item => item.status === 'mastered').length,
    [progress.signMastery],
  );
  const dailyDone = progress.dailyChallengeCompletedDate === todayKey;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      testID="learn-home-screen">
      <View style={styles.headerRow}>
        <Text style={styles.title}>{t('learn.title')}</Text>
        <View style={styles.metricsRow}>
          <View style={styles.metricBadge}>
            <Text style={styles.metricText}>
              🔥 {t('learn.streakDays', {days: progress.streakDays})}
            </Text>
          </View>
          <View style={styles.metricBadge}>
            <Text style={styles.metricText}>
              {t('learn.masteredRatio', {
                mastered: masteredCount,
                total: installedSigns.length,
              })}
            </Text>
          </View>
        </View>
      </View>

      <Pressable
        testID="learn-cloud-status"
        style={styles.cloudPill}
        onPress={hasAccount ? undefined : onOpenAccount}>
        <Text style={styles.cloudText}>
          {hasAccount ? t('learn.cloudSaved') : t('learn.cloudPrompt')}
        </Text>
      </Pressable>

      {novedadesLesson && (
        <Pressable
          testID="learn-novedades-card"
          style={styles.novedadesCard}
          onPress={() => {
            logBreadcrumb('lesson_started', {
              unit_id: novedadesLesson.unitId,
              real_speed: realSpeed,
              is_daily: false,
              is_novedades: true,
            });
            onStartLesson(novedadesLesson, {realSpeed});
          }}>
          <Text style={styles.novedadesTitle}>
            {t('learn.novedadesTitle', {count: novedadesLesson.glosses.length})}
          </Text>
          <Text style={styles.novedadesSubtitle}>{t('learn.novedadesSubtitle')}</Text>
        </Pressable>
      )}

      {dailyChallengeFirst && dailyLesson && (
        <Pressable
          testID="learn-daily-card"
          style={[styles.dailyCard, dailyDone && styles.dailyCardDone]}
          onPress={() => {
            logBreadcrumb('lesson_started', {
              unit_id: dailyLesson.unitId,
              real_speed: realSpeed,
              is_daily: true,
              is_novedades: false,
            });
            onStartLesson(dailyLesson, {realSpeed});
          }}>
          <Text style={styles.dailyTitle}>
            {dailyDone ? t('learn.dailyDone') : t('learn.dailyTitle')}
          </Text>
          <Text style={styles.dailySubtitle}>{dailyLesson.titleKey}</Text>
        </Pressable>
      )}

      <View style={styles.toolsGrid}>
        <Pressable
          testID="learn-open-dictionary"
          style={styles.toolButton}
          onPress={onOpenDictionary}>
          <Text style={styles.toolButtonText}>{t('learn.dictionary')}</Text>
        </Pressable>
        {onOpenHandGuide && (
          <Pressable
            testID="learn-open-hand-guide"
            style={styles.toolButton}
            onPress={onOpenHandGuide}>
            <Text style={styles.toolButtonText}>{t('learn.handGuide')}</Text>
          </Pressable>
        )}
        {smartReviewLesson && (
          <Pressable
            testID="learn-smart-review"
            style={styles.toolButton}
            onPress={() => onStartLesson(smartReviewLesson, {realSpeed})}>
            <Text style={styles.toolButtonText}>{t('learn.smartReview')}</Text>
          </Pressable>
        )}
        <Pressable
          testID="learn-real-speed-toggle"
          style={[styles.toolButton, realSpeed && styles.toolButtonActive]}
          onPress={() => setRealSpeed(v => !v)}>
          <Text style={styles.toolButtonText}>{t('learn.realSpeed')}</Text>
        </Pressable>
      </View>

      {!dailyChallengeFirst && dailyLesson && (
        <Pressable
          testID="learn-daily-card"
          style={[styles.dailyCard, dailyDone && styles.dailyCardDone]}
          onPress={() => {
            logBreadcrumb('lesson_started', {
              unit_id: dailyLesson.unitId,
              real_speed: realSpeed,
              is_daily: true,
              is_novedades: false,
            });
            onStartLesson(dailyLesson, {realSpeed});
          }}>
          <Text style={styles.dailyTitle}>
            {dailyDone ? t('learn.dailyDone') : t('learn.dailyTitle')}
          </Text>
          <Text style={styles.dailySubtitle}>{dailyLesson.titleKey}</Text>
        </Pressable>
      )}

      {progress.unlockedMilestones.length > 0 && (
        <View style={styles.milestonesCard} testID="learn-milestones">
          <Text style={styles.sectionTitle}>{t('learn.milestonesTitle')}</Text>
          <View style={styles.milestoneRow}>
            {progress.unlockedMilestones.map(id => (
              <View key={id} style={styles.milestoneChip}>
                <Text style={styles.milestoneText}>🏆 {MILESTONE_LABELS[id]}</Text>
              </View>
            ))}
          </View>
        </View>
      )}

      <Text style={styles.sectionTitle}>{t('learn.pathTitle')}</Text>
      {units.map(unit => {
        const unitMastered = unit.signs.filter(
          sign => progress.signMastery[sign.gloss]?.status === 'mastered',
        ).length;
        const firstPending =
          unit.lessons.find(l => !progress.completedLessonIds.includes(l.id)) ??
          unit.lessons[0];

        return (
          <View key={unit.id} style={styles.unitCard} testID={`learn-unit-${unit.id}`}>
            <View style={styles.unitHeader}>
              <Text style={styles.unitTitle}>
                {locale === 'en-US' ? unit.titleEn : unit.titleEs}
              </Text>
              <Text style={styles.unitCounter}>
                {unitMastered}/{unit.signs.length}
              </Text>
            </View>
            <Text style={styles.unitPreview} numberOfLines={1}>
              {unit.signs.slice(0, 5).map(s => s.gloss).join(' · ')}
            </Text>
            {firstPending && (
              <Pressable
                testID={`learn-start-${unit.id}`}
                style={styles.unitButton}
                onPress={() => {
                  logBreadcrumb('lesson_started', {
                    unit_id: unit.id,
                    real_speed: realSpeed,
                    is_daily: false,
                    is_novedades: false,
                  });
                  onStartLesson(firstPending, {realSpeed});
                }}>
                <Text style={styles.unitButtonText}>
                  {t('learn.startLesson')} · {firstPending.titleKey}
                </Text>
              </Pressable>
            )}
          </View>
        );
      })}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#0F172A'},
  content: {padding: 16, paddingBottom: 28},
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {color: '#F8FAFC', fontSize: 22, fontWeight: '800'},
  metricsRow: {flexDirection: 'row', gap: 8},
  metricBadge: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  metricText: {color: '#F8FAFC', fontSize: 12, fontWeight: '700'},
  cloudPill: {
    alignSelf: 'flex-start',
    marginTop: 8,
    backgroundColor: '#111C33',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  cloudText: {color: '#94A3B8', fontSize: 12, fontWeight: '600'},
  novedadesCard: {
    marginTop: 12,
    backgroundColor: '#1E1B4B',
    borderColor: '#818CF8',
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
  },
  novedadesTitle: {color: '#E0E7FF', fontSize: 15, fontWeight: '800'},
  novedadesSubtitle: {color: '#C7D2FE', fontSize: 12, marginTop: 2},
  dailyCard: {
    marginTop: 12,
    backgroundColor: '#0C4A6E',
    borderColor: '#38BDF8',
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
  },
  dailyCardDone: {backgroundColor: '#064E3B', borderColor: '#34D399'},
  dailyTitle: {color: '#F8FAFC', fontSize: 15, fontWeight: '800'},
  dailySubtitle: {color: '#BAE6FD', fontSize: 13, marginTop: 2},
  toolsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  toolButton: {
    backgroundColor: '#1E293B',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: '#334155',
  },
  toolButtonActive: {backgroundColor: '#0C4A6E', borderColor: '#38BDF8'},
  toolButtonText: {color: '#E2E8F0', fontSize: 12, fontWeight: '700'},
  milestonesCard: {marginTop: 14},
  milestoneRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 6},
  milestoneChip: {
    backgroundColor: '#1E293B',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  milestoneText: {color: '#FDE68A', fontSize: 12, fontWeight: '600'},
  sectionTitle: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '800',
    marginTop: 16,
    marginBottom: 8,
    letterSpacing: 0.6,
  },
  unitCard: {
    backgroundColor: '#1E293B',
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#334155',
  },
  unitHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  unitTitle: {color: '#F8FAFC', fontSize: 16, fontWeight: '800'},
  unitCounter: {color: '#38BDF8', fontSize: 13, fontWeight: '700'},
  unitPreview: {color: '#94A3B8', fontSize: 12, marginTop: 4, marginBottom: 10},
  unitButton: {
    backgroundColor: '#0EA5E9',
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  unitButtonText: {color: '#0F172A', fontSize: 14, fontWeight: '800'},
});
