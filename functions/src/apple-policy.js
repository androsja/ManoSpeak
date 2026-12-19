import {createHash} from 'node:crypto';
import {PurchaseError} from './play-policy.js';

export const APPLE_BUNDLE_ID = 'com.androsja.vozual';
export const APPLE_PRODUCTS = Object.freeze({
  monthly: 'com.androsja.vozual.plus.monthly',
  annual: 'com.androsja.vozual.plus.annual',
});

export function appleAccountToken(uid) {
  const bytes = createHash('sha256').update(`vozual-apple-account:${uid}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function decodeUntrustedEnvironment(jws) {
  try {
    const payload = JSON.parse(Buffer.from(jws.split('.')[1], 'base64url').toString('utf8'));
    const externalId = payload?.externalPurchaseToken?.externalPurchaseId;
    const environment = payload?.environment
      ?? payload?.data?.environment
      ?? payload?.summary?.environment
      ?? (typeof externalId === 'string'
        ? (externalId.startsWith('SANDBOX') ? 'Sandbox' : 'Production')
        : undefined);
    if (environment === 'Sandbox' || environment === 'Production') return environment;
  } catch { /* Verified decoding below will reject malformed JWS. */ }
  throw new PurchaseError('invalid-purchase');
}

export function verifiedAppleTransaction(transaction, uid, now = Date.now(), gracePeriodExpiresDate = 0) {
  if (transaction?.bundleId !== APPLE_BUNDLE_ID) throw new PurchaseError('invalid-product');
  const plan = Object.entries(APPLE_PRODUCTS).find(([, productId]) => productId === transaction.productId)?.[0];
  if (!plan) throw new PurchaseError('invalid-product');
  if (transaction.appAccountToken !== appleAccountToken(uid)) {
    throw new PurchaseError('purchase-account-mismatch', 409);
  }
  const transactionExpiry = Number(transaction.expiresDate ?? 0);
  const graceExpiry = Number(gracePeriodExpiresDate ?? 0);
  const inGrace = Number.isFinite(graceExpiry) && graceExpiry > transactionExpiry;
  const expiry = inGrace ? graceExpiry : transactionExpiry;
  const revoked = transaction.revocationDate !== undefined && transaction.revocationDate !== null;
  return {
    active: Number.isFinite(expiry) && expiry > now && !revoked && transaction.isUpgraded !== true,
    expiry: Number.isFinite(expiry) ? expiry : 0,
    basePlanId: plan,
    state: revoked ? 'REVOKED' : inGrace && expiry > now ? 'GRACE_PERIOD' : expiry > now ? 'ACTIVE' : 'EXPIRED',
    testPurchase: transaction.environment === 'Sandbox',
    originalTransactionId: String(transaction.originalTransactionId ?? ''),
    transactionId: String(transaction.transactionId ?? ''),
    productId: transaction.productId,
    environment: transaction.environment,
    appAccountToken: transaction.appAccountToken,
  };
}
