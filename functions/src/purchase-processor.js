import {verifiedPurchase} from './play-policy.js';

/** Dependencies keep the Play/Firestore boundary testable without fake grants. */
export async function processPurchase(uid, token, {readPurchase, claim, acknowledge, store}) {
  const requestedAt = Date.now();
  const purchase = await readPurchase(token);
  const verified = verifiedPurchase(purchase, uid);
  await claim(uid, token, purchase.linkedPurchaseToken);
  if (verified.needsAcknowledgement) await acknowledge(token);
  return store(uid, token, {...verified, requestedAt}, purchase.linkedPurchaseToken);
}
