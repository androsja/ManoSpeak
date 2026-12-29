import {
  nextPhraseSuggestionIndex,
  phraseSuggestionsForInstalledLibrary,
  selectRandomQuickPhrases,
} from '../PhraseSuggestionService';
import type {InstalledPhrase, InstalledSign} from '../SignLanguageService';

describe('PhraseSuggestionService', () => {
  it('offers only remotely downloaded phrases whose signs are stored on the device', () => {
    const phrases: InstalledPhrase[] = [{
      id: 'lsc-co-buenos-dias-amigo',
      languageId: 'lsc-co',
      version: 1,
      spanish: 'Buenos días, amigo.',
      glossSequence: ['BUENOS DÍAS', 'AMIGO'],
      releaseSha256: 'a'.repeat(64),
      installedAt: '2026-09-26T00:00:00.000Z',
    }];
    const signs: Pick<InstalledSign, 'gloss'>[] = [
      {gloss: 'BUENOS DÍAS'},
      {gloss: 'AMIGO'},
    ];

    expect(phraseSuggestionsForInstalledLibrary(phrases, signs))
      .toEqual(['Buenos días, amigo.']);
    expect(phraseSuggestionsForInstalledLibrary(phrases, [])).toEqual([]);
  });

  it('keeps a safe index for the currently available suggestions', () => {
    expect(nextPhraseSuggestionIndex(0, 0, 0)).toBe(0);
    expect(nextPhraseSuggestionIndex(0, 0.999, 1)).toBe(0);
    expect(nextPhraseSuggestionIndex(0, 0, 5)).toBe(1);
    expect(nextPhraseSuggestionIndex(0, 0.999, 5)).toBe(4);
  });

  it('picks random quick phrases without immediate repeats when more than 3 are available', () => {
    const pool = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map(id => ({id}));
    const first = selectRandomQuickPhrases(pool, 3, new Set(), () => 0.42);
    expect(first).toHaveLength(3);

    const firstIds = new Set(first.map(item => item.id));
    expect(firstIds.size).toBe(3);

    const second = selectRandomQuickPhrases(pool, 3, firstIds, () => 0.17);
    expect(second).toHaveLength(3);
    for (const item of second) {
      expect(firstIds.has(item.id)).toBe(false);
    }

    const smallPool = ['a', 'b'].map(id => ({id}));
    expect(selectRandomQuickPhrases(smallPool, 3, new Set(['a']), () => 0.5).map(item => item.id).sort())
      .toEqual(['a', 'b']);
  });
});
