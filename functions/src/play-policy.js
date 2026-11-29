import {createHash} from 'node:crypto';

export const PACKAGE_NAME = 'com.androsja.vozual';
export const PRODUCT_ID = 'vozual_plus';
export const BASE_PLANS = new Set(['monthly', 'annual']);
export const tokenHash = token => createHash('sha256').update(token).digest('hex');
export const accountHash = uid => tokenHash(`vozual:${uid}`);
export const paymentActionRequired = state => state === 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD';

export class PurchaseError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

export function validateToken(value) {
  if (typeof value !== 'string' || value.length < 8 || value.length > 4096
      || /\s/.test(value)) throw new PurchaseError('invalid-purchase');
  return value;
}

/** Only the Play Developer API response can determine a paid entitlement. */
export function verifiedPurchase(purchase, uid, now = Date.now()) {
  if (purchase?.externalAccountIdentifiers?.obfuscatedExternalAccountId !== accountHash(uid)) {
    throw new PurchaseError('purchase-account-mismatch', 409);
  }
  const item = purchase.lineItems?.filter(line => line.productId === PRODUCT_ID
    && BASE_PLANS.has(line.offerDetails?.basePlanId))
    .sort((a, b) => Date.parse(b.expiryTime) - Date.parse(a.expiryTime))[0];
  if (!item) throw new PurchaseError('invalid-product');
  const expiry = Date.parse(item.expiryTime);
  const state = purchase.subscriptionState;
  const active = ['SUBSCRIPTION_STATE_ACTIVE', 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD',
    'SUBSCRIPTION_STATE_CANCELED'].includes(state)
    && Number.isFinite(expiry) && expiry > now;
  return {
    active,
    expiry: Number.isFinite(expiry) ? expiry : 0,
    basePlanId: item.offerDetails.basePlanId,
    state,
    testPurchase: purchase.testPurchase !== undefined,
    needsAcknowledgement: active
      && purchase.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_PENDING',
  };
}

export function bestEntitlement(purchases, now = Date.now()) {
  return purchases.filter(item => item.active && item.expiry > now)
    .sort((a, b) => b.expiry - a.expiry)[0] ?? null;
}
