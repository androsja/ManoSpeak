import {getAuth, getIdToken} from '@react-native-firebase/auth';
import type {UsagePeriod} from './UsageMeterService';

export type AccountUsageState = {
  trialStartedAt: number;
  serverTime: number;
  nextResetAt: number;
  usageTimeZone: string;
  usage: UsagePeriod;
};
type AccountUsageSyncState = {
  serverTime: number;
  nextResetAt: number;
  usageTimeZone: string;
  usage: UsagePeriod;
};

const ENDPOINT = 'https://us-central1-vozual-lsc-prod.cloudfunctions.net/accountAccess';

export class AccountUsageError extends Error {
  constructor(public readonly code: string) { super(code); }
}

async function serverSync<T extends AccountUsageSyncState>(
  uid: string,
  period: UsagePeriod,
  action: 'status' | 'usage',
): Promise<T> {
  const accountId = uid.trim();
  const user = getAuth().currentUser;
  if (!accountId || !user || user.uid !== accountId) {
    throw new AccountUsageError('sign-in-required');
  }

  const token = await getIdToken(user);
  let timeZone = 'UTC';
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    // The server pins UTC when the platform cannot provide an IANA time zone.
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${token}`},
      body: JSON.stringify({
        action,
        periodId: period.periodId,
        consumedSeconds: period.consumedSeconds,
        timeZone,
      }),
      signal: controller.signal,
    });
    const result = await response.json();
    if (!response.ok) {
      throw new AccountUsageError(
        typeof result.error === 'string' ? result.error : 'account-state-unavailable',
      );
    }
    if (getAuth().currentUser?.uid !== accountId) {
      throw new AccountUsageError('sign-in-required');
    }
    if (!Number.isFinite(result.serverTime)
        || !Number.isFinite(result.nextResetAt)
        || typeof result.usageTimeZone !== 'string'
        || !/^\d{4}-\d{2}-\d{2}$/.test(result.usage?.periodId)
        || !Number.isSafeInteger(result.usage?.consumedSeconds)) {
      throw new AccountUsageError('account-state-unavailable');
    }
    return result as T;
  } catch (error) {
    if (error instanceof AccountUsageError) throw error;
    throw new AccountUsageError('account-state-unavailable');
  } finally {
    clearTimeout(timeout);
  }
}

/** Register or recover the immutable trial anchor when an account opens. */
export async function syncAccountAccess(
  uid: string,
  period: UsagePeriod,
): Promise<AccountUsageState> {
  const state = await serverSync<AccountUsageState>(uid, period, 'status');
  if (!Number.isFinite(state.trialStartedAt)) {
    throw new AccountUsageError('account-state-unavailable');
  }
  return state;
}

/** Persist listening usage without making an Auth profile lookup per flush. */
export function syncAccountUsage(
  uid: string,
  period: UsagePeriod,
): Promise<AccountUsageSyncState> {
  return serverSync<AccountUsageSyncState>(uid, period, 'usage');
}
