import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator,
  AppState,
  Alert,
  Animated,
  BackHandler,
  Easing,
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  filterPublishedSigns,
  isNewlyPublishedSign,
  installSignLanguageChanges,
  type InstalledPhrase,
  listSignLanguages,
  listVersionedJsonReleaseLanguages,
  selectSignLanguage,
  type PublishedSign,
  type SignLanguageStatus,
  type SignLibraryInstallProgress,
} from '../services/SignLanguageService';
import {playableLscPhraseSuggestions} from '../services/LscPhraseAssetCatalogService';
import {publishedAtForLscGloss} from '../services/LinguisticCatalogService';
import {ensureAndroidSpeechModel} from '../services/AndroidSpeechModelService';
import {SignPreviewModal} from './SignPreviewModal';
import {type TranslationKey, type TranslationValues, useI18n} from '../i18n/I18n';
import {logBreadcrumb, logScreenBreadcrumb} from '../services/AnalyticsService';
import {recordNonFatalError} from '../services/CrashlyticsService';
import {
  loadSignPreviewUsage,
  recordSignPreviewPlayback,
} from '../services/SignPreviewUsageService';
import {millisecondsUntilNextUsageDay} from '../services/UsageMeterService';
import type {AccessGuideStage} from './AccessPolicyGuide';

type Props = {
  initialSetup: boolean;
  openCatalogDirectly?: boolean;
  shellHeaderManaged?: boolean;
  onContinue: (statuses: readonly SignLanguageStatus[]) => void;
  onLibraryUpdated?: (statuses: readonly SignLanguageStatus[]) => void;
  onSelectedLanguageChange?: (languageId: string) => Promise<void>;
  accountId?: string;
  accessStage: AccessGuideStage;
  previewLimitsEnabled: boolean;
  freeDailyPreviewLimit: number;
  trialDailyPreviewLimit: number;
  hasPlusEntitlement: boolean;
  onOpenPlus: () => void;
};

const CATALOG_PAGE_SIZE = 100;
const LARGE_CATALOG_THRESHOLD = 100;
const ALL_CATEGORIES = 'all';
const INSTALLED_CATEGORY = 'installed';
const GLOSS_COLLATOR = new Intl.Collator('es-CO', {
  ignorePunctuation: true,
  numeric: true,
  sensitivity: 'base',
});

function normalizedGloss(gloss: string): string {
  return gloss.trim().toLocaleUpperCase('es-CO');
}

/** Returns downloaded remote phrases whose complete sequence is available locally. */
export function recommendedPhrasesForInstalledLibrary(
  phrases: readonly Pick<InstalledPhrase, 'spanish' | 'glossSequence'>[],
  signs: readonly Pick<PublishedSign, 'gloss'>[],
): string[] {
  const availableGlosses = new Set(signs.map(sign => normalizedGloss(sign.gloss)));
  return phrases
    .filter(phrase => phrase.glossSequence.every(gloss => availableGlosses.has(normalizedGloss(gloss))))
    .map(phrase => phrase.spanish);
}

/** Suggests playable phrases for the currently selected language library. */
export function possibleLibraryPhrases(
  language?: Pick<SignLanguageStatus, 'installedSigns' | 'installedPhrases' | 'phrases'>,
): string[] {
  const installedSigns = language?.installedSigns ?? [];
  const remotePhrases = language?.installedPhrases.length
    ? language.installedPhrases
    : (language?.phrases ?? []);
  return Array.from(new Set([
    ...recommendedPhrasesForInstalledLibrary(remotePhrases, installedSigns),
    ...playableLscPhraseSuggestions(installedSigns),
  ]));
}

export function handleLibraryBack(
  catalogLanguageId: string,
  closeCatalog: () => void,
  closeLibrary: () => void,
): boolean {
  if (catalogLanguageId) {
    closeCatalog();
  } else {
    closeLibrary();
  }
  return true;
}

