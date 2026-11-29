import type {TimedSpeechMatch} from './VoiceCommandService';

type CachedMatch = {word: string; timestamp?: number; duration?: number};

function sameAudioOccurrence(previous: CachedMatch, current: CachedMatch): boolean {
  if (previous.word !== current.word) return false;
  if (previous.timestamp === undefined || current.timestamp === undefined) return true;
  if (previous.timestamp === current.timestamp) return true;
  const overlap = Math.min(
    previous.timestamp + (previous.duration ?? 0),
    current.timestamp + (current.duration ?? 0),
  ) - Math.max(previous.timestamp, current.timestamp);
  return overlap > 0;
}

/** Remembers queued audio occurrences until the native recognition task ends. */
export class IosSpeechMatchCache {
  private queued: CachedMatch[] = [];

  reset(): void {
    this.queued = [];
  }

  advance(words: readonly string[], timedMatches?: readonly TimedSpeechMatch[]): string[] {
    const hasMatchingTiming = timedMatches?.length === words.length
      && timedMatches.every((match, index) => match.word === words[index]);
    const current: readonly CachedMatch[] = hasMatchingTiming
      ? timedMatches
      : words.map(word => ({word}));
    const available = this.queued.map((match, index) => ({match, index}));
    const additions: CachedMatch[] = [];
    for (const match of current) {
      const index = available.findIndex(candidate => sameAudioOccurrence(candidate.match, match));
      if (index < 0) {
        additions.push(match);
        continue;
      }
      const [existing] = available.splice(index, 1);
      if (existing.match.timestamp === undefined && match.timestamp !== undefined) {
        // Attach finalized timing to a provisional occurrence without replay.
        this.queued[existing.index] = match;
      }
    }
    this.queued.push(...additions);
    return additions.map(match => match.word);
  }
}
