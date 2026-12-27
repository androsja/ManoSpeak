import {
  fetchAndActivate,
  getBoolean,
  getNumber,
  getRemoteConfig,
  getString,
} from '@react-native-firebase/remote-config';
import {NativeModules} from 'react-native';
import {logBreadcrumb} from './AnalyticsService';
import {recordNonFatalError} from './CrashlyticsService';

const ACCESS_POLICY_TEST_BUILD = NativeModules.VozualBuildConfig?.accessPolicyTestBuild === true;

export type InitialModeTab = 'learn' | 'speak' | 'listen';

export type AppAccessConfig = {
  activationRequired: boolean;
  googleAuthEnabled: boolean;
  appleAuthEnabled: boolean;
  monetizationEnabled: boolean;
  quotaEnforcementEnabled: boolean;
  accessPolicyTestMode: boolean;
  freeTrialMinutes: number;
  freeTrialDays: number;
  freeDailyMinutes: number;
  freeDailySignPreviewLimit: number;
  trialDailySignPreviewLimit: number;
  freeAllSigns: boolean;
  continuousModeEnabled: boolean;
  continuousModeRequiresPlus: boolean;
  pictureInPictureEnabled: boolean;
  pipRequiresPlus: boolean;
  phraseModeRequiresPlus: boolean;
  freeUsageMeasurement: 'active_listening_seconds';
  usageWarningMinutes: number[];
  initialModeTab: InitialModeTab;
  welcomeHookEnabled: boolean;
  dailyChallengeFirst: boolean;
  googleWebClientId: string;
  supportEmail: string;
};

export const DEFAULT_APP_ACCESS_CONFIG: AppAccessConfig = {
  activationRequired: false,
  // Both native providers are configured in the Android and iOS projects.
  // Keep activation usable when Remote Config is temporarily unavailable;
  // account creation remains optional while activationRequired is false.
  googleAuthEnabled: true,
  appleAuthEnabled: true,
  monetizationEnabled: true,
  quotaEnforcementEnabled: true,
  accessPolicyTestMode: false,
  freeTrialMinutes: 0,
  freeTrialDays: 7,
  freeDailyMinutes: 600,
  freeDailySignPreviewLimit: 30,
  trialDailySignPreviewLimit: 30,
  freeAllSigns: true,
  // Availability and account access are independent: Remote Config rolls a
  // feature out on both platforms, while a verified entitlement unlocks it.
  continuousModeEnabled: true,
  continuousModeRequiresPlus: true,
  pictureInPictureEnabled: false,
  pipRequiresPlus: true,
  phraseModeRequiresPlus: false,
  freeUsageMeasurement: 'active_listening_seconds',
  usageWarningMinutes: [15, 5, 1],
  initialModeTab: 'learn',
  welcomeHookEnabled: true,
  dailyChallengeFirst: true,
  // OAuth client identifiers are public configuration, not secrets. Keeping
  // the Firebase web client as a local fallback lets Google activation work
  // when Remote Config is offline or has not been deployed yet.
  googleWebClientId: '542813718733-ui3veq2qgcnvc510jqvdsrjuai2ktngn.apps.googleusercontent.com',
  supportEmail: 'androsjapps@gmail.com',
};

const TEST_ACCESS_CONFIG = {
  monetizationEnabled: true,
  quotaEnforcementEnabled: true,
  accessPolicyTestMode: true,
  freeTrialMinutes: 2,
  freeDailyMinutes: 1,
};

