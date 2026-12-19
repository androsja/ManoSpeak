import {verifiedPurchase, PRODUCT_ID} from './play-policy.js';

export const QA_RETENTION_OFFER_ID = 'qa-retention-monthly-50-1';
export const QA_RETENTION_OFFER_API_PATH =
  `subscriptions/${PRODUCT_ID}/basePlans/monthly/offers/${QA_RETENTION_OFFER_ID}`;

/** Targets the fixed Colombia license-test offer after verifying the Play receipt. */
export function createRetentionOfferTargeter({readPurchase, readOffer, activate, reportContext = () => {}}) {
  return async ({enabled, uid, token}) => {
    if (enabled !== true) return false;

    const purchase = await readPurchase(token);
    const verified = verifiedPurchase(purchase, uid);
    if (!verified.active || verified.state !== 'SUBSCRIPTION_STATE_ACTIVE'
        || !verified.testPurchase || verified.basePlanId !== 'monthly'
        || purchase.regionCode !== 'CO' || purchase.lineItems?.length !== 1) {
      return false;
    }

    const lineItem = purchase.lineItems[0];
    if (lineItem.productId !== PRODUCT_ID) return false;
    if (lineItem.developerTargetedOffers?.some(offer => offer.offerId === QA_RETENTION_OFFER_ID)) {
      return true;
    }

    const offer = await readOffer();
    if (offer.state !== 'ACTIVE' || !offer.targeting?.retentionPerUserRule) {
      throw new Error('qa-retention-offer-not-active');
    }
    reportContext({
      purchaseProductId: lineItem.productId,
      purchaseBasePlanId: verified.basePlanId,
      purchaseRegionCode: purchase.regionCode,
      offerProductId: offer.productId,
      offerBasePlanId: offer.basePlanId,
      offerId: offer.offerId,
      offerState: offer.state,
      targetingMode: 'per-user',
    });

    await activate(token, QA_RETENTION_OFFER_ID);
    const updated = await readPurchase(token);
    return updated.lineItems?.some(item => item.developerTargetedOffers
      ?.some(target => target.offerId === QA_RETENTION_OFFER_ID)) === true;
  };
}
