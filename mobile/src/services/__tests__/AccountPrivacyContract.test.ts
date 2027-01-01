import fs from 'node:fs';
import path from 'node:path';

const mobileRoot = path.resolve(__dirname, '../../..');
const repositoryRoot = path.resolve(mobileRoot, '..');

function readRepositoryFile(relativePath: string): string {
  return fs.readFileSync(path.join(repositoryRoot, relativePath), 'utf8');
}

describe('Android account privacy contract', () => {
  it('provides discoverable in-app and external account deletion paths', () => {
    const appSource = readRepositoryFile('mobile/App.tsx');
    const activationSource = readRepositoryFile(
      'mobile/src/components/AccountActivationScreen.tsx',
    );
    const listenerSource = readRepositoryFile('mobile/src/components/ListenerScreen.tsx');
    const privacyConstants = readRepositoryFile(
      'mobile/src/services/PrivacyPolicyService.ts',
    );

    expect(appSource).toContain('deleteActivationAccount');
    expect(listenerSource).toContain("t('settings.deleteAccountAction')");
    expect(listenerSource).toContain('VOZUAL_ACCOUNT_DELETION_URL');
    expect(listenerSource).toContain('VOZUAL_PRIVACY_POLICY_URL');
    expect(privacyConstants).toContain('/eliminar-cuenta');
    expect(privacyConstants).toContain('/privacidad');
    expect(activationSource).toContain("t('activation.useWithoutAccount')");
    expect(activationSource).toContain('VOZUAL_PRIVACY_POLICY_URL');
  });

  it('ships public privacy and deletion pages through Firebase Hosting', () => {
    const firebaseConfig = JSON.parse(readRepositoryFile('firebase.json'));
    const privacyPage = readRepositoryFile('hosting/privacidad.html');
    const deletionPage = readRepositoryFile('hosting/eliminar-cuenta.html');

    expect(firebaseConfig.hosting.public).toBe('hosting');
    expect(privacyPage).toContain('Política de privacidad');
    expect(privacyPage).toContain('no los guarda ni los envía');
    expect(privacyPage).toContain('segundos de escucha activa de cada día y la zona horaria');
    expect(privacyPage).toContain('transacción firmada por Apple');
    expect(privacyPage).toContain('Firebase App Check');
    expect(privacyPage).not.toContain('tampoco se envía actualmente');
    expect(deletionPage).toContain('Eliminar tu cuenta y datos');
    expect(deletionPage).toContain('INICIAR SOLICITUD');
    expect(deletionPage).not.toMatch(/contraseña[^<]*(envía|compart)/i);
  });

  it('allows owner deletion without allowing entitlement mutation', () => {
    const rules = readRepositoryFile('firestore.rules');

    expect(rules).toMatch(/match \/access\/\{uid\}[\s\S]*allow delete: if owns\(uid\)/);
    expect(rules).toMatch(/match \/usage\/\{uid\}[\s\S]*allow delete: if owns\(uid\)/);
    expect(rules).toMatch(/match \/usage\/\{uid\}\/periods\/\{periodId\}[\s\S]*allow delete: if owns\(uid\)/);
    expect(rules).toContain('allow create, update: if false;');
  });

  it('discloses non-advertising analytics and crash reporting while excluding advertising SDKs', () => {
    const packageJson = JSON.parse(readRepositoryFile('mobile/package.json'));
    const dependencies = Object.keys(packageJson.dependencies ?? {});
    const manifest = readRepositoryFile('mobile/android/app/src/main/AndroidManifest.xml');
    const podfile = readRepositoryFile('mobile/ios/Podfile');
    const privacy = readRepositoryFile('hosting/privacidad.html');

    expect(dependencies).not.toEqual(expect.arrayContaining([
      'react-native-google-mobile-ads',
    ]));
    expect(manifest).toContain('com.google.android.gms.permission.AD_ID');
    expect(manifest).toContain('tools:node="remove"');
    expect(manifest).toContain('google_analytics_adid_collection_enabled');
    expect(podfile).toContain('$RNFirebaseAnalyticsWithoutAdIdSupport = true');
    expect(privacy).toContain('Google Analytics for Firebase');
    expect(privacy).toContain('Firebase Crashlytics');
    expect(privacy).toContain('sin identificador de publicidad');
  });

  it('keeps telemetry free of sign content and maps safe startup outcomes', () => {
    const appSource = readRepositoryFile('mobile/App.tsx');
    const accessConfigSource = readRepositoryFile('mobile/src/services/AppAccessConfigService.ts');
    const analyticsSource = readRepositoryFile('mobile/src/services/AnalyticsService.ts');
    const librarySource = readRepositoryFile('mobile/src/components/SignLanguageLibraryScreen.tsx');
    const skeletalAvatarSource = readRepositoryFile('mobile/src/components/SkeletalAvatar.tsx');
    const pipAvatarSource = readRepositoryFile('mobile/src/components/PipSkeletalAvatar.tsx');
    const listenerSource = readRepositoryFile('mobile/src/components/ListenerScreen.tsx');
    const nativePipSource = readRepositoryFile(
      'mobile/android/app/src/main/java/com/androsja/vozual/PictureInPictureModule.kt',
    );
    const privacyPage = readRepositoryFile('hosting/privacidad.html');
    const securityDoc = readRepositoryFile('docs/SECURITY.md');
    const dataSafetyDoc = readRepositoryFile('docs/ANDROID_DATA_SAFETY.md');

    expect(analyticsSource).toContain('speech_service_start_result');
    expect(analyticsSource).toContain('remote_config_load_result');
    expect(analyticsSource).toContain('app_init_result');
    expect(analyticsSource).toContain('library_sign_preview_played');
    expect(analyticsSource).toContain('library_sign_preview_limit_reached');
    expect(librarySource).toContain("logBreadcrumb('library_sign_preview_played'");
    expect(librarySource).toContain("logBreadcrumb('library_sign_preview_limit_reached'");
    expect(listenerSource).toContain("logBreadcrumb('speech_service_start_result'");
    expect(listenerSource).toContain("reportNativeSpeechStartup('failed')");
    expect(accessConfigSource).toContain("logBreadcrumb('remote_config_load_result'");
    expect(appSource).toContain("logBreadcrumb('app_init_result', {outcome: 'ready'})");
    expect(accessConfigSource).toContain("recordNonFatalError(\n      'remote_config'");
    expect(appSource).toContain("recordNonFatalError(\n          'app_init'");
    expect(skeletalAvatarSource).not.toContain(
      "recordNonFatalError('avatar_playback', error,",
    );
    expect(pipAvatarSource).not.toContain(
      "recordNonFatalError('avatar_playback', error,",
    );
    expect(listenerSource).not.toContain('playback_diag:${event}:${value');
    expect(nativePipSource).toContain('Log.i(TAG, "React PiP event=$safeEvent")');
    expect(nativePipSource).not.toContain('publishedGloss=$safeGloss');
    expect(privacyPage).toContain('glosas o nombres de señas reconocidas');
    expect(privacyPage).toContain('reproducciones de vista previa de señas');
    expect(securityDoc).toContain('recognized sign glosses/names');
    expect(dataSafetyDoc).toContain('recognized sign glosses/names');
  });

  it('uses Apple/App Store copy without Google Play references in iOS account deletion messages', () => {
    const i18nSource = readRepositoryFile('mobile/src/i18n/I18n.tsx');
    const listenerSource = readRepositoryFile('mobile/src/components/ListenerScreen.tsx');

    expect(listenerSource).toContain("'settings.deleteAccountConfirmApple'");
    expect(listenerSource).toContain("'settings.deleteAccountConfirmIosOther'");
    expect(i18nSource).toContain("'settings.deleteAccountConfirmApple'");
    expect(i18nSource).toContain("'settings.deleteAccountConfirmIosOther'");
    expect(i18nSource).not.toMatch(/deleteAccountConfirmApple[^\n]*Google/);
    expect(i18nSource).not.toMatch(/deleteAccountConfirmIosOther[^\n]*Google/);
  });
});
