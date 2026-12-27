import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {
  DEFAULT_APP_ACCESS_CONFIG,
  loadAppAccessConfig,
  parseInitialModeTab,
  parseUsageWarningMinutes,
} from '../AppAccessConfigService';

const mockRemoteConfig = {defaultConfig: {} as Record<string, unknown>, settings: {}};
const mockRemoteNumbers: Record<string, number> = {
  free_daily_minutes: 1,
  free_trial_days: 7,
  free_trial_minutes: 2,
  free_daily_sign_preview_limit: 41,
  trial_daily_sign_preview_limit: 17,
};
const mockGetNumber = jest.fn((_: unknown, key: string) => mockRemoteNumbers[key] ?? 0);
const mockFetchAndActivate = jest.fn().mockResolvedValue(true);
const mockLogBreadcrumb = jest.fn();
const mockRecordNonFatalError = jest.fn();

jest.mock('../AnalyticsService', () => ({
  logBreadcrumb: (...args: unknown[]) => mockLogBreadcrumb(...args),
}));

jest.mock('../CrashlyticsService', () => ({
  recordNonFatalError: (...args: unknown[]) => mockRecordNonFatalError(...args),
}));

jest.mock('react-native', () => ({
  NativeModules: {VozualBuildConfig: {accessPolicyTestBuild: true}},
}));

jest.mock('@react-native-firebase/remote-config', () => ({
  getRemoteConfig: () => mockRemoteConfig,
  fetchAndActivate: (...args: unknown[]) => mockFetchAndActivate(...args),
  getBoolean: jest.fn(() => false),
  getNumber: (...args: [unknown, string]) => mockGetNumber(...args),
  getString: jest.fn(() => ''),
}));

describe('AppAccessConfigService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFetchAndActivate.mockResolvedValue(true);
  });

  it('normalizes warning thresholds from Remote Config', () => {
    expect(parseUsageWarningMinutes('[1, 15, 5, 5, -3]')).toEqual([15, 5, 1]);
  });

  it('keeps safe defaults when Remote Config returns invalid JSON', () => {
    expect(parseUsageWarningMinutes('invalid')).toEqual([15, 5, 1]);
  });

  it('keeps Google activation configured when Remote Config is unavailable', () => {
    expect(DEFAULT_APP_ACCESS_CONFIG.googleAuthEnabled).toBe(true);
    expect(DEFAULT_APP_ACCESS_CONFIG.googleWebClientId).toMatch(
      /\.apps\.googleusercontent\.com$/,
    );
  });

  it('keeps floating windows disabled and requires Plus for continuous mode', () => {
    expect(DEFAULT_APP_ACCESS_CONFIG.continuousModeEnabled).toBe(true);
    expect(DEFAULT_APP_ACCESS_CONFIG.continuousModeRequiresPlus).toBe(true);
    expect(DEFAULT_APP_ACCESS_CONFIG.pictureInPictureEnabled).toBe(false);
    expect(DEFAULT_APP_ACCESS_CONFIG.pipRequiresPlus).toBe(true);
  });

  it('enforces the normal 600-minute daily allowance by default', () => {
    expect(DEFAULT_APP_ACCESS_CONFIG.monetizationEnabled).toBe(true);
    expect(DEFAULT_APP_ACCESS_CONFIG.quotaEnforcementEnabled).toBe(true);
    expect(DEFAULT_APP_ACCESS_CONFIG.freeDailyMinutes).toBe(600);
    expect(DEFAULT_APP_ACCESS_CONFIG.freeDailySignPreviewLimit).toBe(30);
    expect(DEFAULT_APP_ACCESS_CONFIG.trialDailySignPreviewLimit).toBe(30);
    expect(DEFAULT_APP_ACCESS_CONFIG.freeUsageMeasurement).toBe('active_listening_seconds');
  });

  it('reads the short trial and daily allowance from Remote Config in the local test build', async () => {
    const config = await loadAppAccessConfig();
    expect(config.accessPolicyTestMode).toBe(true);
    expect(config.freeTrialMinutes).toBe(2);
    expect(config.freeDailyMinutes).toBe(1);
    expect(config.freeDailySignPreviewLimit).toBe(41);
    expect(config.trialDailySignPreviewLimit).toBe(17);
    expect(config.freeTrialDays).toBe(7);
    expect(config.freeUsageMeasurement).toBe('active_listening_seconds');
    expect(config.pictureInPictureEnabled).toBe(false);
    expect(mockRemoteConfig.defaultConfig.free_daily_minutes).toBe(1);
    expect(mockRemoteConfig.defaultConfig.free_trial_minutes).toBe(2);
    expect(mockGetNumber).toHaveBeenCalledWith(mockRemoteConfig, 'free_daily_minutes');
    expect(mockGetNumber).toHaveBeenCalledWith(mockRemoteConfig, 'free_trial_minutes');
    expect(mockGetNumber).toHaveBeenCalledWith(mockRemoteConfig, 'free_daily_sign_preview_limit');
    expect(mockGetNumber).toHaveBeenCalledWith(mockRemoteConfig, 'trial_daily_sign_preview_limit');
    expect(mockGetNumber).not.toHaveBeenCalledWith(mockRemoteConfig, 'free_monthly_minutes');
    expect(mockLogBreadcrumb).toHaveBeenCalledWith('remote_config_load_result', {
      outcome: 'loaded',
    });
  });

  it('records a safe fallback when Remote Config cannot be loaded', async () => {
    mockFetchAndActivate.mockRejectedValueOnce(new Error('Remote response contains details'));

    await loadAppAccessConfig();

    expect(mockLogBreadcrumb).toHaveBeenCalledWith('remote_config_load_result', {
      outcome: 'fallback',
    });
    expect(mockRecordNonFatalError).toHaveBeenCalledWith(
      'remote_config',
      expect.objectContaining({
        message: 'Remote Config could not be loaded; default settings were used',
      }),
      {stage: 'load_config', fallback: 'defaults'},
    );
  });

  it('keeps the repository Remote Config template consistent with the daily allowance and disabled floating window', () => {
    const template = JSON.parse(readFileSync(join(__dirname, '../../../../remoteconfig.template.json'), 'utf8'));
    expect(template.parameters.free_daily_minutes.defaultValue.value).toBe('600');
    expect(template.parameters.free_daily_sign_preview_limit.defaultValue.value).toBe('30');
    expect(template.parameters.trial_daily_sign_preview_limit.defaultValue.value).toBe('30');
    expect(template.parameters.monetization_enabled.defaultValue.value).toBe('true');
    expect(template.parameters.quota_enforcement_enabled.defaultValue.value).toBe('true');
    expect(template.conditions).toEqual([]);
    expect(template.parameters.free_trial_minutes).toBeUndefined();
    expect(template.parameters.free_usage_measurement.defaultValue.value).toBe('active_listening_seconds');
    expect(template.parameters.picture_in_picture_enabled.defaultValue.value).toBe('false');
    expect(template.parameters.free_monthly_minutes).toBeDefined();
  });

  it('parses A/B retention experiment flags safely with local fallbacks', () => {
    expect(parseInitialModeTab('learn')).toBe('learn');
    expect(parseInitialModeTab('SPEAK')).toBe('speak');
    expect(parseInitialModeTab('listen')).toBe('listen');
    expect(parseInitialModeTab('invalid-tab')).toBe('learn');
    expect(DEFAULT_APP_ACCESS_CONFIG.welcomeHookEnabled).toBe(true);
    expect(DEFAULT_APP_ACCESS_CONFIG.dailyChallengeFirst).toBe(true);
  });
});
