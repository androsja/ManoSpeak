import type {InstalledPhrase, InstalledSign} from './SignLanguageService';

const NEW_SIGN_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

function isNewlyPublished(publishedAt: string | undefined, now = Date.now()): boolean {
  if (!publishedAt) return false;
  const timestamp = Date.parse(publishedAt);
  if (!Number.isFinite(timestamp)) return false;
  const ageMs = now - timestamp;
  return ageMs >= 0 && ageMs <= NEW_SIGN_WINDOW_MS;
}

export type LearningExerciseType =
  | 'discover'
  | 'recognize_meaning'
  | 'build_sequence'
  | 'match_pairs'
  | 'mirror_practice';

export type LearningExercise = {
  id: string;
  type: LearningExerciseType;
  promptSpanish: string;
  targetGloss: string;
  glossSequence: string[];
  options?: string[];
  pairs?: Array<{gloss: string; spanish: string}>;
  facialCue?: string;
};

export type LearningLesson = {
  id: string;
  unitId: string;
  titleKey: string;
  glosses: string[];
  exercises: LearningExercise[];
  isNovedades?: boolean;
};

export type LearningUnit = {
  id: string;
  titleEs: string;
  titleEn: string;
  categories: string[];
  signs: InstalledSign[];
  lessons: LearningLesson[];
};

const UNIT_DEFINITIONS: Array<{
  id: string;
  titleEs: string;
  titleEn: string;
  categories: string[];
}> = [
  {
    id: 'unit-saludos',
    titleEs: 'Primeros saludos',
    titleEn: 'First greetings',
    categories: ['saludos_cortesia'],
  },
  {
    id: 'unit-pronombres-respuestas',
    titleEs: 'Tú, yo y respuestas',
    titleEn: 'You, me & answers',
    categories: ['personas_pronombres', 'respuestas', 'preguntas', 'gramatica'],
  },
  {
    id: 'unit-numeros',
    titleEs: 'Números 0 al 10',
    titleEn: 'Numbers 0 to 10',
    categories: ['numeros_cantidades'],
  },
  {
    id: 'unit-familia',
    titleEs: 'Tu familia',
    titleEn: 'Your family',
    categories: ['personas_familia'],
  },
  {
    id: 'unit-tiempo-lugar',
    titleEs: 'Tiempo y lugar',
    titleEn: 'Time & place',
    categories: ['tiempo_lugares'],
  },
  {
    id: 'unit-necesidades',
    titleEs: 'Necesidades y conversación',
    titleEn: 'Needs & conversation',
    categories: [
      'necesidades',
      'verbos_acciones',
      'conversacion_cotidiana',
      'emociones_cualidades',
      'educacion',
      'accesibilidad_comunicacion',
    ],
  },
];

function displaySpanishForSign(sign: InstalledSign): string {
  const firstAlias = sign.speechAliases?.find(alias => alias.trim().length > 0);
  if (firstAlias) {
    return firstAlias.charAt(0).toUpperCase() + firstAlias.slice(1);
  }
  return sign.gloss.charAt(0) + sign.gloss.slice(1).toLowerCase();
}

function inferFacialCue(sign: InstalledSign, phrase?: InstalledPhrase): string | undefined {
  const gloss = sign.gloss.toUpperCase();
  if (gloss.includes('¿') || gloss.includes('CÓMO') || gloss.includes('CUÁNDO')) {
    return 'Cejas ligeramente fruncidas para marcar pregunta';
  }
  if (gloss === 'NO' || gloss === 'NO ENTIENDO') {
    return 'Expresión seria y movimiento suave de cabeza';
  }
  if (gloss === 'FELIZ' || gloss === 'GRACIAS' || gloss === 'BUENOS DÍAS' || gloss === 'HOLA') {
    return 'Expresión abierta y sonrisa suave';
  }
  if (gloss === 'PERDÓN' || gloss === 'AYÚDAME') {
    return 'Mirada directa y gesto amable de solicitud';
  }
  if (phrase?.spanish.includes('¿')) {
    return 'Acompaña el final con gesto de pregunta';
  }
  return undefined;
}

