export const PLAYBACK_SPEEDS = [0.5, 1, 2, 3, 4] as const;
export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number];
export const DEFAULT_PLAYBACK_SPEED: PlaybackSpeed = 2;

export function isValidPlaybackSpeed(value: unknown): value is PlaybackSpeed {
  const numeric = Number(value);
  return PLAYBACK_SPEEDS.includes(numeric as PlaybackSpeed);
}
