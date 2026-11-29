import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {initializeApp, deleteApp} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
import {createPurchaseStore} from '../src/purchase-store.js';

if (!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? '')) {
  throw new Error('These tests require a local Firestore emulator.');
}
let app, db, store, claim;
before(() => {
  app = initializeApp({projectId: 'demo-vozual-billing'});
  db = getFirestore(app);
  ({store, claim} = createPurchaseStore(db));
});
after(async () => { await db.terminate(); await deleteApp(app); });

async function account() {
  const uid = randomUUID();
  await db.doc(`users/${uid}`).set({createdAt: new Date()});
  return uid;
}
const verified = (changes = {}) => ({
  active: true, expiry: Date.now() + 600000, basePlanId: 'monthly',
  state: 'SUBSCRIPTION_STATE_ACTIVE', testPurchase: true, requestedAt: Date.now(), ...changes,
});

test('claiming persists a binding without granting access before acknowledgement', async () => {
  const uid = await account(); const token = randomUUID();
  await claim(uid, token);
  assert.equal((await db.doc(`access/${uid}`).get()).exists, false);
  assert.equal((await store(uid, token, verified())).active, true);
  const access = (await db.doc(`access/${uid}`).get()).data();
  assert.equal(access.plan, 'plus');
  assert.equal(access.provider, 'google-play');
  assert.equal(access.testPurchase, true);
});

test('access status retains the Play grace-period state for a payment recovery notice', async () => {
  const uid = await account(); const token = randomUUID();
  await store(uid, token, verified({state: 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD'}));
  const access = (await db.doc(`access/${uid}`).get()).data();
  assert.equal(access.plan, 'plus');
  assert.equal(access.subscriptionState, 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD');
});

test('concurrent claims of one receipt cannot bind two accounts', async () => {
  const a = await account(), b = await account(), token = randomUUID();
  const results = await Promise.allSettled([claim(a, token), claim(b, token)]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.match(results.find(result => result.status === 'rejected').reason.message, /purchase-account-mismatch/);
});

test('processing another expired receipt preserves a valid longer subscription', async () => {
  const uid = await account(); const expires = Date.now() + 999999;
  await store(uid, randomUUID(), verified({expiry: expires}));
  await store(uid, randomUUID(), verified({active: false, expiry: Date.now() - 1}));
  const access = (await db.doc(`access/${uid}`).get()).data();
  assert.equal(access.plan, 'plus');
  assert.equal(access.entitlementExpiresAt.toMillis(), expires);
});

test('a replaced token cannot resurrect access after its replacement expires', async () => {
  const uid = await account(), old = randomUUID(), replacement = randomUUID();
  await store(uid, old, verified());
  await store(uid, replacement, verified(), old);
  await store(uid, replacement, verified({active: false, requestedAt: Date.now() + 1}));
  await store(uid, old, verified({requestedAt: Date.now() + 2}));
  assert.equal((await db.doc(`access/${uid}`).get()).data().plan, 'free');
});

test('an older in-flight verification cannot overwrite a later revoked state', async () => {
  const uid = await account(), token = randomUUID();
  const started = Date.now();
  await store(uid, token, verified({active: false, requestedAt: started + 20}));
  await store(uid, token, verified({active: true, requestedAt: started}));
  assert.equal((await db.doc(`access/${uid}`).get()).data().plan, 'free');
});

test('deleting a profile prevents an in-flight verification from recreating access', async () => {
  const uid = await account(), token = randomUUID();
  await claim(uid, token);
  await db.doc(`users/${uid}`).delete();
  await assert.rejects(store(uid, token, verified()), /sign-in-required/);
  assert.equal((await db.doc(`access/${uid}`).get()).exists, false);
});
