jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/mock-docs',
  readFile: jest.fn(),
  writeFile: jest.fn(),
}));

import RNFS from 'react-native-fs';
import {
  DEFAULT_AVATAR_ZOOM,
  DEFAULT_PLAYBACK_SPEED,
  loadPlaybackPreferences,
  PLAYBACK_PREFERENCES_PATH,
  savePlaybackPreferences,
} from '../PlaybackPreferencesService';

describe('PlaybackPreferencesService', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns default 2x speed when preference file is missing', async () => {
    jest.spyOn(RNFS, 'readFile').mockRejectedValueOnce(new Error('ENOENT'));
    const prefs = await loadPlaybackPreferences();
    expect(prefs).toEqual({
      speed: DEFAULT_PLAYBACK_SPEED,
      zoom: DEFAULT_AVATAR_ZOOM,
    });
  });

  it('preserves existing zoom and listeningMode when updating speed', async () => {
    jest.spyOn(RNFS, 'readFile').mockResolvedValueOnce(
      JSON.stringify({speed: 2, zoom: 1.15, listeningMode: 'phrase'}),
    );
    const writeSpy = jest.spyOn(RNFS, 'writeFile').mockResolvedValueOnce();

    await savePlaybackPreferences({speed: 0.5});

    expect(writeSpy).toHaveBeenCalledWith(
      PLAYBACK_PREFERENCES_PATH,
      JSON.stringify({speed: 0.5, zoom: 1.15, listeningMode: 'phrase'}),
      'utf8',
    );
  });
});
