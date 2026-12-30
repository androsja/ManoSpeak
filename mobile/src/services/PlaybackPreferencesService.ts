import RNFS from 'react-native-fs';
import {
  DEFAULT_PLAYBACK_SPEED,
  isValidPlaybackSpeed,
  PLAYBACK_SPEEDS,
  type PlaybackSpeed,
} from './PlaybackSpeed';

export {DEFAULT_PLAYBACK_SPEED, isValidPlaybackSpeed, PLAYBACK_SPEEDS, type PlaybackSpeed};

export const AVATAR_ZOOM_MIN = 0.85;
export const AVATAR_ZOOM_MAX = 1.3;
export const AVATAR_ZOOM_STEP = 0.05;
export const DEFAULT_AVATAR_ZOOM = 1;

export type PlaybackListeningMode = 'continuous' | 'phrase';

export type PlaybackPreferences = {
  speed: PlaybackSpeed;
  zoom: number;
  listeningMode?: PlaybackListeningMode;
};

export const PLAYBACK_PREFERENCES_PATH = `${RNFS.DocumentDirectoryPath}/vozual-playback-speed.json`;

export async function loadPlaybackPreferences(): Promise<PlaybackPreferences> {
  try {
    const raw = await RNFS.readFile(PLAYBACK_PREFERENCES_PATH, 'utf8');
    const parsed = JSON.parse(raw) as {
      speed?: unknown;
      zoom?: unknown;
      listeningMode?: unknown;
    };
    const numericSpeed = Number(parsed.speed);
    const speed = isValidPlaybackSpeed(numericSpeed)
      ? numericSpeed
      : DEFAULT_PLAYBACK_SPEED;
    const numericZoom = Number(parsed.zoom);
    const zoom = Number.isFinite(numericZoom)
      && numericZoom >= AVATAR_ZOOM_MIN
      && numericZoom <= AVATAR_ZOOM_MAX
      ? numericZoom
      : DEFAULT_AVATAR_ZOOM;
    const listeningMode = parsed.listeningMode === 'continuous' || parsed.listeningMode === 'phrase'
      ? parsed.listeningMode
      : undefined;
    return {speed, zoom, listeningMode};
  } catch {
    return {
      speed: DEFAULT_PLAYBACK_SPEED,
      zoom: DEFAULT_AVATAR_ZOOM,
    };
  }
}

export async function savePlaybackPreferences(
  patch: Partial<PlaybackPreferences>,
): Promise<void> {
  try {
    const current = await loadPlaybackPreferences();
    const next: PlaybackPreferences = {
      speed: patch.speed ?? current.speed,
      zoom: patch.zoom ?? current.zoom,
      listeningMode: patch.listeningMode ?? current.listeningMode ?? 'phrase',
    };
    await RNFS.writeFile(PLAYBACK_PREFERENCES_PATH, JSON.stringify(next), 'utf8');
  } catch {
    // Preference writes are best-effort and must never interrupt playback.
  }
}