function buildDistractorOptions(
  targetSign: InstalledSign,
  allSigns: readonly InstalledSign[],
): string[] {
  const targetLabel = displaySpanishForSign(targetSign);
  const distractors: string[] = [];
  for (const candidate of allSigns) {
    if (candidate.gloss === targetSign.gloss) continue;
    const label = displaySpanishForSign(candidate);
    if (label !== targetLabel && !distractors.includes(label)) {
      distractors.push(label);
    }
    if (distractors.length >= 3) break;
  }
  const combined = [targetLabel, ...distractors];
  // Deterministic rotation based on gloss length so correct answer isn't always index 0.
  const shift = targetSign.gloss.length % combined.length;
  return [...combined.slice(shift), ...combined.slice(0, shift)];
}

export function buildLessonExercises(
  lessonSigns: readonly InstalledSign[],
  allSigns: readonly InstalledSign[],
  installedPhrases: readonly InstalledPhrase[],
  lessonIdPrefix: string,
): LearningExercise[] {
  const exercises: LearningExercise[] = [];
  const installedSet = new Set(allSigns.map(sign => sign.gloss));
  const lessonGlosses = new Set(lessonSigns.map(sign => sign.gloss));

  for (const sign of lessonSigns.slice(0, 3)) {
    const label = displaySpanishForSign(sign);
    exercises.push({
      id: `${lessonIdPrefix}-discover-${sign.gloss}`,
      type: 'discover',
      promptSpanish: label,
      targetGloss: sign.gloss,
      glossSequence: [sign.gloss],
      facialCue: inferFacialCue(sign),
    });
  }

  for (const sign of lessonSigns.slice(0, 3)) {
    exercises.push({
      id: `${lessonIdPrefix}-recognize-${sign.gloss}`,
      type: 'recognize_meaning',
      promptSpanish: displaySpanishForSign(sign),
      targetGloss: sign.gloss,
      glossSequence: [sign.gloss],
      options: buildDistractorOptions(sign, allSigns),
    });
  }

  const matchingPhrase = installedPhrases.find(
    phrase =>
      phrase.glossSequence.length >= 2 &&
      phrase.glossSequence.every(gloss => installedSet.has(gloss)) &&
      phrase.glossSequence.some(gloss => lessonGlosses.has(gloss)),
  );
  if (matchingPhrase) {
    exercises.push({
      id: `${lessonIdPrefix}-sequence-${matchingPhrase.id}`,
      type: 'build_sequence',
      promptSpanish: matchingPhrase.spanish,
      targetGloss: matchingPhrase.glossSequence[0],
      glossSequence: [...matchingPhrase.glossSequence],
      facialCue: inferFacialCue(lessonSigns[0], matchingPhrase),
    });
  }

  if (lessonSigns.length >= 2) {
    const pairSlice = lessonSigns.slice(0, 4);
    exercises.push({
      id: `${lessonIdPrefix}-pairs`,
      type: 'match_pairs',
      promptSpanish: 'Une cada seña con su significado',
      targetGloss: pairSlice[0].gloss,
      glossSequence: pairSlice.map(s => s.gloss),
      pairs: pairSlice.map(s => ({
        gloss: s.gloss,
        spanish: displaySpanishForSign(s),
      })),
    });
  }

  return exercises;
}