const REMOTE_DEFAULTS: Record<string, string | number | boolean> = {
  activation_required: DEFAULT_APP_ACCESS_CONFIG.activationRequired,
  auth_google_enabled: DEFAULT_APP_ACCESS_CONFIG.googleAuthEnabled,
  auth_apple_enabled: DEFAULT_APP_ACCESS_CONFIG.appleAuthEnabled,
  monetization_enabled: DEFAULT_APP_ACCESS_CONFIG.monetizationEnabled,
  quota_enforcement_enabled: DEFAULT_APP_ACCESS_CONFIG.quotaEnforcementEnabled,
  free_trial_days: DEFAULT_APP_ACCESS_CONFIG.freeTrialDays,
  free_trial_minutes: ACCESS_POLICY_TEST_BUILD ? TEST_ACCESS_CONFIG.freeTrialMinutes : 0,
  free_daily_minutes: ACCESS_POLICY_TEST_BUILD
    ? TEST_ACCESS_CONFIG.freeDailyMinutes
    : DEFAULT_APP_ACCESS_CONFIG.freeDailyMinutes,
  free_daily_sign_preview_limit: DEFAULT_APP_ACCESS_CONFIG.freeDailySignPreviewLimit,
  trial_daily_sign_preview_limit: DEFAULT_APP_ACCESS_CONFIG.trialDailySignPreviewLimit,
  free_all_signs: DEFAULT_APP_ACCESS_CONFIG.freeAllSigns,
  continuous_mode_enabled: DEFAULT_APP_ACCESS_CONFIG.continuousModeEnabled,
  continuous_mode_requires_plus: DEFAULT_APP_ACCESS_CONFIG.continuousModeRequiresPlus,
  picture_in_picture_enabled: DEFAULT_APP_ACCESS_CONFIG.pictureInPictureEnabled,
  pip_requires_plus: DEFAULT_APP_ACCESS_CONFIG.pipRequiresPlus,
  phrase_mode_requires_plus: DEFAULT_APP_ACCESS_CONFIG.phraseModeRequiresPlus,
  free_usage_measurement: DEFAULT_APP_ACCESS_CONFIG.freeUsageMeasurement,
  usage_warning_minutes: JSON.stringify(DEFAULT_APP_ACCESS_CONFIG.usageWarningMinutes),
  initial_mode_tab: DEFAULT_APP_ACCESS_CONFIG.initialModeTab,
  welcome_hook_enabled: DEFAULT_APP_ACCESS_CONFIG.welcomeHookEnabled,
  daily_challenge_first: DEFAULT_APP_ACCESS_CONFIG.dailyChallengeFirst,
  google_web_client_id: DEFAULT_APP_ACCESS_CONFIG.googleWebClientId,
  support_email: DEFAULT_APP_ACCESS_CONFIG.supportEmail,
};

function positiveInteger(value: number, fallback: number): number {
  return Number.isFinite(value) && value >= 0 ? Math.round(value) : fallback;
}

export function parseInitialModeTab(raw: string): InitialModeTab {
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'learn' || normalized === 'speak' || normalized === 'listen') {
    return normalized;
  }
  return DEFAULT_APP_ACCESS_CONFIG.initialModeTab;
}

export function parseUsageWarningMinutes(raw: string): number[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return DEFAULT_APP_ACCESS_CONFIG.usageWarningMinutes;
    const values = parsed
      .map(value => Number(value))
      .filter(value => Number.isFinite(value) && value > 0)
      .map(value => Math.round(value));
    return Array.from(new Set(values)).sort((left, right) => right - left);
  } catch {
    return DEFAULT_APP_ACCESS_CONFIG.usageWarningMinutes;
  }
}

