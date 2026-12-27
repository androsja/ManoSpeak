const mockLog = jest.fn();
const mockRecordError = jest.fn();
const mockSetAttribute = jest.fn((..._args: unknown[]) => Promise.resolve(null));
const mockSetAttributes = jest.fn((..._args: unknown[]) => Promise.resolve(null));
const mockCrashlyticsInstance = {app: {name: '[DEFAULT]'}};
const mockGetCrashlytics = jest.fn(() => mockCrashlyticsInstance);

jest.mock('@react-native-firebase/crashlytics', () => ({
  getCrashlytics: () => mockGetCrashlytics(),
  log: (...args: unknown[]) => mockLog(...args),
  recordError: (...args: unknown[]) => mockRecordError(...args),
  setAttribute: (...args: unknown[]) => mockSetAttribute(...args),
  setAttributes: (...args: unknown[]) => mockSetAttributes(...args),
}));

import {
  initializeCrashlytics,
  logCrashlyticsBreadcrumb,
  recordNonFatalError,
  resetCrashlyticsForTests,
  sanitizeCrashlyticsAttributes,
  setCrashlyticsContext,
} from '../CrashlyticsService';

describe('CrashlyticsService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetCrashlyticsForTests();
  });

  it('initializes once and sets app_surface attribute', () => {
    initializeCrashlytics();
    initializeCrashlytics();

    expect(mockGetCrashlytics).toHaveBeenCalledTimes(2);
    expect(mockSetAttribute).toHaveBeenCalledTimes(1);
    expect(mockSetAttribute).toHaveBeenCalledWith(mockCrashlyticsInstance, 'app_surface', 'mobile');
  });

  it('strips blocked PII keys and redacts emails from attributes and logs', () => {
    const clean = sanitizeCrashlyticsAttributes({
      current_screen: 'Listener',
      installed_signs: 58,
      email: 'user@example.com',
      uid: 'secret-uid',
      transcript: 'hola mama',
      clip: 'HOLA',
      gloss: 'GRACIAS',
      published_gloss: 'BUENOS DÍAS',
      recognized_signs: 'HOLA, GRACIAS',
      detail: 'contact user@example.com failed',
    });

    expect(clean).toEqual({
      current_screen: 'Listener',
      installed_signs: '58',
      detail: 'contact [redacted-email] failed',
    });

    logCrashlyticsBreadcrumb('account error for user@example.com');
    expect(mockLog).toHaveBeenCalledWith(
      mockCrashlyticsInstance,
      'account error for [redacted-email]',
    );
  });

  it('records non-fatal errors with area classification and hides raw error messages', () => {
    const error = new Error('Transcript and receipt details for user@example.com');
    recordNonFatalError('sign_download', error, {
      language_id: 'lsc-co',
      email: 'should-be-stripped@example.com',
    });

    expect(mockSetAttributes).toHaveBeenCalledWith(mockCrashlyticsInstance, {
      error_area: 'sign_download',
      language_id: 'lsc-co',
    });
    expect(mockRecordError).toHaveBeenCalledWith(
      mockCrashlyticsInstance,
      expect.objectContaining({message: 'Non-fatal error in sign_download'}),
      'sign_download:Error',
    );
    const recordedError = mockRecordError.mock.calls[0][1] as Error;
    expect(recordedError.stack).not.toContain('Transcript and receipt details');
    expect(recordedError.stack).not.toContain('user@example.com');
    expect(mockLog).toHaveBeenCalledWith(
      mockCrashlyticsInstance,
      'non_fatal:sign_download:Non-fatal error in sign_download',
    );
  });

  it('sets safe context attributes via setCrashlyticsContext', () => {
    setCrashlyticsContext({
      current_screen: 'VozualPlus',
      has_plus: true,
      uid: 'ignored',
    });

    expect(mockSetAttributes).toHaveBeenCalledWith(mockCrashlyticsInstance, {
      current_screen: 'VozualPlus',
      has_plus: 'true',
    });
  });

  it('records non-fatal errors for notifications, learning, and app_update areas', () => {
    recordNonFatalError('notifications', new Error('Inbox sync failed'), {stage: 'refresh_inbox'});
    recordNonFatalError('learning', new Error('Progress sync failed'), {stage: 'cloud_sync'});
    recordNonFatalError('app_update', new Error('Store lookup failed'), {stage: 'ios_store_lookup'});

    expect(mockRecordError).toHaveBeenCalledTimes(3);
    expect(mockRecordError).toHaveBeenNthCalledWith(
      1,
      mockCrashlyticsInstance,
      expect.objectContaining({message: 'Non-fatal error in notifications'}),
      'notifications:Error',
    );
    expect(mockRecordError).toHaveBeenNthCalledWith(
      2,
      mockCrashlyticsInstance,
      expect.objectContaining({message: 'Non-fatal error in learning'}),
      'learning:Error',
    );
    expect(mockRecordError).toHaveBeenNthCalledWith(
      3,
      mockCrashlyticsInstance,
      expect.objectContaining({message: 'Non-fatal error in app_update'}),
      'app_update:Error',
    );
  });
});
