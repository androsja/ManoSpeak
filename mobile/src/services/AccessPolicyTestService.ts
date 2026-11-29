import RNFS from 'react-native-fs';

const TEST_TRIAL_PATH = `${RNFS.DocumentDirectoryPath}/vozual-access-policy-test.json`;

type TrialStarts = Record<string, number>;

let updateQueue = Promise.resolve<unknown>(undefined);

async function readTrialStarts(): Promise<TrialStarts> {
  try {
    const raw = await RNFS.readFile(TEST_TRIAL_PATH, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? parsed as TrialStarts : {};
  } catch {
    return {};
  }
}

function accountKey(uid: string): string {
  const accountId = uid.trim();
  if (!accountId) throw new Error('An account identifier is required for the access policy test.');
  return accountId;
}

export function getOrCreateAccessPolicyTestTrialStart(
  uid: string,
  now = Date.now(),
): Promise<number> {
  let key: string;
  try {
    key = accountKey(uid);
  } catch (error) {
    return Promise.reject(error);
  }
  const operation = updateQueue.then(async () => {
    const starts = await readTrialStarts();
    const existing = starts[key];
    if (Number.isFinite(existing) && existing > 0) return existing;
    starts[key] = now;
    await RNFS.writeFile(TEST_TRIAL_PATH, JSON.stringify(starts), 'utf8');
    return now;
  });
  updateQueue = operation.catch(() => undefined);
  return operation;
}

export function resetAccessPolicyTestTrialStart(
  uid: string,
  now = Date.now(),
): Promise<number> {
  let key: string;
  try {
    key = accountKey(uid);
  } catch (error) {
    return Promise.reject(error);
  }
  const operation = updateQueue.then(async () => {
    const starts = await readTrialStarts();
    starts[key] = now;
    await RNFS.writeFile(TEST_TRIAL_PATH, JSON.stringify(starts), 'utf8');
    return now;
  });
  updateQueue = operation.catch(() => undefined);
  return operation;
}
