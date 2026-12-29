const mockFiles = new Map<string, string>();

jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/mock-docs',
  exists: jest.fn(async (filePath: string) => mockFiles.has(filePath)),
  readFile: jest.fn(async (filePath: string) => {
    const value = mockFiles.get(filePath);
    if (value === undefined) throw new Error('ENOENT');
    return value;
  }),
  writeFile: jest.fn(async (filePath: string, content: string) => {
    mockFiles.set(filePath, content);
  }),
}));

jest.mock('../AnalyticsService', () => ({
  logBreadcrumb: jest.fn(),
}));

jest.mock('../CrashlyticsService', () => ({
  recordNonFatalError: jest.fn(),
}));

import {Linking, NativeModules, Platform} from 'react-native';
import {logBreadcrumb} from '../AnalyticsService';
import {
  APP_STORE_REVIEW_URL,
  completeTranslationAndMaybeRequestReview,
  getInAppReviewStatePath,
  initializeInAppReview,
  maybeRequestInAppReview,
  MIN_DAYS_SINCE_FIRST_OPEN,
  MIN_SUCCESSFUL_TRANSLATIONS,
  openStoreReviewPage,
  PLAY_STORE_MARKET_URL,
  PLAY_STORE_WEB_URL,
  recordInAppReviewError,
  recordSuccessfulTranslation,
  requestInAppReviewInDev,
  resetInAppReviewForTests,
  REVIEW_COOLDOWN_DAYS,
} from '../InAppReviewService';

const DAY_MS = 24 * 60 * 60 * 1000;

function readPersistedState() {
  const path = getInAppReviewStatePath();
  if (!path) throw new Error('Expected in-app review state path');
  const raw = mockFiles.get(path);
  if (!raw) throw new Error('Missing persisted review state');
  return JSON.parse(raw) as {
    firstOpenedAt: string;
    successfulTranslations: number;
    lastPromptAttemptAt: string | null;
  };
}

function writePersistedState(state: {
  firstOpenedAt: string;
  successfulTranslations: number;
  lastPromptAttemptAt: string | null;
}) {
  const path = getInAppReviewStatePath();
  if (!path) throw new Error('Expected in-app review state path');
  mockFiles.set(path, JSON.stringify(state));
}

