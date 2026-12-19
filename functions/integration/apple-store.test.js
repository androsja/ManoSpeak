import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {initializeApp, deleteApp} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
import {createApplePurchaseStore} from '../src/apple-store.js';
import {createPurchaseStore} from '../src/purchase-store.js';

if (!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? '')) {
  throw new Error('These tests require a local Firestore emulator.');
}

const hash = value => createHash('sha256').update(value).digest('hex');

let app;
let db;
let appleStore;
let playStore;

before(() => {
  app = initializeApp({projectId: 'demo-vozual-billing'});
  db = getFirestore(app);
  appleStore = createApplePurchaseStore(db);
  ({store: playStore} = createPurchaseStore(db));
});

after(async () => {
  await db.terminate();
  await deleteApp(app);
});

async function account() {
  const uid = randomUUID();
  await db.doc(`users/${uid}`).set({createdAt: new Date()});
  return uid;
}

const verifiedApple = (changes = {}) => ({
  active: true,
  expiry: Date.now() + 600_000,
  basePlanId: 'monthly',
  state: 'ACTIVE',
  testPurchase: true,
  originalTransactionId: `orig-${randomUUID()}`,
  transactionId: `tx-${randomUUID()}`,
  productId: 'com.androsja.vozual.plus.monthly',
  environment: 'Sandbox',
  appAccountToken: randomUUID(),
  ...changes,
});

const verifiedPlay = (changes = {}) => ({
  active: true,
  expiry: Date.now() + 600_000,
  basePlanId: 'monthly',
  state: 'SUBSCRIPTION_STATE_ACTIVE',
  testPurchase: true,
  requestedAt: Date.now(),
  ...changes,
});

test('appleStore sync is idempotent by originalTransactionId and tracks renewal state', async () => {
  const uid = await account();
  const originalTransactionId = `orig-${randomUUID()}`;
  const firstExpiry = Date.now() + 600_000;
  const renewedExpiry = firstExpiry + 2_592_000_000;

  const first = await appleStore.sync(uid, verifiedApple({
    originalTransactionId,
    transactionId: 'tx-1',
    expiry: firstExpiry,
  }));
  const second = await appleStore.sync(uid, verifiedApple({
    originalTransactionId,
    transactionId: 'tx-2',
    expiry: renewedExpiry,
    basePlanId: 'annual',
    productId: 'com.androsja.vozual.plus.annual',
  }));

  assert.equal(first.active, true);
  assert.equal(second.active, true);
  assert.equal(second.expiresAt, renewedExpiry);

  const lookup = await appleStore.findByOriginalTransactionId(originalTransactionId);
  assert.equal(lookup.exists, true);
  assert.equal(lookup.data().uid, uid);
  assert.equal(lookup.data().transactionId, 'tx-2');

  const records = await db.collection('applePurchases').where('uid', '==', uid).get();
  assert.equal(records.size, 1);

  const access = (await db.doc(`access/${uid}`).get()).data();
  assert.equal(access.plan, 'plus');
  assert.equal(access.provider, 'apple-app-store');
  assert.equal(access.basePlanId, 'annual');
  assert.equal(access.entitlementExpiresAt.toMillis(), renewedExpiry);
});

test('appleStore rejects claiming another account originalTransactionId with 409', async () => {
  const owner = await account();
  const intruder = await account();
  const originalTransactionId = `orig-${randomUUID()}`;
  const expiry = Date.now() + 900_000;

  await appleStore.sync(owner, verifiedApple({originalTransactionId, expiry}));
  await assert.rejects(
    appleStore.sync(intruder, verifiedApple({originalTransactionId, expiry})),
    error => error?.code === 'purchase-account-mismatch' && error?.status === 409,
  );

  assert.equal((await db.doc(`access/${intruder}`).get()).exists, false);
  assert.equal((await db.doc(`access/${owner}`).get()).data().plan, 'plus');
});

