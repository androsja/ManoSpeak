import {FieldValue, Timestamp} from 'firebase-admin/firestore';

const MAX_DAILY_SECONDS = 24 * 60 * 60;

function validPeriodId(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function timestampMillis(value) {
  return value && typeof value.toMillis === 'function' ? value.toMillis() : null;
}

function requestError(code, status) {
  const error = new Error(code);
  error.code = code;
  error.status = status;
  return error;
}

/**
 * Stores the account's immutable trial anchor and a monotonic daily usage
 * total. Listening content is never sent to this endpoint.
 */
export function createAccountAccessHandler({auth, db, now = () => Date.now()}) {
  return async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (req.method !== 'POST') { res.status(405).json({error: 'method-not-allowed'}); return; }
    try {
      if (!req.is('application/json') || Buffer.byteLength(JSON.stringify(req.body ?? {})) > 2048) {
        throw requestError('invalid-request', 400);
      }
      if (!['status', 'usage'].includes(req.body?.action)
          || !validPeriodId(req.body.periodId)
          || !Number.isSafeInteger(req.body.consumedSeconds)
          || req.body.consumedSeconds < 0
          || req.body.consumedSeconds > MAX_DAILY_SECONDS) {
        throw requestError('invalid-request', 400);
      }
      const bearer = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
      if (!bearer) throw requestError('sign-in-required', 401);

      let uid;
      try { ({uid} = await auth.verifyIdToken(bearer, true)); }
      catch { throw requestError('sign-in-required', 401); }

      let accountCreatedAt = null;
      if (req.body.action === 'status') {
        try {
          const user = await auth.getUser(uid);
          accountCreatedAt = Date.parse(user.metadata.creationTime);
        } catch {
          throw requestError('sign-in-required', 401);
        }
        if (!Number.isFinite(accountCreatedAt)) throw requestError('account-state-unavailable', 503);
      }

      const trialStartRef = req.body.action === 'status' ? db.doc(`access/${uid}`) : null;
      const usageRef = db.doc(`usage/${uid}/periods/${req.body.periodId}`);
      const result = await db.runTransaction(async transaction => {
        const [accessSnapshot, usageSnapshot] = req.body.action === 'status'
          ? await Promise.all([transaction.get(trialStartRef), transaction.get(usageRef)])
          : [null, await transaction.get(usageRef)];
        const savedTrialStart = timestampMillis(accessSnapshot?.data()?.trialStartedAt);
        const trialStartedAt = req.body.action === 'status'
          ? savedTrialStart ?? accountCreatedAt
          : null;
        const usage = usageSnapshot.data();
        const savedSeconds = Number.isSafeInteger(usage?.consumedSeconds)
          ? Math.min(MAX_DAILY_SECONDS, Math.max(0, usage.consumedSeconds))
          : 0;
        const consumedSeconds = Math.max(savedSeconds, req.body.consumedSeconds);

        if (req.body.action === 'status' && savedTrialStart === null) {
          transaction.set(trialStartRef, {
            trialStartedAt: Timestamp.fromMillis(accountCreatedAt),
          }, {merge: true});
        }
        if (!usageSnapshot.exists || consumedSeconds !== savedSeconds) {
          transaction.set(usageRef, {
            periodId: req.body.periodId,
            consumedSeconds,
            updatedAt: FieldValue.serverTimestamp(),
          }, {merge: true});
        }

        return {trialStartedAt, consumedSeconds};
      });

      const serverTime = now();
      res.json({
        ...(result.trialStartedAt === null ? {} : {trialStartedAt: result.trialStartedAt}),
        serverTime,
        usage: {
          periodId: req.body.periodId,
          consumedSeconds: result.consumedSeconds,
          updatedAt: new Date(serverTime).toISOString(),
        },
      });
    } catch (error) {
      const status = Number.isInteger(error?.status) ? error.status : 503;
      res.status(status).json({error: typeof error?.code === 'string' ? error.code : 'account-state-unavailable'});
    }
  };
}
