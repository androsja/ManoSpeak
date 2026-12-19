import {FieldValue, Timestamp} from 'firebase-admin/firestore';

const MAX_DAILY_SECONDS = 24 * 60 * 60;
const HALF_DAY_MILLIS = 12 * 60 * 60 * 1000;
const MAX_RESET_SEARCH_MILLIS = 72 * 60 * 60 * 1000;
const timeZoneFormatters = new Map();

function validPeriodId(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function timeZoneFormatter(timeZone) {
  if (typeof timeZone !== 'string' || timeZone.length < 1 || timeZone.length > 100) return null;
  const cached = timeZoneFormatters.get(timeZone);
  if (cached) return cached;
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    if (timeZoneFormatters.size >= 128) {
      const firstKey = timeZoneFormatters.keys().next().value;
      if (firstKey) timeZoneFormatters.delete(firstKey);
    }
    timeZoneFormatters.set(timeZone, formatter);
    return formatter;
  } catch {
    return null;
  }
}

function validTimeZone(value) {
  return timeZoneFormatter(value) ? value : null;
}

function localPeriodId(instant, timeZone) {
  const parts = timeZoneFormatter(timeZone).formatToParts(new Date(instant));
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function nextLocalDayStart(instant, timeZone, currentPeriodId = localPeriodId(instant, timeZone)) {
  let low = instant;
  let high = instant + HALF_DAY_MILLIS;
  while (high - instant <= MAX_RESET_SEARCH_MILLIS
      && localPeriodId(high, timeZone) === currentPeriodId) {
    high += HALF_DAY_MILLIS;
  }

  // Find the first second whose local calendar date differs. Searching by
  // server time handles DST changes and unusual midnight transitions.
  while (high - low > 1000) {
    const middle = Math.floor((low + high) / 2000) * 1000;
    if (localPeriodId(middle, timeZone) === currentPeriodId) low = middle;
    else high = middle;
  }
  return high;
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
 * total. The server chooses the usage period using its clock and the account's
 * first-seen IANA time zone. Listening content is never sent to this endpoint.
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

      const accessRef = db.doc(`access/${uid}`);
      const serverTime = now();
      if (!Number.isFinite(serverTime)) throw requestError('account-state-unavailable', 503);
      const requestedTimeZone = validTimeZone(req.body.timeZone);
      const result = await db.runTransaction(async transaction => {
        const accessSnapshot = await transaction.get(accessRef);
        const accessData = accessSnapshot.data() ?? {};
        const savedTimeZone = validTimeZone(accessData.usageTimeZone);
        const usageTimeZone = savedTimeZone ?? requestedTimeZone ?? 'UTC';
        const periodId = localPeriodId(serverTime, usageTimeZone);
        const nextResetAt = nextLocalDayStart(serverTime, usageTimeZone, periodId);
        const usageRef = db.doc(`usage/${uid}/periods/${periodId}`);
        const usageSnapshot = await transaction.get(usageRef);
        const savedTrialStart = timestampMillis(accessSnapshot?.data()?.trialStartedAt);
        const trialStartedAt = req.body.action === 'status'
          ? savedTrialStart ?? accountCreatedAt
          : null;
        const usage = usageSnapshot.data();
        const savedSeconds = Number.isSafeInteger(usage?.consumedSeconds)
          ? Math.min(MAX_DAILY_SECONDS, Math.max(0, usage.consumedSeconds))
          : 0;
        // A client may report seconds only for the canonical period. Its date
        // is a claim, never the source of the server's period boundary.
        const reportedSeconds = req.body.periodId === periodId ? req.body.consumedSeconds : 0;
        const consumedSeconds = Math.max(savedSeconds, reportedSeconds);

        const accessUpdates = {};
        if (req.body.action === 'status' && savedTrialStart === null) {
          accessUpdates.trialStartedAt = Timestamp.fromMillis(accountCreatedAt);
        }
        if (savedTimeZone === null && requestedTimeZone !== null) {
          accessUpdates.usageTimeZone = usageTimeZone;
        }
        if (Object.keys(accessUpdates).length > 0) {
          transaction.set(accessRef, accessUpdates, {merge: true});
        }
        if (!usageSnapshot.exists || consumedSeconds !== savedSeconds) {
          transaction.set(usageRef, {
            periodId,
            consumedSeconds,
            updatedAt: FieldValue.serverTimestamp(),
          }, {merge: true});
        }

        return {trialStartedAt, consumedSeconds, periodId, nextResetAt, usageTimeZone};
      });

      res.json({
        ...(result.trialStartedAt === null ? {} : {trialStartedAt: result.trialStartedAt}),
        serverTime,
        nextResetAt: result.nextResetAt,
        usageTimeZone: result.usageTimeZone,
        usage: {
          periodId: result.periodId,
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
