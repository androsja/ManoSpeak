import type {InstalledPhrase, InstalledSign} from './SignLanguageService';

/**
 * Remote phrase records become visible only after the complete reviewed sign
 * sequence has committed to local storage. This is deliberately defensive:
 * a partially restored library can never advertise a phrase it cannot play.
 */
export function phraseSuggestionsForInstalledLibrary(
  phrases: readonly InstalledPhrase[],
  signs: readonly Pick<InstalledSign, 'gloss'>[],
): string[] {
  const normalizedGlosses = new Set(
    signs.map(sign => sign.gloss.trim().toLocaleUpperCase('es-CO')),
  );
  return phrases
    .filter(phrase => phrase.glossSequence.every(
      gloss => normalizedGlosses.has(gloss),
    ))
    .map(phrase => phrase.spanish);
}

export function nextPhraseSuggestionIndex(
  currentIndex: number,
  randomValue = Math.random(),
  count = 0,
): number {
  if (count <= 1) return 0;
  const offset = 1 + Math.floor(Math.min(0.999999, Math.max(0, randomValue)) * (count - 1));
  return (currentIndex + offset) % count;
}

function shuffleWithRandom<T>(items: readonly T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const raw = random();
    const clamped = Number.isFinite(raw) ? Math.min(0.999999, Math.max(0, raw)) : 0;
    const j = Math.floor(clamped * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Selects up to `count` random quick phrases, preferring phrases outside `excludeIds`
 * so refreshing does not immediately repeat the currently visible chips.
 */
export function selectRandomQuickPhrases<T extends Pick<InstalledPhrase, 'id'>>(
  phrases: readonly T[],
  count = 3,
  excludeIds: ReadonlySet<string> = new Set(),
  random: () => number = Math.random,
): T[] {
  if (count <= 0 || phrases.length === 0) return [];
  const fresh = shuffleWithRandom(
    phrases.filter(phrase => !excludeIds.has(phrase.id)),
    random,
  );
  if (fresh.length >= count) {
    return fresh.slice(0, count);
  }
  const remainder = shuffleWithRandom(
    phrases.filter(phrase => excludeIds.has(phrase.id)),
    random,
  );
  return [...fresh, ...remainder].slice(0, count);
}
