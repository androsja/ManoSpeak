import RNFS from 'react-native-fs';

const USAGE_PATH = `${RNFS.DocumentDirectoryPath}/vozual-usage.json`;
const ANONYMOUS_ACCOUNT_ID = 'anonymous';

export type UsagePeriod = {
  periodId: string;
  consumedSeconds: number;
  updatedAt: string;
};

type UsageLedger = Record<string, UsagePeriod>;

let updateQueue = Promise.resolve<unknown>(undefined);

function isDailyPeriodId(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function usagePeriodId(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function millisecondsUntilNextUsageDay(date = new Date()): number {
  const midnight = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
  return midnight.getTime() - date.getTime();
}

export function usageAccountId(uid?: string | null): string {
  return uid?.trim() || ANONYMOUS_ACCOUNT_ID;
}

export function emptyUsagePeriod(date = new Date()): UsagePeriod {
  return {
    periodId: usagePeriodId(date),
    consumedSeconds: 0,
    updatedAt: date.toISOString(),
  };
}

export function applyUsageDelta(
  current: UsagePeriod,
  seconds: number,
  date = new Date(),
  periodId = usagePeriodId(date),
): UsagePeriod {
  const baseSeconds = current.periodId === periodId ? current.consumedSeconds : 0;
  const safeDelta = Number.isFinite(seconds) ? Math.max(0, Math.round(seconds)) : 0;
  return {
    periodId,
    consumedSeconds: Math.max(0, Math.round(baseSeconds)) + safeDelta,
    updatedAt: date.toISOString(),
  };
}

async function readLedger(): Promise<UsageLedger> {
  try {
    const raw = await RNFS.readFile(USAGE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? parsed as UsageLedger : {};
  } catch {
    return {};
  }
}

export async function loadLocalUsage(
  uid?: string | null,
  date = new Date(),
): Promise<UsagePeriod> {
  const ledger = await readLedger();
  const current = ledger[usageAccountId(uid)];
  // Production accounts keep the last server-confirmed period while offline.
  // The access-policy sandbox deliberately runs without that server sync, so
  // its isolated local ledger must still roll over at the next usage day.
  const isAccessPolicyTestAccount = uid?.startsWith('access-policy-test:') === true;
  if (uid?.trim() && !isAccessPolicyTestAccount && current && isDailyPeriodId(current.periodId)) {
    return applyUsageDelta(current, 0, date, current.periodId);
  }
  if (!current || current.periodId !== usagePeriodId(date)) return emptyUsagePeriod(date);
  return applyUsageDelta(current, 0, date);
}

/** Merge a server-saved total into the local account ledger without reducing it. */
export function mergeRemoteUsage(
  uid: string,
  remote: UsagePeriod,
  date = new Date(),
): Promise<UsagePeriod> {
  const accountId = uid.trim();
  if (!accountId) return Promise.reject(new Error('An account identifier is required.'));
  if (!isDailyPeriodId(remote.periodId)) {
    return Promise.reject(new Error('A server-confirmed usage period is required.'));
  }

  const operation = updateQueue.then(async () => {
    const ledger = await readLedger();
    const current = ledger[accountId];
    const samePeriod = current?.periodId === remote.periodId;
    const consumedSeconds = Math.max(
      samePeriod ? Math.max(0, Math.round(current.consumedSeconds)) : 0,
      Math.max(0, Math.round(remote.consumedSeconds)),
    );
    const next = {
      periodId: remote.periodId,
      consumedSeconds,
      updatedAt: remote.updatedAt || date.toISOString(),
    };
    ledger[accountId] = next;
    await RNFS.writeFile(USAGE_PATH, JSON.stringify(ledger), 'utf8');
    return next;
  });
  updateQueue = operation.catch(() => undefined);
  return operation;
}

export function recordActiveListeningSeconds(
  uid: string | null | undefined,
  seconds: number,
  date = new Date(),
  serverConfirmedPeriodId?: string,
): Promise<UsagePeriod> {
  const operation = updateQueue.then(async () => {
    const ledger = await readLedger();
    const accountId = usageAccountId(uid);
    const current = ledger[accountId] ?? emptyUsagePeriod(date);
    const next = applyUsageDelta(current, seconds, date, serverConfirmedPeriodId);
    ledger[accountId] = next;
    await RNFS.writeFile(USAGE_PATH, JSON.stringify(ledger), 'utf8');
    return next;
  });
  updateQueue = operation.catch(() => undefined);
  return operation;
}

export function clearLocalUsage(uid: string): Promise<void> {
  const accountId = uid.trim();
  if (!accountId) return Promise.reject(new Error('An account identifier is required.'));

  const operation = updateQueue.then(async () => {
    const ledger = await readLedger();
    delete ledger[accountId];
    if (Object.keys(ledger).length > 0) {
      await RNFS.writeFile(USAGE_PATH, JSON.stringify(ledger), 'utf8');
      return;
    }
    if (await RNFS.exists(USAGE_PATH)) await RNFS.unlink(USAGE_PATH);
  });
  updateQueue = operation.catch(() => undefined);
  return operation;
}