export function buildDynamicCurriculum(
  installedSigns: readonly InstalledSign[],
  installedPhrases: readonly InstalledPhrase[],
): LearningUnit[] {
  const assignedGlosses = new Set<string>();
  const units: LearningUnit[] = [];

  for (const def of UNIT_DEFINITIONS) {
    const unitSigns = installedSigns.filter(sign => {
      if (assignedGlosses.has(sign.gloss)) return false;
      const cats = sign.categories ?? [];
      return cats.some(cat => def.categories.includes(cat));
    });
    for (const sign of unitSigns) {
      assignedGlosses.add(sign.gloss);
    }

    const lessons: LearningLesson[] = [];
    const chunkSize = 4;
    for (let index = 0; index < unitSigns.length; index += chunkSize) {
      const slice = unitSigns.slice(index, index + chunkSize);
      const lessonNumber = Math.floor(index / chunkSize) + 1;
      const lessonId = `${def.id}-l${lessonNumber}`;
      lessons.push({
        id: lessonId,
        unitId: def.id,
        titleKey: `Lección ${lessonNumber}`,
        glosses: slice.map(s => s.gloss),
        exercises: buildLessonExercises(slice, installedSigns, installedPhrases, lessonId),
      });
    }

    if (unitSigns.length > 0) {
      units.push({
        id: def.id,
        titleEs: def.titleEs,
        titleEn: def.titleEn,
        categories: def.categories,
        signs: unitSigns,
        lessons,
      });
    }
  }

  return units;
}

export function buildNovedadesLesson(
  installedSigns: readonly (InstalledSign & {publishedAt?: string})[],
  installedPhrases: readonly InstalledPhrase[],
  now = Date.now(),
): LearningLesson | null {
  const newlyPublished = installedSigns.filter(sign => isNewlyPublished(sign.publishedAt, now));
  if (newlyPublished.length === 0) return null;

  const slice = newlyPublished.slice(0, 5);
  return {
    id: 'novedades-latest',
    unitId: 'novedades',
    titleKey: 'Señas nuevas',
    glosses: slice.map(s => s.gloss),
    exercises: buildLessonExercises(slice, installedSigns, installedPhrases, 'novedades'),
    isNovedades: true,
  };
}

export function buildDailyChallengeLesson(
  installedSigns: readonly InstalledSign[],
  installedPhrases: readonly InstalledPhrase[],
  dateKey: string,
): LearningLesson | null {
  const installedSet = new Set(installedSigns.map(sign => sign.gloss));
  const playablePhrases = installedPhrases.filter(
    phrase =>
      phrase.glossSequence.length >= 2 &&
      phrase.glossSequence.every(gloss => installedSet.has(gloss)),
  );
  if (installedSigns.length === 0) return null;

  if (playablePhrases.length > 0) {
    const hash = dateKey.split('').reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
    const chosen = playablePhrases[hash % playablePhrases.length];
    const phraseSigns = chosen.glossSequence
      .map(gloss => installedSigns.find(s => s.gloss === gloss))
      .filter((s): s is InstalledSign => Boolean(s));
    return {
      id: `daily-${dateKey}`,
      unitId: 'daily',
      titleKey: chosen.spanish,
      glosses: chosen.glossSequence,
      exercises: buildLessonExercises(phraseSigns, installedSigns, [chosen], `daily-${dateKey}`),
    };
  }

  const fallbackSigns = installedSigns.slice(0, 3);
  return {
    id: `daily-${dateKey}`,
    unitId: 'daily',
    titleKey: 'Reto del día',
    glosses: fallbackSigns.map(s => s.gloss),
    exercises: buildLessonExercises(fallbackSigns, installedSigns, installedPhrases, `daily-${dateKey}`),
  };
}

export function buildSmartReviewLesson(
  installedSigns: readonly InstalledSign[],
  installedPhrases: readonly InstalledPhrase[],
  weakGlosses: readonly string[],
): LearningLesson | null {
  if (installedSigns.length === 0) return null;
  const weakSet = new Set(weakGlosses);
  const prioritized = [
    ...installedSigns.filter(s => weakSet.has(s.gloss)),
    ...installedSigns.filter(s => !weakSet.has(s.gloss)),
  ].slice(0, 4);

  return {
    id: 'smart-review',
    unitId: 'review',
    titleKey: 'Repaso inteligente',
    glosses: prioritized.map(s => s.gloss),
    exercises: buildLessonExercises(prioritized, installedSigns, installedPhrases, 'smart-review'),
  };
}
