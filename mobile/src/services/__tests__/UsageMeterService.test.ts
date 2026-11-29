const mockExists = jest.fn();
const mockReadFile = jest.fn();
const mockUnlink = jest.fn();
const mockWriteFile = jest.fn();

jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/tmp',
  exists: (...args: unknown[]) => mockExists(...args),
  readFile: (...args: unknown[]) => mockReadFile(...args),
  unlink: (...args: unknown[]) => mockUnlink(...args),
  writeFile: (...args: unknown[]) => mockWriteFile(...args),
}));

import {
  applyUsageDelta,
  clearLocalUsage,
  emptyUsagePeriod,
  loadLocalUsage,
  millisecondsUntilNextUsageDay,
  recordActiveListeningSeconds,
  usageAccountId,
  usagePeriodId,
} from '../UsageMeterService';

describe('UsageMeterService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockWriteFile.mockResolvedValue(undefined);
  });

  it('uses the local calendar day rather than a UTC month', () => {
    expect(usagePeriodId(new Date(2026, 7, 31, 23, 59, 59))).toBe('2026-08-31');
    expect(usagePeriodId(new Date(2026, 8, 1, 0, 0, 0))).toBe('2026-09-01');
  });

  it('resets consumed seconds at the next local midnight within the same month', () => {
    const today = applyUsageDelta(
      emptyUsagePeriod(new Date(2026, 7, 25)),
      125,
      new Date(2026, 7, 25, 23, 59, 59),
    );
    const tomorrow = applyUsageDelta(today, 5, new Date(2026, 7, 26));
    expect(tomorrow.periodId).toBe('2026-08-26');
    expect(tomorrow.consumedSeconds).toBe(5);
    expect(applyUsageDelta(today, 5, new Date(2026, 7, 25, 23, 59, 59)).consumedSeconds).toBe(130);
  });

  it('refreshes at local midnight across calendar boundaries', () => {
    expect(millisecondsUntilNextUsageDay(new Date(2026, 11, 31, 23, 59, 59))).toBe(1000);
    expect(usagePeriodId(new Date(2027, 0, 1))).toBe('2027-01-01');
    expect(millisecondsUntilNextUsageDay(new Date(2028, 1, 28, 23, 59, 59))).toBe(1000);
    expect(usagePeriodId(new Date(2028, 1, 29))).toBe('2028-02-29');
  });

  it('restores same-day usage but starts fresh for a new day or a legacy monthly ledger', async () => {
    mockReadFile.mockResolvedValue(JSON.stringify({
      current: {periodId: '2026-08-26', consumedSeconds: 120, updatedAt: 'now'},
      yesterday: {periodId: '2026-08-25', consumedSeconds: 3600, updatedAt: 'now'},
      legacy: {periodId: '2026-08', consumedSeconds: 3600, updatedAt: 'now'},
    }));
    const date = new Date(2026, 7, 26, 12);
    expect((await loadLocalUsage('current', date)).consumedSeconds).toBe(120);
    expect((await loadLocalUsage('yesterday', date)).consumedSeconds).toBe(0);
    expect((await loadLocalUsage('legacy', date)).consumedSeconds).toBe(0);
  });

  it('persists only the current day when recording usage and preserves other accounts', async () => {
    const otherAccount = {periodId: '2026-08-26', consumedSeconds: 90, updatedAt: 'now'};
    mockReadFile.mockResolvedValue(JSON.stringify({
      current: {periodId: '2026-08-25', consumedSeconds: 3600, updatedAt: 'now'},
      other: otherAccount,
    }));
    await recordActiveListeningSeconds('current', 10, new Date(2026, 7, 26, 12));
    const saved = JSON.parse(mockWriteFile.mock.calls[0][1]);
    expect(saved.current.periodId).toBe('2026-08-26');
    expect(saved.current.consumedSeconds).toBe(10);
    expect(saved.other).toEqual(otherAccount);
  });

  it('never subtracts usage and separates anonymous use', () => {
    const period = applyUsageDelta(emptyUsagePeriod(), -20);
    expect(period.consumedSeconds).toBe(0);
    expect(usageAccountId()).toBe('anonymous');
    expect(usageAccountId(' user-1 ')).toBe('user-1');
  });

  it('removes only the deleted account from the private usage ledger', async () => {
    mockReadFile.mockResolvedValue(JSON.stringify({
      anonymous: {periodId: '2026-09-01', consumedSeconds: 3, updatedAt: 'now'},
      'user-1': {periodId: '2026-09-01', consumedSeconds: 9, updatedAt: 'now'},
    }));
    mockWriteFile.mockResolvedValue(undefined);

    await clearLocalUsage('user-1');

    expect(mockWriteFile).toHaveBeenCalledTimes(1);
    expect(JSON.parse(mockWriteFile.mock.calls[0][1])).toEqual({
      anonymous: {periodId: '2026-09-01', consumedSeconds: 3, updatedAt: 'now'},
    });
    expect(mockUnlink).not.toHaveBeenCalled();
  });
});
