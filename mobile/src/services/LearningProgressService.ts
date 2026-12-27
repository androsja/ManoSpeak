import {recordNonFatalError} from './CrashlyticsService';

export type SignMasteryStatus = 'unseen' | 'seen' | 'recognized' | 'mastered';

export type SignMasteryRecord = {
  status: SignMasteryStatus;
  correctCount: number;
  realSpeedMastered?: boolean;
  lastPracticedAt: string;
};

export type LearningMilestoneId =
  | 'first_greeting'
  | 'ten_signs_mastered'
  | 'first_phrase_built'
  | 'seven_day_streak'
  | 'novedades_explorer';

export type LearningProgressState = {
  streakDays: number;
  lastActiveDate: string | null;
  graceDayUsedThisWeek: boolean;
  signMastery: Record<string, SignMasteryRecord>;
  completedLessonIds: string[];
  unlockedMilestones: LearningMilestoneId[];
  dailyChallengeCompletedDate: string | null;
  updatedAt: string;
};

const PROGRESS_FILE = 'vozual-learning-progress-v1.json';

type LocalFileSystem = {
  DocumentDirectoryPath: string;
  readFile: (path: string, encoding: string) => Promise<string>;
  writeFile: (path: string, contents: string, encoding: string) => Promise<void>;
};

function localFileSystem(): LocalFileSystem {
  return require('react-native-fs') as LocalFileSystem;
}

function progressFilePath(): string {
  return `${localFileSystem().DocumentDirectoryPath}/${PROGRESS_FILE}`;
}

export function createEmptyLearningProgress(now = new Date().toISOString()): LearningProgressState {
  return {
    streakDays: 0,
    lastActiveDate: null,
    graceDayUsedThisWeek: false,
    signMastery: {},
    completedLessonIds: [],
    unlockedMilestones: [],
    dailyChallengeCompletedDate: null,
    updatedAt: now,
  };
}

export function toUtcDateKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

function daysBetween(olderDateKey: string, newerDateKey: string): number {
  const older = Date.parse(`${olderDateKey}T00:00:00Z`);
  const newer = Date.parse(`${newerDateKey}T00:00:00Z`);
  if (!Number.isFinite(older) || !Number.isFinite(newer)) return 999;
  return Math.round((newer - older) / 86_400_000);
}

function masteryRank(status: SignMasteryStatus): number {
  switch (status) {
    case 'unseen': return 0;
    case 'seen': return 1;
    case 'recognized': return 2;
    case 'mastered': return 3;
  }
}

function computeStatusForCount(correctCount: number): SignMasteryStatus {
  if (correctCount >= 3) return 'mastered';
  if (correctCount >= 1) return 'recognized';
  return 'seen';
}

export function evaluateMilestones(state: LearningProgressState): LearningMilestoneId[] {
  const unlocked = new Set<LearningMilestoneId>(state.unlockedMilestones);
  const masteredCount = Object.values(state.signMastery).filter(
    item => item.status === 'mastered',
  ).length;
  if (state.completedLessonIds.length >= 1) unlocked.add('first_greeting');
  if (masteredCount >= 10) unlocked.add('ten_signs_mastered');
  if (state.streakDays >= 7) unlocked.add('seven_day_streak');
  if (state.completedLessonIds.includes('novedades-latest')) unlocked.add('novedades_explorer');
  return Array.from(unlocked);
}

export function recordLessonOutcome(
  current: LearningProgressState,
  params: {
    lessonId: string;
    practicedGlosses: readonly string[];
    builtPhrase?: boolean;
    realSpeed?: boolean;
    isDailyChallenge?: boolean;
    todayKey?: string;
    nowIso?: string;
  },
): LearningProgressState {
  const todayKey = params.todayKey ?? toUtcDateKey();
  const nowIso = params.nowIso ?? new Date().toISOString();

  let streakDays = current.streakDays;
  let graceDayUsedThisWeek = current.graceDayUsedThisWeek;

  if (!current.lastActiveDate) {
    streakDays = 1;
  } else {
    const gap = daysBetween(current.lastActiveDate, todayKey);
    if (gap === 1) {
      streakDays += 1;
    } else if (gap === 2 && !graceDayUsedThisWeek) {
      streakDays += 1;
      graceDayUsedThisWeek = true;
    } else if (gap > 1) {
      streakDays = 1;
      graceDayUsedThisWeek = false;
    }
  }

  const nextMastery: Record<string, SignMasteryRecord> = {...current.signMastery};
  for (const gloss of params.practicedGlosses) {
    const prev = nextMastery[gloss];
    const nextCorrect = (prev?.correctCount ?? 0) + 1;
    nextMastery[gloss] = {
      status: computeStatusForCount(nextCorrect),
      correctCount: nextCorrect,
      realSpeedMastered: Boolean(prev?.realSpeedMastered || params.realSpeed),
      lastPracticedAt: nowIso,
    };
  }

  const completedLessonIds = current.completedLessonIds.includes(params.lessonId)
    ? current.completedLessonIds
    : [...current.completedLessonIds, params.lessonId];

  const nextMilestones = new Set<LearningMilestoneId>(current.unlockedMilestones);
  if (params.builtPhrase) nextMilestones.add('first_phrase_built');

  const nextState: LearningProgressState = {
    streakDays,
    lastActiveDate: todayKey,
    graceDayUsedThisWeek,
    signMastery: nextMastery,
    completedLessonIds,
    unlockedMilestones: Array.from(nextMilestones),
    dailyChallengeCompletedDate: params.isDailyChallenge
      ? todayKey
      : current.dailyChallengeCompletedDate,
    updatedAt: nowIso,
  };

  return {
    ...nextState,
    unlockedMilestones: evaluateMilestones(nextState),
  };
}

