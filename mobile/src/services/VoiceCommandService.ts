const DIGIT_TO_SPANISH_NUMBER: Readonly<Record<string, string>> = {
  '1': 'uno',
  '2': 'dos',
  '3': 'tres',
  '4': 'cuatro',
  '5': 'cinco',
};

export function normalizeSpeech(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\bcmo\b/g, 'como')
    .replace(/\b([1-5])\b/g, (_match, digit: string) => DIGIT_TO_SPANISH_NUMBER[digit])
    .replace(/\s+/g, ' ')
    .trim();
}

export type PictureInPictureTransition = 'entered' | 'left' | 'unchanged';

/** Distinguishes real PiP transitions from duplicate Android lifecycle events. */
export function resolvePictureInPictureTransition(
  wasActive: boolean,
  isActive: boolean,
): PictureInPictureTransition {
  if (!wasActive && isActive) return 'entered';
  if (wasActive && !isActive) return 'left';
  return 'unchanged';
}

/** Joins consecutive recognizer segments without duplicating a repeated prefix. */
export function mergeSpeechSegments(prefix: string, next: string): string {
  const normalizedPrefix = normalizeSpeech(prefix);
  const normalizedNext = normalizeSpeech(next);
  if (!normalizedPrefix) return normalizedNext;
  if (!normalizedNext) return normalizedPrefix;
  if (normalizedNext === normalizedPrefix || normalizedNext.startsWith(`${normalizedPrefix} `)) {
    return normalizedNext;
  }
  if (normalizedPrefix.startsWith(`${normalizedNext} `)) return normalizedPrefix;

  const prefixTokens = normalizedPrefix.split(' ');
  const nextTokens = normalizedNext.split(' ');
  const maximumOverlap = Math.min(prefixTokens.length, nextTokens.length);

  for (let overlap = maximumOverlap; overlap > 0; overlap -= 1) {
    const prefixSuffix = prefixTokens.slice(-overlap);
    const nextPrefix = nextTokens.slice(0, overlap);
    if (prefixSuffix.every((token, index) => token === nextPrefix[index])) {
      return [...prefixTokens, ...nextTokens.slice(overlap)].join(' ');
    }
  }

  return `${normalizedPrefix} ${normalizedNext}`;
}

export type IncrementalSpeechMatchUpdate<T extends string> = {
  newWords: T[];
  nextRecognizedWords: T[];
};

/**
 * A completed recognizer segment is a fresh sign request. Partial callbacks
 * can revise cumulative speech, so queueing each complete segment as a batch
 * preserves its order without letting intermediate text consume sign words.
 */
export function standaloneSpeechMatches<T extends string>(
  current: readonly T[],
  isFinal: boolean,
): IncrementalSpeechMatchUpdate<T> {
  return {
    newWords: isFinal ? [...current] : [],
    nextRecognizedWords: [],
  };
}

/**
 * Advances the signs already emitted for one recognizer utterance.
 * A final result closes the utterance so the same phrase can be emitted again.
 */
export function advanceIncrementalSpeechMatches<T extends string>(
  previous: readonly T[],
  current: readonly T[],
  isFinal: boolean,
): IncrementalSpeechMatchUpdate<T> {
  const extendsPrevious = previous.every(
    (word, index) => current[index] === word,
  );
  const newWords =
    extendsPrevious && current.length > previous.length
      ? current.slice(previous.length)
      : [];

  let nextRecognizedWords = [...previous];
  if (isFinal || current.length === 0) {
    nextRecognizedWords = [];
  } else if (newWords.length > 0) {
    nextRecognizedWords = [...current];
  }

  return {newWords: [...newWords], nextRecognizedWords};
}

/**
 * Caches every sign occurrence queued from one Apple recognition session.
 * Partial transcripts can shrink or revise earlier words. Compare occurrence
 * counts rather than overlapping text so revisions cannot consume a later
 * repetition or replay signs that were already queued.
 */
