import {Linking, NativeModules, Platform} from 'react-native';
import {logBreadcrumb} from './AnalyticsService';
import {APP_STORE_URL} from './AppUpdateService';
import {recordNonFatalError} from './CrashlyticsService';

export const IN_APP_REVIEW_STATE_FILENAME = 'vozual-in-app-review.json';
export const MIN_SUCCESSFUL_TRANSLATIONS = 5;
export const MIN_DAYS_SINCE_FIRST_OPEN = 3;
export const REVIEW_COOLDOWN_DAYS = 90;
export const REVIEW_ERROR_COOLDOWN_MS = 60_000;

export const APP_STORE_REVIEW_URL = `${APP_STORE_URL}?action=write-review`;
export const PLAY_STORE_PACKAGE_ID = 'com.androsja.vozual';
export const PLAY_STORE_MARKET_URL = `market://details?id=${PLAY_STORE_PACKAGE_ID}`;
export const PLAY_STORE_WEB_URL = `https://play.google.com/store/apps/details?id=${PLAY_STORE_PACKAGE_ID}`;

const DAY_MS = 24 * 60 * 60 * 1000;

type NativeInAppReviewModule = {
  requestReview: (useFakeInDebug: boolean) => Promise<boolean>;
};

export type InAppReviewState = Readonly<{
  firstOpenedAt: string;
  successfulTranslations: number;
  lastPromptAttemptAt: string | null;
}>;

export type InAppReviewEligibilityContext = Readonly<{
  isFirstSession: boolean;
  hasError: boolean;
  isTranslating: boolean;
  lastErrorAtMs: number | null;
}>;

export type CompleteTranslationOptions = Readonly<{
  hasError?: boolean;
  isTranslating?: boolean;
  deferPrompt?: boolean;
  useFakeInDebug?: boolean;
  now?: Date;
}>;

type FileSystemModule = Readonly<{
  DocumentDirectoryPath?: string;
  exists: (path: string) => Promise<boolean>;
  readFile: (path: string, encoding?: string) => Promise<string>;
  writeFile: (path: string, content: string, encoding?: string) => Promise<void>;
}>;

let stateQueue: Promise<unknown> = Promise.resolve();
let sessionInitialized = false;
let isFirstSession = true;
let lastErrorAtMs: number | null = null;
let promptInFlight = false;

function resolveFileSystem(): FileSystemModule | null {
  try {
    const loaded = require('react-native-fs') as
      | ({default?: FileSystemModule} & Partial<FileSystemModule>)
      | undefined;
    const candidate = loaded?.default ?? loaded;
    if (
      !candidate ||
      typeof candidate.exists !== 'function' ||
      typeof candidate.readFile !== 'function' ||
      typeof candidate.writeFile !== 'function' ||
      typeof candidate.DocumentDirectoryPath !== 'string'
    ) {
      return null;
    }
    return candidate as FileSystemModule;
  } catch {
    return null;
  }
}

export function getInAppReviewStatePath(): string | null {
  const fs = resolveFileSystem();
  if (!fs?.DocumentDirectoryPath) return null;
  return `${fs.DocumentDirectoryPath}/${IN_APP_REVIEW_STATE_FILENAME}`;
}

function enqueue<T>(work: () => Promise<T>): Promise<T> {
  const next = stateQueue.then(work, work);
  stateQueue = next.then(() => undefined, () => undefined);
  return next;
}

function parseTimestamp(value: unknown): number | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function safeTranslationCount(value: unknown): number {
  return Number.isSafeInteger(value) && (value as number) >= 0 ? (value as number) : 0;
}

