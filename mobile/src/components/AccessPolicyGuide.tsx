import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {useI18n} from '../i18n/I18n';
import type {AppAccessConfig} from '../services/AppAccessConfigService';
import {formatAccessDuration} from '../services/AccessTimeFormatter';

export type AccessGuideConfig = Pick<AppAccessConfig,
  'monetizationEnabled' | 'quotaEnforcementEnabled' | 'accessPolicyTestMode'
  | 'freeTrialDays' | 'freeTrialMinutes' | 'freeDailyMinutes'>;

function TimeBuddy({badge}: {badge: string}) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.illustration}>
      <View style={styles.head}>
        <View style={styles.eyes}><View style={styles.eye} /><View style={styles.eye} /></View>
        <View style={styles.smile} />
      </View>
      <View style={styles.body} />
      <View style={[styles.arm, styles.leftArm]} />
      <View style={[styles.arm, styles.rightArm]} />
      <View style={styles.badge}><Text style={styles.badgeText}>{badge}</Text></View>
    </View>
  );
}

function GuideRow({badge, title, detail}: {badge: string; title: string; detail: string}) {
  return (
    <View style={styles.row}>
      <TimeBuddy badge={badge} />
      <View style={styles.copy}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.detail}>{detail}</Text>
      </View>
    </View>
  );
}

/** Shared explanation; durations always follow the active access configuration. */
export function AccessPolicyGuide({config}: {config: AccessGuideConfig}) {
  const {t} = useI18n();
  const dailyTime = formatAccessDuration(config.freeDailyMinutes * 60, t);
  const values = {trialDays: config.freeTrialDays, dailyTime};
  const limitsEnabled = config.monetizationEnabled && config.quotaEnforcementEnabled;
  const hasTrial = config.freeTrialDays > 0;

  return (
    <View testID="access-policy-guide" style={styles.container}>
      <Text accessibilityRole="header" style={styles.title}>{t('accessGuide.title')}</Text>
      <Text style={styles.intro}>{t('accessGuide.intro')}</Text>
      {config.accessPolicyTestMode ? (
        <GuideRow badge="T" title={t('settings.accessTestBadge')}
          detail={t('playBilling.trialAndQuotaTest', {
            trialMinutes: config.freeTrialMinutes, dailyTime,
          })} />
      ) : !limitsEnabled ? (
        <GuideRow badge="∞" title={t('accessGuide.unlimitedTitle')} detail={t('accessGuide.unlimitedDetail')} />
      ) : (
        <>
          <GuideRow badge="✓" title={t('accessGuide.guestTitle')}
            detail={t('accessGuide.guestDetail', values)} />
          {hasTrial && <GuideRow badge={String(config.freeTrialDays)}
            title={t('accessGuide.trialTitle', values)} detail={t('accessGuide.trialDetail')} />}
          <GuideRow badge="◷" title={t(hasTrial ? 'accessGuide.dailyAfterTrialTitle' : 'accessGuide.dailyTitle', values)}
            detail={t('accessGuide.dailyDetail', values)} />
        </>
      )}
      <GuideRow badge="∞" title="VOZUAL Plus" detail={t('accessGuide.plusDetail')} />
      {limitsEnabled && !config.accessPolicyTestMode && (
        <View style={styles.notes}>
          <Text style={styles.note}>{t('settings.minuteExplanation')}</Text>
          {hasTrial && <Text style={styles.note}>{t('accessGuide.accountDetail')}</Text>}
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
  row: {flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, backgroundColor: '#071829', borderWidth: 1, borderColor: '#31506A'},
  copy: {flex: 1},
  rowTitle: {color: '#EAF7F6', fontSize: 15, lineHeight: 21, fontWeight: '800'},
  detail: {color: '#C4D1DE', fontSize: 13, lineHeight: 19, marginTop: 4},
  notes: {gap: 9, paddingHorizontal: 4},
  note: {color: '#B9CCDB', fontSize: 13, lineHeight: 19},
  noCharge: {color: '#8DE8DE', fontSize: 13, lineHeight: 19},
  illustration: {width: 56, height: 66, alignItems: 'center'},
  head: {position: 'absolute', top: 3, width: 29, height: 29, borderRadius: 15, backgroundColor: '#8DE8DE', alignItems: 'center'},
  eyes: {flexDirection: 'row', gap: 7, marginTop: 9},
  eye: {width: 3, height: 4, borderRadius: 2, backgroundColor: '#071829'},
  smile: {width: 11, height: 6, marginTop: 2, borderBottomWidth: 2, borderBottomColor: '#071829', borderRadius: 6},
  body: {position: 'absolute', top: 35, width: 32, height: 26, borderTopLeftRadius: 13, borderTopRightRadius: 13, borderBottomLeftRadius: 6, borderBottomRightRadius: 6, backgroundColor: '#3EAFAE'},
  arm: {position: 'absolute', top: 33, width: 9, height: 24, borderRadius: 5, backgroundColor: '#8DE8DE'},
  leftArm: {left: 5, transform: [{rotate: '25deg'}]},
  rightArm: {right: 5, transform: [{rotate: '-25deg'}]},
  badge: {position: 'absolute', right: 0, bottom: 0, minWidth: 25, minHeight: 25, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: '#FFE2A3', borderWidth: 2, borderColor: '#071829'},
  badgeText: {color: '#071829', fontSize: 15, fontWeight: '900'},
});