export function advanceRevisableSpeechMatches<T extends string>(
  emitted: readonly T[],
  current: readonly T[],
  isFinal: boolean,
): IncrementalSpeechMatchUpdate<T> {
  const remaining = new Map<T, number>();
  for (const word of emitted) {
    remaining.set(word, (remaining.get(word) ?? 0) + 1);
  }
  const newWords: T[] = [];
  for (const word of current) {
    const queuedOccurrences = remaining.get(word) ?? 0;
    if (queuedOccurrences > 0) {
      remaining.set(word, queuedOccurrences - 1);
    } else {
      newWords.push(word);
    }
  }
  return {
    newWords,
    nextRecognizedWords: isFinal
      ? []
      : [...emitted, ...newWords],
  };
}

export function speechContainsWord(text: string, word: string): boolean {
  const normalizedText = normalizeSpeech(text);
  const normalizedWord = normalizeSpeech(word);
  return normalizedWord.length > 0
    && normalizedText.split(' ').includes(normalizedWord);
}

type SpeechCandidate = {
  canonical: string;
  tokens: string[];
  playable: boolean;
};

function speechCandidates(knownWords: SpeechVocabulary): SpeechCandidate[] {
  const candidates = knownWords.flatMap((entry) => {
    const canonical = typeof entry === 'string' ? entry : entry.gloss;
    const phrases = typeof entry === 'string' ? [entry] : [entry.gloss, ...(entry.aliases ?? [])];
    return phrases.map((phrase) => ({
      canonical,
      tokens: normalizeSpeech(phrase).split(' ').filter(Boolean),
      playable: true,
    }));
  }).filter((candidate) => candidate.tokens.length > 0).sort(
    (first, second) => second.tokens.length - first.tokens.length,
  );
  // An unavailable greeting must never fall back to the homophonous verb.
  // This expression is documented in INSOR, printed page 488 / PDF page 540.
  if (!candidates.some(candidate => candidate.tokens.join(' ') === 'como estas')) {
    candidates.push({canonical: '¿CÓMO ESTÁS?', tokens: ['como', 'estas'], playable: false});
  }
  // "como" is also the first-person form of COMER. Keep the standalone
  // question word unavailable until its reviewed sign is installed, but let
  // the contextual matcher below reserve "cómo haces" for that meaning.
  if (!candidates.some(candidate => candidate.canonical === '¿CÓMO?'
    && candidate.tokens.join(' ') === 'como')) {
    candidates.push({canonical: '¿CÓMO?', tokens: ['como'], playable: false});
  }
  return candidates.sort((first, second) => second.tokens.length - first.tokens.length);
}

/** Keeps only an ambiguous trailing prefix pending while the next words arrive. */
export function splitContextualSpeech(text: string, knownWords: SpeechVocabulary): {
  ready: string; pending: string;
} {
  const tokens = normalizeSpeech(text).split(' ').filter(Boolean);
  const candidates = speechCandidates(knownWords);
  for (let start = 0; start < tokens.length; start += 1) {
    const suffix = tokens.slice(start);
    if (suffix.join(' ') === 'como' && tokens[start - 1] === 'yo') continue;
    if (candidates.some(candidate => candidate.tokens.length > suffix.length
      && suffix.every((token, index) => candidate.tokens[index] === token))) {
      return {ready: tokens.slice(0, start).join(' '), pending: suffix.join(' ')};
    }
  }
  return {ready: text, pending: ''};
}

type ComoMeaning = 'question' | 'eating' | 'other';