function normalizeState(raw: unknown, now: Date): InAppReviewState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      firstOpenedAt: now.toISOString(),
      successfulTranslations: 0,
      lastPromptAttemptAt: null,
    };
  }
  const record = raw as Record<string, unknown>;
  const firstOpenedMs = parseTimestamp(record.firstOpenedAt);
  const lastPromptMs = parseTimestamp(record.lastPromptAttemptAt);
  const hasCorruptLastPrompt =
    record.lastPromptAttemptAt !== null && record.lastPromptAttemptAt !== undefined && lastPromptMs === null;

  return {
    firstOpenedAt: firstOpenedMs !== null ? new Date(firstOpenedMs).toISOString() : now.toISOString(),
    successfulTranslations: safeTranslationCount(record.successfulTranslations),
    lastPromptAttemptAt:
      lastPromptMs !== null
        ? new Date(lastPromptMs).toISOString()
        : hasCorruptLastPrompt
          ? now.toISOString()
          : null,
  };
}

async function readOrInitializeState(now: Date): Promise<InAppReviewState> {
  const fs = resolveFileSystem();
  if (!fs?.DocumentDirectoryPath) {
    if (!sessionInitialized) {
      sessionInitialized = true;
      isFirstSession = true;
    }
    return normalizeState(null, now);
  }
  const statePath = `${fs.DocumentDirectoryPath}/${IN_APP_REVIEW_STATE_FILENAME}`;
  let existed = false;
  try {
    existed = await fs.exists(statePath);
  } catch (error) {
    recordNonFatalError('in_app_review', error, {stage: 'exists_check'});
  }

  if (!existed) {
    if (!sessionInitialized) {
      sessionInitialized = true;
      isFirstSession = true;
    }
    const initial = normalizeState(null, now);
    await writeState(initial);
    return initial;
  }

  if (!sessionInitialized) {
    sessionInitialized = true;
    isFirstSession = false;
  }

  try {
    const content = await fs.readFile(statePath, 'utf8');
    return normalizeState(JSON.parse(content), now);
  } catch (error) {
    recordNonFatalError('in_app_review', error, {stage: 'read_state'});
    const fallback = normalizeState(null, now);
    await writeState(fallback).catch(() => undefined);
    return fallback;
  }
}

async function writeState(state: InAppReviewState): Promise<void> {
  const fs = resolveFileSystem();
  if (!fs?.DocumentDirectoryPath) return;
  const statePath = `${fs.DocumentDirectoryPath}/${IN_APP_REVIEW_STATE_FILENAME}`;
  try {
    await fs.writeFile(statePath, JSON.stringify(state), 'utf8');
  } catch (error) {
    recordNonFatalError('in_app_review', error, {stage: 'write_state'});
  }
}

/** Evaluates all store-policy and product-timing gates before requesting a review. */
export function isEligibleForInAppReview(
  state: InAppReviewState,
  context: InAppReviewEligibilityContext,
  now = new Date(),
): boolean {
  if (context.isFirstSession || context.hasError || context.isTranslating) {
    return false;
  }
  const nowMs = now.getTime();
  if (context.lastErrorAtMs !== null && nowMs - context.lastErrorAtMs < REVIEW_ERROR_COOLDOWN_MS) {
    return false;
  }
  if (state.successfulTranslations < MIN_SUCCESSFUL_TRANSLATIONS) {
    return false;
  }

  const firstOpenedMs = parseTimestamp(state.firstOpenedAt);
  if (firstOpenedMs === null || nowMs - firstOpenedMs < MIN_DAYS_SINCE_FIRST_OPEN * DAY_MS) {
    return false;
  }

  if (state.lastPromptAttemptAt !== null) {
    const lastPromptMs = parseTimestamp(state.lastPromptAttemptAt);
    if (lastPromptMs === null || nowMs - lastPromptMs < REVIEW_COOLDOWN_DAYS * DAY_MS) {
      return false;
    }
  }

  return true;
}

/** Records the initial install open timestamp and distinguishes first vs returning sessions. */
export function initializeInAppReview(now = new Date()): Promise<InAppReviewState> {
  return enqueue(() => readOrInitializeState(now));
}

/** Records a translation/playback error so review prompts stay clear of error states. */
export function recordInAppReviewError(now = new Date()): void {
  lastErrorAtMs = now.getTime();
}

