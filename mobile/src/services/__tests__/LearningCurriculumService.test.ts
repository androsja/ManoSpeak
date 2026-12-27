import publishedSignsJson from '../../../assets/motions/published_signs.json';
import catalogJson from '../../../assets/data/lsc_linguistic_catalog.json';
import phrasesJson from '../../../assets/data/lsc_recommended_phrases.json';
import type {InstalledPhrase, InstalledSign} from '../SignLanguageService';
import {
  buildDailyChallengeLesson,
  buildDynamicCurriculum,
  buildNovedadesLesson,
  buildSmartReviewLesson,
} from '../LearningCurriculumService';

function loadRealInstalledAssets(): {
  signs: InstalledSign[];
  phrases: InstalledPhrase[];
} {
  const published = new Set<string>(publishedSignsJson.publishedGlosses);
  const signs: InstalledSign[] = catalogJson.entries
    .filter((entry: {gloss: string}) => published.has(entry.gloss))
    .map((entry: {
      id: string;
      gloss: string;
      categories?: string[];
      lexicalClass?: string;
      spanish?: {lemmas?: string[]; synonyms?: string[]};
    }) => ({
      id: entry.id,
      gloss: entry.gloss,
      categories: entry.categories ?? [],
      lexicalClass: entry.lexicalClass ?? 'other',
      motionFormat: 'legacy-json-v2',
      speechAliases: [
        ...(entry.spanish?.lemmas ?? []),
        ...(entry.spanish?.synonyms ?? []),
      ],
    })) as InstalledSign[];

  const phrases: InstalledPhrase[] = phrasesJson.entries.map((entry: {
    id: string;
    spanish: string;
    glossSequence: string[];
  }) => ({
    id: entry.id,
    spanish: entry.spanish,
    glossSequence: entry.glossSequence,
  })) as InstalledPhrase[];

  return {signs, phrases};
}

describe('LearningCurriculumService', () => {
  it('builds 6 dynamic units from real published signs and recommended phrases with 100% asset integrity', () => {
    const {signs, phrases} = loadRealInstalledAssets();
    const publishedSet = new Set(signs.map(s => s.gloss));
    const units = buildDynamicCurriculum(signs, phrases);

    expect(units.length).toBe(6);
    for (const unit of units) {
      expect(unit.signs.length).toBeGreaterThan(0);
      expect(unit.lessons.length).toBeGreaterThan(0);
      for (const lesson of unit.lessons) {
        for (const gloss of lesson.glosses) {
          expect(publishedSet.has(gloss)).toBe(true);
        }
        for (const exercise of lesson.exercises) {
          expect(publishedSet.has(exercise.targetGloss)).toBe(true);
          for (const g of exercise.glossSequence) {
            expect(publishedSet.has(g)).toBe(true);
          }
        }
      }
    }
  });

  it('automatically creates a Novedades lesson when newly published signs exist', () => {
    const {signs, phrases} = loadRealInstalledAssets();
    const now = Date.parse('2026-12-27T12:00:00Z');
    const augmented = signs.map((sign, index) => (
      index === 0 ? {...sign, publishedAt: '2026-12-26T12:00:00Z'} : sign
    ));

    const novedades = buildNovedadesLesson(augmented, phrases, now);
    expect(novedades).not.toBeNull();
    expect(novedades!.isNovedades).toBe(true);
    expect(novedades!.glosses).toContain(augmented[0].gloss);
  });

  it('builds daily challenge and smart review lessons from installed assets', () => {
    const {signs, phrases} = loadRealInstalledAssets();
    const daily = buildDailyChallengeLesson(signs, phrases, '2026-12-27');
    const review = buildSmartReviewLesson(signs, phrases, ['HOLA', 'GRACIAS']);

    expect(daily).not.toBeNull();
    expect(daily!.exercises.length).toBeGreaterThan(0);
    expect(review).not.toBeNull();
    expect(review!.glosses).toContain('HOLA');
  });
});
