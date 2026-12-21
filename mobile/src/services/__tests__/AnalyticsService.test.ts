const mockLogEvent = jest.fn();
const mockSetConsent = jest.fn(async () => undefined);
const mockInstance = {app: {name: '[DEFAULT]'}};
const mockGetAnalytics = jest.fn(() => mockInstance);

jest.mock('@react-native-firebase/analytics', () => ({
  getAnalytics: mockGetAnalytics,
  logEvent: mockLogEvent,
  setConsent: mockSetConsent,
}));

import {
  analyticsDurationBucket,
  logBreadcrumb,
  logScreenBreadcrumb,
  resetAnalyticsForTests,
  sanitizeAnalyticsParams,
  speechStartupDurationBucket,
} from '../AnalyticsService';

describe('AnalyticsService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetAnalyticsForTests();
  });

  it('configures non-advertising consent and logs sanitized breadcrumbs', () => {
    logBreadcrumb('listening_started', {
      mode: 'continuous',
      speed: 1,
      installed_signs: 58,
      has_account: false,
      has_plus: false,
    });

    expect(mockGetAnalytics).toHaveBeenCalledTimes(1);
    expect(mockSetConsent).toHaveBeenCalledWith(mockInstance, {
      ad_storage: false,
      ad_user_data: false,
      ad_personalization: false,
      analytics_storage: true,
    });
    expect(mockLogEvent).toHaveBeenCalledWith(mockInstance, 'listening_started', {
      mode: 'continuous',
      speed: 1,
      installed_signs: 58,
      has_account: false,
      has_plus: false,
    });
  });

  it('deduplicates consecutive screen_view breadcrumbs for the same screen', () => {
    logScreenBreadcrumb('Listener');
    logScreenBreadcrumb('Listener');
    logScreenBreadcrumb('SignLanguageLibrary');
    logScreenBreadcrumb('Listener');

    expect(mockLogEvent).toHaveBeenCalledTimes(3);
    expect(mockLogEvent).toHaveBeenNthCalledWith(1, mockInstance, 'screen_view', {
      screen_name: 'Listener',
      screen_class: 'Listener',
    });
    expect(mockLogEvent).toHaveBeenNthCalledWith(2, mockInstance, 'screen_view', {
      screen_name: 'SignLanguageLibrary',
      screen_class: 'SignLanguageLibrary',
    });
    expect(mockLogEvent).toHaveBeenNthCalledWith(3, mockInstance, 'screen_view', {
      screen_name: 'Listener',
      screen_class: 'Listener',
    });
  });

  it('strips blocked PII and speech keys and ignores non-primitive values', () => {
    expect(
      sanitizeAnalyticsParams({
        language_id: 'lsc-co',
        transcript: 'hola mama',
        email: 'user@example.com',
        uid: '12345',
        query: 'baño',
        clip: 'HOLA',
        gloss: 'GRACIAS',
        sign_glosses: 'HOLA, GRACIAS',
        sign_count: 58,
        invalid_nan: Number.NaN,
        nested: {foo: 'bar'},
      }),
    ).toEqual({
      language_id: 'lsc-co',
      sign_count: 58,
    });
  });

  it('maps listening durations into privacy-safe buckets', () => {
    expect(analyticsDurationBucket(0)).toBe('lt_15s');
    expect(analyticsDurationBucket(14)).toBe('lt_15s');
    expect(analyticsDurationBucket(15)).toBe('15_60s');
    expect(analyticsDurationBucket(59)).toBe('15_60s');
    expect(analyticsDurationBucket(60)).toBe('1_5m');
    expect(analyticsDurationBucket(300)).toBe('5_15m');
    expect(analyticsDurationBucket(900)).toBe('gt_15m');
  });

  it('records only safe speech startup outcome and duration buckets', () => {
    expect(speechStartupDurationBucket(0.5)).toBe('lt_1s');
    expect(speechStartupDurationBucket(2)).toBe('1_3s');
    expect(speechStartupDurationBucket(8)).toBe('3_10s');
    expect(speechStartupDurationBucket(12)).toBe('10_20s');
    expect(speechStartupDurationBucket(24)).toBe('gt_20s');

    logBreadcrumb('speech_service_start_result', {
      outcome: 'ready_after_retry',
      attempt_count: 2,
      duration_bucket: speechStartupDurationBucket(12),
    });

    expect(mockLogEvent).toHaveBeenCalledWith(mockInstance, 'speech_service_start_result', {
      outcome: 'ready_after_retry',
      attempt_count: 2,
      duration_bucket: '10_20s',
    });
  });

  it('never throws when native analytics raises an error', () => {
    mockLogEvent.mockImplementationOnce(() => {
      throw new Error('native unavailable');
    });
    expect(() => logBreadcrumb('account_deleted', {})).not.toThrow();
  });
});