test('deleting user profile prevents in-flight appleStore sync from recreating access', async () => {
  const uid = await account();
  const originalTransactionId = `orig-${randomUUID()}`;
  await db.doc(`users/${uid}`).delete();

  await assert.rejects(
    appleStore.sync(uid, verifiedApple({originalTransactionId})),
    error => error?.code === 'sign-in-required' && error?.status === 401,
  );
  assert.equal((await db.doc(`access/${uid}`).get()).exists, false);
  assert.equal((await appleStore.findByOriginalTransactionId(originalTransactionId)).exists, false);
});

test('appleStore deleteAccount removes all applePurchases for the user without affecting others', async () => {
  const uid = await account();
  const other = await account();
  await appleStore.sync(uid, verifiedApple({originalTransactionId: `orig-a-${randomUUID()}`}));
  await appleStore.sync(uid, verifiedApple({originalTransactionId: `orig-b-${randomUUID()}`}));
  await appleStore.sync(other, verifiedApple({originalTransactionId: `orig-c-${randomUUID()}`}));

  await appleStore.deleteAccount(uid);

  const deletedUserPurchases = await db.collection('applePurchases').where('uid', '==', uid).get();
  const otherUserPurchases = await db.collection('applePurchases').where('uid', '==', other).get();
  assert.equal(deletedUserPurchases.size, 0);
  assert.equal(otherUserPurchases.size, 1);
});

test('cross-store precedence picks longer verified expiry between Play and Apple without deleting either record', async () => {
  const uid = await account();
  const playToken = `play-${randomUUID()}`;
  const appleOrig = `apple-${randomUUID()}`;
  const playExpiry = Date.now() + 500_000;
  const longerAppleExpiry = Date.now() + 1_500_000;

  await playStore(uid, playToken, verifiedPlay({expiry: playExpiry, basePlanId: 'monthly'}));
  await appleStore.sync(uid, verifiedApple({
    originalTransactionId: appleOrig,
    expiry: longerAppleExpiry,
    basePlanId: 'annual',
    productId: 'com.androsja.vozual.plus.annual',
  }));

  let access = (await db.doc(`access/${uid}`).get()).data();
  assert.equal(access.plan, 'plus');
  assert.equal(access.provider, 'apple-app-store');
  assert.equal(access.basePlanId, 'annual');
  assert.equal(access.entitlementExpiresAt.toMillis(), longerAppleExpiry);
  assert.equal((await db.doc(`playPurchases/${hash(playToken)}`).get()).exists, true);
  assert.equal((await db.doc(`applePurchases/${hash(appleOrig)}`).get()).exists, true);

  // Extending Play past Apple flips active provider to Google Play without deleting Apple doc
  const longerPlayExpiry = Date.now() + 3_000_000;
  await playStore(uid, playToken, verifiedPlay({
    expiry: longerPlayExpiry,
    basePlanId: 'annual',
    requestedAt: Date.now() + 10,
  }));
  access = (await db.doc(`access/${uid}`).get()).data();
  assert.equal(access.provider, 'google-play');
  assert.equal(access.entitlementExpiresAt.toMillis(), longerPlayExpiry);
  assert.equal((await db.doc(`applePurchases/${hash(appleOrig)}`).get()).exists, true);

  // Revoking Play restores Apple entitlement seamlessly when Apple is still active
  await playStore(uid, playToken, verifiedPlay({
    active: false,
    expiry: Date.now() - 1_000,
    state: 'SUBSCRIPTION_STATE_EXPIRED',
    requestedAt: Date.now() + 20,
  }));
  access = (await db.doc(`access/${uid}`).get()).data();
  assert.equal(access.plan, 'plus');
  assert.equal(access.provider, 'apple-app-store');
  assert.equal(access.entitlementExpiresAt.toMillis(), longerAppleExpiry);
  assert.equal((await db.doc(`playPurchases/${hash(playToken)}`).get()).exists, true);
  assert.equal((await db.doc(`applePurchases/${hash(appleOrig)}`).get()).exists, true);
});
