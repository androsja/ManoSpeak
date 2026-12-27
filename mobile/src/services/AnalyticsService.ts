import {logCrashlyticsBreadcrumb, setCrashlyticsContext} from './CrashlyticsService';

export type AnalyticsScreenName =
  | 'Listener'
  | 'SignLanguageLibrary'
  | 'SignLanguageCatalog'
  | 'AccountActivation'
  | 'Settings'
  | 'VozualPlus'
  | 'AccessPolicyGuide'
  | 'NotificationInbox'
  | 'NotificationPreferences'
  | 'WelcomeHook'
  | 'LearnHome'
  | 'LessonPlayer'
  | 'LessonSummary'
  | 'SpeakToDeaf'
  | 'HandshapeLab';

export type AnalyticsBreadcrumbMap = {
  library_opened: {source: 'header_badge' | 'update_banner' | 'initial_setup' | 'app'};
  library_language_selected: {language_id: string};
  library_catalog_opened: {language_id: string; installed_count: number};
  library_sign_preview_opened: {installed: boolean};
  library_sign_preview_played: {
    access_stage: 'guest' | 'trial' | 'free' | 'plus';
    remaining_today?: number;
  };
  library_sign_preview_limit_reached: {
    access_stage: 'guest' | 'trial' | 'free';
    daily_limit: number;
  };
  library_download_started: {language_id: string; is_update: boolean; pending_count: number};
  library_download_completed: {
    language_id: string;
    is_update: boolean;
    installed_count: number;
    success: boolean;
  };
  library_phrase_cycled: {language_id: string};
  library_setup_completed: {initial_setup: boolean; installed_count: number};
  listening_started: {
    mode: 'continuous' | 'phrase';
    speed: number;
    installed_signs: number;
    has_account: boolean;
    has_plus: boolean;
  };
  listening_stopped: {
    mode: 'continuous' | 'phrase';
    duration_bucket: 'lt_15s' | '15_60s' | '1_5m' | '5_15m' | 'gt_15m';
    matched_signs: number;
    has_plus: boolean;
  };
  playback_speed_changed: {speed: number};
  listening_mode_changed: {mode: 'continuous' | 'phrase'};
  sign_playback_completed: {source: 'voice' | 'suggestion'; sign_count: number};
  speech_error_shown: {
    reason: 'mic_permission' | 'offline_speech' | 'no_speech' | 'native_unavailable' | 'other';
  };
  quota_blocked_shown: {has_account: boolean; has_plus: boolean};
  plus_sheet_opened: {source: 'settings' | 'quota_modal' | 'account_flow'};
  plus_plan_selected: {plan_id: string; action: 'purchase' | 'switch'};
  plus_purchase_result: {
    plan_id: string;
    outcome: 'completed' | 'pending' | 'cancelled' | 'error';
  };
  plus_restore_result: {outcome: 'restored' | 'pending' | 'empty' | 'error'};
  account_signin_started: {provider: 'google' | 'apple'};
  account_signin_result: {
    provider: 'google' | 'apple';
    outcome: 'success' | 'cancelled' | 'error';
  };
  account_deleted: Record<string, never>;
  speech_service_start_result: {
    outcome: 'ready' | 'ready_after_retry' | 'failed';
    attempt_count: 1 | 2;
    duration_bucket: 'lt_1s' | '1_3s' | '3_10s' | '10_20s' | 'gt_20s';
  };
  remote_config_load_result: {outcome: 'loaded' | 'fallback'};
  app_init_result: {outcome: 'ready' | 'fallback'};
  mode_selected: {
    mode: 'learn' | 'speak' | 'listen';
    source: 'tab_bar' | 'welcome_hook' | 'summary';
  };
  welcome_hook_action: {action: 'select_mode' | 'skip'};
  speak_phrase_played: {
    source: 'voice' | 'text' | 'quick_phrase';
    sign_count: number;
    slow_mode: boolean;
  };
  lesson_started: {
    unit_id: string;
    real_speed: boolean;
    is_daily: boolean;
    is_novedades: boolean;
  };
  lesson_completed: {
    unit_id: string;
    sign_count: number;
    streak_days: number;
    built_phrase: boolean;
    real_speed: boolean;
  };
  daily_challenge_completed: {
    streak_days: number;
    sign_count: number;
  };
  handshape_posture_selected: {
    posture_id: string;
    matching_count: number;
  };
  notification_inbox_opened: {
    unread_count: number;
    offline: boolean;
  };
};

export type AnalyticsBreadcrumbName = keyof AnalyticsBreadcrumbMap;

type AnalyticsParamValue = string | number | boolean;

type AnalyticsSdk = {
  getAnalytics: () => unknown;
  logEvent: (
    analytics: unknown,
    name: string,
    params?: Record<string, AnalyticsParamValue>,
  ) => void;
  setConsent?: (
    analytics: unknown,
    consent: {
      ad_storage?: boolean;
      ad_user_data?: boolean;
      ad_personalization?: boolean;
      analytics_storage?: boolean;
    },
  ) => Promise<void>;
};

