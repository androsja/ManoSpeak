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
