import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {useI18n} from '../i18n/I18n';
import type {AppAccessConfig} from '../services/AppAccessConfigService';
import {formatAccessDuration} from '../services/AccessTimeFormatter';

export type AccessGuideStage = 'guest' | 'trial' | 'free' | 'plus';

export type AccessGuideConfig = Pick<AppAccessConfig,
  'monetizationEnabled' | 'quotaEnforcementEnabled' | 'accessPolicyTestMode'
  | 'freeTrialDays' | 'freeTrialMinutes' | 'freeDailyMinutes'
  | 'freeDailySignPreviewLimit' | 'trialDailySignPreviewLimit'>;

type RouteStop = {
  id: AccessGuideStage;
  marker: string;
  title: string;
  detail: string;
};

function GuideStop({
  marker,
  title,
  detail,
  current,
  currentLabel,
  last,
}: RouteStop & {current: boolean; currentLabel: string; last: boolean}) {
  return (
    <View style={styles.stopRow}>
      <View style={styles.rail}>
        <View style={[styles.marker, current && styles.markerCurrent]}>
          <Text style={[styles.markerText, current && styles.markerTextCurrent]}>{marker}</Text>
        </View>
        {!last && <View style={styles.railLine} />}
      </View>
      <View style={[styles.stopCard, current && styles.stopCardCurrent]}>
        <View style={styles.stopHeading}>
          <Text style={[styles.stopTitle, current && styles.stopTitleCurrent]}>{title}</Text>
          {current && (
            <View style={styles.currentPill}>
              <Text style={styles.currentPillText}>{currentLabel}</Text>
            </View>
          )}
        </View>
        <Text style={styles.detail}>{detail}</Text>
      </View>
    </View>
  );
}

/** Shared explanation; durations always follow the active access configuration. */
export function AccessPolicyGuide({
  config,
  currentStage,
}: {config: AccessGuideConfig; currentStage?: AccessGuideStage}) {
  const {t} = useI18n();
  const dailyTime = formatAccessDuration(config.freeDailyMinutes * 60, t);
  const values = {
    trialDays: config.freeTrialDays,
    dailyTime,
    signPreviewLimit: config.freeDailySignPreviewLimit,
    trialSignPreviewLimit: config.trialDailySignPreviewLimit,
  };
  const limitsEnabled = config.monetizationEnabled && config.quotaEnforcementEnabled;
  const hasTrial = config.freeTrialDays > 0;
  const stops: RouteStop[] = [];

  if (config.accessPolicyTestMode) {
    stops.push({
      id: currentStage === 'trial' ? 'trial' : 'free',
      marker: 'T',
      title: t('settings.accessTestBadge'),
      detail: t('playBilling.trialAndQuotaTest', {
        trialMinutes: config.freeTrialMinutes,
        dailyTime,
        signPreviewLimit: currentStage === 'trial'
          ? config.trialDailySignPreviewLimit
          : config.freeDailySignPreviewLimit,
      }),
    });
  } else if (!limitsEnabled) {
    stops.push({
      id: 'guest',
      marker: '∞',
      title: t('accessGuide.unlimitedTitle'),
      detail: t('accessGuide.unlimitedDetail'),
    });
  } else {
    stops.push({
      id: 'guest',
      marker: '01',
      title: t('accessGuide.guestTitle'),
    detail: t('accessGuide.guestDetail', values),
    });
    if (hasTrial) {
      stops.push({
        id: 'trial',
        marker: String(config.freeTrialDays),
        title: t('accessGuide.trialTitle', values),
        detail: t('accessGuide.trialDetail', values),
      });
    }
    stops.push({
      id: 'free',
      marker: '02',
      title: t(hasTrial ? 'accessGuide.dailyAfterTrialTitle' : 'accessGuide.dailyTitle', values),
      detail: t('accessGuide.dailyDetail', values),
    });
  }
  stops.push({
    id: 'plus',
    marker: '∞',
    title: 'VOZUAL Plus',
    detail: t('accessGuide.plusDetail'),
  });

  return (
    <View testID="access-policy-guide" style={styles.container}>
      <Text accessibilityRole="header" style={styles.title}>{t('accessGuide.title')}</Text>
      <Text style={styles.intro}>{t('accessGuide.intro')}</Text>
      <View style={styles.route}>
        {stops.map((stop, index) => (
          <GuideStop
            key={stop.id}
            {...stop}
            current={currentStage === stop.id}
            currentLabel={t('accessGuide.currentStage')}
            last={index === stops.length - 1}
          />
        ))}
      </View>
      {limitsEnabled && (
        <View style={styles.notes}>
          {!config.accessPolicyTestMode && <Text style={styles.note}>{t('settings.minuteExplanation')}</Text>}
          <Text style={styles.note}>{t('accessGuide.signPreviewExplanation')}</Text>
          {hasTrial && !config.accessPolicyTestMode && <Text style={styles.note}>{t('accessGuide.accountDetail')}</Text>}
        </View>
      )}
      <Text style={styles.noCharge}>{t('accessGuide.noCharge')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {gap: 12},
  title: {color: '#F7F9FC', fontSize: 22, lineHeight: 28, fontWeight: '900'},
  intro: {color: '#B9CCDB', fontSize: 14, lineHeight: 20},
  route: {marginTop: 4},
  stopRow: {flexDirection: 'row', alignItems: 'stretch', gap: 10},
  rail: {width: 30, alignItems: 'center', paddingTop: 12},
  marker: {width: 28, height: 28, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: '#142B3C', borderWidth: 1, borderColor: '#426078'},
  markerCurrent: {backgroundColor: '#69DDD9', borderColor: '#B2FFF4', shadowColor: '#69DDD9', shadowOpacity: 0.45, shadowRadius: 8, elevation: 4},
  markerText: {color: '#C4D1DE', fontSize: 10, fontWeight: '900'},
  markerTextCurrent: {color: '#07111F'},
  railLine: {flex: 1, width: 2, minHeight: 15, marginTop: 5, backgroundColor: '#31506A'},
  stopCard: {flex: 1, marginBottom: 10, paddingHorizontal: 13, paddingVertical: 12, borderRadius: 15, backgroundColor: '#071829', borderWidth: 1, borderColor: '#31506A'},
  stopCardCurrent: {backgroundColor: '#0D2A38', borderColor: '#3B9E9E', shadowColor: '#38C9C0', shadowOpacity: 0.14, shadowRadius: 10, elevation: 2},
  stopHeading: {flexDirection: 'row', alignItems: 'center', gap: 8},
  stopTitle: {flex: 1, color: '#EAF7F6', fontSize: 14, lineHeight: 20, fontWeight: '800'},
  stopTitleCurrent: {color: '#FFFFFF'},
  currentPill: {paddingHorizontal: 7, paddingVertical: 4, borderRadius: 10, backgroundColor: '#153F49'},
  currentPillText: {color: '#8DE8DE', fontSize: 8, lineHeight: 11, fontWeight: '900', letterSpacing: 0.4},
  detail: {color: '#C4D1DE', fontSize: 13, lineHeight: 19, marginTop: 4},
  notes: {gap: 9, paddingHorizontal: 4},
  note: {color: '#B9CCDB', fontSize: 13, lineHeight: 19},
  noCharge: {color: '#8DE8DE', fontSize: 13, lineHeight: 19},
});
