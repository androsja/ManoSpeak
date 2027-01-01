import {Linking, NativeModules, Platform} from 'react-native';
import {recordNonFatalError} from './CrashlyticsService';

export type AppUpdateStatus = Readonly<{
  available: boolean;
  downloaded: boolean;
  downloading: boolean;
  versionName?: string;
}>;

type AndroidAppUpdateModule = {
  checkForUpdate: () => Promise<{available?: boolean; downloaded?: boolean; downloading?: boolean; versionName?: string}>;
  startFlexibleUpdate: () => Promise<boolean>;
  completeFlexibleUpdate: () => Promise<boolean>;
};

type AppStoreLookupResponse = {
  results?: ReadonlyArray<{version?: unknown}>;
};

export const APP_STORE_ID = '6809208001';
export const APP_STORE_URL = `https://apps.apple.com/co/app/vozual/id${APP_STORE_ID}`;
export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.androsja.vozual';
const APP_STORE_LOOKUP_URL = `https://itunes.apple.com/lookup?id=${APP_STORE_ID}&country=co`;

export function compareAppVersions(left: string, right: string): number {
  const parse = (value: string): number[] | null => {
    if (!/^\d+(?:\.\d+)*$/.test(value)) return null;
    return value.split('.').map(part => Number.parseInt(part, 10));
  };
  const leftParts = parse(left);
  const rightParts = parse(right);
  if (!leftParts || !rightParts) return 0;

  const width = Math.max(leftParts.length, rightParts.length);
  for (let index = 0; index < width; index += 1) {
    const difference = (leftParts[index] ?? 0) - (rightParts[index] ?? 0);
    if (difference !== 0) return difference > 0 ? 1 : -1;
  }
  return 0;
}

export async function checkForAppUpdate(): Promise<AppUpdateStatus> {
  if (Platform.OS === 'android') {
    const updateModule = NativeModules.VozualAppUpdate as AndroidAppUpdateModule | undefined;
    if (!updateModule) return {available: false, downloaded: false, downloading: false};
    const status = await updateModule.checkForUpdate().catch(error => {
      recordNonFatalError('app_update', error, {stage: 'android_check_update'});
      throw error;
    });
    return {
      available: status.available === true,
      downloaded: status.downloaded === true,
      downloading: status.downloading === true,
      ...(typeof status.versionName === 'string' ? {versionName: status.versionName} : {}),
    };
  }

  if (Platform.OS !== 'ios') return {available: false, downloaded: false, downloading: false};
  const currentVersion = NativeModules.VozualAppVersion?.appVersion;
  if (typeof currentVersion !== 'string' || !currentVersion) {
    throw new Error('The installed app version is unavailable.');
  }

  const response = await fetch(APP_STORE_LOOKUP_URL);
  if (!response.ok) {
    const err = new Error(`App Store version lookup failed (${response.status}).`);
    recordNonFatalError('app_update', err, {stage: 'ios_store_lookup', status: response.status});
    throw err;
  }
  const payload = await response.json() as AppStoreLookupResponse;
  const storeVersion = payload.results?.[0]?.version;
  if (typeof storeVersion !== 'string' || !storeVersion) {
    return {available: false, downloaded: false, downloading: false};
  }

  return {
    available: compareAppVersions(storeVersion, currentVersion) > 0,
    downloaded: false,
    downloading: false,
    versionName: storeVersion,
  };
}

export async function startAppUpdate(): Promise<boolean> {
  if (Platform.OS === 'android') {
    const updateModule = NativeModules.VozualAppUpdate as AndroidAppUpdateModule | undefined;
    const started = await updateModule?.startFlexibleUpdate().catch(error => {
      recordNonFatalError('app_update', error, {stage: 'android_start_update'});
      return false;
    });
    // Play can refuse the in-app flow; the button must still lead to the update.
    if (!started) await Linking.openURL(PLAY_STORE_URL);
    return true;
  }
  if (Platform.OS === 'ios') {
    await Linking.openURL(APP_STORE_URL);
    return true;
  }
  return false;
}

export async function completeAndroidAppUpdate(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  const updateModule = NativeModules.VozualAppUpdate as AndroidAppUpdateModule | undefined;
  if (!updateModule) return false;
  return updateModule.completeFlexibleUpdate();
}
