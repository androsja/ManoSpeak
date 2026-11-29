import React, {useEffect, useState} from 'react';
import {ActivityIndicator, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {useI18n} from '../i18n/I18n';
import {
  getPlayBillingStatus, getPlayPlans, playBillingErrorCode, purchasePlayPlan,
  restorePlayPurchases, switchPlayPlan,
  type PlayAccess, type PlayPlan,
} from '../services/PlayBillingService';
import {VOZUAL_PRIVACY_POLICY_URL} from '../services/PrivacyPolicyService';
import {formatAccessDuration} from '../services/AccessTimeFormatter';

type Props = {
  visible: boolean;
  uid?: string;
  active: boolean;
  freeTrialMinutes?: number;
  freeTrialDays: number;
  freeDailyMinutes: number;
  accessPolicyTestMode?: boolean;
  onClose: () => void;
  onSignIn: () => void;
};
const MANAGE_URL = 'https://play.google.com/store/account/subscriptions?sku=vozual_plus&package=com.androsja.vozual';

export function PlayBillingSheet({visible, uid, active, freeTrialMinutes = 0, freeTrialDays, freeDailyMinutes, accessPolicyTestMode = false, onClose, onSignIn}: Props) {
  const {t} = useI18n();
  const [plans, setPlans] = useState<PlayPlan[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [reload, setReload] = useState(0);
  const [currentPlan, setCurrentPlan] = useState<PlayPlan['id'] | null>(null);
  const [paymentActionRequired, setPaymentActionRequired] = useState(false);
  useEffect(() => {
    if (!visible) return undefined;
    let mounted = true;
    setFeedback('');
    setPlans([]);
    setLoading(true);
    getPlayPlans().then(result => {
      if (!mounted) return;
      setPlans(result);
      if (result.length === 0) setFeedback(t('playBilling.productsUnavailable'));
    }).catch(() => {
      if (mounted) setFeedback(t('playBilling.productsUnavailable'));
    }).finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [visible, uid, reload, t]);

  useEffect(() => {
    if (!visible || !active || !uid) {
      if (!active) setFeedback('');
      setCurrentPlan(null);
      setPaymentActionRequired(false);
      return undefined;
    }
    let mounted = true;
    setPaymentActionRequired(false);
    getPlayBillingStatus().then(status => {
      if (mounted) {
        setCurrentPlan(status.currentPlan);
        setPaymentActionRequired(status.paymentActionRequired);
      }
    }).catch(() => {
      if (mounted) {
        setCurrentPlan(null);
        setPaymentActionRequired(false);
      }
    });
    return () => { mounted = false; };
  }, [visible, active, uid]);

  const run = async (operation: () => Promise<PlayAccess>,
    successKey: 'playBilling.activated' | 'playBilling.planChangeVerified' = 'playBilling.activated') => {
    if (busy) return;
    if (!uid) { onClose(); onSignIn(); return; }
    setBusy(true);
    setFeedback(t('playBilling.verifying'));
    try {
      const result = await operation();
      setFeedback(t(result.active ? successKey
        : result.pending ? 'playBilling.pending' : 'playBilling.noPurchases'));
    } catch (error) {
      const code = playBillingErrorCode(error);
      setFeedback(t(code === 'purchase-cancelled' ? 'playBilling.cancelled'
        : code === 'purchase-account-mismatch' ? 'playBilling.accountMismatch'
          : code === 'checkout-unavailable' ? 'playBilling.checkoutUnavailable'
            : code === 'sign-in-required' ? 'playBilling.signIn'
              : code === 'verification-unavailable' ? 'playBilling.verificationUnavailable'
                : 'playBilling.failed'));
    } finally { setBusy(false); }
  };
  const availablePlans = active ? plans.filter(plan => currentPlan && plan.id !== currentPlan) : plans;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={() => { if (!busy) onClose(); }}>
      <View style={styles.overlay}>
        <ScrollView style={styles.sheet} contentContainerStyle={styles.content}>
          <View style={styles.header}>
            <Text style={styles.title}>VOZUAL Plus</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={t('playBilling.close')} disabled={busy} onPress={onClose} hitSlop={12}>
              <Text style={styles.close}>×</Text>
            </Pressable>
          </View>
          <Text style={styles.detail}>{t('plus.unlimitedBenefit')}</Text>
          <Text style={styles.notice}>
            {t(accessPolicyTestMode ? 'playBilling.trialAndQuotaTest' : 'playBilling.trialAndQuota', {
              trialDays: freeTrialDays,
              trialMinutes: freeTrialMinutes,
              minutes: freeDailyMinutes,
              dailyTime: formatAccessDuration(freeDailyMinutes * 60, t),
            })}
          </Text>
          {paymentActionRequired && (
            <View accessibilityRole="alert" style={styles.paymentIssue}>
              <Text style={styles.paymentIssueTitle}>{t('playBilling.paymentActionRequiredTitle')}</Text>
              <Text style={styles.paymentIssueText}>{t('playBilling.paymentActionRequired')}</Text>
              <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL(MANAGE_URL).catch(() => undefined); }}>
                <Text style={styles.paymentIssueLink}>{t('playBilling.updatePaymentMethod')}</Text>
              </Pressable>
            </View>
          )}
          {active && <Text style={styles.active}>{t('playBilling.active')}</Text>}
          {active && currentPlan && <Text style={styles.detail}>{t('playBilling.currentPlan', {
            plan: t(currentPlan === 'annual' ? 'playBilling.annual' : 'playBilling.monthly'),
          })}</Text>}
          {loading && <ActivityIndicator color="#69DDD9" />}
          {availablePlans.map(plan => (
                <Pressable key={plan.id} accessibilityRole="button" disabled={busy || loading}
                  onPress={() => { void run(async () => {
                    const result = active ? await switchPlayPlan(plan.id) : await purchasePlayPlan(plan.id);
                    if (active && result.active) setCurrentPlan(plan.id);
                    return result;
                  }, active ? 'playBilling.planChangeVerified' : 'playBilling.activated'); }} style={[styles.plan, busy && styles.disabled]}>
                  <Text style={styles.planName}>{active ? t('playBilling.changePlan') : t(plan.id === 'annual' ? 'playBilling.annual' : 'playBilling.monthly')}</Text>
                  {active && <Text style={styles.planName}>{t(plan.id === 'annual' ? 'playBilling.annual' : 'playBilling.monthly')}</Text>}
                  <Text style={styles.price}>{plan.price} · {t(plan.id === 'annual' ? 'playBilling.perYear' : 'playBilling.perMonth')}</Text>
                </Pressable>
          ))}
          {!loading && plans.length === 0 && <Pressable accessibilityRole="button" onPress={() => setReload(value => value + 1)}><Text style={styles.link}>{t('playBilling.retry')}</Text></Pressable>}
          {availablePlans.length > 0 && <Text style={styles.legal}>{t(active ? 'playBilling.planChangeTerms' : 'playBilling.renewal')}</Text>}
          {busy && <ActivityIndicator color="#69DDD9" />}
          {!!feedback && <Text accessibilityLiveRegion="polite" style={styles.feedback}>{feedback}</Text>}
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => { void run(restorePlayPurchases); }}>
            <Text style={styles.link}>{t('playBilling.restore')}</Text>
          </Pressable>
          <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL(MANAGE_URL).catch(() => undefined); }}>
            <Text style={styles.link}>{t('playBilling.manage')}</Text>
          </Pressable>
          <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL(VOZUAL_PRIVACY_POLICY_URL).catch(() => undefined); }}>
            <Text style={styles.link}>{t('activation.privacyPolicy')}</Text>
          </Pressable>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {flex: 1, backgroundColor: '#0009', justifyContent: 'flex-end'},
  sheet: {maxHeight: '85%', flexGrow: 0, backgroundColor: '#102337', borderTopLeftRadius: 24, borderTopRightRadius: 24},
  content: {padding: 24, paddingBottom: 36, gap: 14},
  header: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'},
  title: {color: '#F7F9FC', fontSize: 24, fontWeight: '800'},
  close: {color: '#F7F9FC', fontSize: 30},
  detail: {color: '#D5E5EE', fontSize: 15, lineHeight: 22},
  notice: {color: '#FFE2A3', fontSize: 13, lineHeight: 20},
  paymentIssue: {padding: 14, borderRadius: 12, borderWidth: 1, borderColor: '#E6A23C', backgroundColor: '#3A2E1B', gap: 8},
  paymentIssueTitle: {color: '#FFE2A3', fontSize: 16, fontWeight: '800'},
  paymentIssueText: {color: '#FFF4DC', fontSize: 14, lineHeight: 21},
  paymentIssueLink: {color: '#FFE2A3', fontSize: 15, fontWeight: '800', paddingVertical: 8},
  active: {color: '#69DDD9', fontSize: 18, fontWeight: '700'},
  plan: {padding: 16, borderColor: '#69DDD9', borderWidth: 1, borderRadius: 14, gap: 6},
  planName: {color: '#F7F9FC', fontSize: 16, fontWeight: '700'},
  price: {color: '#69DDD9', fontSize: 18, fontWeight: '800'},
  disabled: {opacity: 0.5},
  legal: {color: '#B0C5D5', fontSize: 12, lineHeight: 18},
  feedback: {color: '#F7F9FC', lineHeight: 21},
  link: {color: '#69DDD9', textAlign: 'center', fontWeight: '700', paddingVertical: 8},
});
