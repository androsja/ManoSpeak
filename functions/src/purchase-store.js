import {FieldValue, Timestamp} from 'firebase-admin/firestore';
import {bestEntitlement, PurchaseError, tokenHash} from './play-policy.js';

export function createPurchaseStore(db) {
  const purchases = db.collection('playPurchases');
  const applePurchases = db.collection('applePurchases');
  async function storePurchase(uid, token, verified, linkedToken) {
    const reference = purchases.doc(tokenHash(token));
    // Query by UID only: no composite index is required. The transaction prevents
    // concurrent tokens from overwriting a longer, valid subscription.
    return db.runTransaction(async transaction => {
      const [existing, owned, apples, linked, profile] = await Promise.all([
        transaction.get(reference),
        transaction.get(purchases.where('uid', '==', uid)),
        transaction.get(applePurchases.where('uid', '==', uid)),
        linkedToken ? transaction.get(purchases.doc(tokenHash(linkedToken))) : null,
        transaction.get(db.doc(`users/${uid}`)),
      ]);
      if (!profile.exists) throw new PurchaseError('sign-in-required', 401);
      if ((existing.exists && existing.data().uid !== uid)
          || (linked?.exists && linked.data().uid !== uid)) {
        throw new PurchaseError('purchase-account-mismatch', 409);
      }
      if (existing.exists && existing.data().requestedAt > verified.requestedAt) {
        const best = bestEntitlement([
          ...owned.docs.map(doc => ({provider: 'google-play', ...doc.data()})),
          ...apples.docs.map(doc => doc.data()),
        ]);
        return {active: Boolean(best), expiresAt: best?.expiry ?? null};
      }
      const record = {
        uid, provider: 'google-play', purchaseToken: token, active: verified.active && !existing.data()?.supersededBy, expiry: verified.expiry,
        basePlanId: verified.basePlanId, state: verified.state,
        testPurchase: verified.testPurchase, updatedAt: FieldValue.serverTimestamp(),
        requestedAt: verified.requestedAt,
        ...(existing.data()?.supersededBy ? {supersededBy: existing.data().supersededBy} : {}),
      };
      const others = owned.docs.filter(doc => doc.id !== reference.id
        && (!linkedToken || doc.id !== tokenHash(linkedToken)))
        .map(doc => ({provider: 'google-play', ...doc.data()}));
      const best = bestEntitlement([...others, ...apples.docs.map(doc => doc.data()), record]);
      transaction.set(reference, record);
      if (linked?.exists) transaction.update(linked.ref, {active: false, supersededBy: reference.id});
      transaction.set(db.doc(`access/${uid}`), {
        plan: best ? 'plus' : 'free',
        entitlementExpiresAt: best ? Timestamp.fromMillis(best.expiry) : null,
        provider: best?.provider ?? 'google-play',
        basePlanId: best?.basePlanId ?? null,
        subscriptionState: best?.state ?? null,
        testPurchase: best?.testPurchase ?? false,
        updatedAt: FieldValue.serverTimestamp(),
      }, {merge: true});
      return {active: Boolean(best), expiresAt: best?.expiry ?? null};
    });
  }

  async function claimPurchase(uid, token, linkedToken) {
    // Persist the binding before acknowledgement; retries remain idempotent and
    // another Firebase account cannot claim an already bound Play token.
    await db.runTransaction(async transaction => {
      const reference = purchases.doc(tokenHash(token));
      const [existing, linked, profile] = await Promise.all([
        transaction.get(reference),
        linkedToken ? transaction.get(purchases.doc(tokenHash(linkedToken))) : null,
        transaction.get(db.doc(`users/${uid}`)),
      ]);
      if (!profile.exists) throw new PurchaseError('sign-in-required', 401);
      if ((existing.exists && existing.data().uid !== uid)
          || (linked?.exists && linked.data().uid !== uid)) {
        throw new PurchaseError('purchase-account-mismatch', 409);
      }
      if (!existing.exists) transaction.create(reference, {
        uid, purchaseToken: token, active: false, expiry: 0,
        updatedAt: FieldValue.serverTimestamp(),
      });
    });
  }

  return {claim: claimPurchase, store: storePurchase};
}
