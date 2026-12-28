import React, {useCallback, useEffect, useRef, useState} from 'react';
import {AppState, StatusBar, StyleSheet, View} from 'react-native';
import {SafeAreaProvider, SafeAreaView} from 'react-native-safe-area-context';
import {AccountActivationScreen} from './src/components/AccountActivationScreen';
import {HandshapeLabScreen} from './src/components/HandshapeLabScreen';
import {LearnHomeScreen} from './src/components/LearnHomeScreen';
import {LessonPlayerScreen} from './src/components/LessonPlayerScreen';
import {LessonSummaryScreen} from './src/components/LessonSummaryScreen';
import { ListenerScreen } from './src/components/ListenerScreen';
import {SpeakToDeafScreen} from './src/components/SpeakToDeafScreen';
import {ThreeModeTabBar, type VozualMode} from './src/components/ThreeModeTabBar';
import {
  hasSeenWelcomeHook,
  markWelcomeHookSeen,
  WelcomeHookModal,
} from './src/components/WelcomeHookModal';
import type {LearningLesson} from './src/services/LearningCurriculumService';
import {
  createEmptyLearningProgress,
  loadLocalLearningProgress,
  recordLessonOutcome,
  saveLocalLearningProgress,
  syncLearningProgressWithCloud,
  type LearningProgressState,
} from './src/services/LearningProgressService';
import {
  DEFAULT_APP_ACCESS_CONFIG,
  loadAppAccessConfig,
  type AppAccessConfig,
} from './src/services/AppAccessConfigService';
import {
  closeActivationSession,
  deleteActivationAccount,
  observeActivationAccount,
  type ActivationAccount,
} from './src/services/ActivationService';
import {ensureAccountProfile, updateSelectedSignLanguage} from './src/services/AccountProfileService';
import {observePlusEntitlement} from './src/services/AccountAccessService';
import {isPlayBillingSupported, observePlayPurchaseUpdates, restorePlayPurchases} from './src/services/PlayBillingService';
import {isAppleBillingSupported, observeApplePurchaseUpdates, syncApplePurchases} from './src/services/AppleBillingService';
import {SignLanguageLibraryScreen} from './src/components/SignLanguageLibraryScreen';
import {
  NotificationInboxScreen,
  NotificationPreferencesScreen,
} from './src/components/NotificationInboxScreen';
import type {AccessGuideStage} from './src/components/AccessPolicyGuide';
import {
  completeSignLanguageSetup,
  dismissSignLanguageChanges,
  hasCompletedSignLanguageSetup,
  installedPhrasesForSelectedLanguage,
  installedSignsForSelectedLanguage,
  listVersionedJsonReleaseLanguages,
  selectedSignLanguageId,
  type InstalledPhrase,
  type InstalledSign,
} from './src/services/SignLanguageService';
import {I18nProvider} from './src/i18n/I18n';
import {logBreadcrumb, logScreenBreadcrumb} from './src/services/AnalyticsService';
import {initializeCrashlytics, recordNonFatalError} from './src/services/CrashlyticsService';
import {clearLocalSignPreviewUsage} from './src/services/SignPreviewUsageService';
import {NOTIFICATIONS_ENABLED} from './src/config/featureFlags';
import {
  consumePendingNotificationOpen,
  initializeNotificationLifecycle,
  loadNotificationPreferences,
  refreshNotificationInbox,
  subscribeToNotificationInboxEvents,
} from './src/services/NotificationService';
import {
  clearNotificationInboxEvents,
  loadNotificationInboxEvents,
  setNotificationInboxEventRead,
  type NotificationInboxItem,
} from './src/services/NotificationInboxService';