const COMO_QUESTION_FOLLOWERS = new Set([
  'hago', 'haces', 'hace', 'hacemos', 'hacen', 'hacer',
  'puedo', 'puedes', 'puede', 'podemos', 'pueden',
  'debo', 'debes', 'debe', 'debemos', 'deben',
  'quiero', 'quieres', 'quiere', 'queremos', 'quieren',
  'se', 'sabes', 'sabe', 'sabemos', 'saben',
  'estas', 'esta', 'estan', 'eres', 'es', 'son',
  'llego', 'llegas', 'llega', 'funciona', 'usar', 'digo',
]);
const COMO_COMPARISON_FOLLOWERS = new Set([
  'tu', 'usted', 'ustedes', 'el', 'ella', 'ellos', 'ellas', 'nosotros',
  'mi', 'mis', 'tuya', 'mio', 'si', 'siempre', 'antes',
]);
const COMO_ROLE_PREDECESSORS = new Set([
  'trabajo', 'trabaja', 'trabajas', 'trabajamos', 'trabajan', 'trabaje',
  'actuo', 'actua', 'actuan', 'sirve', 'sirven', 'uso', 'usa', 'usamos',
  'conocido', 'conocida', 'considerado', 'considerada',
]);

/** Classifies only cues visible in the transcript; speech recognition may omit punctuation. */
export function comoMeanings(text: string): Map<number, ComoMeaning> {
  const meanings = new Map<number, ComoMeaning>();
  const tokens = normalizeSpeech(text).split(' ').filter(Boolean);
  const rawWords = /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9]+/g;
  let tokenIndex = 0;
  for (const match of text.matchAll(rawWords)) {
    const rawWord = match[0];
    const wordTokens = normalizeSpeech(rawWord).split(' ').filter(Boolean);
    if (wordTokens[0] === 'como') {
      const before = text.slice(0, match.index);
      const after = text.slice((match.index ?? 0) + rawWord.length);
      const previous = tokens[tokenIndex - 1];
      const next = tokens[tokenIndex + 1];
      const accented = rawWord.toLocaleLowerCase('es-CO').includes('ó');
      const standaloneQuestion = /¿\s*$/.test(before) && /^\s*\?/.test(after);
      let meaning: ComoMeaning;
      if (accented || standaloneQuestion) meaning = 'question';
      else if (previous === 'yo') meaning = 'eating';
      else if (COMO_ROLE_PREDECESSORS.has(previous) || COMO_COMPARISON_FOLLOWERS.has(next)) meaning = 'other';
      else if (!next) meaning = 'question';
      else if (COMO_QUESTION_FOLLOWERS.has(next)) meaning = 'question';
      else meaning = 'eating';
      meanings.set(tokenIndex, meaning);
    }
    tokenIndex += wordTokens.length;
  }
  return meanings;
}

export function allowsComoCandidate(text: string, index: number, canonical: string): boolean {
  const meaning = comoMeanings(text).get(index);
  if (canonical === 'COMER') return meaning === 'eating';
  if (canonical === '¿CÓMO?') return meaning === 'question';
  if (canonical === '¿CÓMO ESTÁS?') {
    return normalizeSpeech(text).split(' ')[index - 1] !== 'yo' && meaning !== 'other';
  }
  return true;
}

function speechMatchTokenCount(text: string, candidates: readonly SpeechCandidate[]): number {
  const spokenTokens = normalizeSpeech(text).split(' ').filter(Boolean);
  const questionHowPositions = comoMeanings(text);
  let tokenCount = 0;
  for (let index = 0; index < spokenTokens.length;) {
    const match = candidates.find(candidate => matchesSpeechCandidate(
      spokenTokens, index, candidate, questionHowPositions,
    ));
    if (!match) {
      index += 1;
      continue;
    }
    if (match.playable) tokenCount += match.tokens.length;
    index += match.tokens.length;
  }
  return tokenCount;
}

function matchesSpeechCandidate(
  tokens: readonly string[],
  index: number,
  candidate: SpeechCandidate,
  questionHowPositions: ReadonlyMap<number, ComoMeaning> = new Map(),
): boolean {
  if (candidate.tokens.join(' ') === 'como estas'
      && (tokens[index - 1] === 'yo' || questionHowPositions.get(index) === 'other')) return false;
  if (candidate.tokens.join(' ') === 'como') {
    const meaning = questionHowPositions.get(index);
    if (candidate.canonical === 'COMER' && meaning !== 'eating') return false;
    if (candidate.canonical === '¿CÓMO?' && meaning !== 'question') return false;
  }
  return candidate.tokens.every((token, offset) => tokens[index + offset] === token);
}

