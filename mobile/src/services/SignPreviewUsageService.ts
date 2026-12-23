import RNFS from 'react-native-fs';
import {recordNonFatalError} from './CrashlyticsService';
import {usageAccountId, usagePeriodId} from './UsageMeterService';

const USAGE_PATH = `${RNFS.DocumentDirectoryPath}/vozual-sign-preview-usage.json`;

type SignPreviewPeriod = {
  periodId: string;
  consumedCount: number;
  updatedAt: string;
};

type SignPreviewLedger = Record<string, SignPreviewPeriod>;

export type SignPreviewConsumption = {
  allowed: boolean;
  consumedCount: number;
  remainingCount: number;
};

let updateQueue = Promise.resolve<unknown>(undefined);

function isValidPeriod(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function safeCount(value: unknown): number {
  return Number.isSafeInteger(value) && (value as number) >= 0 ? value as number : 0;
}

function reportStorageError(stage: 'read' | 'write' | 'parse'): void {
  recordNonFatalError(
    'sign_library',
    new Error('Sign preview usage storage is unavailable'),
    {stage: `preview_usage_${stage}`},
  );
}

async function readLedger(): Promise<SignPreviewLedger> {
  try {
    if (!await RNFS.exists(USAGE_PATH)) return {};
    const raw = await RNFS.readFile(USAGE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      reportStorageError('parse');
      throw new Error('Invalid sign preview usage ledger');
    }
    return parsed as SignPreviewLedger;
  } catch (error) {
    if (error instanceof SyntaxError) reportStorageError('parse');
    else if (!(error instanceof Error && error.message === 'Invalid sign preview usage ledger')) {
      reportStorageError('read');
    }
    throw new Error('Sign preview usage could not be read');
  }
}

function consumedToday(ledger: SignPreviewLedger, uid?: string | null, date = new Date()): number {
  const current = ledger[usageAccountId(uid)];
  return current && isValidPeriod(current.periodId) && current.periodId === usagePeriodId(date)
    ? safeCount(current.consumedCount)
    : 0;
}

/** Reads the number of preview plays used by this account or anonymous device today. */
export async function loadSignPreviewUsage(
  uid?: string | null,
  date = new Date(),
): Promise<number> {
  const ledger = await readLedger();
  return consumedToday(ledger, uid, date);
}

/** Atomically consumes one daily preview play and persists it on the device. */
export function recordSignPreviewPlayback(
  uid: string | null | undefined,
  dailyLimit: number,
  date = new Date(),
): Promise<SignPreviewConsumption> {
  const operation = updateQueue.then(async () => {
    const ledger = await readLedger();
    const accountId = usageAccountId(uid);
    const consumedCount = consumedToday(ledger, uid, date);
    const limit = Number.isFinite(dailyLimit) ? Math.max(0, Math.round(dailyLimit)) : 0;
    if (consumedCount >= limit) {
      return {allowed: false, consumedCount, remainingCount: 0};
    }

    const nextCount = consumedCount + 1;
    ledger[accountId] = {
      periodId: usagePeriodId(date),
      consumedCount: nextCount,
      updatedAt: date.toISOString(),
    };
    try {
      await RNFS.writeFile(USAGE_PATH, JSON.stringify(ledger), 'utf8');
    } catch {
      reportStorageError('write');
      throw new Error('Sign preview usage could not be saved');
    }
    return {
      allowed: true,
      consumedCount: nextCount,
      remainingCount: Math.max(0, limit - nextCount),
    };
  });
  updateQueue = operation.then(() => undefined, () => undefined);
  return operation;
}

/** Removes the local preview count associated with an account being deleted. */
export function clearLocalSignPreviewUsage(uid: string): Promise<void> {
  const accountId = uid.trim();
  if (!accountId) return Promise.reject(new Error('An account identifier is required.'));

  const operation = updateQueue.then(async () => {
    const ledger = await readLedger();
    delete ledger[accountId];
    try {
      if (Object.keys(ledger).length > 0) {
        await RNFS.writeFile(USAGE_PATH, JSON.stringify(ledger), 'utf8');
      } else if (await RNFS.exists(USAGE_PATH)) {
        await RNFS.unlink(USAGE_PATH);
      }
    } catch {
      reportStorageError('write');
      throw new Error('Sign preview usage could not be cleared');
    }
  });
  updateQueue = operation.then(() => undefined, () => undefined);
  return operation;
}