const BLOCKED_PARAM_KEYS = new Set([
  'audio',
  'transcript',
  'phrase',
  'phrase_text',
  'spanish',
  'search',
  'query',
  'email',
  'uid',
  'user_id',
  'displayname',
  'display_name',
  'token',
  'receipt',
  'clip',
  'gloss',
  'published_gloss',
  'sign',
  'sign_name',
  'sign_id',
  'recognized_sign',
  'recognized_signs',
  'glosses',
  'sign_gloss',
  'sign_glosses',
  'recognized_gloss',
  'recognized_glosses',
  'utterance',
  'spoken_text',
]);

let cachedSdk: AnalyticsSdk | null | undefined;
let consentInitialized = false;
let lastLoggedScreen: AnalyticsScreenName | undefined;

function resolveAnalyticsSdk(): AnalyticsSdk | null {
  if (cachedSdk !== undefined) return cachedSdk;
  try {
    // Load lazily so Jest suites using minimal react-native mocks stay isolated.
    const mod = require('@react-native-firebase/analytics') as Partial<AnalyticsSdk>;
    if (typeof mod?.getAnalytics === 'function' && typeof mod?.logEvent === 'function') {
      cachedSdk = {
        getAnalytics: mod.getAnalytics,
        logEvent: mod.logEvent,
        setConsent: typeof mod.setConsent === 'function' ? mod.setConsent : undefined,
      };
      return cachedSdk;
    }
  } catch {
    // Analytics is optional; translation must continue if the native module is absent.
  }
  cachedSdk = null;
  return null;
}

function getConfiguredAnalytics(): {sdk: AnalyticsSdk; instance: unknown} | null {
  const sdk = resolveAnalyticsSdk();
  if (!sdk) return null;
  try {
    const instance = sdk.getAnalytics();
    if (!consentInitialized && sdk.setConsent) {
      consentInitialized = true;
      sdk.setConsent(instance, {
        ad_storage: false,
        ad_user_data: false,
        ad_personalization: false,
        analytics_storage: true,
      }).catch(() => undefined);
    }
    return {sdk, instance};
  } catch {
    return null;
  }
}

export function sanitizeAnalyticsParams(
  params: Record<string, unknown>,
): Record<string, AnalyticsParamValue> {
  const clean: Record<string, AnalyticsParamValue> = {};
  for (const [rawKey, rawValue] of Object.entries(params)) {
    const key = rawKey.trim().toLowerCase().slice(0, 40);
    if (!key || BLOCKED_PARAM_KEYS.has(key)) continue;
    if (typeof rawValue === 'string') {
      clean[key] = rawValue.slice(0, 100);
    } else if (typeof rawValue === 'number' && Number.isFinite(rawValue)) {
      clean[key] = rawValue;
    } else if (typeof rawValue === 'boolean') {
      clean[key] = rawValue;
    }
  }
  return clean;
}

export function analyticsDurationBucket(
  seconds: number,
): AnalyticsBreadcrumbMap['listening_stopped']['duration_bucket'] {
  if (!Number.isFinite(seconds) || seconds < 15) return 'lt_15s';
  if (seconds < 60) return '15_60s';
  if (seconds < 300) return '1_5m';
  if (seconds < 900) return '5_15m';
  return 'gt_15m';
}

export function speechStartupDurationBucket(
  seconds: number,
): AnalyticsBreadcrumbMap['speech_service_start_result']['duration_bucket'] {
  if (!Number.isFinite(seconds) || seconds < 1) return 'lt_1s';
  if (seconds < 3) return '1_3s';
  if (seconds < 10) return '3_10s';
  if (seconds < 20) return '10_20s';
  return 'gt_20s';
}

export function logBreadcrumb<K extends AnalyticsBreadcrumbName>(
  name: K,
  params: AnalyticsBreadcrumbMap[K],
): void {
  const client = getConfiguredAnalytics();
  if (!client) return;
  try {
    const clean = sanitizeAnalyticsParams(params as Record<string, unknown>);
    client.sdk.logEvent(client.instance, name, clean);
    const summary = Object.keys(clean).length > 0 ? ` ${JSON.stringify(clean)}` : '';
    logCrashlyticsBreadcrumb(`breadcrumb:${name}${summary}`);
  } catch {
    // Never let telemetry failures interfere with user interactions.
  }
}

export function logScreenBreadcrumb(screenName: AnalyticsScreenName): void {
  if (lastLoggedScreen === screenName) return;
  const client = getConfiguredAnalytics();
  if (!client) return;
  lastLoggedScreen = screenName;
  try {
    client.sdk.logEvent(client.instance, 'screen_view', {
      screen_name: screenName,
      screen_class: screenName,
    });
    setCrashlyticsContext({current_screen: screenName});
    logCrashlyticsBreadcrumb(`screen:${screenName}`);
  } catch {
    // Never let telemetry failures interfere with user interactions.
  }
}

export function resetAnalyticsForTests(): void {
  cachedSdk = undefined;
  consentInitialized = false;
  lastLoggedScreen = undefined;
}