describe('InAppReviewService', () => {
  const originalPlatform = Platform.OS;
  const originalDev = (globalThis as {__DEV__?: boolean}).__DEV__;

  beforeEach(() => {
    mockFiles.clear();
    (logBreadcrumb as jest.Mock).mockClear();
    resetInAppReviewForTests();
    Object.defineProperty(Platform, 'OS', {value: 'ios', configurable: true});
    (globalThis as {__DEV__?: boolean}).__DEV__ = false;
    NativeModules.VozualInAppReview = {
      requestReview: jest.fn(async () => true),
    };
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', {value: originalPlatform, configurable: true});
    (globalThis as {__DEV__?: boolean}).__DEV__ = originalDev;
    delete NativeModules.VozualInAppReview;
    jest.restoreAllMocks();
  });

  it('never prompts during the first session even if translation count and age thresholds pass', async () => {
    const day0 = new Date('2026-12-01T12:00:00.000Z');
    await initializeInAppReview(day0);

    const day4 = new Date(day0.getTime() + (MIN_DAYS_SINCE_FIRST_OPEN + 1) * DAY_MS);
    for (let i = 0; i < MIN_SUCCESSFUL_TRANSLATIONS; i += 1) {
      await expect(completeTranslationAndMaybeRequestReview({now: day4})).resolves.toBe(false);
    }

    expect(NativeModules.VozualInAppReview.requestReview).not.toHaveBeenCalled();
    expect(readPersistedState().successfulTranslations).toBe(MIN_SUCCESSFUL_TRANSLATIONS);
    expect(readPersistedState().lastPromptAttemptAt).toBeNull();
  });

  it('requires at least 5 successful translations and 3 elapsed days before prompting', async () => {
    const day0 = new Date('2026-12-01T12:00:00.000Z');
    writePersistedState({
      firstOpenedAt: day0.toISOString(),
      successfulTranslations: MIN_SUCCESSFUL_TRANSLATIONS - 2,
      lastPromptAttemptAt: null,
    });
    await initializeInAppReview(new Date(day0.getTime() + 1 * DAY_MS));

    // 4th translation (still < 5) after 4 days -> blocked.
    const day4 = new Date(day0.getTime() + 4 * DAY_MS);
    await expect(completeTranslationAndMaybeRequestReview({now: day4})).resolves.toBe(false);
    expect(NativeModules.VozualInAppReview.requestReview).not.toHaveBeenCalled();

    // Reset state to < 3 days with >= 5 translations -> blocked.
    resetInAppReviewForTests();
    writePersistedState({
      firstOpenedAt: day0.toISOString(),
      successfulTranslations: MIN_SUCCESSFUL_TRANSLATIONS,
      lastPromptAttemptAt: null,
    });
    const day2 = new Date(day0.getTime() + (MIN_DAYS_SINCE_FIRST_OPEN - 0.1) * DAY_MS);
    await initializeInAppReview(day2);
    await expect(completeTranslationAndMaybeRequestReview({now: day2})).resolves.toBe(false);
    expect(NativeModules.VozualInAppReview.requestReview).not.toHaveBeenCalled();

    // Exactly at >= 3 days on a returning session -> prompts once.
    const day3 = new Date(day0.getTime() + MIN_DAYS_SINCE_FIRST_OPEN * DAY_MS);
    await expect(completeTranslationAndMaybeRequestReview({now: day3})).resolves.toBe(true);
    expect(NativeModules.VozualInAppReview.requestReview).toHaveBeenCalledTimes(1);
    expect(NativeModules.VozualInAppReview.requestReview).toHaveBeenCalledWith(false);
    expect(readPersistedState().lastPromptAttemptAt).toBe(day3.toISOString());
    expect(logBreadcrumb).toHaveBeenCalledWith('in_app_review_requested', {platform: 'ios'});
  });

  it('never prompts when an error occurred, during error cooldown, or mid-translation', async () => {
    const day0 = new Date('2026-12-01T12:00:00.000Z');
    const day5 = new Date(day0.getTime() + 5 * DAY_MS);
    writePersistedState({
      firstOpenedAt: day0.toISOString(),
      successfulTranslations: 6,
      lastPromptAttemptAt: null,
    });
    await initializeInAppReview(day5);

    // Error flagged directly.
    await expect(
      completeTranslationAndMaybeRequestReview({hasError: true, now: day5}),
    ).resolves.toBe(false);
    expect(readPersistedState().successfulTranslations).toBe(6);

    // Active translation in progress.
    await expect(
      maybeRequestInAppReview({isTranslating: true, now: day5}),
    ).resolves.toBe(false);

    // Recent error cooldown.
    recordInAppReviewError(day5);
    await expect(
      completeTranslationAndMaybeRequestReview({now: new Date(day5.getTime() + 10_000)}),
    ).resolves.toBe(false);
    expect(readPersistedState().successfulTranslations).toBe(7);

    // After cooldown expires cleanly -> eligible.
    const afterCooldown = new Date(day5.getTime() + 120_000);
    await expect(
      completeTranslationAndMaybeRequestReview({now: afterCooldown}),
    ).resolves.toBe(true);
    expect(NativeModules.VozualInAppReview.requestReview).toHaveBeenCalledTimes(1);
  });

  it('enforces a 90-day cooldown between review prompt attempts', async () => {
    const day0 = new Date('2026-10-01T00:00:00.000Z');
    const firstAttempt = new Date('2026-10-10T00:00:00.000Z');
    writePersistedState({
      firstOpenedAt: day0.toISOString(),
      successfulTranslations: 8,
      lastPromptAttemptAt: firstAttempt.toISOString(),
    });
    await initializeInAppReview(firstAttempt);

    const day89 = new Date(firstAttempt.getTime() + (REVIEW_COOLDOWN_DAYS - 1) * DAY_MS);
    await expect(completeTranslationAndMaybeRequestReview({now: day89})).resolves.toBe(false);
    expect(NativeModules.VozualInAppReview.requestReview).not.toHaveBeenCalled();

    Object.defineProperty(Platform, 'OS', {value: 'android', configurable: true});
    const day90 = new Date(firstAttempt.getTime() + REVIEW_COOLDOWN_DAYS * DAY_MS);
    await expect(completeTranslationAndMaybeRequestReview({now: day90})).resolves.toBe(true);
    expect(NativeModules.VozualInAppReview.requestReview).toHaveBeenCalledWith(false);
    expect(readPersistedState().lastPromptAttemptAt).toBe(day90.toISOString());
    expect(logBreadcrumb).toHaveBeenCalledWith('in_app_review_requested', {platform: 'android'});
  });

  it('allows FakeReviewManager only when requested explicitly in debug on Android', async () => {
    const day0 = new Date('2026-12-01T00:00:00.000Z');
    const day5 = new Date(day0.getTime() + 5 * DAY_MS);
    writePersistedState({
      firstOpenedAt: day0.toISOString(),
      successfulTranslations: 4,
      lastPromptAttemptAt: null,
    });
    await initializeInAppReview(day5);
    await recordSuccessfulTranslation(day5);

    Object.defineProperty(Platform, 'OS', {value: 'android', configurable: true});
    (globalThis as {__DEV__?: boolean}).__DEV__ = true;

    await expect(requestInAppReviewInDev()).resolves.toBe(true);
    expect(NativeModules.VozualInAppReview.requestReview).toHaveBeenLastCalledWith(true);

    (globalThis as {__DEV__?: boolean}).__DEV__ = false;
    await expect(requestInAppReviewInDev()).resolves.toBe(false);
  });

  it('opens official App Store write-review link on iOS and Play Store listing on Android', async () => {
    const openUrlSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const canOpenSpy = jest.spyOn(Linking, 'canOpenURL').mockResolvedValue(true);

    Object.defineProperty(Platform, 'OS', {value: 'ios', configurable: true});
    await expect(openStoreReviewPage()).resolves.toBe(true);
    expect(openUrlSpy).toHaveBeenCalledWith(APP_STORE_REVIEW_URL);
    expect(APP_STORE_REVIEW_URL).toContain('?action=write-review');
    expect(logBreadcrumb).toHaveBeenCalledWith('store_review_page_opened', {platform: 'ios'});

    Object.defineProperty(Platform, 'OS', {value: 'android', configurable: true});
    await expect(openStoreReviewPage()).resolves.toBe(true);
    expect(canOpenSpy).toHaveBeenCalledWith(PLAY_STORE_MARKET_URL);
    expect(openUrlSpy).toHaveBeenCalledWith(PLAY_STORE_MARKET_URL);

    canOpenSpy.mockResolvedValueOnce(false);
    await expect(openStoreReviewPage()).resolves.toBe(true);
    expect(openUrlSpy).toHaveBeenCalledWith(PLAY_STORE_WEB_URL);
  });
});
