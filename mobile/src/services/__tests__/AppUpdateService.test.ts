import {Linking, NativeModules, Platform} from 'react-native';
import {
  checkForAppUpdate,
  compareAppVersions,
  completeAndroidAppUpdate,
  startAppUpdate,
} from '../AppUpdateService';

describe('AppUpdateService', () => {
  const originalPlatform = Platform.OS;
  const originalFetch = global.fetch;

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', {value: originalPlatform});
    global.fetch = originalFetch;
    delete NativeModules.VozualAppUpdate;
    delete NativeModules.VozualAppVersion;
    jest.restoreAllMocks();
  });

  it('compares numeric release versions without treating 3.0 as older than 3.0.0', () => {
    expect(compareAppVersions('3.0.1', '3.0.0')).toBe(1);
    expect(compareAppVersions('3.0', '3.0.0')).toBe(0);
    expect(compareAppVersions('2.9.9', '3.0.0')).toBe(-1);
    expect(compareAppVersions('invalid', '3.0.0')).toBe(0);
  });

  it('uses Google Play availability and flexible update controls on Android', async () => {
    Object.defineProperty(Platform, 'OS', {value: 'android'});
    NativeModules.VozualAppUpdate = {
      checkForUpdate: jest.fn().mockResolvedValue({available: true, downloaded: false, downloading: false, versionName: '3.0.2'}),
      startFlexibleUpdate: jest.fn().mockResolvedValue(true),
      completeFlexibleUpdate: jest.fn().mockResolvedValue(true),
    };

    await expect(checkForAppUpdate()).resolves.toEqual({available: true, downloaded: false, downloading: false, versionName: '3.0.2'});
    await expect(startAppUpdate()).resolves.toBe(true);
    await expect(completeAndroidAppUpdate()).resolves.toBe(true);
    expect(NativeModules.VozualAppUpdate.startFlexibleUpdate).toHaveBeenCalledTimes(1);
    expect(NativeModules.VozualAppUpdate.completeFlexibleUpdate).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['refuses', () => Promise.resolve(false)],
    ['fails to start', () => Promise.reject(new Error('play-unavailable'))],
  ])('opens the Play listing when Play %s the in-app update', async (_case, start) => {
    Object.defineProperty(Platform, 'OS', {value: 'android'});
    NativeModules.VozualAppUpdate = {startFlexibleUpdate: jest.fn(start)};
    const openUrl = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);

    await expect(startAppUpdate()).resolves.toBe(true);
    expect(openUrl).toHaveBeenCalledWith(
      'https://play.google.com/store/apps/details?id=com.androsja.vozual',
    );
  });

  it('shows an iOS update only when the App Store version is newer', async () => {
    Object.defineProperty(Platform, 'OS', {value: 'ios'});
    NativeModules.VozualAppVersion = {appVersion: '3.0.0'};
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({results: [{version: '3.0.1'}]}),
    }) as typeof fetch;

    await expect(checkForAppUpdate()).resolves.toEqual({
      available: true,
      downloaded: false,
      downloading: false,
      versionName: '3.0.1',
    });
    expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining('id=6809208001'));
  });

  it('opens the public App Store page when the user chooses to update on iOS', async () => {
    Object.defineProperty(Platform, 'OS', {value: 'ios'});
    const openUrl = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);

    await expect(startAppUpdate()).resolves.toBe(true);
    expect(openUrl).toHaveBeenCalledWith('https://apps.apple.com/co/app/vozual/id6809208001');
  });
});
