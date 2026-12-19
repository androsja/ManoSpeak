import {createHash} from 'node:crypto';
import {FieldValue, Timestamp} from 'firebase-admin/firestore';
import {PurchaseError, bestEntitlement} from './play-policy.js';

const hash = value => createHash('sha256').update(value).digest('hex');

export function createApplePurchaseStore(db) {
  const applePurchases = db.collection('applePurchases');
  const playPurchases = db.collection('playPurchases');

  async function sync(uid, verified) {
    if (!verified.originalTransactionId) throw new PurchaseError('invalid-purchase');
    const reference = applePurchases.doc(hash(verified.originalTransactionId));
    return db.runTransaction(async transaction => {
      const [existing, apples, plays, profile] = await Promise.all([
        transaction.get(reference),
        transaction.get(applePurchases.where('uid', '==', uid)),
        transaction.get(playPurchases.where('uid', '==', uid)),
        transaction.get(db.doc(`users/${uid}`)),
      ]);
      if (!profile.exists) throw new PurchaseError('sign-in-required', 401);
      if (existing.exists && existing.data().uid !== uid) {
        throw new PurchaseError('purchase-account-mismatch', 409);
      }
      const record = {
        uid,
        provider: 'apple-app-store',
        active: verified.active,
        expiry: verified.expiry,
        basePlanId: verified.basePlanId,
        state: verified.state,
        testPurchase: verified.testPurchase,
        originalTransactionId: verified.originalTransactionId,
        transactionId: verified.transactionId,
        productId: verified.productId,
        environment: verified.environment,
        appAccountToken: verified.appAccountToken,
        updatedAt: FieldValue.serverTimestamp(),
      };
      const otherApple = apples.docs.filter(doc => doc.id !== reference.id).map(doc => doc.data());
      const best = bestEntitlement([...otherApple,
        ...plays.docs.map(doc => ({provider: 'google-play', ...doc.data()})), record]);
      transaction.set(reference, record);
      transaction.set(db.doc(`access/${uid}`), {
        plan: best ? 'plus' : 'free',
        entitlementExpiresAt: best ? Timestamp.fromMillis(best.expiry) : null,
        provider: best?.provider ?? 'apple-app-store',
        basePlanId: best?.basePlanId ?? null,
        subscriptionState: best?.state ?? null,
        testPurchase: best?.testPurchase ?? false,
        updatedAt: FieldValue.serverTimestamp(),
      }, {merge: true});
      return {active: Boolean(best), expiresAt: best?.expiry ?? null};
    });
  }

  async function findByOriginalTransactionId(originalTransactionId) {
    return applePurchases.doc(hash(originalTransactionId)).get();
  }

  async function deleteAccount(uid) {
    const records = await applePurchases.where('uid', '==', uid).get();
    const writer = db.bulkWriter();
    for (const record of records.docs) writer.delete(record.ref);
    await writer.close();
  }

  return {sync, findByOriginalTransactionId, deleteAccount};
}
