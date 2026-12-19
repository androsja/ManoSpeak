import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APPLE_BUNDLE_ID, APPLE_PRODUCTS, appleAccountToken, decodeUntrustedEnvironment,
  verifiedAppleTransaction,
} from '../src/apple-policy.js';

const uid = 'firebase-account-a';
const baseTransaction = (overrides = {}) => ({
  bundleId: APPLE_BUNDLE_ID,
  productId: APPLE_PRODUCTS.monthly,
  appAccountToken: appleAccountToken(uid),
  environment: 'Sandbox',
  originalTransactionId: 'original-transaction-1',
  transactionId: 'transaction-1',
  expiresDate: 2_000,
  ...overrides,
});

test('Apple account binding token is stable, UUID-shaped and account-specific', () => {
  assert.equal(appleAccountToken(uid), appleAccountToken(uid));
  assert.match(appleAccountToken(uid), /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.notEqual(appleAccountToken(uid), appleAccountToken('firebase-account-b'));
});

test('accepts the two configured products and grants access only until signed expiry', () => {
  assert.equal(verifiedAppleTransaction(baseTransaction(), uid, 1_000).basePlanId, 'monthly');
  assert.equal(verifiedAppleTransaction(baseTransaction({productId: APPLE_PRODUCTS.annual}), uid, 1_000).basePlanId, 'annual');
  assert.equal(verifiedAppleTransaction(baseTransaction(), uid, 2_000).active, false);
  assert.equal(verifiedAppleTransaction(baseTransaction({revocationDate: 1_500}), uid, 1_000).active, false);
});

test('retains access during Apple grace period and rejects a different VOZUAL account', () => {
  const duringGrace = verifiedAppleTransaction(baseTransaction({expiresDate: 1_000}), uid, 1_500, 2_000);
  assert.equal(duringGrace.active, true);
  assert.equal(duringGrace.state, 'GRACE_PERIOD');
  assert.throws(() => verifiedAppleTransaction(baseTransaction(), 'another-account'), {code: 'purchase-account-mismatch'});
});

test('rejects unrelated product identifiers and selects the JWS environment for verification', () => {
  assert.throws(() => verifiedAppleTransaction(baseTransaction({productId: 'other.product'}), uid), {code: 'invalid-product'});
  const encodeJws = payload => `header.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.signature`;
  assert.equal(decodeUntrustedEnvironment(encodeJws({environment: 'Sandbox'})), 'Sandbox');
  assert.equal(decodeUntrustedEnvironment(encodeJws({data: {environment: 'Sandbox'}})), 'Sandbox');
  assert.equal(decodeUntrustedEnvironment(encodeJws({summary: {environment: 'Production'}})), 'Production');
  assert.equal(decodeUntrustedEnvironment(encodeJws({externalPurchaseToken: {externalPurchaseId: 'SANDBOX_123'}})), 'Sandbox');
  assert.throws(() => decodeUntrustedEnvironment('bad-jws'), {code: 'invalid-purchase'});
});
