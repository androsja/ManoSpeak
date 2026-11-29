import {test} from 'node:test';
import assert from 'node:assert/strict';
import {accountHash, bestEntitlement, paymentActionRequired, validateToken, verifiedPurchase} from '../src/play-policy.js';

const now = Date.parse('2026-11-29T00:00:00Z');
const uid = 'account-a';
const fixture = (state = 'SUBSCRIPTION_STATE_ACTIVE', expiry = now + 600000) => ({
  externalAccountIdentifiers: {obfuscatedExternalAccountId: accountHash(uid)},
  subscriptionState: state,
  acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
  lineItems: [{productId: 'vozual_plus', offerDetails: {basePlanId: 'monthly'}, expiryTime: new Date(expiry).toISOString()}],
});

test('active, cancelled and grace subscriptions retain access until expiry', () => {
  for (const state of ['ACTIVE', 'CANCELED', 'IN_GRACE_PERIOD']) {
    assert.equal(verifiedPurchase(fixture(`SUBSCRIPTION_STATE_${state}`), uid, now).active, true);
  }
});
test('only a grace-period subscription requests payment recovery', () => {
  assert.equal(paymentActionRequired('SUBSCRIPTION_STATE_IN_GRACE_PERIOD'), true);
  for (const state of ['SUBSCRIPTION_STATE_ACTIVE', 'SUBSCRIPTION_STATE_CANCELED',
    'SUBSCRIPTION_STATE_ON_HOLD', 'SUBSCRIPTION_STATE_EXPIRED', undefined]) {
    assert.equal(paymentActionRequired(state), false);
  }
});
test('pending, hold, pause, expired, unknown and past-due purchases cannot grant Plus', () => {
  for (const state of ['PENDING', 'ON_HOLD', 'PAUSED', 'EXPIRED', 'UNSPECIFIED']) {
    const result = verifiedPurchase(fixture(`SUBSCRIPTION_STATE_${state}`), uid, now);
    assert.equal(result.active, false);
    assert.equal(result.needsAcknowledgement, false);
  }
  assert.equal(verifiedPurchase(fixture(undefined, now), uid, now).active, false);
});
test('a different Firebase account cannot restore or replay a purchase', () => {
  assert.throws(() => verifiedPurchase(fixture(), 'account-b', now), /purchase-account-mismatch/);
  const missing = fixture();
  delete missing.externalAccountIdentifiers;
  assert.throws(() => verifiedPurchase(missing, uid, now), /purchase-account-mismatch/);
});
test('only the configured product and reviewed base plans are accepted', () => {
  for (const mutation of [p => p.lineItems[0].productId = 'other', p => p.lineItems[0].offerDetails.basePlanId = 'other']) {
    const purchase = fixture(); mutation(purchase);
    assert.throws(() => verifiedPurchase(purchase, uid, now), /invalid-product/);
  }
  const annual = fixture(); annual.lineItems[0].offerDetails.basePlanId = 'annual';
  annual.testPurchase = {};
  assert.equal(verifiedPurchase(annual, uid, now).testPurchase, true);
});
test('invalid expiry never becomes an unlimited entitlement', () => {
  const purchase = fixture(); purchase.lineItems[0].expiryTime = 'invalid';
  assert.equal(verifiedPurchase(purchase, uid, now).active, false);
});
test('another expired token does not replace a longer active entitlement', () => {
  const active = {active: true, expiry: now + 600000};
  assert.equal(bestEntitlement([{active: false, expiry: now + 999999}, active], now), active);
  assert.equal(bestEntitlement([{active: true, expiry: now - 1}], now), null);
});
test('tokens are bounded and whitespace-free', () => {
  for (const value of [null, {}, '', 'token with spaces', 'a'.repeat(4097)]) assert.throws(() => validateToken(value));
  assert.equal(validateToken('valid-token'), 'valid-token');
});
