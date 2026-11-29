import {test} from 'node:test';
import assert from 'node:assert/strict';
import {accountHash} from '../src/play-policy.js';
import {processPurchase} from '../src/purchase-processor.js';

function setup() {
  const calls = [];
  const purchase = {
    externalAccountIdentifiers: {obfuscatedExternalAccountId: accountHash('account-a')},
    subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
    acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
    lineItems: [{productId: 'vozual_plus', expiryTime: new Date(Date.now() + 60000).toISOString(), offerDetails: {basePlanId: 'annual'}}],
  };
  const deps = {
    readPurchase: async () => { calls.push('read'); return purchase; },
    claim: async () => { calls.push('claim'); },
    acknowledge: async () => { calls.push('acknowledge'); },
    store: async (_uid, _token, verified) => { calls.push('store'); return verified; },
  };
  return {calls, purchase, deps};
}
test('receipt is verified, bound, acknowledged and then granted', async () => {
  const {calls, deps} = setup();
  assert.equal((await processPurchase('account-a', 'receipt-token', deps)).active, true);
  assert.deepEqual(calls, ['read', 'claim', 'acknowledge', 'store']);
});
test('failed acknowledgement never grants an entitlement; a later retry can recover', async () => {
  const {calls, deps} = setup();
  const original = deps.acknowledge;
  deps.acknowledge = async () => { throw new Error('Play unavailable'); };
  await assert.rejects(processPurchase('account-a', 'receipt-token', deps));
  assert.equal(calls.includes('store'), false);
  deps.acknowledge = original;
  assert.equal((await processPurchase('account-a', 'receipt-token', deps)).active, true);
});
test('a mismatched account never claims or acknowledges the purchase', async () => {
  const {calls, deps} = setup();
  await assert.rejects(processPurchase('account-b', 'receipt-token', deps), /purchase-account-mismatch/);
  assert.deepEqual(calls, ['read']);
});
test('an already acknowledged restoration does not acknowledge a second time', async () => {
  const {calls, deps, purchase} = setup();
  purchase.acknowledgementState = 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED';
  await processPurchase('account-a', 'receipt-token', deps);
  assert.deepEqual(calls, ['read', 'claim', 'store']);
});
test('hold/revocation removes access without acknowledging payment', async () => {
  const {calls, deps, purchase} = setup();
  purchase.subscriptionState = 'SUBSCRIPTION_STATE_ON_HOLD';
  assert.equal((await processPurchase('account-a', 'receipt-token', deps)).active, false);
  assert.deepEqual(calls, ['read', 'claim', 'store']);
});