function megabytes(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1)} MB`;
}

/** Formats the active download stage label and step completion indices. */
export function describeInstallProgress(
  detail: SignLibraryInstallProgress | undefined,
  t: (key: TranslationKey, params?: TranslationValues) => string,
): {
  stageLabel: string;
  counterLabel: string;
  activeGloss: string;
  activeStepIndex: number;
} {
  const stage = detail?.stage ?? 'preparing';
  const gloss = detail?.currentGloss?.trim() ?? '';
  const completed = detail?.completedSigns ?? 0;
  const total = detail?.totalSigns ?? 0;
  const counterLabel = total > 0
    ? t('library.install.counter', {completed: Math.min(completed, total), total})
    : '';
  let stageLabel = t('library.install.stage.preparing');
  let activeStepIndex = 0;

  if (stage === 'downloading') {
    stageLabel = gloss
      ? t('library.install.stage.downloading', {gloss})
      : t('library.install.stage.preparing');
    activeStepIndex = 0;
  } else if (stage === 'verifying') {
    stageLabel = gloss
      ? t('library.install.stage.verifying', {gloss})
      : t('library.install.stage.preparing');
    activeStepIndex = 1;
  } else if (stage === 'phrases') {
    stageLabel = t('library.install.stage.phrases');
    activeStepIndex = 2;
  } else if (stage === 'saving') {
    stageLabel = t('library.install.stage.saving');
    activeStepIndex = 3;
  }

  return {
    stageLabel,
    counterLabel,
    activeGloss: gloss,
    activeStepIndex,
  };
}

/** Computes unified initial-setup percentage and stage label across signs, voice, and activation. */
export function resolveInitialSetupProgress({
  signsProgress,
  signsDone,
  voiceProgress,
  voiceDone,
  finalizing,
  isAndroid,
  detail,
  t,
}: {
  signsProgress: number;
  signsDone: boolean;
  voiceProgress: number;
  voiceDone: boolean;
  finalizing: boolean;
  isAndroid: boolean;
  detail?: SignLibraryInstallProgress;
  t: (key: TranslationKey, params?: TranslationValues) => string;
}): {
  fraction: number;
  percent: number;
  stageLabel: string;
  counterLabel: string;
  activeGloss: string;
  activeStepIndex: number;
} {
  const base = describeInstallProgress(detail, t);
  const clampedSigns = Math.max(0, Math.min(1, signsProgress));
  const clampedVoice = Math.max(0, Math.min(100, voiceProgress));

  if (finalizing) {
    return {
      fraction: 0.99,
      percent: 99,
      stageLabel: t('library.install.stage.finalizing'),
      counterLabel: base.counterLabel,
      activeGloss: '',
      activeStepIndex: 3,
    };
  }

  if (isAndroid) {
    const voiceFraction = voiceDone ? 1 : clampedVoice / 100;
    const weighted = (signsDone ? 1 : clampedSigns) * 0.25 + voiceFraction * 0.75;
    const fraction = Math.min(0.98, weighted * 0.98);
    if (signsDone && !voiceDone) {
      return {
        fraction,
        percent: Math.round(fraction * 100),
        stageLabel: clampedVoice >= 99
          ? t('library.install.stage.voiceVerifying')
          : t('library.install.stage.voiceDownloading', {progress: clampedVoice}),
        counterLabel: base.counterLabel,
        activeGloss: '',
        activeStepIndex: 3,
      };
    }
    return {
      fraction,
      percent: Math.round(fraction * 100),
      ...base,
    };
  }

  const fraction = Math.min(0.97, clampedSigns * 0.97);
  return {
    fraction,
    percent: Math.round(fraction * 100),
    ...base,
  };
}

function AnimatedShimmerBar({progress}: {progress: number}) {
  const shimmer = useRef(new Animated.Value(0)).current;
  const clamped = Math.max(0.03, Math.min(1, progress));

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(shimmer, {
        toValue: 1,
        duration: 1400,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [shimmer]);

  const sweepTranslate = shimmer.interpolate({
    inputRange: [0, 1],
    outputRange: [-120, 280],
  });

  return (
    <View style={styles.progressTrack}>
      <View style={[styles.progressFill, {width: `${Math.round(clamped * 100)}%`}]}>
        <Animated.View
          style={[
            styles.progressShimmer,
            {transform: [{translateX: sweepTranslate}]},
          ]}
        />
      </View>
    </View>
  );
}

export function ModernDownloadShowcase({
  signsProgress,
  signsDone,
  voiceProgress,
  voiceDone,
  finalizing,
  detail,
  recentGlosses,
  isUpdate = false,
  compact = false,
  t,
}: {
  signsProgress: number;
  signsDone: boolean;
  voiceProgress: number;
  voiceDone: boolean;
  finalizing: boolean;
  detail?: SignLibraryInstallProgress;
  recentGlosses: readonly string[];
  isUpdate?: boolean;
  compact?: boolean;
  t: (key: TranslationKey, params?: TranslationValues) => string;
}) {
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1100,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 1100,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    pulseLoop.start();
    return () => pulseLoop.stop();
  }, [pulse]);

  const dotOpacity = pulse.interpolate({inputRange: [0, 1], outputRange: [0.4, 1]});
  const includeVoiceStep = !isUpdate && Platform.OS === 'android';
  const info = resolveInitialSetupProgress({
    signsProgress,
    signsDone,
    voiceProgress,
    voiceDone,
    finalizing,
    isAndroid: includeVoiceStep,
    detail,
    t,
  });
  const steps = [
    t('library.install.step.signs'),
    t('library.install.step.integrity'),
    t('library.install.step.phrases'),
    includeVoiceStep
      ? t('library.install.androidVoice', {progress: voiceDone ? 100 : voiceProgress})
      : t('library.install.step.offline'),
  ];

  return (
    <ScrollView
      style={[styles.container, compact && styles.directContainer]}
      contentContainerStyle={styles.downloadShowcaseContent}
      showsVerticalScrollIndicator={false}
    >
      {!compact && <Text style={styles.brand}>VOZUAL</Text>}
      <Text style={compact ? styles.updateShowcaseTitle : styles.title}>
        {t(isUpdate ? 'library.update.title' : 'library.install.title')}
      </Text>
      <Text style={compact ? styles.updateShowcaseDescription : styles.description}>
        {t(isUpdate ? 'library.update.subtitle' : 'library.install.subtitle')}
      </Text>

      <View style={styles.downloadCard}>
        <View style={styles.cardHeaderRow}>
          <View style={styles.heroMeta}>
            <View style={styles.stageRow}>
              <Animated.View style={[styles.liveDot, {opacity: dotOpacity}]} />
              <Text style={styles.stageText} numberOfLines={2}>{info.stageLabel}</Text>
            </View>
            {info.counterLabel ? (
              <Text style={styles.counterText}>{info.counterLabel}</Text>
            ) : null}
          </View>
          <Text style={styles.percentHeadline}>{info.percent}%</Text>
        </View>

        <AnimatedShimmerBar progress={info.fraction} />

        {/* Progress changes many times per second here. Rows keep a stable key and
            their own native view: remounting flattened rows crashed Android with
            "addViewAt: failed to insert view". */}
        <View collapsable={false} style={styles.stepList}>
          {steps.map((stepLabel, index) => {
            const done = index < info.activeStepIndex || (index === 3 && finalizing && info.percent >= 100);
            const active = index === info.activeStepIndex && !done;
            return (
              <View collapsable={false} key={`step-${index}`} style={styles.stepRow}>
                <View style={[
                  styles.stepBadge,
                  done && styles.stepBadgeDone,
                  active && styles.stepBadgeActive,
                ]}>
                  <Text style={[
                    styles.stepBadgeText,
                    (done || active) && styles.stepBadgeTextActive,
                  ]}>
                    {done ? '✓' : active ? '•' : `${index + 1}`}
                  </Text>
                </View>
                <Text style={[
                  styles.stepText,
                  done && styles.stepTextDone,
                  active && styles.stepTextActive,
                ]}>
                  {stepLabel}
                </Text>
              </View>
            );
          })}
        </View>

        {recentGlosses.length > 0 ? (
          <View collapsable={false} style={styles.glossTrail}>
            {recentGlosses.map((gloss, index) => {
              const isCurrent = index === recentGlosses.length - 1 && info.activeGloss === gloss;
              return (
                <View
                  collapsable={false}
                  key={`gloss-slot-${index}`}
                  style={[styles.glossPill, isCurrent && styles.glossPillActive]}
                >
                  <Text style={[styles.glossPillText, isCurrent && styles.glossPillTextActive]}>
                    {isCurrent ? `⟳ ${gloss}` : `✓ ${gloss}`}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : null}
      </View>
    </ScrollView>
  );
}

export function SignLanguageLibraryScreen({
  initialSetup,
  openCatalogDirectly = false,
  shellHeaderManaged = false,
  onContinue,
  onLibraryUpdated,
  onSelectedLanguageChange,
  accountId,
  accessStage,
  previewLimitsEnabled,
  freeDailyPreviewLimit,
  trialDailyPreviewLimit,
  hasPlusEntitlement,
  onOpenPlus,
}: Props) {
  const {t} = useI18n();
  const [languages, setLanguages] = useState<SignLanguageStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeLanguageId, setActiveLanguageId] = useState('');
  const [progress, setProgress] = useState(0);
  const [signsDone, setSignsDone] = useState(false);
  const [installDetail, setInstallDetail] = useState<SignLibraryInstallProgress | undefined>(undefined);
  const [recentInstallGlosses, setRecentInstallGlosses] = useState<string[]>([]);
  const [voiceProgress, setVoiceProgress] = useState(0);
  const [voiceDone, setVoiceDone] = useState(false);
  const [finalizingInstall, setFinalizingInstall] = useState(false);
  const [catalogLanguageId, setCatalogLanguageId] = useState('');
  const [previewSign, setPreviewSign] = useState<PublishedSign | null>(null);
  const [previewUsageCount, setPreviewUsageCount] = useState(0);
  const [previewUsageLoading, setPreviewUsageLoading] = useState(false);
  const [previewUsageError, setPreviewUsageError] = useState(false);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(ALL_CATEGORIES);
  const [visibleLimit, setVisibleLimit] = useState(CATALOG_PAGE_SIZE);
  const [suggestionIndex, setSuggestionIndex] = useState(0);

  const previewDailyLimit = hasPlusEntitlement
    || !previewLimitsEnabled
    || accessStage === 'plus'
    ? null
    : accessStage === 'trial'
      ? trialDailyPreviewLimit
      : freeDailyPreviewLimit;
  const previewRemainingCount = previewDailyLimit === null
    ? undefined
    : Math.max(0, previewDailyLimit - previewUsageCount);

  const requestPreviewPlayback = useCallback(async (): Promise<'allowed' | 'limit' | 'error'> => {
    if (previewDailyLimit === null) {
      logBreadcrumb('library_sign_preview_played', {access_stage: accessStage});
      return 'allowed';
    }
    try {
      const result = await recordSignPreviewPlayback(accountId, previewDailyLimit);
      setPreviewUsageCount(result.consumedCount);
      setPreviewUsageError(false);
      if (!result.allowed) {
        logBreadcrumb('library_sign_preview_limit_reached', {
          access_stage: accessStage === 'trial' ? 'trial' : 'free',
          daily_limit: previewDailyLimit,
        });
        return 'limit';
      }
      logBreadcrumb('library_sign_preview_played', {
        access_stage: accessStage,
        remaining_today: result.remainingCount,
      });
      if (result.remainingCount === 0) {
        logBreadcrumb('library_sign_preview_limit_reached', {
          access_stage: accessStage === 'trial' ? 'trial' : 'free',
          daily_limit: previewDailyLimit,
        });
      }
      return 'allowed';
    } catch {
      setPreviewUsageError(true);
      return 'error';
    }
  }, [accessStage, accountId, previewDailyLimit]);

  const catalogLanguage = languages.find(language => language.id === catalogLanguageId);
  const installedSignIds = useMemo(
    () => new Set(catalogLanguage?.installedSigns.map(sign => sign.id) ?? []),
    [catalogLanguage],
  );
  useEffect(() => {
    let mounted = true;
    if (!previewSign || !installedSignIds.has(previewSign.id) || previewDailyLimit === null) {
      setPreviewUsageCount(0);
      setPreviewUsageLoading(false);
      setPreviewUsageError(false);
      return () => { mounted = false; };
    }
    const refreshUsage = async () => {
      setPreviewUsageLoading(true);
      setPreviewUsageError(false);
      try {
        const count = await loadSignPreviewUsage(accountId);
        if (mounted) setPreviewUsageCount(count);
      } catch {
        if (mounted) setPreviewUsageError(true);
      } finally {
        if (mounted) setPreviewUsageLoading(false);
      }
    };
    refreshUsage().catch(() => undefined);
    const resetTimer = setTimeout(() => {
      refreshUsage().catch(() => undefined);
    }, millisecondsUntilNextUsageDay() + 250);
    const appStateSubscription = AppState.addEventListener('change', nextState => {
      if (nextState === 'active') refreshUsage().catch(() => undefined);
    });
    return () => {
      mounted = false;
      clearTimeout(resetTimer);
      appStateSubscription.remove();
    };
  }, [accountId, installedSignIds, previewDailyLimit, previewSign]);
  const catalogInstalledSignature = useMemo(
    () => (catalogLanguage?.installedSigns ?? [])
      .map(sign => `${sign.gloss}:${sign.version}:${sign.sha256}`)
      .join('|'),
    [catalogLanguage],
  );
  const categories = useMemo(() => Array.from(new Set(
    (catalogLanguage?.signs ?? []).flatMap(sign => sign.categories),
  )).sort((left, right) => left.localeCompare(right)), [catalogLanguage]);
  const matchingSigns = useMemo(() => {
    const searched = filterPublishedSigns(catalogLanguage?.signs ?? [], search);
    const filtered = category === INSTALLED_CATEGORY
      ? searched.filter(sign => installedSignIds.has(sign.id))
      : category !== ALL_CATEGORIES
        ? searched.filter(sign => sign.categories.includes(category))
        : searched;
    return [...filtered].sort((left, right) => GLOSS_COLLATOR.compare(left.gloss, right.gloss));
  }, [catalogLanguage, category, installedSignIds, search]);
  const requiresDiscoveryChoice = Boolean(
    catalogLanguage
    && catalogLanguage.signs.length > LARGE_CATALOG_THRESHOLD
    && !search.trim()
    && category === ALL_CATEGORIES,
  );
  const visibleSigns = requiresDiscoveryChoice
    ? []
    : matchingSigns.slice(0, visibleLimit);
  const pendingSignIds = useMemo(
    () => new Set(catalogLanguage?.pendingSigns.map(sign => sign.id) ?? []),
    [catalogLanguage],
  );
  const possiblePhrases = useMemo(() => {
    const language = languages.find(candidate => candidate.selected) ?? languages[0];
    return possibleLibraryPhrases(language);
  }, [languages]);
  const possiblePhrase = possiblePhrases.length > 0
    ? possiblePhrases[suggestionIndex % possiblePhrases.length]
    : t('library.noPhrases');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const availableLanguages = initialSetup
        ? await listVersionedJsonReleaseLanguages()
        : await listSignLanguages();
      setLanguages(availableLanguages);
      if (openCatalogDirectly) {
        const directLang =
          availableLanguages.find(candidate => candidate.selected) ?? availableLanguages[0];
        if (directLang) {
          setCatalogLanguageId(current => current || directLang.id);
        }
      }
    } catch {
      setError(t('library.loadError'));
    } finally {
      setLoading(false);
    }
  }, [initialSetup, openCatalogDirectly, t]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setVisibleLimit(CATALOG_PAGE_SIZE); }, [category, search]);
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => (
      handleLibraryBack(
        catalogLanguageId,
        () => setCatalogLanguageId(''),
        () => onContinue(languages),
      )
    ));
    return () => subscription.remove();
  }, [catalogLanguageId, languages, onContinue]);

  const handleInstallProgress = useCallback((fraction: number, detail?: SignLibraryInstallProgress) => {
    setProgress(fraction);
    if (!detail) return;
    setInstallDetail(detail);
    const gloss = detail.currentGloss?.trim();
    if (gloss) {
      setRecentInstallGlosses(previous => {
        if (previous[previous.length - 1] === gloss) return previous;
        return [...previous.filter(item => item !== gloss), gloss].slice(-4);
      });
    }
  }, []);

  const confirmInitialDownload = useCallback((
    language: SignLanguageStatus,
    sizeBytes: number,
    itemCount: number,
    onConfirm: () => void,
  ) => {
    if (!initialSetup || Platform.OS !== 'ios') {
      onConfirm();
      return;
    }

    Alert.alert(
      t('library.downloadPrompt.title'),
      t('library.downloadPrompt.detail', {
        language: language.name,
        count: itemCount,
        size: megabytes(sizeBytes),
      }),
      [
        {text: t('library.downloadPrompt.later'), style: 'cancel'},
        {text: t('library.downloadPrompt.confirm'), onPress: onConfirm},
      ],
      {cancelable: true},
    );
  }, [initialSetup, t]);

  const performInstall = async (language: SignLanguageStatus) => {
    const isUpdate = !initialSetup && language.installedSignCount > 0;
    logBreadcrumb('library_download_started', {
      language_id: language.id,
      is_update: isUpdate,
      pending_count: language.pendingSigns.length,
    });
    setActiveLanguageId(language.id);
    setProgress(0);
    setSignsDone(false);
    setInstallDetail(undefined);
    setRecentInstallGlosses([]);
    setVoiceProgress(0);
    setVoiceDone(Platform.OS !== 'android');
    setFinalizingInstall(false);
    try {
      const voiceInstallation = initialSetup && Platform.OS === 'android'
        ? ensureAndroidSpeechModel(setVoiceProgress).then(() => { setVoiceDone(true); })
        : Promise.resolve();
      const signsInstallation = installSignLanguageChanges(language, handleInstallProgress)
        .then(count => {
          setSignsDone(true);
          return count;
        });
      const [changed] = await Promise.all([
        signsInstallation,
        voiceInstallation,
      ]);
      setFinalizingInstall(true);
      try {
        await onSelectedLanguageChange?.(language.id);
      } catch {
        // The local selection remains usable while the account profile syncs later.
      }
      const refreshedStatuses = initialSetup
        ? await listVersionedJsonReleaseLanguages()
        : await listSignLanguages();
      setLanguages(refreshedStatuses);
      onLibraryUpdated?.(refreshedStatuses);
      logBreadcrumb('library_download_completed', {
        language_id: language.id,
        is_update: isUpdate,
        installed_count: Math.min(language.signs.length, language.installedSignCount + changed),
        success: true,
      });
      if (initialSetup) {
        onContinue(refreshedStatuses);
        return;
      }
      Alert.alert(
        t('library.updated.title'),
        t('library.updated.detail', {count: changed, language: language.name}),
      );
    } catch (downloadError) {
      recordNonFatalError('sign_download', downloadError, {
        language_id: language.id,
        is_update: isUpdate,
        pending_count: language.pendingSigns.length,
      });
      logBreadcrumb('library_download_completed', {
        language_id: language.id,
        is_update: isUpdate,
        installed_count: language.installedSignCount,
        success: false,
      });
      Alert.alert(t('library.downloadError.title'), t('library.downloadError.detail'));
    } finally {
      setActiveLanguageId('');
      setProgress(0);
      setSignsDone(false);
      setInstallDetail(undefined);
      setRecentInstallGlosses([]);
      setVoiceProgress(0);
      setVoiceDone(false);
      setFinalizingInstall(false);
    }
  };

  const install = (language: SignLanguageStatus) => {
    confirmInitialDownload(
      language,
      language.pendingSizeBytes || language.totalSizeBytes,
      language.pendingSigns.length,
      () => { performInstall(language); },
    );
  };

  const select = async (language: SignLanguageStatus) => {
    try {
      await selectSignLanguage(language.id);
      logBreadcrumb('library_language_selected', {language_id: language.id});
      try {
        await onSelectedLanguageChange?.(language.id);
      } catch {
        // The local selection remains usable while the account profile syncs later.
      }
      await load();
    } catch (selectError) {
      recordNonFatalError('sign_library', selectError, {language_id: language.id});
      Alert.alert(t('library.selectError.title'), t('library.selectError.detail'));
    }
  };

  const hasInstalledSigns = languages.some(language => language.installedSignCount > 0);
  const isSkipping = initialSetup && !hasInstalledSigns;

  const openCatalog = (language: SignLanguageStatus) => {
    logBreadcrumb('library_catalog_opened', {
      language_id: language.id,
      installed_count: language.installedSignCount,
    });
    logScreenBreadcrumb('SignLanguageCatalog');
    setSearch('');
    setCategory(ALL_CATEGORIES);
    setVisibleLimit(CATALOG_PAGE_SIZE);
    setPreviewSign(null);
    setCatalogLanguageId(language.id);
  };

  const openSignPreview = (sign: PublishedSign) => {
    logBreadcrumb('library_sign_preview_opened', {
      installed: installedSignIds.has(sign.id),
    });
    setPreviewSign(sign);
  };

  const categoryLabel = (value: string): string =>
    value.replace(/_/g, ' ').toLocaleUpperCase('es-CO');

  const renderSign = ({item}: {item: PublishedSign}) => {
    const installed = installedSignIds.has(item.id);
    const updateAvailable = installed && pendingSignIds.has(item.id);
    const pendingInstall = !installed && pendingSignIds.has(item.id);
    const newlyPublished = isNewlyPublishedSign(
      item.publishedAt ?? publishedAtForLscGloss(item.gloss),
    );
    const aliases = item.speechAliases.filter(alias => (
      alias.trim().toLocaleUpperCase('es-CO') !== item.gloss
    ));
    return (
      <View style={openCatalogDirectly ? styles.signGridCard : styles.signRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={newlyPublished
            ? t('library.action.viewNewSignLabel', {gloss: item.gloss})
            : t('library.action.viewSignLabel', {gloss: item.gloss})}
          onPress={() => openSignPreview(item)}
          style={styles.signCopy}
        >
          <View style={styles.signGlossLine}>
            <Text style={styles.signGloss} numberOfLines={1}>{item.gloss}</Text>
            {newlyPublished ? (
              <View style={styles.newSignBadge}>
                <Text style={styles.newSignBadgeText}>{t('library.badge.new')}</Text>
              </View>
            ) : null}
          </View>
          {aliases.length > 0 ? (
            <Text style={styles.signAliases} numberOfLines={1}>
              {openCatalogDirectly ? aliases.slice(0, 2).join(', ') : t('library.alsoRecognizes', {aliases: aliases.join(', ')})}
            </Text>
          ) : null}
          {!openCatalogDirectly && item.categories.length > 0 ? (
            <Text style={styles.signCategories} numberOfLines={1}>
              {item.categories.join(' · ')}
            </Text>
          ) : null}
        </Pressable>
        {updateAvailable || pendingInstall ? (
          <View style={[styles.signStatus, updateAvailable && styles.signStatusUpdate]}>
            <Text style={styles.signStatusText}>
              {updateAvailable ? t('library.status.update') : t('library.status.pending')}
            </Text>
          </View>
        ) : (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={t('library.action.viewSignLabel', {gloss: item.gloss})}
            onPress={() => openSignPreview(item)}
            style={styles.signViewAction}
          >
            <Text style={styles.signViewActionText}>{t('library.action.viewSign')}</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  };

  if (activeLanguageId) {
    return (
      <ModernDownloadShowcase
        signsProgress={progress}
        signsDone={signsDone}
        voiceProgress={voiceProgress}
        voiceDone={voiceDone}
        finalizing={finalizingInstall}
        detail={installDetail}
        recentGlosses={recentInstallGlosses}
        isUpdate={!initialSetup}
        compact={openCatalogDirectly && shellHeaderManaged}
        t={t}
      />
    );
  }

  if (catalogLanguage) {
    const catalogDownloading = activeLanguageId === catalogLanguage.id;
    const bulkActionLabel = catalogLanguage.pendingSigns.length === 0 && catalogLanguage.removedSigns.length > 0
      ? t('library.action.applyChanges', {count: catalogLanguage.changeCount})
      : catalogLanguage.installedSignCount > 0
        ? t('library.action.updateAll', {count: catalogLanguage.changeCount})
        : t('library.action.downloadAll', {count: catalogLanguage.signs.length});
    return (
      <View style={[styles.container, openCatalogDirectly && shellHeaderManaged && styles.directContainer]}>
        {!openCatalogDirectly && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('library.backLabel')}
            onPress={() => {
              logScreenBreadcrumb('SignLanguageLibrary');
              setCatalogLanguageId('');
            }}
            style={styles.backButton}
          >
            <Text style={styles.backButtonText}>{t('library.back')}</Text>
          </Pressable>
        )}
        <Text style={styles.catalogTitle}>{catalogLanguage.name}</Text>
        <Text style={styles.catalogSummary}>
          {t('library.resourcesSummary', {
            published: catalogLanguage.signs.length,
            installed: catalogLanguage.installedSignCount,
          })}
        </Text>
        {catalogLanguage.changeCount > 0 && (
          <View testID="catalog-bulk-update-card" style={styles.bulkUpdateCard}>
            <View style={styles.bulkUpdateRow}>
              <View style={styles.bulkUpdateCopy}>
                <Text style={styles.update}>
                  {t('library.availableChanges', {count: catalogLanguage.changeCount})}
                </Text>
                {catalogLanguage.pendingSigns.length > 0 ? (
                  <Text style={styles.pendingSigns} numberOfLines={2}>
                    {t('library.pending', {signs: catalogLanguage.pendingSigns.map(sign => sign.gloss).join(', ')})}
                  </Text>
                ) : null}
              </View>
              <TouchableOpacity
                testID="catalog-bulk-update-button"
                accessibilityRole="button"
                accessibilityLabel={bulkActionLabel}
                disabled={activeLanguageId !== ''}
                onPress={() => install(catalogLanguage)}
                style={[styles.bulkUpdateAction, activeLanguageId !== '' && styles.disabled]}
              >
                <Text style={styles.actionText}>
                  {catalogDownloading ? '…' : bulkActionLabel}
                </Text>
              </TouchableOpacity>
            </View>
            {catalogDownloading ? (
              <View style={styles.cardProgressWrap}>
                <Text style={styles.progress}>
                  {installDetail
                    ? `${describeInstallProgress(installDetail, t).stageLabel} · ${Math.round(progress * 100)}%`
                    : t('library.downloading', {progress: Math.round(progress * 100)})}
                </Text>
                <AnimatedShimmerBar progress={progress} />
              </View>
            ) : null}
          </View>
        )}
        {!openCatalogDirectly && (
          <Text style={styles.reviewNotice}>
            {t('library.reviewNotice')}
          </Text>
        )}
        <TextInput
          accessibilityLabel={t('library.searchLabel')}
          autoCapitalize="none"
          autoCorrect={false}
          clearButtonMode="while-editing"
          onChangeText={setSearch}
          placeholder={t('library.searchPlaceholder')}
          placeholderTextColor="#64748B"
          returnKeyType="search"
          style={styles.searchInput}
          value={search}
        />
        <ScrollView
          contentContainerStyle={styles.filters}
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filterScroller}
        >
          {[ALL_CATEGORIES, INSTALLED_CATEGORY, ...categories].map(value => {
            const selected = category === value;
            const label = value === ALL_CATEGORIES
              ? t('library.filter.all')
              : value === INSTALLED_CATEGORY
                ? t('library.filter.installed')
                : categoryLabel(value);
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{selected}}
                key={value}
                onPress={() => setCategory(value)}
                style={[styles.filterChip, selected && styles.filterChipSelected]}
              >
                <Text style={[styles.filterChipText, selected && styles.filterChipTextSelected]}>
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <Text style={styles.resultCount}>
          {requiresDiscoveryChoice
            ? t('library.discoveryPrompt')
            : t('library.resultCount', {count: matchingSigns.length})
          }
          {!requiresDiscoveryChoice && matchingSigns.length > visibleSigns.length
            ? t('library.showing', {count: visibleSigns.length})
            : ''}
        </Text>
        <FlatList
          key={openCatalogDirectly ? 'sign-grid-2' : 'sign-list-1'}
          numColumns={openCatalogDirectly ? 2 : 1}
          columnWrapperStyle={openCatalogDirectly ? styles.signGridRow : undefined}
          data={visibleSigns}
          initialNumToRender={18}
          keyboardShouldPersistTaps="handled"
          keyExtractor={item => item.id}
          ListEmptyComponent={(
            <Text style={styles.noResults}>
              {requiresDiscoveryChoice
                ? t('library.empty.discovery')
                : t('library.empty.results')}
            </Text>
          )}
          maxToRenderPerBatch={24}
          removeClippedSubviews
          renderItem={renderSign}
          onEndReached={() => {
            if (visibleLimit < matchingSigns.length) {
              setVisibleLimit(limit => limit + CATALOG_PAGE_SIZE);
            }
          }}
          onEndReachedThreshold={0.4}
          style={styles.signList}
          windowSize={7}
        />
        <SignPreviewModal
          downloadDisabled={activeLanguageId !== ''}
          downloadLabel={bulkActionLabel}
          downloading={catalogDownloading}
          downloadProgress={progress}
          installed={Boolean(previewSign && installedSignIds.has(previewSign.id))}
          installedSignsSignature={catalogInstalledSignature}
        dailyLimit={previewDailyLimit}
        remainingCount={previewRemainingCount}
        usageLoading={previewUsageLoading}
        usageError={previewUsageError}
        onRequestPlay={requestPreviewPlayback}
        onOpenPlus={onOpenPlus}
          onClose={() => setPreviewSign(null)}
          onDownload={() => {
            setPreviewSign(null);
            install(catalogLanguage);
          }}
          sign={previewSign}
        />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.initialContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator
      >
        <Text style={styles.brand}>VOZUAL</Text>
        <Text style={styles.title}>
          {initialSetup ? t('library.initialTitle') : t('library.title')}
        </Text>
        <Text style={styles.description}>
          {t('library.description')}
        </Text>

        {loading ? <ActivityIndicator color="#38BDF8" size="large" /> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {!loading && !error && languages.length === 0 ? (
          <Text style={styles.empty}>
            {t('library.empty.catalog')}
          </Text>
        ) : null}

        {languages.map(language => {
        const downloading = activeLanguageId === language.id;
        const unavailable = language.signs.length === 0 && language.installedSignCount === 0;
        const current = language.selected && language.installedSignCount > 0 && language.changeCount === 0;
        const canSelect = language.installedSignCount > 0 && language.changeCount === 0 && !language.selected;
        const downloadLabel = language.installedSignCount > 0
          ? t('library.action.update', {count: language.changeCount})
          : initialSetup && language.pendingSigns.length === 1
            ? t('library.action.downloadGloss', {gloss: language.pendingSigns[0].gloss})
            : t('library.action.download', {count: language.signs.length});
        const label = unavailable
          ? t('library.action.unavailable')
          : current
            ? t('library.action.current')
            : canSelect
              ? t('library.action.use')
              : language.pendingSigns.length === 0 && language.removedSigns.length > 0
                ? t('library.action.applyChanges', {count: language.changeCount})
            : downloadLabel;
        return (
          <View key={language.id} style={styles.card}>
            <View style={styles.cardTop}>
              <View style={styles.cardCopy}>
                <Text style={styles.packName}>{language.name}</Text>
                <Text style={styles.metadata}>
                  {t('library.metadata', {
                    region: language.region,
                    count: language.signs.length,
                    size: megabytes(language.totalSizeBytes),
                  })}
                </Text>
                {language.installedSignCount > 0 ? (
                  <Text style={styles.installed}>{t('library.installedCount', {count: language.installedSignCount})}</Text>
                ) : null}
                {language.changeCount > 0 && language.installedSignCount > 0 ? (
                  <>
                    <Text style={styles.update}>
                      {t('library.availableChanges', {count: language.changeCount})}
                    </Text>
                    {language.pendingSigns.length > 0 ? (
                      <Text style={styles.pendingSigns} numberOfLines={2}>
                        {t('library.pending', {signs: language.pendingSigns.map(sign => sign.gloss).join(', ')})}
                      </Text>
                    ) : null}
                  </>
                ) : null}
                {downloading ? (
                  <View style={styles.cardProgressWrap}>
                    <Text style={styles.progress}>
                      {installDetail
                        ? `${describeInstallProgress(installDetail, t).stageLabel} · ${Math.round(progress * 100)}%`
                        : t('library.downloading', {progress: Math.round(progress * 100)})}
                    </Text>
                    <AnimatedShimmerBar progress={progress} />
                  </View>
                ) : null}
              </View>
              <TouchableOpacity
                style={[styles.action, (downloading || unavailable || current) && styles.disabled]}
                disabled={downloading || unavailable || current}
                onPress={() => void (canSelect ? select(language) : install(language))}
              >
                <Text style={styles.actionText}>{downloading ? '…' : label}</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              accessibilityLabel={t('library.openCatalogLabel', {language: language.name})}
              disabled={language.signs.length === 0}
              onPress={() => openCatalog(language)}
              style={[styles.catalogButton, language.signs.length === 0 && styles.catalogButtonDisabled]}
            >
              <Text style={styles.catalogButtonText}>
                {language.signs.length === 0
                  ? t('library.noPublishedContent')
                  : t('library.openCatalog', {count: language.signs.length})}
              </Text>
            </TouchableOpacity>
          </View>
        );
        })}

        {!loading && !error && languages.length > 0 ? (
        <View style={styles.suggestionCard}>
          <Text style={styles.suggestionEyebrow}>{t('library.tryPhrase')}</Text>
          <Text style={styles.suggestionPhrase}>“{possiblePhrase}”</Text>
          <Text style={styles.suggestionHint}>{t('library.phraseHint')}</Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={t('library.nextPhraseLabel')}
            onPress={() => {
              const activeLangId = (languages.find(candidate => candidate.selected) ?? languages[0])?.id ?? 'lsc-co';
              logBreadcrumb('library_phrase_cycled', {language_id: activeLangId});
              setSuggestionIndex(index => index + 1);
            }}
            style={styles.suggestionButton}
          >
            <Text style={styles.suggestionButtonText}>{t('library.nextPhrase')}</Text>
          </TouchableOpacity>
        </View>
        ) : null}
        <TouchableOpacity
          accessibilityRole="button"
          style={isSkipping ? styles.skipButton : styles.continueButton}
          onPress={() => onContinue(languages)}
        >
          <Text style={isSkipping ? styles.skipText : styles.continueText}>
            {isSkipping ? t('library.skip') : initialSetup ? t('library.continue') : t('library.close')}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, alignSelf: 'center', width: '100%', maxWidth: 1024, backgroundColor: '#0F172A', padding: 24, paddingTop: 48},
  directContainer: {paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8},
  initialContent: {flexGrow: 1, width: '100%', maxWidth: 760, alignSelf: 'center'},
  brand: {color: '#38BDF8', fontSize: 15, fontWeight: '900', letterSpacing: 4, marginBottom: 18},
  title: {color: '#F8FAFC', fontSize: 28, fontWeight: '800', marginBottom: 12},
  description: {color: '#CBD5E1', fontSize: 16, lineHeight: 23, marginBottom: 28},
  card: {backgroundColor: '#1E293B', borderRadius: 16, marginBottom: 12, padding: 16},
  cardTop: {alignItems: 'center', flexDirection: 'row'},
  cardCopy: {flex: 1, paddingRight: 10},
  packName: {color: '#F8FAFC', fontSize: 18, fontWeight: '800'},
  metadata: {color: '#94A3B8', fontSize: 13, marginTop: 5},
  installed: {color: '#7DD3FC', fontSize: 13, marginTop: 7},
  update: {color: '#FBBF24', fontSize: 13, fontWeight: '700', marginTop: 7},
  pendingSigns: {color: '#FDE68A', fontSize: 12, marginTop: 4},
  progress: {color: '#38BDF8', fontSize: 13, marginTop: 7},
  cardProgressWrap: {marginTop: 4, gap: 6},
  cardHeaderRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12},
  percentHeadline: {color: '#F8FAFC', fontSize: 28, fontWeight: '800', fontVariant: ['tabular-nums']},
  heroMeta: {flex: 1},
  stageRow: {flexDirection: 'row', alignItems: 'center', gap: 8},
  liveDot: {width: 8, height: 8, borderRadius: 4, backgroundColor: '#16D9D1'},
  stageText: {flex: 1, color: '#F8FAFC', fontSize: 15, fontWeight: '800', lineHeight: 20},
  counterText: {color: '#7DD3FC', fontSize: 12, fontWeight: '700', marginTop: 5},
  downloadCard: {backgroundColor: '#1E293B', borderColor: '#29394F', borderWidth: 1, borderRadius: 16, padding: 18, gap: 16},
  downloadShowcaseContent: {flexGrow: 1, width: '100%', maxWidth: 760, alignSelf: 'center', paddingBottom: 16},
  updateShowcaseTitle: {color: '#F8FAFC', fontSize: 22, fontWeight: '800', marginTop: 4, marginBottom: 6},
  updateShowcaseDescription: {color: '#CBD5E1', fontSize: 14, lineHeight: 20, marginBottom: 16},
  progressTrack: {height: 8, borderRadius: 4, backgroundColor: '#0B1424', overflow: 'hidden'},
  progressFill: {height: '100%', borderRadius: 4, backgroundColor: '#16D9D1', overflow: 'hidden'},
  progressShimmer: {position: 'absolute', top: 0, bottom: 0, width: 80, backgroundColor: '#FFFFFF4D', borderRadius: 4},
  stepList: {gap: 10},
  stepRow: {flexDirection: 'row', alignItems: 'center', gap: 10},
  stepBadge: {width: 22, height: 22, borderRadius: 11, backgroundColor: '#0F172A', borderWidth: 1, borderColor: '#334155', alignItems: 'center', justifyContent: 'center'},
  stepBadgeActive: {backgroundColor: '#155E75', borderColor: '#38BDF8'},
  stepBadgeDone: {backgroundColor: '#16D9D1', borderColor: '#16D9D1'},
  stepBadgeText: {color: '#64748B', fontSize: 11, fontWeight: '800'},
  stepBadgeTextActive: {color: '#07111F'},
  stepText: {flex: 1, color: '#64748B', fontSize: 13, fontWeight: '700'},
  stepTextActive: {color: '#F8FAFC', fontWeight: '800'},
  stepTextDone: {color: '#94A3B8'},
  glossTrail: {flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 2},
  glossPill: {backgroundColor: '#0F172A', borderColor: '#29394F', borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5},
  glossPillActive: {backgroundColor: '#12364A', borderColor: '#16D9D1'},
  glossPillText: {color: '#94A3B8', fontSize: 11, fontWeight: '700'},
  glossPillTextActive: {color: '#E0F2FE', fontWeight: '800'},
  action: {minHeight: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0284C7', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 11},
  disabled: {backgroundColor: '#475569'},
  actionText: {color: '#FFFFFF', fontSize: 12, fontWeight: '900'},
  signAction: {alignItems: 'center', backgroundColor: '#0284C7', borderRadius: 10, justifyContent: 'center', marginLeft: 10, minHeight: 44, paddingHorizontal: 12, minWidth: 100},
  signActionText: {color: '#FFFFFF', fontSize: 12, fontWeight: '900', textAlign: 'center'},
  signViewAction: {alignItems: 'center', backgroundColor: '#12364A', borderColor: '#38BDF8', borderRadius: 10, borderWidth: 1, justifyContent: 'center', marginLeft: 10, minHeight: 44, paddingHorizontal: 14, minWidth: 88},
  signViewActionText: {color: '#7DD3FC', fontSize: 12, fontWeight: '900', textAlign: 'center'},
  catalogButton: {minHeight: 44, alignItems: 'center', justifyContent: 'center', borderColor: '#38BDF8', borderRadius: 10, borderWidth: 1, marginTop: 14, padding: 11},
  catalogButtonDisabled: {borderColor: '#475569', opacity: 0.65},
  catalogButtonText: {color: '#7DD3FC', fontSize: 13, fontWeight: '900'},
  backButton: {alignSelf: 'flex-start', minWidth: 44, minHeight: 44, justifyContent: 'center', marginBottom: 8, paddingHorizontal: 8},
  backButtonText: {color: '#7DD3FC', fontSize: 13, fontWeight: '900'},
  catalogTitle: {color: '#F8FAFC', fontSize: 26, fontWeight: '800'},
  catalogSummary: {color: '#94A3B8', fontSize: 14, lineHeight: 20, marginTop: 7},
  bulkUpdateCard: {backgroundColor: '#15394B', borderColor: '#16D9D1', borderRadius: 12, borderWidth: 1, marginTop: 12, padding: 12},
  bulkUpdateRow: {alignItems: 'center', flexDirection: 'row', gap: 10},
  bulkUpdateCopy: {flex: 1},
  bulkUpdateAction: {alignItems: 'center', backgroundColor: '#0284C7', borderRadius: 10, justifyContent: 'center', minHeight: 44, paddingHorizontal: 12, paddingVertical: 10},
  reviewNotice: {color: '#FBBF24', fontSize: 12, lineHeight: 18, marginTop: 8},
  searchInput: {backgroundColor: '#1E293B', borderColor: '#334155', borderRadius: 12, borderWidth: 1, color: '#F8FAFC', fontSize: 16, marginTop: 20, paddingHorizontal: 15, paddingVertical: 13},
  filterScroller: {flexGrow: 0, marginTop: 10, maxHeight: 50},
  filters: {alignItems: 'center', gap: 8, paddingRight: 12},
  filterChip: {alignItems: 'center', alignSelf: 'center', backgroundColor: '#1E293B', borderColor: '#334155', borderRadius: 22, borderWidth: 1, minHeight: 44, justifyContent: 'center', paddingHorizontal: 15},
  filterChipSelected: {backgroundColor: '#155E75', borderColor: '#38BDF8'},
  filterChipText: {color: '#94A3B8', fontSize: 11, fontWeight: '800'},
  filterChipTextSelected: {color: '#E0F2FE'},
  resultCount: {color: '#94A3B8', fontSize: 12, fontWeight: '700', marginBottom: 9},
  signList: {flex: 1},
  signRow: {alignItems: 'center', borderBottomColor: '#243247', borderBottomWidth: 1, flexDirection: 'row', minHeight: 82, paddingVertical: 12},
  signGridRow: {gap: 10, marginBottom: 10},
  signGridCard: {flex: 1, flexDirection: 'column', justifyContent: 'space-between', padding: 12, borderRadius: 16, backgroundColor: '#1E293B', borderWidth: 1, borderColor: '#334155', gap: 8},
  signCopy: {flex: 1, paddingRight: 12},
  signGlossLine: {alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  signGloss: {color: '#F8FAFC', fontSize: 16, fontWeight: '800'},
  newSignBadge: {backgroundColor: '#D9F99D', borderColor: '#BEF264', borderRadius: 999, borderWidth: 1, paddingHorizontal: 8, paddingVertical: 3},
  newSignBadgeText: {color: '#365314', fontSize: 9, fontWeight: '900', letterSpacing: 0.45},
  signAliases: {color: '#CBD5E1', fontSize: 12, lineHeight: 17, marginTop: 4},
  signCategories: {color: '#64748B', fontSize: 11, marginTop: 4, textTransform: 'uppercase'},
  signStatus: {backgroundColor: '#334155', borderRadius: 8, paddingHorizontal: 9, paddingVertical: 7},
  signStatusInstalled: {backgroundColor: '#155E75'},
  signStatusUpdate: {backgroundColor: '#92400E'},
  signStatusText: {color: '#F8FAFC', fontSize: 10, fontWeight: '900'},
  noResults: {color: '#94A3B8', fontSize: 15, lineHeight: 22, paddingVertical: 28, textAlign: 'center'},
  error: {color: '#FCA5A5', fontSize: 15, marginBottom: 18},
  empty: {color: '#94A3B8', fontSize: 15, marginBottom: 18},
  suggestionCard: {backgroundColor: '#17243A', borderColor: '#28415D', borderRadius: 16, borderWidth: 1, marginTop: 'auto', marginBottom: 14, padding: 16},
  suggestionEyebrow: {color: '#38BDF8', fontSize: 11, fontWeight: '900', letterSpacing: 1},
  suggestionPhrase: {color: '#F8FAFC', fontSize: 20, fontWeight: '800', marginTop: 9},
  suggestionHint: {color: '#94A3B8', fontSize: 12, marginTop: 6},
  suggestionButton: {alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', borderColor: '#38BDF8', borderRadius: 9, borderWidth: 1, marginTop: 12, paddingHorizontal: 12, paddingVertical: 8},
  suggestionButtonText: {color: '#7DD3FC', fontSize: 12, fontWeight: '900'},
  secondary: {alignItems: 'center', borderColor: '#38BDF8', borderRadius: 12, borderWidth: 1, padding: 14},
  secondaryText: {color: '#38BDF8', fontWeight: '800'},
  continueButton: {minHeight: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F8FAFC', borderRadius: 12, marginTop: 'auto', padding: 16},
  continueText: {color: '#0F172A', fontWeight: '900'},
  skipButton: {minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 'auto', padding: 12},
  skipText: {color: '#CBD5E1', fontWeight: '800'},
});
