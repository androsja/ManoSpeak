import {IosSpeechMatchCache} from '../IosSpeechMatchCache';
import {extractTimedSpeechMatches} from '../VoiceCommandService';
import type {TimedSpeechMatch, TimedSpeechSegment} from '../VoiceCommandService';

const words = ['HOLA', 'MAMÁ', 'HOLA', 'MAMÁ', 'HOLA', 'MAMÁ'];
const timedPhrase = (start: number): TimedSpeechMatch[] => words.map((word, index) => ({
  word, timestamp: start + index * 0.4, duration: 0.3,
}));

describe('IosSpeechMatchCache', () => {
  it('queues a second identical phrase at a later audio time in the same native task', () => {
    const cache = new IosSpeechMatchCache();
    expect(cache.advance(words, timedPhrase(1))).toEqual(words);
    expect(cache.advance(words, timedPhrase(10))).toEqual(words);
    expect(cache.advance(words, timedPhrase(10))).toEqual([]);
  });

  it('keeps cumulative callback updates out of the queue while preserving growing repetitions', () => {
    const cache = new IosSpeechMatchCache();
    const timing = timedPhrase(1);
    expect(cache.advance(words.slice(0, 2), timing.slice(0, 2))).toEqual(words.slice(0, 2));
    expect(cache.advance(words, timing)).toEqual(words.slice(2));
    expect(cache.advance(words, timing)).toEqual([]);
    expect(cache.advance([], [])).toEqual([]);
    expect(cache.advance(words, timing)).toEqual([]);
  });

  it('matches an overlapping transcript window by audio occurrence instead of word count', () => {
    const cache = new IosSpeechMatchCache();
    const first = timedPhrase(1);
    cache.advance(words, first);
    const window = [...first.slice(-2), ...timedPhrase(10)];
    expect(cache.advance(window.map(match => match.word), window)).toEqual(words);
  });

  it('tolerates timing revisions that overlap the same spoken words', () => {
    const cache = new IosSpeechMatchCache();
    cache.advance(words, timedPhrase(1));
    const revision = timedPhrase(1).map(match => ({...match, timestamp: match.timestamp + 0.02}));
    expect(cache.advance(words, revision)).toEqual([]);
  });

  it('attaches timing to provisional words without replaying them', () => {
    const cache = new IosSpeechMatchCache();
    expect(cache.advance(words)).toEqual(words);
    expect(cache.advance(words, timedPhrase(1))).toEqual([]);
    expect(cache.advance(words, timedPhrase(10))).toEqual(words);
  });

  it('preserves repeated words sharing one native transcription segment', () => {
    const cache = new IosSpeechMatchCache();
    const timing = words.map(word => ({word, timestamp: 1, duration: 3}));
    expect(cache.advance(words, timing)).toEqual(words);
    expect(cache.advance(words, timing)).toEqual([]);
  });

  it('starts a fresh occurrence cache when a new native task begins', () => {
    const cache = new IosSpeechMatchCache();
    cache.advance(words, timedPhrase(1));
    cache.reset();
    expect(cache.advance(words, timedPhrase(1))).toEqual(words);
  });
});

describe('extractTimedSpeechMatches', () => {
  const vocabulary = [{gloss: 'HOLA'}, {gloss: 'MAMÁ'}, {gloss: 'NO ENTIENDO'}];

  it('preserves repeated occurrences and their audio positions', () => {
    const segments = timedPhrase(1).map(match => ({
      text: match.word.toLowerCase(), timestamp: match.timestamp, duration: match.duration,
    }));
    const matches = extractTimedSpeechMatches(segments, vocabulary);
    expect(matches?.map(match => match.word)).toEqual(words);
    expect(matches?.map(match => match.timestamp)).toEqual(segments.map(segment => segment.timestamp));
  });

  it('maps a multi-word alias to the complete audio span', () => {
    const matches = extractTimedSpeechMatches([
      {text: 'no', timestamp: 1, duration: 0.2},
      {text: 'entiendo', timestamp: 1.3, duration: 0.4},
    ], vocabulary);
    expect(matches).toHaveLength(1);
    expect(matches?.[0]).toMatchObject({word: 'NO ENTIENDO', timestamp: 1});
    expect(matches?.[0].duration).toBeCloseTo(0.7);
  });

  it('preserves normalized digit aliases and multi-word native segments', () => {
    expect(extractTimedSpeechMatches([
      {text: 'hola mamá', timestamp: 1, duration: 1},
      {text: '1', timestamp: 3, duration: 0.2},
    ], [...vocabulary, {gloss: 'UNO'}])?.map(match => match.word)).toEqual(['HOLA', 'MAMÁ', 'UNO']);
  });

  it.each([
    undefined,
    [],
    [{text: 'hola', timestamp: 0, duration: 0}],
    [{text: 'hola', timestamp: NaN, duration: 0.2}],
    [{text: 'hola', timestamp: 1, duration: -1}],
  ])('falls back safely when Apple has not supplied usable timing: %j', segments => {
    expect(extractTimedSpeechMatches(segments as TimedSpeechSegment[] | undefined, vocabulary)).toBeUndefined();
  });
});
