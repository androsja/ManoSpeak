import {
  createEmptyLearningProgress,
  loadLocalLearningProgress,
  mergeLearningProgress,
  recordLessonOutcome,
  saveLocalLearningProgress,
  syncLearningProgressWithCloud,
} from '../LearningProgressService';

const mockFiles = new Map<string, string>();
jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/tmp',
  readFile: jest.fn(async (path: string) => {
    const val = mockFiles.get(path);
    if (!val) throw new Error('ENOENT');
    return val;
  }),
  writeFile: jest.fn(async (path: string, content: string) => {
    mockFiles.set(path, content);
  }),
}));

const mockDoc = jest.fn((..._args: unknown[]) => ({id: 'v1'}));
const mockGetDoc = jest.fn((..._args: unknown[]) => Promise.resolve(undefined as unknown));
const mockSetDoc = jest.fn((..._args: unknown[]) => Promise.resolve(undefined));
jest.mock('@react-native-firebase/firestore', () => ({
  getFirestore: jest.fn(() => ({})),
  doc: (...args: unknown[]) => mockDoc(...args),
  getDoc: (...args: unknown[]) => mockGetDoc(...args),
  setDoc: (...args: unknown[]) => mockSetDoc(...args),
}));

describe('LearningProgressService', () => {
  beforeEach(() => {
    mockFiles.clear();
    jest.clearAllMocks();
  });

  it('tracks mastery transitions, gentle streak with grace day, and milestones locally', async () => {
    let state = createEmptyLearningProgress('2026-12-25T10:00:00Z');
    state = recordLessonOutcome(state, {
      lessonId: 'unit-saludos-l1',
      practicedGlosses: ['HOLA', 'GRACIAS'],
      builtPhrase: true,
      todayKey: '2026-12-25',
      nowIso: '2026-12-25T10:00:00Z',
    });

    expect(state.streakDays).toBe(1);
    expect(state.signMastery.HOLA.status).toBe('recognized');
    expect(state.unlockedMilestones).toContain('first_greeting');
    expect(state.unlockedMilestones).toContain('first_phrase_built');

    // Skip 1 day (gap = 2): covered by weekly grace day without resetting streak.
    state = recordLessonOutcome(state, {
      lessonId: 'unit-saludos-l1',
      practicedGlosses: ['HOLA'],
      realSpeed: true,
      todayKey: '2026-12-27',
      nowIso: '2026-12-27T10:00:00Z',
    });
    expect(state.streakDays).toBe(2);
    expect(state.graceDayUsedThisWeek).toBe(true);
    expect(state.signMastery.HOLA.realSpeedMastered).toBe(true);

    state = recordLessonOutcome(state, {
      lessonId: 'novedades-latest',
      practicedGlosses: ['HOLA'],
      todayKey: '2026-12-28',
      nowIso: '2026-12-28T10:00:00Z',
    });
    expect(state.signMastery.HOLA.status).toBe('mastered');
    expect(state.unlockedMilestones).toContain('novedades_explorer');

    await saveLocalLearningProgress(state);
    const reloaded = await loadLocalLearningProgress();
    expect(reloaded.streakDays).toBe(3);
    expect(reloaded.signMastery.HOLA.status).toBe('mastered');
  });

  it('merges local and Firestore progress without losing mastery or completed lessons', async () => {
    const local = recordLessonOutcome(createEmptyLearningProgress('2026-12-25T10:00:00Z'), {
      lessonId: 'unit-saludos-l1',
      practicedGlosses: ['HOLA'],
      todayKey: '2026-12-26',
      nowIso: '2026-12-26T10:00:00Z',
    });
    const remote = recordLessonOutcome(createEmptyLearningProgress('2026-12-27T10:00:00Z'), {
      lessonId: 'unit-numeros-l1',
      practicedGlosses: ['UNO', 'DOS'],
      todayKey: '2026-12-27',
      nowIso: '2026-12-27T10:00:00Z',
    });

    const mergedDirect = mergeLearningProgress(local, remote);
    expect(mergedDirect.completedLessonIds).toEqual(
      expect.arrayContaining(['unit-saludos-l1', 'unit-numeros-l1']),
    );
    expect(mergedDirect.signMastery.HOLA).toBeDefined();
    expect(mergedDirect.signMastery.UNO).toBeDefined();

    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => remote,
    });
    const synced = await syncLearningProgressWithCloud('uid-123', local);
    expect(mockSetDoc).toHaveBeenCalledTimes(1);
    expect(synced.completedLessonIds).toContain('unit-numeros-l1');
  });
});
