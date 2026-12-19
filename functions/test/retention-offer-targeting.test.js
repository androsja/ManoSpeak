import {test} from 'node:test';
import assert from 'node:assert/strict';
import {accountHash} from '../src/play-policy.js';
import {
  createRetentionOfferTargeter, QA_RETENTION_OFFER_API_PATH, QA_RETENTION_OFFER_ID,
} from '../src/retention-offer-targeting.js';

function setup(overrides = {}) {
  const calls = [];
  const purchase = {
    externalAccountIdentifiers: {obfuscatedExternalAccountId: accountHash('uid-a')},
    testPurchase: {},
    regionCode: 'CO',
    subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
    lineItems: [{productId: 'vozual_plus', expiryTime: new Date(Date.now() + 60000).toISOString(),
      offerDetails: {basePlanId: 'monthly'}}],
  };
  const offer = {productId: 'vozual_plus', basePlanId: 'monthly', offerId: QA_RETENTION_OFFER_ID,
    state: 'ACTIVE', targeting: {retentionPerUserRule: {}}};
  let targeted = false;
  const target = createRetentionOfferTargeter({
    readPurchase: async () => {
      calls.push('readPurchase');
      return targeted ? {...purchase, lineItems: purchase.lineItems.map(item => ({
        ...item, developerTargetedOffers: [{offerId: QA_RETENTION_OFFER_ID}],
      }))} : purchase;
    },
    readOffer: async () => { calls.push('readOffer'); return offer; },
    activate: async (_token, offerId) => {
      calls.push(['activate', offerId]);
      targeted = true;
    },
    ...overrides,
  });
  return {calls, purchase, offer, target};
}

test('uses the Google Play subscriptions offer API path without a monetization prefix', () => {
  assert.equal(QA_RETENTION_OFFER_API_PATH,
    'subscriptions/vozual_plus/basePlans/monthly/offers/qa-retention-monthly-50-1');
});

test('targets only the active Colombian monthly license-test purchase and verifies it', async () => {
  const {calls, target} = setup();
  assert.equal(await target({enabled: true, uid: 'uid-a', token: 'test-token'}), true);
  assert.deepEqual(calls, ['readPurchase', 'readOffer', ['activate', QA_RETENTION_OFFER_ID], 'readPurchase']);
});

test('does not read or target purchases while the server test switch is off', async () => {
  const {calls, target} = setup();
  assert.equal(await target({enabled: false, uid: 'uid-a', token: 'test-token'}), false);
  assert.deepEqual(calls, []);
});

test('does not target production, annual, non-Colombian, expired, or canceled subscriptions', async () => {
  const {purchase} = setup();
  for (const update of [
    value => { delete value.testPurchase; },
    value => { value.lineItems[0].offerDetails.basePlanId = 'annual'; },
    value => { value.regionCode = 'US'; },
    value => { value.subscriptionState = 'SUBSCRIPTION_STATE_CANCELED'; },
    value => { value.lineItems[0].expiryTime = new Date(Date.now() - 60000).toISOString(); },
    value => { value.lineItems.push({...value.lineItems[0]}); },
  ]) {
    const candidate = structuredClone(purchase);
    update(candidate);
    const candidateTarget = createRetentionOfferTargeter({
      readPurchase: async () => candidate,
      readOffer: async () => { throw new Error('unexpected'); },
      activate: async () => { throw new Error('unexpected'); },
    });
    assert.equal(await candidateTarget({enabled: true, uid: 'uid-a', token: 'test-token'}), false);
  }
});

test('rejects a receipt bound to another VOZUAL account', async () => {
  const {target} = setup();
  await assert.rejects(target({enabled: true, uid: 'uid-b', token: 'test-token'}), /purchase-account-mismatch/);
});

test('refuses the offer unless it is active and per-user targeted', async () => {
  const {offer, target} = setup();
  offer.state = 'DRAFT';
  await assert.rejects(target({enabled: true, uid: 'uid-a', token: 'test-token'}), /not-active/);
});

test('does not reactivate a targeting that Play already reports', async () => {
  const {calls, purchase} = setup();
  purchase.lineItems[0].developerTargetedOffers = [{offerId: QA_RETENTION_OFFER_ID}];
  const target = createRetentionOfferTargeter({
    readPurchase: async () => purchase,
    readOffer: async () => { throw new Error('unexpected'); },
    activate: async () => { throw new Error('unexpected'); },
  });
  assert.equal(await target({enabled: true, uid: 'uid-a', token: 'test-token'}), true);
  assert.deepEqual(calls, []);
});