export function mergeLearningProgress(
  local: LearningProgressState,
  remote: LearningProgressState,
): LearningProgressState {
  const mergedMastery: Record<string, SignMasteryRecord> = {...local.signMastery};
  for (const [gloss, remoteRec] of Object.entries(remote.signMastery)) {
    const localRec = mergedMastery[gloss];
    if (!localRec) {
      mergedMastery[gloss] = remoteRec;
      continue;
    }
    const maxCount = Math.max(localRec.correctCount, remoteRec.correctCount);
    const bestStatus = masteryRank(localRec.status) >= masteryRank(remoteRec.status)
      ? localRec.status
      : remoteRec.status;
    mergedMastery[gloss] = {
      status: bestStatus,
      correctCount: maxCount,
      realSpeedMastered: Boolean(localRec.realSpeedMastered || remoteRec.realSpeedMastered),
      lastPracticedAt: localRec.lastPracticedAt >= remoteRec.lastPracticedAt
        ? localRec.lastPracticedAt
        : remoteRec.lastPracticedAt,
    };
  }

  const useRemoteStreak = (remote.lastActiveDate ?? '') > (local.lastActiveDate ?? '');
  const merged: LearningProgressState = {
    streakDays: useRemoteStreak
      ? remote.streakDays
      : Math.max(local.streakDays, remote.streakDays),
    lastActiveDate: useRemoteStreak ? remote.lastActiveDate : local.lastActiveDate,
    graceDayUsedThisWeek: useRemoteStreak
      ? remote.graceDayUsedThisWeek
      : local.graceDayUsedThisWeek,
    signMastery: mergedMastery,
    completedLessonIds: Array.from(
      new Set([...local.completedLessonIds, ...remote.completedLessonIds]),
    ),
    unlockedMilestones: Array.from(
      new Set([...local.unlockedMilestones, ...remote.unlockedMilestones]),
    ),
    dailyChallengeCompletedDate:
      (remote.dailyChallengeCompletedDate ?? '') > (local.dailyChallengeCompletedDate ?? '')
        ? remote.dailyChallengeCompletedDate
        : local.dailyChallengeCompletedDate,
    updatedAt: local.updatedAt >= remote.updatedAt ? local.updatedAt : remote.updatedAt,
  };

  return {
    ...merged,
    unlockedMilestones: evaluateMilestones(merged),
  };
}

export async function loadLocalLearningProgress(): Promise<LearningProgressState> {
  try {
    const raw = await localFileSystem().readFile(progressFilePath(), 'utf8');
    const parsed = JSON.parse(raw) as Partial<LearningProgressState>;
    return {
      ...createEmptyLearningProgress(),
      ...parsed,
      signMastery: parsed.signMastery ?? {},
      completedLessonIds: Array.isArray(parsed.completedLessonIds)
        ? parsed.completedLessonIds
        : [],
      unlockedMilestones: Array.isArray(parsed.unlockedMilestones)
        ? parsed.unlockedMilestones
        : [],
    };
  } catch {
    return createEmptyLearningProgress();
  }
}

export async function saveLocalLearningProgress(state: LearningProgressState): Promise<void> {
  try {
    await localFileSystem().writeFile(progressFilePath(), JSON.stringify(state), 'utf8');
  } catch (error) {
    recordNonFatalError('learning', error, {stage: 'save_local_progress'});
  }
}

export async function syncLearningProgressWithCloud(
  uid: string,
  localState: LearningProgressState,
): Promise<LearningProgressState> {
  const accountId = uid.trim();
  if (!accountId) return localState;
  try {
    const firestoreMod = require('@react-native-firebase/firestore') as {
      getFirestore: () => unknown;
      doc: (db: unknown, ...segments: string[]) => unknown;
      getDoc: (ref: unknown) => Promise<{exists: () => boolean; data: () => unknown}>;
      setDoc: (ref: unknown, data: unknown, options?: {merge?: boolean}) => Promise<void>;
    };
    const ref = firestoreMod.doc(
      firestoreMod.getFirestore(),
      'users',
      accountId,
      'learningProgress',
      'v1',
    );
    const snapshot = await firestoreMod.getDoc(ref);
    const merged = snapshot.exists()
      ? mergeLearningProgress(localState, snapshot.data() as LearningProgressState)
      : localState;
    await firestoreMod.setDoc(ref, merged, {merge: true});
    await saveLocalLearningProgress(merged);
    return merged;
  } catch (error) {
    recordNonFatalError('learning', error, {stage: 'cloud_sync'});
    return localState;
  }
}
