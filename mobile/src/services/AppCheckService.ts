import {getApp} from '@react-native-firebase/app';
import {
  initializeAppCheck,
  ReactNativeFirebaseAppCheckProvider,
} from '@react-native-firebase/app-check';
import {recordNonFatalError} from './CrashlyticsService';

let appCheckInstance: ReturnType<typeof initializeAppCheck> | undefined;

export function initializeVozualAppCheck() {
  if (appCheckInstance) return appCheckInstance;
  const provider = new ReactNativeFirebaseAppCheckProvider();
  provider.configure({
    android: {provider: __DEV__ ? 'debug' : 'playIntegrity'},
    apple: {provider: __DEV__ ? 'debug' : 'appAttestWithDeviceCheckFallback'},
  });
  appCheckInstance = initializeAppCheck(getApp(), {
    provider,
    isTokenAutoRefreshEnabled: true,
  });
  return appCheckInstance;
}

/** Attaches App Check before the first Firebase request without ever blocking startup. */
export function startAppCheck(): void {
  try {
    initializeVozualAppCheck();
  } catch (error) {
    recordNonFatalError('app_init', error, {stage: 'app_check'});
  }
}