export function extractKnownSpeechWords(
  text: string,
  knownWords: SpeechVocabulary,
): string[] {
  const candidates = speechCandidates(knownWords);
  const spokenTokens = normalizeSpeech(text).split(' ').filter(Boolean);
  const questionHowPositions = comoMeanings(text);
  const matches: string[] = [];

  for (let index = 0; index < spokenTokens.length;) {
    const match = candidates.find(candidate => matchesSpeechCandidate(
      spokenTokens, index, candidate, questionHowPositions,
    ));
    if (!match) {
      index += 1;
      continue;
    }
    if (match.playable) matches.push(match.canonical);
    index += match.tokens.length;
  }
  return matches;
}

export type TimedSpeechSegment = {
  text: string;
  timestamp: number;
  duration: number;
};

export type TimedSpeechMatch = {
  word: string;
  timestamp: number;
  duration: number;
};

/** Maps installed signs to their original positions in Apple's audio stream. */
export function extractTimedSpeechMatches(
  segments: readonly TimedSpeechSegment[] | undefined,
  knownWords: SpeechVocabulary,
): TimedSpeechMatch[] | undefined {
  if (!segments?.length || segments.some(segment =>
    !Number.isFinite(segment.timestamp) || segment.timestamp < 0
    || !Number.isFinite(segment.duration) || segment.duration < 0,
  )) return undefined;
  // Apple can publish provisional words before it supplies audio timing.
  if (segments.every(segment => segment.timestamp === 0 && segment.duration === 0)) return undefined;
  const fullText = segments.map(segment => segment.text).join(' ');
  const questionHowPositions = comoMeanings(fullText);
  const tokens = segments.flatMap(segment => normalizeSpeech(segment.text)
    .split(' ').filter(Boolean).map(token => ({token, segment})));
  const candidates = speechCandidates(knownWords);
  const matches: TimedSpeechMatch[] = [];
  const spokenTokens = tokens.map(token => token.token);
  for (let index = 0; index < tokens.length;) {
    const match = candidates.find(candidate => matchesSpeechCandidate(
      spokenTokens, index, candidate, questionHowPositions,
    ));
    if (!match) {
      index += 1;
      continue;
    }
    const first = tokens[index].segment;
    const last = tokens[index + match.tokens.length - 1].segment;
    if (match.playable) matches.push({
      word: match.canonical,
      timestamp: first.timestamp,
      duration: Math.max(0, last.timestamp + last.duration - first.timestamp),
    });
    index += match.tokens.length;
  }
  return matches;
}

/**
 * A partial result may still be the beginning of another published sign. For
 * example, keep "no" pending while Android decides whether it becomes the
 * independently published expression "no entiendo". This applies to every
 * multi-word vocabulary entry, not to a hard-coded list of phrases.
 */
export function shouldDeferPartialSpeechMatch(
  text: string,
  knownWords: SpeechVocabulary,
): boolean {
  const spokenTokens = normalizeSpeech(text).split(' ').filter(Boolean);
  if (spokenTokens.length === 0) return false;
  const candidates = speechCandidates(knownWords);
  for (let start = 0; start < spokenTokens.length; start += 1) {
    const suffix = spokenTokens.slice(start);
    const exact = new Set(candidates.filter((candidate) =>
      candidate.tokens.length === suffix.length
      && candidate.tokens.every((token, index) => token === suffix[index]),
    ).map((candidate) => candidate.canonical));
    if (exact.size === 0) continue;
    if (candidates.some((candidate) => candidate.tokens.length > suffix.length
      && !exact.has(candidate.canonical)
      && suffix.every((token, index) => candidate.tokens[index] === token))) return true;
  }
  return false;
}

