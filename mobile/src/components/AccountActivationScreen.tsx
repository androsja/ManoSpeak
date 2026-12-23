import React, {useState} from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type {AppAccessConfig} from '../services/AppAccessConfigService';
import {
  activationErrorDetails,
  messageForActivationError,
} from '../services/ActivationErrorMessage';
import {
  ActivationCancelledError,
  activateWithApple,
  activateWithGoogle,
} from '../services/ActivationService';
import {logBreadcrumb} from '../services/AnalyticsService';
import {recordNonFatalError} from '../services/CrashlyticsService';
import {VOZUAL_PRIVACY_POLICY_URL} from '../services/PrivacyPolicyService';
import {formatAccessDuration} from '../services/AccessTimeFormatter';
import {useI18n} from '../i18n/I18n';
import {AccessPolicyGuide} from './AccessPolicyGuide';

type AccountActivationScreenProps = {
  config: AppAccessConfig;
  canClose: boolean;
  forPlus?: boolean;
  onClose: (activated?: boolean) => void;
};

export function AccountActivationScreen({
  config,
  canClose,
  forPlus = false,
  onClose,
}: AccountActivationScreenProps) {
  const {t} = useI18n();
  const [workingProvider, setWorkingProvider] = useState<'google' | 'apple' | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [showAccessGuide, setShowAccessGuide] = useState(false);
  const limitsEnabled = config.monetizationEnabled && config.quotaEnforcementEnabled;
  const hasProvider = config.googleAuthEnabled
    || (Platform.OS === 'ios' && config.appleAuthEnabled);

  const activate = async (provider: 'google' | 'apple') => {
    setWorkingProvider(provider);
    setErrorMessage('');
    logBreadcrumb('account_signin_started', {provider});
    try {
      if (provider === 'google') {
        await activateWithGoogle(config.googleWebClientId);
      } else {
        await activateWithApple();
      }
      logBreadcrumb('account_signin_result', {provider, outcome: 'success'});
      onClose(true);
    } catch (error) {
      const details = activationErrorDetails(error);
      if (!(error instanceof ActivationCancelledError)) {
        recordNonFatalError('auth', error, {provider, code: details.code});
      }
      logBreadcrumb('account_signin_result', {
        provider,
        outcome: error instanceof ActivationCancelledError ? 'cancelled' : 'error',
      });
      console.warn('[VOZUAL activation]', {
        provider,
        code: details.code,
        message: details.message,
      });
      setErrorMessage(messageForActivationError(error));
    } finally {
      setWorkingProvider(null);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.brandBlock}>
        <Text style={styles.brand}>VOZUAL</Text>
        <Text style={styles.subtitle}>{t('activation.subtitle')}</Text>
      </View>

      <View style={styles.card}>
        <View style={styles.iconCircle}>
          <Text style={styles.icon}>✓</Text>
        </View>
        <Text style={styles.title}>{t(forPlus ? 'activation.plusTitle' : 'activation.title')}</Text>
        <Text style={styles.description}>
          {t(config.accessPolicyTestMode
            ? 'activation.accessTestDescription'
            : forPlus ? 'activation.plusDescription'
              : !limitsEnabled ? 'activation.unlimitedDescription'
                : config.freeTrialDays > 0 ? 'activation.description' : 'activation.dailyDescription', {
            trialDays: config.freeTrialDays,
            trialMinutes: config.freeTrialMinutes,
            dailyTime: formatAccessDuration(config.freeDailyMinutes * 60, t),
            signPreviewLimit: config.freeDailySignPreviewLimit,
            trialSignPreviewLimit: config.trialDailySignPreviewLimit,
          })}
        </Text>

        <Pressable accessibilityRole="button" testID="activation-access-guide"
          accessibilityState={{expanded: showAccessGuide}}
          onPress={() => setShowAccessGuide(value => !value)} style={styles.guideButton}>
          <Text style={styles.guideButtonText}>{t(showAccessGuide ? 'accessGuide.close' : 'accessGuide.open')}</Text>
        </Pressable>
        {showAccessGuide && <View style={styles.guide}><AccessPolicyGuide config={config} /></View>}

        {config.googleAuthEnabled && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('activation.continueGoogleLabel')}
            disabled={workingProvider !== null}
            onPress={() => activate('google')}
            style={({pressed}) => [styles.providerButton, pressed && styles.buttonPressed]}
          >
            {workingProvider === 'google'
              ? <ActivityIndicator color="#07111F" />
              : <Text style={styles.providerButtonText}>{t('activation.continueGoogle')}</Text>}
          </Pressable>
        )}

        {Platform.OS === 'ios' && config.appleAuthEnabled && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('activation.continueAppleLabel')}
            disabled={workingProvider !== null}
            onPress={() => activate('apple')}
            style={({pressed}) => [styles.appleButton, pressed && styles.buttonPressed]}
          >
            {workingProvider === 'apple'
              ? <ActivityIndicator color="#F7F9FC" />
              : <Text style={styles.appleButtonText}>{t('activation.continueApple')}</Text>}
          </Pressable>
        )}

        {!hasProvider && (
          <View style={styles.pendingBox}>
            <Text style={styles.pendingTitle}>{t('activation.preparing.title')}</Text>
            <Text style={styles.pendingText}>
              {t('activation.preparing.detail')}
            </Text>
          </View>
        )}

        {!!errorMessage && <Text style={styles.error}>{errorMessage}</Text>}

        {canClose && (
          <View>
            {limitsEnabled && !config.accessPolicyTestMode && (
              <Text style={styles.guestAllowance}>{t('activation.guestAllowance', {
                dailyTime: formatAccessDuration(config.freeDailyMinutes * 60, t),
                signPreviewLimit: config.freeDailySignPreviewLimit,
              })}</Text>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('activation.useWithoutAccountLabel')}
              disabled={workingProvider !== null}
              onPress={() => onClose(false)}
              style={styles.closeButton}
            >
              <Text style={styles.closeButtonText}>{t('activation.useWithoutAccount')}</Text>
            </Pressable>
          </View>
        )}

        <Text style={styles.privacy}>
          {t('activation.noChargePrivacy')}
        </Text>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={t('activation.openPrivacyLabel')}
          onPress={() => {
            Linking.openURL(VOZUAL_PRIVACY_POLICY_URL).catch(() => {
              setErrorMessage(t('activation.openPrivacyError', {email: 'androsjapps@gmail.com'}));
            });
          }}
        >
          <Text style={styles.privacyLink}>{t('activation.privacyPolicy')}</Text>
        </Pressable>
        <Text style={styles.support}>{t('activation.support', {email: config.supportEmail})}</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 32,
    backgroundColor: '#07111F',
  },
  brandBlock: {marginBottom: 28},
  brand: {color: '#F7F9FC', fontSize: 34, fontWeight: '900', letterSpacing: 1},
  subtitle: {color: '#69DDD9', fontSize: 11, fontWeight: '800', letterSpacing: 1.3, marginTop: 5},
  card: {padding: 24, borderRadius: 24, backgroundColor: '#102337', borderWidth: 1, borderColor: '#31506A'},
  iconCircle: {width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: '#69DDD9'},
  icon: {color: '#07111F', fontSize: 27, fontWeight: '900'},
  title: {color: '#F7F9FC', fontSize: 26, fontWeight: '900', marginTop: 18},
  description: {color: '#A9B8C9', fontSize: 16, lineHeight: 24, marginTop: 10, marginBottom: 24},
  guideButton: {minHeight: 44, justifyContent: 'center', marginBottom: 12},
  guideButtonText: {color: '#8DE8DE', fontSize: 14, fontWeight: '800', textDecorationLine: 'underline'},
  guide: {marginBottom: 20},
  guestAllowance: {color: '#C4D1DE', fontSize: 13, lineHeight: 19, marginTop: 12},
  providerButton: {height: 54, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#69DDD9', marginBottom: 12},
  providerButtonText: {color: '#07111F', fontSize: 14, fontWeight: '900', letterSpacing: 0.4},
  appleButton: {height: 54, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#020812', marginBottom: 12, borderWidth: 1, borderColor: '#52677E'},
  appleButtonText: {color: '#F7F9FC', fontSize: 14, fontWeight: '900', letterSpacing: 0.4},
  pendingBox: {padding: 16, borderRadius: 14, backgroundColor: '#071829', borderWidth: 1, borderColor: '#31506A'},
  pendingTitle: {color: '#69DDD9', fontSize: 11, fontWeight: '900', letterSpacing: 0.6},
  pendingText: {color: '#A9B8C9', fontSize: 14, lineHeight: 20, marginTop: 7},
  error: {color: '#F06275', textAlign: 'center', fontSize: 13, lineHeight: 18, marginTop: 10},
  closeButton: {height: 48, borderRadius: 13, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#69DDD9', marginTop: 14},
  closeButtonText: {color: '#69DDD9', fontSize: 13, fontWeight: '900'},
  privacy: {color: '#7F91A6', textAlign: 'center', fontSize: 11, lineHeight: 16, marginTop: 20},
  privacyLink: {color: '#69DDD9', textAlign: 'center', fontSize: 10, fontWeight: '800', textDecorationLine: 'underline', marginTop: 8},
  support: {color: '#7F91A6', textAlign: 'center', fontSize: 10, marginTop: 7},
  buttonPressed: {opacity: 0.76},
});
