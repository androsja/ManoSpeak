import React, {useCallback, useEffect, useRef, useState} from 'react';
import {AppState, StatusBar, StyleSheet, View} from 'react-native';
import {SafeAreaProvider, SafeAreaView} from 'react-native-safe-area-context';
import {AccountActivationScreen} from './src/components/AccountActivationScreen';
import {AppUpdateCard} from './src/components/AppUpdateCard';
import { ListenerScreen } from './src/components/ListenerScreen';
import {SimpleModeTabBar, type SimpleVozualTab} from './src/components/SimpleModeTabBar';
import {SpeakToDeafScreen} from './src/components/SpeakToDeafScreen';
import {VozualAppHeader} from './src/components/VozualAppHeader';
import {
  DEFAULT_PLAYBACK_SPEED,
  loadPlaybackPreferences,
  savePlaybackPreferences,
  type PlaybackSpeed,
} from './src/services/PlaybackPreferencesService';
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
  type SignLanguageStatus,
} from './src/services/SignLanguageService';
import {
  completeAndroidAppUpdate,
  startAppUpdate,
  type AppUpdateStatus,
} from './src/services/AppUpdateService';
import {I18nProvider, useI18n} from './src/i18n/I18n';
import {logBreadcrumb, logScreenBreadcrumb} from './src/services/AnalyticsService';
import {initializeCrashlytics, recordNonFatalError} from './src/services/CrashlyticsService';
import {initializeInAppReview} from './src/services/InAppReviewService';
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

function computePendingJsonSignUpdates(statuses: readonly SignLanguageStatus[]): {
  count: number;
  signature: string;
} {
  const pendingKeys: string[] = [];
  for (const status of statuses) {
    for (const sign of status.pendingSigns) {
      if (sign.motionFormat === 'legacy-json-v2') {
        pendingKeys.push(`${status.id}:${sign.id}:${sign.version}`);
      }
    }
  }
  pendingKeys.sort();
  return {
    count: pendingKeys.length,
    signature: pendingKeys.join('|'),
  };
}