export async function loadAppAccessConfig(): Promise<AppAccessConfig> {
  try {
    const remoteConfig = getRemoteConfig();
    remoteConfig.defaultConfig = REMOTE_DEFAULTS;
    remoteConfig.settings = {
      fetchTimeoutMillis: 8_000,
      minimumFetchIntervalMillis: __DEV__ || ACCESS_POLICY_TEST_BUILD ? 0 : 60 * 60 * 1000,
    };
    await fetchAndActivate(remoteConfig);

    const config: AppAccessConfig = {
      activationRequired: getBoolean(remoteConfig, 'activation_required'),
      // Internal builds must remain testable even if the deployed Remote
      // Config template is older than the native provider configuration.
      googleAuthEnabled: __DEV__ || getBoolean(remoteConfig, 'auth_google_enabled'),
      appleAuthEnabled: __DEV__ || getBoolean(remoteConfig, 'auth_apple_enabled'),
      monetizationEnabled: ACCESS_POLICY_TEST_BUILD || getBoolean(remoteConfig, 'monetization_enabled'),
      quotaEnforcementEnabled: ACCESS_POLICY_TEST_BUILD || getBoolean(remoteConfig, 'quota_enforcement_enabled'),
      accessPolicyTestMode: ACCESS_POLICY_TEST_BUILD,
      freeTrialMinutes: ACCESS_POLICY_TEST_BUILD
        ? positiveInteger(
          getNumber(remoteConfig, 'free_trial_minutes'),
          TEST_ACCESS_CONFIG.freeTrialMinutes,
        )
        : 0,
      freeTrialDays: positiveInteger(
        getNumber(remoteConfig, 'free_trial_days'),
        DEFAULT_APP_ACCESS_CONFIG.freeTrialDays,
      ),
      freeDailyMinutes: positiveInteger(
        getNumber(remoteConfig, 'free_daily_minutes'),
        ACCESS_POLICY_TEST_BUILD
          ? TEST_ACCESS_CONFIG.freeDailyMinutes
          : DEFAULT_APP_ACCESS_CONFIG.freeDailyMinutes,
      ),
      freeDailySignPreviewLimit: positiveInteger(
        getNumber(remoteConfig, 'free_daily_sign_preview_limit'),
        DEFAULT_APP_ACCESS_CONFIG.freeDailySignPreviewLimit,
      ),
      trialDailySignPreviewLimit: positiveInteger(
        getNumber(remoteConfig, 'trial_daily_sign_preview_limit'),
        DEFAULT_APP_ACCESS_CONFIG.trialDailySignPreviewLimit,
      ),
      freeAllSigns: getBoolean(remoteConfig, 'free_all_signs'),
      continuousModeEnabled: getBoolean(remoteConfig, 'continuous_mode_enabled'),
      continuousModeRequiresPlus: getBoolean(remoteConfig, 'continuous_mode_requires_plus'),
      pictureInPictureEnabled: getBoolean(remoteConfig, 'picture_in_picture_enabled'),
      pipRequiresPlus: getBoolean(remoteConfig, 'pip_requires_plus'),
      // Por frase is the free entry mode; Remote Config must not be able to
      // accidentally lock it behind Plus.
      phraseModeRequiresPlus: false,
      freeUsageMeasurement: 'active_listening_seconds',
      usageWarningMinutes: parseUsageWarningMinutes(
        getString(remoteConfig, 'usage_warning_minutes'),
      ),
      initialModeTab: parseInitialModeTab(getString(remoteConfig, 'initial_mode_tab')),
      welcomeHookEnabled: getBoolean(remoteConfig, 'welcome_hook_enabled'),
      dailyChallengeFirst: getBoolean(remoteConfig, 'daily_challenge_first'),
      googleWebClientId: getString(remoteConfig, 'google_web_client_id').trim(),
      supportEmail: getString(remoteConfig, 'support_email').trim()
        || DEFAULT_APP_ACCESS_CONFIG.supportEmail,
    };
    logBreadcrumb('remote_config_load_result', {outcome: 'loaded'});
    return config;
  } catch {
    logBreadcrumb('remote_config_load_result', {outcome: 'fallback'});
    recordNonFatalError(
      'remote_config',
      new Error('Remote Config could not be loaded; default settings were used'),
      {stage: 'load_config', fallback: 'defaults'},
    );
    // Firebase is intentionally optional until native configuration and the
    // providers have passed physical-device validation.
    return ACCESS_POLICY_TEST_BUILD
      ? {...DEFAULT_APP_ACCESS_CONFIG, ...TEST_ACCESS_CONFIG}
      : DEFAULT_APP_ACCESS_CONFIG;
  }
}