/** Increments the persisted count of successful translations without prompting. */
export function recordSuccessfulTranslation(now = new Date()): Promise<InAppReviewState> {
  return enqueue(async () => {
    const current = await readOrInitializeState(now);
    const updated: InAppReviewState = {
      ...current,
      successfulTranslations: current.successfulTranslations + 1,
    };
    await writeState(updated);
    return updated;
  });
}

/** Checks eligibility and invokes the official Apple/Google in-app review sheet if appropriate. */
export async function maybeRequestInAppReview(
  options: Readonly<{
    hasError?: boolean;
    isTranslating?: boolean;
    useFakeInDebug?: boolean;
    now?: Date;
  }> = {},
): Promise<boolean> {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return false;
  if (promptInFlight) return false;
  const now = options.now ?? new Date();

  return enqueue(async () => {
    if (promptInFlight) return false;
    const state = await readOrInitializeState(now);
    const eligible = isEligibleForInAppReview(
      state,
      {
        isFirstSession,
        hasError: Boolean(options.hasError),
        isTranslating: Boolean(options.isTranslating),
        lastErrorAtMs,
      },
      now,
    );
    if (!eligible) return false;

    const nativeReview = NativeModules.VozualInAppReview as NativeInAppReviewModule | undefined;
    if (!nativeReview || typeof nativeReview.requestReview !== 'function') {
      return false;
    }

    promptInFlight = true;
    try {
      const useFake = Boolean(options.useFakeInDebug) && typeof __DEV__ !== 'undefined' && __DEV__;
      const attempted = await nativeReview.requestReview(useFake);
      if (!attempted) return false;

      await writeState({
        ...state,
        lastPromptAttemptAt: now.toISOString(),
      });
      logBreadcrumb('in_app_review_requested', {platform: Platform.OS});
      return true;
    } catch (error) {
      recordNonFatalError('in_app_review', error, {
        platform: Platform.OS,
        stage: 'request_review',
      });
      return false;
    } finally {
      promptInFlight = false;
    }
  });
}

/** Records a completed translation and requests the official review sheet when eligible. */
export async function completeTranslationAndMaybeRequestReview(
  options: CompleteTranslationOptions = {},
): Promise<boolean> {
  const now = options.now ?? new Date();
  if (options.hasError) {
    recordInAppReviewError(now);
    return false;
  }
  await recordSuccessfulTranslation(now);
  if (options.deferPrompt) return false;
  return maybeRequestInAppReview({
    hasError: false,
    isTranslating: Boolean(options.isTranslating),
    useFakeInDebug: options.useFakeInDebug,
    now,
  });
}

/** Opens the App Store review sheet URL on iOS or the Play Store listing on Android. */
export async function openStoreReviewPage(): Promise<boolean> {
  try {
    if (Platform.OS === 'ios') {
      await Linking.openURL(APP_STORE_REVIEW_URL);
      logBreadcrumb('store_review_page_opened', {platform: 'ios'});
      return true;
    }
    if (Platform.OS === 'android') {
      const canOpenMarket = await Linking.canOpenURL(PLAY_STORE_MARKET_URL).catch(() => false);
      await Linking.openURL(canOpenMarket ? PLAY_STORE_MARKET_URL : PLAY_STORE_WEB_URL);
      logBreadcrumb('store_review_page_opened', {platform: 'android'});
      return true;
    }
    return false;
  } catch (error) {
    recordNonFatalError('in_app_review', error, {
      platform: Platform.OS,
      stage: 'open_store_page',
    });
    return false;
  }
}

/** Development helper to exercise FakeReviewManager (Android) or StoreKit review sheet (iOS). */
export async function requestInAppReviewInDev(): Promise<boolean> {
  if (typeof __DEV__ === 'undefined' || !__DEV__) return false;
  const nativeReview = NativeModules.VozualInAppReview as NativeInAppReviewModule | undefined;
  if (!nativeReview || typeof nativeReview.requestReview !== 'function') return false;
  return nativeReview.requestReview(Platform.OS === 'android');
}

export function resetInAppReviewForTests(): void {
  stateQueue = Promise.resolve();
  sessionInitialized = false;
  isFirstSession = true;
  lastErrorAtMs = null;
  promptInFlight = false;
}