function AppContent() {
  const {t} = useI18n();
  const [activeTab, setActiveTab] = useState<SimpleVozualTab>('listen');
  const [playbackSpeed, setPlaybackSpeed] = useState<PlaybackSpeed>(DEFAULT_PLAYBACK_SPEED);
  const [settingsOpenTrigger, setSettingsOpenTrigger] = useState(0);
  const [listenerCompactMode, setListenerCompactMode] = useState(false);
  const [appUpdateAvailable, setAppUpdateAvailable] = useState(false);
  const [appUpdateStatus, setAppUpdateStatus] = useState<AppUpdateStatus>({
    available: false,
    downloaded: false,
    downloading: false,
  });
  const [appUpdateBannerDismissed, setAppUpdateBannerDismissed] = useState(false);
  const [appUpdateActionPending, setAppUpdateActionPending] = useState(false);
  const [appUpdateActionError, setAppUpdateActionError] = useState(false);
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
  const [pendingSignUpdateSignature, setPendingSignUpdateSignature] = useState('');
  const [dismissedSignUpdateSignature, setDismissedSignUpdateSignature] = useState('');
  const [notificationScreen, setNotificationScreen] = useState<'inbox' | 'preferences' | null>(null);
  const [notificationEvents, setNotificationEvents] = useState<NotificationInboxItem[]>([]);
  const [notificationInboxLoading, setNotificationInboxLoading] = useState(true);
  const [notificationInboxOffline, setNotificationInboxOffline] = useState(false);
  const initialSetupPending = useRef(true);
  const allowJsonReleaseChecks = useRef(false);
  const completePlusActivationFlow = useCallback(() => setOpenPlusAfterActivation(false), []);

  useEffect(() => {
    let active = true;
    loadPlaybackPreferences()
      .then(preferences => {
        if (active) setPlaybackSpeed(preferences.speed);
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  const handleSelectPlaybackSpeed = useCallback((speed: PlaybackSpeed) => {
    logBreadcrumb('playback_speed_changed', {speed});
    setPlaybackSpeed(speed);
    void savePlaybackPreferences({speed});
  }, []);

  const applySignUpdateStatuses = useCallback((statuses: readonly SignLanguageStatus[]) => {
    const pending = computePendingJsonSignUpdates(statuses);
    setAvailableSignChangeCount(pending.count);
    setPendingSignUpdateSignature(pending.signature);
  }, []);

  const refreshInstalledLibraryState = useCallback(async () => {
    try {
      const [signs, phrases, statuses] = await Promise.all([
        installedSignsForSelectedLanguage(),
        installedPhrasesForSelectedLanguage(),
        listVersionedJsonReleaseLanguages().catch(() => null),
      ]);
      setAvailableSigns(signs);
      setAvailablePhrases(phrases);
      if (statuses) applySignUpdateStatuses(statuses);
    } catch {
      // Keep previously loaded signs if disk refresh fails momentarily.
    }
  }, [applySignUpdateStatuses]);

  const handleDismissSignUpdates = useCallback(() => {
    setDismissedSignUpdateSignature(pendingSignUpdateSignature);
  }, [pendingSignUpdateSignature]);

  const handleAppUpdateBannerPress = useCallback(async () => {
    setAppUpdateActionPending(true);
    setAppUpdateActionError(false);
    try {
      if (appUpdateStatus.downloading) return;
      if (appUpdateStatus.downloaded) {
        await completeAndroidAppUpdate();
        return;
      }
      await startAppUpdate();
    } catch {
      setAppUpdateActionError(true);
    } finally {
      setAppUpdateActionPending(false);
    }
  }, [appUpdateStatus.downloaded, appUpdateStatus.downloading]);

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
      if (mounted) setAccessConfig(config);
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
          applySignUpdateStatuses(statuses);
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
  }, [applySignUpdateStatuses]);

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
  useEffect(() => {
    initializeCrashlytics();
    initializeInAppReview().catch(() => undefined);
  }, []);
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
    if (libraryOpen) {
      logScreenBreadcrumb('SignLanguageLibrary');
    } else if (activationOpen || activationIsRequired) {
      logScreenBreadcrumb('AccountActivation');
    } else if (activeTab === 'speak') {
      logScreenBreadcrumb('SpeakToDeaf');
    } else if (activeTab === 'signs') {
      logScreenBreadcrumb('SignLanguageCatalog');
    } else {
      logScreenBreadcrumb('Listener');
    }
  }, [
    activationIsRequired,
    activationOpen,
    activeTab,
    libraryCheckComplete,
    libraryOpen,
    notificationScreen,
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
            setActiveTab('signs');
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
                applySignUpdateStatuses(statuses);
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

  const unreadNotificationCount = notificationEvents.reduce(
    (count, event) => count + (event.read ? 0 : 1),
    0,
  );
  const showListenerPane = activeTab === 'listen' || listenerCompactMode;
  const visibleSignChangeCount =
    availableSignChangeCount > 0 && dismissedSignUpdateSignature !== pendingSignUpdateSignature
      ? availableSignChangeCount
      : 0;
  const showAppUpdateBanner = appUpdateStatus.available && !appUpdateBannerDismissed;
  const sharedAppUpdateBanner = showAppUpdateBanner ? (
    <AppUpdateCard
      compact
      title={appUpdateStatus.downloaded
        ? t('settings.update.downloadedTitle')
        : appUpdateStatus.downloading
          ? t('settings.update.downloadingTitle')
          : t('settings.update.availableTitle')}
      detail={appUpdateActionError
        ? t('settings.update.error')
        : appUpdateStatus.downloaded
          ? t('settings.update.downloadedDetail')
          : appUpdateStatus.downloading
            ? t('settings.update.downloadingDetail')
            : appUpdateStatus.versionName
              ? t('settings.update.availableVersion', {version: appUpdateStatus.versionName})
              : t('settings.update.availableDetail')}
      actionLabel={appUpdateActionPending
        ? t('settings.update.opening')
        : appUpdateStatus.downloaded
          ? t('settings.update.install')
          : appUpdateStatus.downloading
            ? t('settings.update.downloadingAction')
            : t('settings.update.action')}
      disabled={appUpdateActionPending || appUpdateStatus.downloading}
      onPress={() => { handleAppUpdateBannerPress().catch(() => undefined); }}
      onDismiss={() => setAppUpdateBannerDismissed(true)}
      dismissLabel={t('settings.update.dismiss')}
    />
  ) : null;

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />
      {!listenerCompactMode && (
        <VozualAppHeader
          playbackSpeed={playbackSpeed}
          onSelectPlaybackSpeed={handleSelectPlaybackSpeed}
          showNotifications={NOTIFICATIONS_ENABLED}
          notificationUnreadCount={unreadNotificationCount}
          onOpenNotificationInbox={NOTIFICATIONS_ENABLED
            ? () => setNotificationScreen('inbox')
            : undefined}
          appUpdateAvailable={appUpdateAvailable}
          onOpenSettings={() => setSettingsOpenTrigger(count => count + 1)}
        />
      )}
      <View style={styles.tabBody}>
        {activeTab === 'speak' && (
          <SpeakToDeafScreen
            installedSigns={availableSigns}
            installedPhrases={availablePhrases}
            playbackSpeed={playbackSpeed}
            availableSignChangeCount={visibleSignChangeCount}
            onReviewSignUpdates={() => setActiveTab('signs')}
            onDismissSignUpdates={handleDismissSignUpdates}
            appUpdateBanner={sharedAppUpdateBanner}
          />
        )}
        {activeTab === 'signs' && (
          <SignLanguageLibraryScreen
            initialSetup={false}
            openCatalogDirectly
            shellHeaderManaged
            accountId={account?.uid}
            accessStage={signPreviewAccessStage}
            previewLimitsEnabled={accessConfig.monetizationEnabled && accessConfig.quotaEnforcementEnabled}
            freeDailyPreviewLimit={accessConfig.freeDailySignPreviewLimit}
            trialDailyPreviewLimit={accessConfig.trialDailySignPreviewLimit}
            hasPlusEntitlement={hasPlusEntitlement}
            onOpenPlus={() => {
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
            onLibraryUpdated={statuses => {
              void (async () => {
                try {
                  const [signs, phrases] = await Promise.all([
                    installedSignsForSelectedLanguage(),
                    installedPhrasesForSelectedLanguage(),
                  ]);
                  setAvailableSigns(signs);
                  setAvailablePhrases(phrases);
                  applySignUpdateStatuses(statuses);
                } catch {
                  applySignUpdateStatuses(statuses);
                }
              })();
            }}
            onContinue={statuses => {
              void (async () => {
                try {
                  await dismissSignLanguageChanges(statuses);
                  const [signs, phrases] = await Promise.all([
                    installedSignsForSelectedLanguage(),
                    installedPhrasesForSelectedLanguage(),
                  ]);
                  setAvailableSigns(signs);
                  setAvailablePhrases(phrases);
                  applySignUpdateStatuses(statuses);
                } finally {
                  setActiveTab('listen');
                }
              })();
            }}
          />
        )}
        <View
          pointerEvents={showListenerPane ? 'auto' : 'box-none'}
          style={showListenerPane ? styles.activePane : styles.modalHostPane}>
          <ListenerScreen
            isActiveTab={activeTab === 'listen'}
            shellHeaderManaged
            externalPlaybackSpeed={playbackSpeed}
            onPlaybackSpeedChange={handleSelectPlaybackSpeed}
            openSettingsTrigger={settingsOpenTrigger}
            onCompactModeChange={setListenerCompactMode}
            onAppUpdateAvailableChange={setAppUpdateAvailable}
            onAppUpdateStatusChange={setAppUpdateStatus}
            onNavigateToListenTab={() => setActiveTab('listen')}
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
            availableSignChangeCount={visibleSignChangeCount}
            onDismissSignUpdates={handleDismissSignUpdates}
            appUpdateBanner={sharedAppUpdateBanner}
            notificationUnreadCount={unreadNotificationCount}
            onOpenNotificationInbox={NOTIFICATIONS_ENABLED
              ? () => setNotificationScreen('inbox')
              : undefined}
            onManageSignLanguages={() => {
              setActiveTab('signs');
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
        </View>
      </View>
      {!listenerCompactMode && (
        <SimpleModeTabBar
          activeTab={activeTab}
          onSelectTab={tab => {
            if (activeTab === 'signs' && tab !== 'signs') {
              void refreshInstalledLibraryState();
            }
            logBreadcrumb('tab_selected', {tab});
            setActiveTab(tab);
          }}
        />
      )}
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
  tabBody: {
    flex: 1,
  },
  activePane: {
    flex: 1,
  },
  modalHostPane: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
  },
});
