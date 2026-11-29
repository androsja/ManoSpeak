const mockReadFile = jest.fn();
const mockWriteFile = jest.fn();

jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/tmp',
  readFile: (...args: unknown[]) => mockReadFile(...args),
  writeFile: (...args: unknown[]) => mockWriteFile(...args),
}));

import {
  getOrCreateAccessPolicyTestTrialStart,
  resetAccessPolicyTestTrialStart,
} from '../AccessPolicyTestService';

describe('AccessPolicyTestService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockWriteFile.mockResolvedValue(undefined);
  });

  it('starts a trial once per test account and keeps its original start time', async () => {
    mockReadFile
      .mockRejectedValueOnce(new Error('no test clock yet'))
      .mockResolvedValueOnce(JSON.stringify({'account-1': 10_000}));

    await expect(getOrCreateAccessPolicyTestTrialStart(' account-1 ', 10_000)).resolves.toBe(10_000);
    await expect(getOrCreateAccessPolicyTestTrialStart('account-1', 99_000)).resolves.toBe(10_000);
    expect(mockWriteFile).toHaveBeenCalledTimes(1);
  });

  it('keeps the test trial clock independent for each account', async () => {
    let persisted = '{}';
    mockReadFile.mockImplementation(() => Promise.resolve(persisted));
    mockWriteFile.mockImplementation((_path: string, contents: string) => {
      persisted = contents;
      return Promise.resolve(undefined);
    });

    await expect(getOrCreateAccessPolicyTestTrialStart('account-1', 10_000)).resolves.toBe(10_000);
    await expect(getOrCreateAccessPolicyTestTrialStart('account-2', 20_000)).resolves.toBe(20_000);
    await expect(getOrCreateAccessPolicyTestTrialStart('account-1', 99_000)).resolves.toBe(10_000);
    expect(JSON.parse(persisted)).toEqual({'account-1': 10_000, 'account-2': 20_000});
  });

  it('resets a test account clock to the supplied time', async () => {
    mockReadFile.mockResolvedValue(JSON.stringify({'account-1': 10_000}));

    await expect(resetAccessPolicyTestTrialStart('account-1', 120_000)).resolves.toBe(120_000);
    expect(JSON.parse(mockWriteFile.mock.calls[0][1])).toEqual({'account-1': 120_000});
  });

  it('requires an account identifier', async () => {
    await expect(getOrCreateAccessPolicyTestTrialStart(' ')).rejects.toThrow('account identifier');
  });
});