/**
 * A final phrase must resolve an exact alias even when it is also the prefix
 * of a longer expression. Continuous recognition can wait briefly for a
 * possible follow-up such as "cómo estás".
 */
export function shouldDeferSpeechMatch(
  text: string,
  knownWords: SpeechVocabulary,
  isFinal: boolean,
  isContinuous: boolean,
): boolean {
  return shouldDeferPartialSpeechMatch(text, knownWords) && (!isFinal || isContinuous);
}

export function selectKnownSpeechAlternative(
  alternatives: readonly string[] | undefined,
  knownWords: SpeechVocabulary,
): string {
  if (!alternatives || alternatives.length === 0) return '';

  const candidates = speechCandidates(knownWords);
  return alternatives
    .map((text, index) => ({
      index,
      text,
      matchedTokens: speechMatchTokenCount(text, candidates),
      matchCount: extractKnownSpeechWords(text, knownWords).length,
    }))
    .sort((first, second) =>
      second.matchedTokens - first.matchedTokens
      || second.matchCount - first.matchCount
      || first.index - second.index,
    )[0].text;
}
export type SpeechSign = {
  gloss: string;
  aliases?: readonly string[];
};

type SpeechVocabulary = readonly (string | SpeechSign)[];

export type InstalledDirectSign = {
  gloss: string;
  speechAliases: readonly string[];
  categories: readonly string[];
  lexicalClass: string;
};

/** Uses the installed Firebase vocabulary for Android's continuous sign mode. */
export function androidDirectSignVocabulary(
  signs: readonly InstalledDirectSign[],
): SpeechSign[] {
  return signs
    .filter(sign => sign.gloss.trim().length > 0)
    .map(sign => ({gloss: sign.gloss, aliases: sign.speechAliases ?? []}));
}

export type IosSpeechErrorAction = 'ignore' | 'permission' | 'offline_unavailable' | 'fatal';

export type IosSpeechErrorClassification = {
  action: IosSpeechErrorAction;
  message: string;
};

/** Classifies native iOS speech errors so permission and local-model failures surface clearly. */
export function classifyIosSpeechError(error: unknown): IosSpeechErrorClassification {
  const record = typeof error === 'object' && error !== null
    ? (error as {code?: unknown; message?: unknown; fatal?: unknown})
    : undefined;
  const rawCode = record?.code;
  const code = typeof rawCode === 'string' || typeof rawCode === 'number' ? String(rawCode) : '';
  const message = error instanceof Error
    ? error.message
    : typeof error === 'string'
      ? error
      : typeof record?.message === 'string'
        ? record.message
        : '';
  const normalized = message.toLocaleLowerCase('es-CO');
  const fatal = record?.fatal === true;

  if (
    code === 'SPEECH_PERMISSION'
    || code === '401'
    || normalized.includes('no está autorizado')
    || normalized.includes('not authorized')
    || normalized.includes('permiso')
  ) {
    return {
      action: 'permission',
      message: 'Debes permitir el micrófono y el reconocimiento de voz en los ajustes del iPhone.',
    };
  }

  if (
    normalized.includes('reconocimiento local')
    || normalized.includes('no admite reconocimiento de voz local')
    || normalized.includes('dictation')
    || normalized.includes('dictado')
    || normalized.includes('siri')
    || normalized.includes('asset')
    || normalized.includes('on-device')
    || normalized.includes('offline')
  ) {
    return {
      action: 'offline_unavailable',
      message: 'El reconocimiento local de español (Colombia) no está disponible todavía. Verifica que Dictado esté activo en Ajustes de iOS o conéctate brevemente para descargarlo.',
    };
  }

  if (fatal) {
    return {
      action: 'fatal',
      message: 'iOS no pudo iniciar la escucha local. Verifica que Dictado en español esté activo en Ajustes o toca HABLAR para reintentar.',
    };
  }

  return {action: 'ignore', message: ''};
}