function AppContent() {
  const [activeMode, setActiveMode] = useState<VozualMode>(DEFAULT_APP_ACCESS_CONFIG.initialModeTab);
  const userSelectedModeRef = useRef(false);
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [handGuideOpen, setHandGuideOpen] = useState(false);
  const [learningProgress, setLearningProgress] = useState<LearningProgressState>(() =>
    createEmptyLearningProgress(),
  );
  const learningProgressRef = useRef(learningProgress);
  learningProgressRef.current = learningProgress;
  const welcomeEnabledRef = useRef(DEFAULT_APP_ACCESS_CONFIG.welcomeHookEnabled);
  const [activeLesson, setActiveLesson] = useState<{
    lesson: LearningLesson;
    realSpeed: boolean;
  } | null>(null);
  const [lessonSummary, setLessonSummary] = useState<{
    practicedCount: number;
    streakDays: number;
  } | null>(null);
  const [accessConfig, setAccessConfig] = useState<AppAccessConfig>(DEFAULT_APP_ACCESS_CONFIG);
  const [account, setAccount] = useState<ActivationAccount | null>(null);
  const [hasPlusEntitlement, setHasPlusEntitlement] = useState(false);
  const [signPreviewAccessStage, setSignPreviewAccessStage] = useState<AccessGuideStage>('guest');
  const [accountReady, setAccountReady] = useState(false);
  const [activationOpen, setActivationOpen] = useState(false);
  const [activationForPlus, setActivationForPlus] = useState(false);
  const [openPlusAfterActivation, setOpenPlusAfterActivation] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryCheckComplete, setLibraryCheckComplete] = useState(false);
  const [initialLibrarySetup, setInitialLibrarySetup] = useState(false);
  const [availableSigns, setAvailableSigns] = useState<InstalledSign[]>([]);
  const [availablePhrases, setAvailablePhrases] = useState<InstalledPhrase[]>([]);
  const [availableSignChangeCount, setAvailableSignChangeCount] = useState(0);
  const [notificationScreen, setNotificationScreen] = useState<'inbox' | 'preferences' | null>(null);
  const [notificationEvents, setNotificationEvents] = useState<NotificationInboxItem[]>([]);
  const [notificationInboxLoading, setNotificationInboxLoading] = useState(true);
  const [notificationInboxOffline, setNotificationInboxOffline] = useState(false);
  const initialSetupPending = useRef(true);
  const allowJsonReleaseChecks = useRef(false);
  const completePlusActivationFlow = useCallback(() => setOpenPlusAfterActivation(false), []);

  useEffect(() => {
    if (!NOTIFICATIONS_ENABLED) return undefined;
    return initializeNotificationLifecycle();
  }, []);

  const refreshInbox = useCallback(async () => {
    if (!NOTIFICATIONS_ENABLED) return;
    try {
      const preferences = await loadNotificationPreferences();
      const result = await loadNotificationInboxEvents(preferences.languageIds);
      setNotificationEvents([...result.events]);
      setNotificationInboxOffline(result.offline);
    } catch (error) {
      recordNonFatalError('notifications', error, {stage: 'refresh_inbox'});
      setNotificationInboxOffline(true);
    } finally {
      setNotificationInboxLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!NOTIFICATIONS_ENABLED) return undefined;
    const unsubscribe = subscribeToNotificationInboxEvents({
      onRefresh: () => { refreshInbox().catch(() => undefined); },
      onOpen: () => {
        consumePendingNotificationOpen();
        setNotificationScreen('inbox');
        refreshInbox().catch(() => undefined);
      },
    });
    refreshInbox().catch(() => undefined);
    return unsubscribe;
  }, [refreshInbox]);

  const setInboxEventRead = useCallback((eventId: string, read: boolean) => {
    setNotificationEvents(current => current.map(event => (
      event.eventId === eventId ? {...event, read} : event
    )));
    setNotificationInboxEventRead(eventId, read).catch(() => refreshInbox());
  }, [refreshInbox]);

  const clearInboxEvents = useCallback(() => {
    setNotificationEvents([]);
    clearNotificationInboxEvents().catch(() => refreshInbox());
  }, [refreshInbox]);

  useEffect(() => {
    let mounted = true;
    let unsubscribe: () => void = () => undefined;
    try {
      unsubscribe = observeActivationAccount(nextAccount => {
        if (!mounted) return;
        setAccount(nextAccount);
        setAccountReady(true);
        if (nextAccount) setActivationOpen(false);
      });
    } catch {
      // Account activation remains optional until the native providers are
      // enabled remotely and have passed physical-device validation.
      recordNonFatalError(
        'app_init',
        new Error('Activation account observer initialization failed'),
        {stage: 'account_observer'},
      );
      setAccountReady(true);
    }
    loadAppAccessConfig().then(config => {
      if (!mounted) return;
      welcomeEnabledRef.current = config.welcomeHookEnabled;
      setAccessConfig(config);
      if (!userSelectedModeRef.current) {
        setActiveMode(config.initialModeTab);
      }
      if (!config.welcomeHookEnabled) {
        setWelcomeOpen(false);
      }
    });
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    let syncInFlight: Promise<void> | undefined;
    const syncJsonRelease = (): Promise<void> => {
      if (syncInFlight) return syncInFlight;
      syncInFlight = (async () => {
        try {
          const [installed, phrases, statuses] = await Promise.all([
            installedSignsForSelectedLanguage(),
            installedPhrasesForSelectedLanguage(),
            listVersionedJsonReleaseLanguages(),
          ]);
          if (!mounted) return;
          setAvailableSigns(installed);
          setAvailablePhrases(phrases);
          const pendingJsonCount = statuses.reduce((total, status) => (
            total + status.pendingSigns.filter(sign => sign.motionFormat === 'legacy-json-v2').length
          ), 0);
          setAvailableSignChangeCount(pendingJsonCount);
        } catch (error) {
          console.warn('[Sign release] Failed to check for published JSON updates.', error);
          recordNonFatalError('sign_library', error, {stage: 'sync_json_release'});
          const [installed, phrases] = await Promise.all([
            installedSignsForSelectedLanguage(),
            installedPhrasesForSelectedLanguage(),
          ]).catch(() => [[], []] as [InstalledSign[], InstalledPhrase[]]);
          if (!mounted) return;
          setAvailableSigns(installed);
          setAvailablePhrases(phrases);
        }
      })().finally(() => {
        syncInFlight = undefined;
      });
      return syncInFlight;
    };
    const refreshSignUpdateNotice = async () => {
      await syncJsonRelease();
    };
    const appStateSubscription = AppState.addEventListener('change', nextAppState => {
      if (nextAppState === 'active') {
        if (NOTIFICATIONS_ENABLED) refreshNotificationInbox();
        if (!initialSetupPending.current && allowJsonReleaseChecks.current) void refreshSignUpdateNotice();
      }
    });
    Promise.all([
      installedSignsForSelectedLanguage(),
      installedPhrasesForSelectedLanguage(),
      hasCompletedSignLanguageSetup(),
    ])
      .then(([installed, phrases, setupComplete]) => {
        if (!mounted) return;
        logBreadcrumb('app_init_result', {outcome: 'ready'});
        setAvailableSigns(installed);
        setAvailablePhrases(phrases);
        const firstSetup = installed.length === 0 && !setupComplete;
        initialSetupPending.current = firstSetup;
        allowJsonReleaseChecks.current = installed.length > 0;
        setInitialLibrarySetup(firstSetup);
        if (firstSetup) {
          logBreadcrumb('library_opened', {source: 'initial_setup'});
          setLibraryOpen(true);
          return;
        }
        if (installed.length > 0) void syncJsonRelease();
      })
      .catch(() => {
        logBreadcrumb('app_init_result', {outcome: 'fallback'});
        recordNonFatalError(
          'app_init',
          new Error('Initial sign library check failed'),
          {stage: 'library_check'},
        );
        // Existing local signs remain available while Firebase is offline.
      })
      .finally(() => {
        if (mounted) setLibraryCheckComplete(true);
      });
    return () => {
      mounted = false;
      appStateSubscription.remove();
    };
  }, []);

  useEffect(() => {
    if (!account) return;
    // Profile synchronization is best-effort until the Firestore database and
    // rules are deployed. It never blocks translation or account activation.
    selectedSignLanguageId()
      .then(languageId => ensureAccountProfile(account, languageId))
      .catch(error => {
        recordNonFatalError('auth', error, {stage: 'ensure_account_profile'});
      });
  }, [account]);

  useEffect(() => {
    if (!account) {
      setHasPlusEntitlement(false);
      return undefined;
    }
    const unsubscribe = observePlusEntitlement(account.uid, setHasPlusEntitlement);
    let syncing = false;
    const refreshEntitlement = async () => {
      if ((!isPlayBillingSupported && !isAppleBillingSupported) || syncing) return;
      syncing = true;
      try {
        if (isPlayBillingSupported) await restorePlayPurchases();
        if (isAppleBillingSupported) await syncApplePurchases();
      } catch (error) {
        recordNonFatalError('billing', error, {stage: 'refresh_entitlement'});
      }
      finally { syncing = false; }
    };
    const unsubscribePlayPurchases = observePlayPurchaseUpdates(() => { void refreshEntitlement(); });
    const unsubscribeApplePurchases = observeApplePurchaseUpdates(() => { void refreshEntitlement(); });
    const appStateSubscription = AppState.addEventListener('change', nextAppState => {
      if (nextAppState === 'active') void refreshEntitlement();
    });
    void refreshEntitlement();
    return () => {
      unsubscribe();
      unsubscribePlayPurchases();
      unsubscribeApplePurchases();
      appStateSubscription.remove();
    };
  }, [account]);

  const activationIsRequired = accessConfig.activationRequired && accountReady && !account;
  const handleSelectWelcomeMode = useCallback((mode: VozualMode) => {
    logBreadcrumb('welcome_hook_action', {action: 'select_mode'});
    logBreadcrumb('mode_selected', {mode, source: 'welcome_hook'});
    userSelectedModeRef.current = true;
    setActiveMode(mode);
    setWelcomeOpen(false);
    void markWelcomeHookSeen();
  }, []);

  const handleSkipWelcome = useCallback(() => {
    logBreadcrumb('welcome_hook_action', {action: 'skip'});
    setWelcomeOpen(false);
    void markWelcomeHookSeen();
  }, []);

  useEffect(() => {
    initializeCrashlytics();
    hasSeenWelcomeHook().then(seen => {
      if (!seen && welcomeEnabledRef.current) setWelcomeOpen(true);
    });
    loadLocalLearningProgress()
      .then(setLearningProgress)
      .catch(error => {
        recordNonFatalError('learning', error, {stage: 'load_local_progress'});
      });
  }, []);

  useEffect(() => {
    if (!account) return;
    syncLearningProgressWithCloud(account.uid, learningProgressRef.current)
      .then(setLearningProgress)
      .catch(error => {
        recordNonFatalError('learning', error, {stage: 'cloud_sync'});
      });
  }, [account]);
  useEffect(() => {
    if (!libraryCheckComplete) return;
    if (notificationScreen === 'inbox') {
      logScreenBreadcrumb('NotificationInbox');
      return;
    }
    if (notificationScreen === 'preferences') {
      logScreenBreadcrumb('NotificationPreferences');
      return;
    }
    if (welcomeOpen) {
      logScreenBreadcrumb('WelcomeHook');
      return;
    }
    if (libraryOpen) {
      logScreenBreadcrumb('SignLanguageLibrary');
    } else if (activationOpen || activationIsRequired) {
      logScreenBreadcrumb('AccountActivation');
    } else if (activeMode === 'speak') {
      logScreenBreadcrumb('SpeakToDeaf');
    } else if (activeMode === 'learn') {
      if (handGuideOpen) {
        logScreenBreadcrumb('HandshapeLab');
      } else if (activeLesson) {
        logScreenBreadcrumb('LessonPlayer');
      } else if (lessonSummary) {
        logScreenBreadcrumb('LessonSummary');
      } else {
        logScreenBreadcrumb('LearnHome');
      }
    } else {
      logScreenBreadcrumb('Listener');
    }
  }, [
    activationIsRequired,
    activationOpen,
    activeLesson,
    activeMode,
    handGuideOpen,
    lessonSummary,
    libraryCheckComplete,
    libraryOpen,
    notificationScreen,
    welcomeOpen,
  ]);
  if (!libraryCheckComplete) return null;
  if (NOTIFICATIONS_ENABLED && notificationScreen === 'preferences') {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="light-content" />
        <NotificationPreferencesScreen onClose={() => setNotificationScreen('inbox')} />
      </SafeAreaView>
    );
  }
  if (NOTIFICATIONS_ENABLED && notificationScreen === 'inbox') {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="light-content" />
        <NotificationInboxScreen
          events={notificationEvents}
          loading={notificationInboxLoading}
          offline={notificationInboxOffline}
          onClose={() => setNotificationScreen(null)}
          onOpenPreferences={() => setNotificationScreen('preferences')}
          onOpenLibrary={() => {
            setNotificationScreen(null);
            setInitialLibrarySetup(false);
            setLibraryOpen(true);
          }}
          onSetRead={setInboxEventRead}
          onClearAll={clearInboxEvents}
        />
      </SafeAreaView>
    );
  }
  if (libraryOpen) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="light-content" />
        <SignLanguageLibraryScreen
          initialSetup={initialLibrarySetup}
          accountId={account?.uid}
          accessStage={signPreviewAccessStage}
          previewLimitsEnabled={accessConfig.monetizationEnabled && accessConfig.quotaEnforcementEnabled}
          freeDailyPreviewLimit={accessConfig.freeDailySignPreviewLimit}
          trialDailyPreviewLimit={accessConfig.trialDailySignPreviewLimit}
          hasPlusEntitlement={hasPlusEntitlement}
          onOpenPlus={() => {
            setLibraryOpen(false);
            if (account) {
              setOpenPlusAfterActivation(true);
            } else {
              setActivationForPlus(true);
              setActivationOpen(true);
            }
          }}
          onSelectedLanguageChange={account
            ? languageId => updateSelectedSignLanguage(account.uid, languageId)
            : undefined}
          onContinue={statuses => {
            void (async () => {
              try {
                await dismissSignLanguageChanges(statuses);
                await completeSignLanguageSetup();
                const [signs, phrases] = await Promise.all([
                  installedSignsForSelectedLanguage(),
                  installedPhrasesForSelectedLanguage(),
                ]);
                initialSetupPending.current = false;
                allowJsonReleaseChecks.current = signs.length > 0;
                logBreadcrumb('library_setup_completed', {
                  initial_setup: initialLibrarySetup,
                  installed_count: signs.length,
                });
                setAvailableSigns(signs);
                setAvailablePhrases(phrases);
                const pendingJsonCount = statuses.reduce((total, status) => (
                  total + status.pendingSigns.filter(
                    sign => sign.motionFormat === 'legacy-json-v2',
                  ).length
                ), 0);
                setAvailableSignChangeCount(pendingJsonCount);
              } finally {
                setLibraryOpen(false);
                setInitialLibrarySetup(false);
              }
            })();
          }}
        />
      </SafeAreaView>
    );
  }
  if (activationOpen || activationIsRequired) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="light-content" />
        <AccountActivationScreen
          config={accessConfig}
          canClose={!activationIsRequired}
          forPlus={activationForPlus}
          onClose={(activated = false) => {
            setActivationOpen(false);
            if (activated && activationForPlus) setOpenPlusAfterActivation(true);
            setActivationForPlus(false);
          }}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />
      <WelcomeHookModal
        visible={welcomeOpen}
        onSelectMode={handleSelectWelcomeMode}
        onSkip={handleSkipWelcome}
      />
      <View style={styles.modeBody}>
        {activeMode === 'listen' ? (
          <ListenerScreen
            account={account}
            accessConfig={accessConfig}
            hasPlusEntitlement={hasPlusEntitlement}
            openPlusAfterAccount={openPlusAfterActivation}
            onPlusActivationFlowOpened={completePlusActivationFlow}
            onAccessStageChange={setSignPreviewAccessStage}
            onManageAccount={(forPlus = false) => {
              setActivationForPlus(forPlus);
              setActivationOpen(true);
            }}
            installedSigns={availableSigns}
            installedPhrases={availablePhrases}
            availableSignChangeCount={availableSignChangeCount}
            notificationUnreadCount={notificationEvents.reduce(
              (count, event) => count + (event.read ? 0 : 1),
              0,
            )}
            onOpenNotificationInbox={NOTIFICATIONS_ENABLED
              ? () => setNotificationScreen('inbox')
              : undefined}
            onManageSignLanguages={() => {
              setInitialLibrarySetup(false);
              setLibraryOpen(true);
            }}
            onSignOut={() => closeActivationSession()}
            onDeleteAccount={async () => {
              try {
                const deletedUid = account?.uid;
                await deleteActivationAccount(accessConfig.googleWebClientId);
                if (deletedUid) {
                  await clearLocalSignPreviewUsage(deletedUid).catch(() => undefined);
                }
                logBreadcrumb('account_deleted', {});
              } catch (error) {
                recordNonFatalError('auth', error, {stage: 'delete_account'});
                throw error;
              }
            }}
          />
        ) : activeMode === 'speak' ? (
          <SpeakToDeafScreen
            installedSigns={availableSigns}
            installedPhrases={availablePhrases}
          />
        ) : handGuideOpen ? (
          <HandshapeLabScreen
            installedSigns={availableSigns}
            onClose={() => setHandGuideOpen(false)}
          />
        ) : activeLesson ? (
          <LessonPlayerScreen
            lesson={activeLesson.lesson}
            initialRealSpeed={activeLesson.realSpeed}
            onClose={() => setActiveLesson(null)}
            onComplete={result => {
              const updated = recordLessonOutcome(learningProgress, {
                lessonId: result.lesson.id,
                practicedGlosses: result.practicedGlosses,
                builtPhrase: result.builtPhrase,
                realSpeed: result.realSpeed,
                isDailyChallenge: result.lesson.unitId === 'daily',
              });
              setLearningProgress(updated);
              void saveLocalLearningProgress(updated);
              if (account) {
                void syncLearningProgressWithCloud(account.uid, updated);
              }
              logBreadcrumb('lesson_completed', {
                unit_id: result.lesson.unitId,
                sign_count: result.practicedGlosses.length,
                streak_days: updated.streakDays,
                built_phrase: result.builtPhrase,
                real_speed: result.realSpeed,
              });
              if (result.lesson.unitId === 'daily') {
                logBreadcrumb('daily_challenge_completed', {
                  streak_days: updated.streakDays,
                  sign_count: result.practicedGlosses.length,
                });
              }
              setActiveLesson(null);
              setLessonSummary({
                practicedCount: result.practicedGlosses.length,
                streakDays: updated.streakDays,
              });
            }}
          />
        ) : lessonSummary ? (
          <LessonSummaryScreen
            practicedCount={lessonSummary.practicedCount}
            streakDays={lessonSummary.streakDays}
            onUseInSpeak={() => {
              logBreadcrumb('mode_selected', {mode: 'speak', source: 'summary'});
              setLessonSummary(null);
              setActiveMode('speak');
            }}
            onBackToLearn={() => setLessonSummary(null)}
          />
        ) : (
          <LearnHomeScreen
            installedSigns={availableSigns}
            installedPhrases={availablePhrases}
            progress={learningProgress}
            hasAccount={Boolean(account)}
            dailyChallengeFirst={accessConfig.dailyChallengeFirst}
            onStartLesson={(lesson, options) => {
              setLessonSummary(null);
              setActiveLesson({lesson, realSpeed: options.realSpeed});
            }}
            onOpenDictionary={() => {
              setInitialLibrarySetup(false);
              setLibraryOpen(true);
            }}
            onOpenHandGuide={() => setHandGuideOpen(true)}
            onOpenAccount={() => {
              setActivationForPlus(false);
              setActivationOpen(true);
            }}
          />
        )}
      </View>
      <ThreeModeTabBar
        activeMode={activeMode}
        onSelectMode={mode => {
          userSelectedModeRef.current = true;
          logBreadcrumb('mode_selected', {mode, source: 'tab_bar'});
          setActiveMode(mode);
        }}
      />
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <I18nProvider>
        <AppContent />
      </I18nProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  modeBody: {
    flex: 1,
  },
  modeShellCard: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modeShellTitle: {
    color: '#F8FAFC',
    fontSize: 22,
    fontWeight: '800',
    marginBottom: 8,
    textAlign: 'center',
  },
  modeShellSubtitle: {
    color: '#94A3B8',
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 20,
  },
  modeShellButton: {
    backgroundColor: '#0EA5E9',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
  },
  modeShellButtonText: {
    color: '#0F172A',
    fontSize: 14,
    fontWeight: '700',
  },
});
