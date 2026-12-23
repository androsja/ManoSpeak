import React, {useEffect, useRef, useState} from 'react';
import {ActivityIndicator, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {useI18n} from '../i18n/I18n';
import {
  getPlayBillingStatus, getPlayPlans, playBillingErrorCode, purchasePlayPlan,
  restorePlayPurchases, switchPlayPlan,
  type PlayAccess, type PlayPlan,
} from '../services/PlayBillingService';
import {
  appleBillingErrorCode, getAppleBillingStatus, getApplePlans, purchaseApplePlan,
  restoreApplePurchases, switchApplePlan,
} from '../services/AppleBillingService';
import {
  VOZUAL_APPLE_TERMS_OF_USE_URL,
  VOZUAL_PRIVACY_POLICY_URL,
} from '../services/PrivacyPolicyService';
import {formatAccessDuration} from '../services/AccessTimeFormatter';
import {logBreadcrumb, logScreenBreadcrumb} from '../services/AnalyticsService';
import {recordNonFatalError} from '../services/CrashlyticsService';
import {DEFAULT_APP_ACCESS_CONFIG} from '../services/AppAccessConfigService';
import {AccessPolicyGuide} from './AccessPolicyGuide';

type Props = {
  visible: boolean;
  uid?: string;
  active: boolean;
  freeTrialMinutes?: number;
  freeTrialDays: number;
  freeDailyMinutes: number;
  freeDailySignPreviewLimit?: number;
  trialDailySignPreviewLimit?: number;
  accessPolicyTestMode?: boolean;
  quotaEnabled?: boolean;
  onClose: () => void;
  onSignIn: () => void;
};
const MANAGE_URL = 'https://play.google.com/store/account/subscriptions?sku=vozual_plus&package=com.androsja.vozual';
const isApple = Platform?.OS === 'ios';
const manageUrl = isApple ? 'https://apps.apple.com/account/subscriptions' : MANAGE_URL;
const loadPlans = isApple ? getApplePlans : getPlayPlans;
const loadStatus = isApple ? getAppleBillingStatus : getPlayBillingStatus;
const buyPlan = isApple ? purchaseApplePlan : purchasePlayPlan;
const restorePurchases = isApple ? restoreApplePurchases : restorePlayPurchases;
const changePlan = isApple ? switchApplePlan : switchPlayPlan;

export function PlayBillingSheet({
  visible,
  uid,
  active,
  freeTrialMinutes = 0,
  freeTrialDays,
  freeDailyMinutes,
  freeDailySignPreviewLimit = DEFAULT_APP_ACCESS_CONFIG.freeDailySignPreviewLimit,
  trialDailySignPreviewLimit = DEFAULT_APP_ACCESS_CONFIG.trialDailySignPreviewLimit,
  accessPolicyTestMode = false,
  quotaEnabled = true,
  onClose,
  onSignIn,
}: Props) {
  const {t} = useI18n();
  const [plans, setPlans] = useState<PlayPlan[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [reload, setReload] = useState(0);
  const [currentPlan, setCurrentPlan] = useState<PlayPlan['id'] | null>(null);
  const [paymentActionRequired, setPaymentActionRequired] = useState(false);
  const [showAccessGuide, setShowAccessGuide] = useState(false);
  const prevActiveRef = useRef(active);
  const busyRef = useRef(false);
  const activeDroppedDuringRunRef = useRef(false);
  const feedbackKindRef = useRef<'none' | 'success' | 'inactive' | 'error'>('none');
  const setTrackedFeedback = (
    message: string,
    kind: 'none' | 'success' | 'inactive' | 'error',
  ) => {
    feedbackKindRef.current = kind;
    setFeedback(message);
  };
  useEffect(() => {
    if (!visible) return undefined;
    logScreenBreadcrumb('VozualPlus');
    let mounted = true;
    setTrackedFeedback('', 'none');
    setShowAccessGuide(false);
    setPlans([]);
    setLoading(true);
    const unavailableKey = isApple ? 'appleBilling.productsUnavailable' : 'playBilling.productsUnavailable';
    loadPlans().then(result => {
      if (!mounted) return;
      setPlans(result);
      if (result.length === 0) setTrackedFeedback(t(unavailableKey), 'error');
    }).catch((error: unknown) => {
      recordNonFatalError('billing', error, {
        stage: 'load_plans',
        platform: Platform?.OS ?? 'unknown',
      });
      if (mounted) setTrackedFeedback(t(unavailableKey), 'error');
    }).finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [visible, uid, reload, t]);

  useEffect(() => {
    const wasActive = prevActiveRef.current;
    prevActiveRef.current = active;
    if (busyRef.current && wasActive && !active) {
      activeDroppedDuringRunRef.current = true;
    }
    if (!visible || !active || !uid) {
      if (!active) setTrackedFeedback('', 'none');
      setCurrentPlan(null);
      setPaymentActionRequired(false);
      return undefined;
    }
    if (!wasActive && (feedbackKindRef.current === 'inactive' || feedbackKindRef.current === 'error')) {
      setTrackedFeedback('', 'none');
    }
    let mounted = true;
    setPaymentActionRequired(false);
    loadStatus().then(status => {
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

  const refreshPlanStatus = async (fallbackPlan?: PlayPlan['id']) => {
    const status = await loadStatus().catch(() => null);
    if (status) {
      setCurrentPlan(status.currentPlan);
      setPaymentActionRequired(status.paymentActionRequired);
      return;
    }
    if (fallbackPlan) setCurrentPlan(fallbackPlan);
  };

  const run = async (
    operation: () => Promise<PlayAccess>,
    successKey: 'playBilling.activated' | 'playBilling.planChangeVerified' | 'appleBilling.planChangeVerified' = 'playBilling.activated',
    analyticsMeta?: {kind: 'purchase'; planId: string} | {kind: 'restore'},
  ) => {
    if (busy) return;
    if (!uid) { onClose(); onSignIn(); return; }
    activeDroppedDuringRunRef.current = false;
    busyRef.current = true;
    setBusy(true);
    setTrackedFeedback(t(isApple ? 'appleBilling.verifying' : 'playBilling.verifying'), 'none');
    try {
      const result = await operation();
      if (analyticsMeta?.kind === 'purchase') {
        logBreadcrumb('plus_purchase_result', {
          plan_id: analyticsMeta.planId,
          outcome: result.active ? 'completed' : result.pending ? 'pending' : 'error',
        });
      } else if (analyticsMeta?.kind === 'restore') {
        logBreadcrumb('plus_restore_result', {
          outcome: result.active ? 'restored' : result.pending ? 'pending' : 'empty',
        });
      }
      if (result.active) {
        if (activeDroppedDuringRunRef.current) {
          setTrackedFeedback('', 'none');
        } else {
          setTrackedFeedback(t(successKey), 'success');
        }
      } else {
        setTrackedFeedback(
          t(result.pending ? (isApple ? 'appleBilling.pending' : 'playBilling.pending')
            : isApple ? 'appleBilling.noPurchases' : 'playBilling.noPurchases'),
          'inactive',
        );
      }
    } catch (error) {
      const code = isApple ? appleBillingErrorCode(error) : playBillingErrorCode(error);
      if (code !== 'purchase-cancelled') {
        recordNonFatalError('billing', error, {
          stage: analyticsMeta?.kind ?? 'billing_action',
          code,
          ...(analyticsMeta?.kind === 'purchase' ? {plan_id: analyticsMeta.planId} : {}),
        });
      }
      if (analyticsMeta?.kind === 'purchase') {
        logBreadcrumb('plus_purchase_result', {
          plan_id: analyticsMeta.planId,
          outcome: code === 'purchase-cancelled' ? 'cancelled' : 'error',
        });
      } else if (analyticsMeta?.kind === 'restore') {
        logBreadcrumb('plus_restore_result', {outcome: 'error'});
      }
      const errorKeys = isApple ? {
        cancelled: 'appleBilling.cancelled', mismatch: 'appleBilling.accountMismatch',
        checkout: 'appleBilling.checkoutUnavailable', signIn: 'appleBilling.signIn',
        verify: 'appleBilling.verificationUnavailable', failed: 'appleBilling.failed',
      } as const : {
        cancelled: 'playBilling.cancelled', mismatch: 'playBilling.accountMismatch',
        checkout: 'playBilling.checkoutUnavailable', signIn: 'playBilling.signIn',
        verify: 'playBilling.verificationUnavailable', failed: 'playBilling.failed',
      } as const;
      setTrackedFeedback(t(code === 'purchase-cancelled' ? errorKeys.cancelled
        : code === 'purchase-account-mismatch' ? errorKeys.mismatch
          : code === 'checkout-unavailable' ? errorKeys.checkout
            : code === 'sign-in-required' ? errorKeys.signIn
              : code === 'verification-unavailable' ? errorKeys.verify
                : errorKeys.failed), 'error');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  const availablePlans = active
    ? currentPlan ? plans.filter(plan => plan.id !== currentPlan) : []
    : plans;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={() => { if (!busy) onClose(); }}>
      <View style={styles.overlay}>
        <ScrollView style={styles.sheet} contentContainerStyle={styles.content}>
          <View style={styles.header}>
            <Text style={styles.title}>VOZUAL Plus</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={t('playBilling.close')} disabled={busy} onPress={onClose} style={styles.closeButton}>
              <Text style={styles.close}>×</Text>
            </Pressable>
          </View>
          <Text style={styles.detail}>{t('plus.unlimitedBenefit')}</Text>
          <Text style={styles.notice}>
            {t(accessPolicyTestMode ? 'playBilling.trialAndQuotaTest'
              : !quotaEnabled ? 'accessGuide.unlimitedDetail'
                : freeTrialDays > 0 ? 'playBilling.trialAndQuota' : 'accessGuide.dailyTitle', {
              trialDays: freeTrialDays,
              trialMinutes: freeTrialMinutes,
              dailyTime: formatAccessDuration(freeDailyMinutes * 60, t),
              signPreviewLimit: accessPolicyTestMode
                ? trialDailySignPreviewLimit
                : freeDailySignPreviewLimit,
              trialSignPreviewLimit: trialDailySignPreviewLimit,
            })}
          </Text>
          {paymentActionRequired && (
            <View accessibilityRole="alert" style={styles.paymentIssue}>
              <Text style={styles.paymentIssueTitle}>{t('playBilling.paymentActionRequiredTitle')}</Text>
              <Text style={styles.paymentIssueText}>{t(isApple ? 'appleBilling.paymentActionRequired' : 'playBilling.paymentActionRequired')}</Text>
              <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL(manageUrl).catch(() => undefined); }} style={styles.linkButton}>
                <Text style={styles.paymentIssueLink}>{t(isApple ? 'appleBilling.updatePaymentMethod' : 'playBilling.updatePaymentMethod')}</Text>
              </Pressable>
            </View>
          )}
          {active && <Text style={styles.active}>{t('playBilling.active')}</Text>}
          {active && !currentPlan && <Text style={styles.detail}>{t('playBilling.manageOnOriginalStore')}</Text>}
          {active && currentPlan && <Text style={styles.detail}>{t('playBilling.currentPlan', {
            plan: t(currentPlan === 'annual' ? 'playBilling.annual' : 'playBilling.monthly'),
          })}</Text>}
          {loading && <ActivityIndicator color="#69DDD9" />}
          {availablePlans.map(plan => (
                <Pressable key={plan.id} accessibilityRole="button" disabled={busy || loading}
                  onPress={() => {
                    logBreadcrumb('plus_plan_selected', {
                      plan_id: plan.id,
                      action: active ? 'switch' : 'purchase',
                    });
                    void run(async () => {
                      const result = active ? await changePlan(plan.id) : await buyPlan(plan.id);
                      if (active && result.active) await refreshPlanStatus(plan.id);
                      return result;
                    }, active ? (isApple ? 'appleBilling.planChangeVerified' : 'playBilling.planChangeVerified') : 'playBilling.activated', {
                      kind: 'purchase',
                      planId: plan.id,
                    });
                  }} style={[styles.plan, busy && styles.disabled]}>
                  <Text style={styles.planName}>{active ? t('playBilling.changePlan') : t(plan.id === 'annual' ? 'playBilling.annual' : 'playBilling.monthly')}</Text>
                  {active && <Text style={styles.planName}>{t(plan.id === 'annual' ? 'playBilling.annual' : 'playBilling.monthly')}</Text>}
                  <Text style={styles.price}>{plan.price} · {t(plan.id === 'annual' ? 'playBilling.perYear' : 'playBilling.perMonth')}</Text>
                </Pressable>
          ))}
          {!loading && plans.length === 0 && <Pressable accessibilityRole="button" onPress={() => setReload(value => value + 1)} style={styles.linkButton}><Text style={styles.link}>{t('playBilling.retry')}</Text></Pressable>}
          {availablePlans.length > 0 && <Text style={styles.legal}>{t(isApple
            ? active ? 'appleBilling.planChangeTerms' : 'appleBilling.renewal'
            : active ? 'playBilling.planChangeTerms' : 'playBilling.renewal')}</Text>}
          {busy && <ActivityIndicator color="#69DDD9" />}
          {!!feedback && <Text accessibilityLiveRegion="polite" style={styles.feedback}>{feedback}</Text>}
          <Pressable accessibilityRole="button" disabled={busy} style={styles.linkButton} onPress={() => {
            void run(async () => {
              const result = await restorePurchases();
              if (active && result.active) await refreshPlanStatus();
              return result;
            }, 'playBilling.activated', {kind: 'restore'});
          }}>
            <Text style={styles.link}>{t('playBilling.restore')}</Text>
          </Pressable>
          <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL(manageUrl).catch(() => undefined); }} style={styles.linkButton}>
            <Text style={styles.link}>{t('playBilling.manage')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" testID="billing-access-guide"
            disabled={busy} accessibilityState={{expanded: showAccessGuide}}
            onPress={() => {
              setShowAccessGuide(value => {
                const next = !value;
                if (next) logScreenBreadcrumb('AccessPolicyGuide');
                return next;
              });
            }} style={styles.guideButton}>
            <Text style={styles.guideLink}>{t(showAccessGuide ? 'accessGuide.close' : 'accessGuide.open')}</Text>
          </Pressable>
          {showAccessGuide && <AccessPolicyGuide config={{
            monetizationEnabled: quotaEnabled, quotaEnforcementEnabled: quotaEnabled,
            accessPolicyTestMode, freeTrialDays, freeTrialMinutes, freeDailyMinutes,
            freeDailySignPreviewLimit, trialDailySignPreviewLimit,
          }} />}
          <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL(VOZUAL_PRIVACY_POLICY_URL).catch(() => undefined); }} style={styles.linkButton}>
            <Text style={styles.link}>{t('activation.privacyPolicy')}</Text>
          </Pressable>
          {isApple && (
            <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL(VOZUAL_APPLE_TERMS_OF_USE_URL).catch(() => undefined); }} style={styles.linkButton}>
              <Text style={styles.link}>{t('appleBilling.termsOfUse')}</Text>
            </Pressable>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {flex: 1, alignItems: 'center', backgroundColor: '#0009', justifyContent: 'flex-end', paddingHorizontal: 12},
  sheet: {width: '100%', maxWidth: 640, maxHeight: '85%', flexGrow: 0, backgroundColor: '#102337', borderTopLeftRadius: 24, borderTopRightRadius: 24, borderBottomLeftRadius: 24, borderBottomRightRadius: 24},
  content: {width: '100%', maxWidth: 640, alignSelf: 'center', padding: 24, paddingBottom: 36, gap: 14},
  header: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'},
  closeButton: {minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center'},
  title: {color: '#F7F9FC', fontSize: 24, fontWeight: '800'},
  close: {color: '#F7F9FC', fontSize: 30},
  detail: {color: '#D5E5EE', fontSize: 15, lineHeight: 22},
  notice: {color: '#FFE2A3', fontSize: 13, lineHeight: 20},
  guideButton: {minHeight: 44, justifyContent: 'center'},
  guideLink: {color: '#8DE8DE', fontSize: 14, fontWeight: '800', textDecorationLine: 'underline'},
  paymentIssue: {padding: 14, borderRadius: 12, borderWidth: 1, borderColor: '#E6A23C', backgroundColor: '#3A2E1B', gap: 8},
  paymentIssueTitle: {color: '#FFE2A3', fontSize: 16, fontWeight: '800'},
  paymentIssueText: {color: '#FFF4DC', fontSize: 14, lineHeight: 21},
  paymentIssueLink: {color: '#FFE2A3', fontSize: 15, fontWeight: '800', paddingVertical: 12},
  active: {color: '#69DDD9', fontSize: 18, fontWeight: '700'},
  plan: {minHeight: 64, justifyContent: 'center', padding: 16, borderColor: '#69DDD9', borderWidth: 1, borderRadius: 14, gap: 6},
  planName: {color: '#F7F9FC', fontSize: 16, fontWeight: '700'},
  price: {color: '#69DDD9', fontSize: 18, fontWeight: '800'},
  disabled: {opacity: 0.5},
  legal: {color: '#B0C5D5', fontSize: 12, lineHeight: 18},
  feedback: {color: '#F7F9FC', lineHeight: 21},
  linkButton: {minHeight: 44, justifyContent: 'center'},
  link: {color: '#69DDD9', textAlign: 'center', fontWeight: '700', paddingVertical: 8},
});
