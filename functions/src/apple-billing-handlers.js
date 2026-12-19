import {PurchaseError} from './play-policy.js';
import {
  appleAccountToken, decodeUntrustedEnvironment, verifiedAppleTransaction,
} from './apple-policy.js';

export function createAppleBillingHandler({auth, db, appleStore, decodeAppleTransaction, appleRollout}) {
  return async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (req.method !== 'POST') { res.status(405).json({error: 'method-not-allowed'}); return; }
    try {
      if (!req.is('application/json') || Buffer.byteLength(JSON.stringify(req.body ?? {})) > 24000) {
        throw new PurchaseError('invalid-request');
      }
      const bearer = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
      if (!bearer) throw new PurchaseError('sign-in-required', 401);
      let uid;
      try { ({uid} = await auth.verifyIdToken(bearer, true)); }
      catch { throw new PurchaseError('sign-in-required', 401); }
      if (!(await db.doc(`users/${uid}`).get()).exists) throw new PurchaseError('sign-in-required', 401);

      if (req.body.action === 'status') {
        const access = (await db.doc(`access/${uid}`).get()).data();
        const active = access?.plan === 'plus' && access.entitlementExpiresAt?.toMillis() > Date.now();
        const checkoutEnabled = await appleRollout() && !(active && access.provider === 'google-play');
        res.json({
          checkoutEnabled,
          currentPlan: active && access.provider === 'apple-app-store'
            && ['monthly', 'annual'].includes(access.basePlanId) ? access.basePlanId : null,
          paymentActionRequired: active
            && access?.provider === 'apple-app-store'
            && access.subscriptionState === 'GRACE_PERIOD',
          appAccountToken: appleAccountToken(uid),
        });
        return;
      }

      if (req.body.action !== 'verify') throw new PurchaseError('invalid-request');
      if (typeof req.body.signedTransaction !== 'string' || req.body.signedTransaction.length > 20000) {
        throw new PurchaseError('invalid-purchase');
      }
      const {environment, transaction} = await decodeAppleTransaction(req.body.signedTransaction);
      if (transaction.environment !== environment) throw new PurchaseError('invalid-purchase');
      const verified = verifiedAppleTransaction(transaction, uid);
      const result = await appleStore.sync(uid, verified);
      res.json(result);
    } catch (error) {
      const known = error instanceof PurchaseError;
      res.status(known ? error.status : 503).json({error: known ? error.code : 'verification-unavailable'});
    }
  };
}

export function createAppleNotificationsHandler({appleStore, appleVerifier, now = () => Date.now()}) {
  return async (req, res) => {
    if (req.method !== 'POST' || !req.is('application/json')) { res.status(400).send('invalid request'); return; }
    const signedPayload = req.body?.signedPayload;
    if (typeof signedPayload !== 'string' || signedPayload.length > 24000) { res.status(400).send('invalid payload'); return; }
    try {
      const environment = decodeUntrustedEnvironment(signedPayload);
      const verifier = appleVerifier(environment);
      const notification = await verifier.verifyAndDecodeNotification(signedPayload);
      const finishNotification = (outcome, body = outcome) => {
        console.info('Apple notification handled:', JSON.stringify({
          environment,
          notificationType: notification.notificationType ?? null,
          subtype: notification.subtype ?? null,
          notificationUUID: notification.notificationUUID ?? null,
          outcome,
        }));
        res.status(200).send(body);
      };
      const signedTransaction = notification.data?.signedTransactionInfo;
      if (typeof signedTransaction !== 'string') { finishNotification('ignored'); return; }
      const transaction = await verifier.verifyAndDecodeTransaction(signedTransaction);
      const originalId = String(transaction.originalTransactionId ?? '');
      if (!originalId) { finishNotification('ignored'); return; }
      const existing = await appleStore.findByOriginalTransactionId(originalId);
      if (!existing.exists) { finishNotification('unclaimed'); return; }
      let graceExpiry = 0;
      if (typeof notification.data?.signedRenewalInfo === 'string') {
        const renewal = await verifier.verifyAndDecodeRenewalInfo(notification.data.signedRenewalInfo);
        graceExpiry = Number(renewal.gracePeriodExpiresDate ?? 0);
      }
      const verified = verifiedAppleTransaction(transaction, existing.data().uid, now(), graceExpiry);
      await appleStore.sync(existing.data().uid, verified);
      finishNotification(`synced:${verified.state}`, 'ok');
    } catch {
      console.warn('Apple notification rejected.');
      res.status(400).send('invalid notification');
    }
  };
}
