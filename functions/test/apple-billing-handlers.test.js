import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PurchaseError} from '../src/play-policy.js';
import {APPLE_BUNDLE_ID, APPLE_PRODUCTS, appleAccountToken} from '../src/apple-policy.js';
import {
  createAppleBillingHandler,
  createAppleNotificationsHandler,
} from '../src/apple-billing-handlers.js';

function jwsWithPayload(payload) {
  const header = Buffer.from(JSON.stringify({alg: 'ES256'})).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.signature`;
}

function makeRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    set(key, value) {
      this.headers[key] = value;
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    send(payload) {
      this.body = payload;
      return this;
    },
  };
}

function makeDb({userExists = true, accessData = undefined} = {}) {
  return {
    doc(path) {
      return {
        async get() {
          if (path.startsWith('users/')) {
            return {exists: userExists, data: () => (userExists ? {uid: path.slice(6)} : undefined)};
          }
          if (path.startsWith('access/')) {
            return {exists: accessData !== undefined, data: () => accessData};
          }
          return {exists: false, data: () => undefined};
        },
      };
    },
  };
}

function makeAuth(uid = 'uid-apple') {
  return {
    async verifyIdToken(token) {
      if (token !== 'valid-token') throw new Error('invalid token');
      return {uid};
    },
  };
}

function makeReq({method = 'POST', jsonType = true, authHeader = 'Bearer valid-token', body = {}} = {}) {
  return {
    method,
    headers: authHeader ? {authorization: authHeader} : {},
    body,
    is(type) {
      return jsonType && type === 'application/json';
    },
  };
}

test('createAppleBillingHandler rejects non-POST, malformed requests, missing auth, and deleted profiles', async () => {
  const handler = createAppleBillingHandler({
    auth: makeAuth(),
    db: makeDb({userExists: true}),
    appleStore: {sync: async () => ({active: true, expiresAt: Date.now() + 60_000})},
    decodeAppleTransaction: async () => ({}),
    appleRollout: async () => true,
  });

  const getRes = makeRes();
  await handler(makeReq({method: 'GET'}), getRes);
  assert.equal(getRes.statusCode, 405);
  assert.equal(getRes.headers['Cache-Control'], 'no-store');
  assert.equal(getRes.body.error, 'method-not-allowed');

  const nonJsonRes = makeRes();
  await handler(makeReq({jsonType: false}), nonJsonRes);
  assert.equal(nonJsonRes.statusCode, 400);
  assert.equal(nonJsonRes.body.error, 'invalid-request');

  const noAuthRes = makeRes();
  await handler(makeReq({authHeader: ''}), noAuthRes);
  assert.equal(noAuthRes.statusCode, 401);
  assert.equal(noAuthRes.body.error, 'sign-in-required');

  const badAuthRes = makeRes();
  await handler(makeReq({authHeader: 'Bearer expired'}), badAuthRes);
  assert.equal(badAuthRes.statusCode, 401);
  assert.equal(badAuthRes.body.error, 'sign-in-required');

  const deletedUserHandler = createAppleBillingHandler({
    auth: makeAuth(),
    db: makeDb({userExists: false}),
    appleStore: {sync: async () => ({active: true, expiresAt: Date.now() + 60_000})},
    decodeAppleTransaction: async () => ({}),
    appleRollout: async () => true,
  });
  const deletedUserRes = makeRes();
  await deletedUserHandler(makeReq({body: {action: 'status'}}), deletedUserRes);
  assert.equal(deletedUserRes.statusCode, 401);
  assert.equal(deletedUserRes.body.error, 'sign-in-required');
});

test('createAppleBillingHandler status enforces rollout, Play conflict, appAccountToken, and active-only grace flag', async () => {
  const futureTimestamp = {toMillis: () => Date.now() + 60_000};
  const pastTimestamp = {toMillis: () => Date.now() - 60_000};

  const disabledRes = makeRes();
  await createAppleBillingHandler({
    auth: makeAuth(),
    db: makeDb({accessData: undefined}),
    appleStore: {sync: async () => ({})},
    decodeAppleTransaction: async () => ({}),
    appleRollout: async () => false,
  })(makeReq({body: {action: 'status'}}), disabledRes);
  assert.equal(disabledRes.statusCode, 200);
  assert.deepEqual(disabledRes.body, {
    checkoutEnabled: false,
    currentPlan: null,
    paymentActionRequired: false,
    appAccountToken: appleAccountToken('uid-apple'),
  });

  const playConflictRes = makeRes();
  await createAppleBillingHandler({
    auth: makeAuth(),
    db: makeDb({
      accessData: {
        plan: 'plus',
        entitlementExpiresAt: futureTimestamp,
        provider: 'google-play',
        basePlanId: 'annual',
        subscriptionState: 'ACTIVE',
      },
    }),
    appleStore: {sync: async () => ({})},
    decodeAppleTransaction: async () => ({}),
    appleRollout: async () => true,
  })(makeReq({body: {action: 'status'}}), playConflictRes);
  assert.equal(playConflictRes.body.checkoutEnabled, false);
  assert.equal(playConflictRes.body.currentPlan, null);
  assert.equal(playConflictRes.body.paymentActionRequired, false);

  const activeGraceRes = makeRes();
  await createAppleBillingHandler({
    auth: makeAuth(),
    db: makeDb({
      accessData: {
        plan: 'plus',
        entitlementExpiresAt: futureTimestamp,
        provider: 'apple-app-store',
        basePlanId: 'monthly',
        subscriptionState: 'GRACE_PERIOD',
      },
    }),
    appleStore: {sync: async () => ({})},
    decodeAppleTransaction: async () => ({}),
    appleRollout: async () => true,
  })(makeReq({body: {action: 'status'}}), activeGraceRes);
  assert.equal(activeGraceRes.body.checkoutEnabled, true);
  assert.equal(activeGraceRes.body.currentPlan, 'monthly');
  assert.equal(activeGraceRes.body.paymentActionRequired, true);

  const expiredGraceRes = makeRes();
  await createAppleBillingHandler({
    auth: makeAuth(),
    db: makeDb({
      accessData: {
        plan: 'plus',
        entitlementExpiresAt: pastTimestamp,
        provider: 'apple-app-store',
        basePlanId: 'monthly',
        subscriptionState: 'GRACE_PERIOD',
      },
    }),
    appleStore: {sync: async () => ({})},
    decodeAppleTransaction: async () => ({}),
    appleRollout: async () => true,
  })(makeReq({body: {action: 'status'}}), expiredGraceRes);
  assert.equal(expiredGraceRes.body.currentPlan, null);
  assert.equal(expiredGraceRes.body.paymentActionRequired, false);
});

test('createAppleBillingHandler verify validates JWS fields, rejects mismatches, and syncs valid receipts', async () => {
  const synced = [];
  const future = Date.now() + 3600_000;
  let decodeImpl = async () => ({
    environment: 'Sandbox',
    transaction: {
      bundleId: APPLE_BUNDLE_ID,
      productId: APPLE_PRODUCTS.annual,
      appAccountToken: appleAccountToken('uid-apple'),
      expiresDate: future,
      environment: 'Sandbox',
      originalTransactionId: 'orig-1',
      transactionId: 'tx-1',
    },
  });
  const handler = createAppleBillingHandler({
    auth: makeAuth('uid-apple'),
    db: makeDb(),
    appleStore: {
      async sync(uid, verified) {
        synced.push({uid, verified});
        return {active: verified.active, expiresAt: verified.expiry};
      },
    },
    decodeAppleTransaction: jws => decodeImpl(jws),
    appleRollout: async () => true,
  });

  const okRes = makeRes();
  await handler(makeReq({body: {action: 'verify', signedTransaction: 'signed-jws'}}), okRes);
  assert.equal(okRes.statusCode, 200);
  assert.deepEqual(okRes.body, {active: true, expiresAt: future});
  assert.equal(synced.length, 1);
  assert.equal(synced[0].verified.basePlanId, 'annual');
  assert.equal(synced[0].verified.testPurchase, true);

  const badReqRes = makeRes();
  await handler(makeReq({body: {action: 'unknown'}}), badReqRes);
  assert.equal(badReqRes.statusCode, 400);
  assert.equal(badReqRes.body.error, 'invalid-request');

  const missingJwsRes = makeRes();
  await handler(makeReq({body: {action: 'verify', signedTransaction: 123}}), missingJwsRes);
  assert.equal(missingJwsRes.statusCode, 400);
  assert.equal(missingJwsRes.body.error, 'invalid-purchase');

  decodeImpl = async () => ({
    environment: 'Sandbox',
    transaction: {
      bundleId: APPLE_BUNDLE_ID,
      productId: APPLE_PRODUCTS.annual,
      appAccountToken: appleAccountToken('other-uid'),
      expiresDate: future,
      environment: 'Sandbox',
      originalTransactionId: 'orig-1',
      transactionId: 'tx-1',
    },
  });
  const mismatchRes = makeRes();
  await handler(makeReq({body: {action: 'verify', signedTransaction: 'signed-jws'}}), mismatchRes);
  assert.equal(mismatchRes.statusCode, 409);
  assert.equal(mismatchRes.body.error, 'purchase-account-mismatch');

  decodeImpl = async () => ({
    environment: 'Production',
    transaction: {environment: 'Sandbox'},
  });
  const envMismatchRes = makeRes();
  await handler(makeReq({body: {action: 'verify', signedTransaction: 'signed-jws'}}), envMismatchRes);
  assert.equal(envMismatchRes.statusCode, 400);
  assert.equal(envMismatchRes.body.error, 'invalid-purchase');

  decodeImpl = async () => { throw new PurchaseError('invalid-purchase'); };
  const malformedRes = makeRes();
  await handler(makeReq({body: {action: 'verify', signedTransaction: 'not-a-valid-jws'}}), malformedRes);
  assert.equal(malformedRes.statusCode, 400);
  assert.equal(malformedRes.body.error, 'invalid-purchase');

  decodeImpl = async () => ({
    environment: 'Sandbox',
    transaction: {
      bundleId: 'com.other.app',
      productId: APPLE_PRODUCTS.annual,
      appAccountToken: appleAccountToken('uid-apple'),
      expiresDate: future,
      environment: 'Sandbox',
      originalTransactionId: 'orig-1',
      transactionId: 'tx-1',
    },
  });
  const wrongBundleRes = makeRes();
  await handler(makeReq({body: {action: 'verify', signedTransaction: 'signed-jws'}}), wrongBundleRes);
  assert.equal(wrongBundleRes.statusCode, 400);
  assert.equal(wrongBundleRes.body.error, 'invalid-product');

  decodeImpl = async () => ({
    environment: 'Sandbox',
    transaction: {
      bundleId: APPLE_BUNDLE_ID,
      productId: 'com.androsja.vozual.plus.weekly',
      appAccountToken: appleAccountToken('uid-apple'),
      expiresDate: future,
      environment: 'Sandbox',
      originalTransactionId: 'orig-1',
      transactionId: 'tx-1',
    },
  });
  const unknownProductRes = makeRes();
  await handler(makeReq({body: {action: 'verify', signedTransaction: 'signed-jws'}}), unknownProductRes);
  assert.equal(unknownProductRes.statusCode, 400);
  assert.equal(unknownProductRes.body.error, 'invalid-product');

  decodeImpl = async () => ({
    environment: 'Sandbox',
    transaction: {
      bundleId: APPLE_BUNDLE_ID,
      productId: APPLE_PRODUCTS.annual,
      appAccountToken: appleAccountToken('uid-apple'),
      expiresDate: Date.now() - 10_000,
      environment: 'Sandbox',
      originalTransactionId: 'orig-expired',
      transactionId: 'tx-exp',
    },
  });
  const expiredRes = makeRes();
  await handler(makeReq({body: {action: 'verify', signedTransaction: 'signed-jws'}}), expiredRes);
  assert.equal(expiredRes.statusCode, 200);
  assert.equal(expiredRes.body.active, false);

  decodeImpl = async () => ({
    environment: 'Sandbox',
    transaction: {
      bundleId: APPLE_BUNDLE_ID,
      productId: APPLE_PRODUCTS.annual,
      appAccountToken: appleAccountToken('uid-apple'),
      expiresDate: future,
      revocationDate: Date.now() - 1_000,
      environment: 'Sandbox',
      originalTransactionId: 'orig-revoked',
      transactionId: 'tx-rev',
    },
  });
  const revokedVerifyRes = makeRes();
  await handler(makeReq({body: {action: 'verify', signedTransaction: 'signed-jws'}}), revokedVerifyRes);
  assert.equal(revokedVerifyRes.statusCode, 200);
  assert.equal(revokedVerifyRes.body.active, false);

  decodeImpl = async () => { throw new Error('Apple root cert timeout'); };
  const unavailableRes = makeRes();
  await handler(makeReq({body: {action: 'verify', signedTransaction: 'signed-jws'}}), unavailableRes);
  assert.equal(unavailableRes.statusCode, 503);
  assert.equal(unavailableRes.body.error, 'verification-unavailable');
});

test('createAppleNotificationsHandler validates signedPayload, picks environment verifier, handles renewals/grace/revocation/unclaimed/duplicates', async () => {
  const fixedNow = 1_800_000_000_000;
  const synced = [];
  const environmentsSeen = [];
  let knownOriginal = true;
  let verifyShouldFail = false;
  let currentTransaction = {
    bundleId: APPLE_BUNDLE_ID,
    productId: APPLE_PRODUCTS.monthly,
    appAccountToken: appleAccountToken('uid-apple'),
    expiresDate: fixedNow + 86_400_000,
    environment: 'Sandbox',
    originalTransactionId: 'orig-100',
    transactionId: 'tx-100',
  };
  let currentRenewal = undefined;

  const handler = createAppleNotificationsHandler({
    now: () => fixedNow,
    appleStore: {
      async findByOriginalTransactionId(originalId) {
        if (!knownOriginal || originalId !== 'orig-100') return {exists: false};
        return {exists: true, data: () => ({uid: 'uid-apple'})};
      },
      async sync(uid, verified) {
        synced.push({uid, verified});
        return {active: verified.active, expiresAt: verified.expiry};
      },
    },
    appleVerifier(environment) {
      environmentsSeen.push(environment);
      return {
        async verifyAndDecodeNotification() {
          if (verifyShouldFail) throw new Error('invalid JWS signature');
          return {
            data: {
              signedTransactionInfo: 'tx-jws',
              ...(currentRenewal ? {signedRenewalInfo: 'renewal-jws'} : {}),
            },
          };
        },
        async verifyAndDecodeTransaction() {
          return currentTransaction;
        },
        async verifyAndDecodeRenewalInfo() {
          return currentRenewal;
        },
      };
    },
  });

  const badMethodRes = makeRes();
  await handler(makeReq({method: 'GET'}), badMethodRes);
  assert.equal(badMethodRes.statusCode, 400);

  const badPayloadRes = makeRes();
  await handler(makeReq({body: {signedPayload: 42}}), badPayloadRes);
  assert.equal(badPayloadRes.statusCode, 400);

  verifyShouldFail = true;
  const badSigRes = makeRes();
  await handler(makeReq({body: {signedPayload: jwsWithPayload({environment: 'Production'})}}), badSigRes);
  assert.equal(badSigRes.statusCode, 400);
  assert.equal(badSigRes.body, 'invalid notification');
  assert.deepEqual(environmentsSeen, ['Production']);
  verifyShouldFail = false;

  knownOriginal = false;
  const unclaimedRes = makeRes();
  await handler(makeReq({body: {signedPayload: jwsWithPayload({environment: 'Sandbox'})}}), unclaimedRes);
  assert.equal(unclaimedRes.statusCode, 200);
  assert.equal(unclaimedRes.body, 'unclaimed');
  assert.equal(synced.length, 0);
  knownOriginal = true;

  // Renewal + duplicate delivery idempotency
  const sandboxPayload = jwsWithPayload({environment: 'Sandbox'});
  const renewRes1 = makeRes();
  await handler(makeReq({body: {signedPayload: sandboxPayload}}), renewRes1);
  const renewRes2 = makeRes();
  await handler(makeReq({body: {signedPayload: sandboxPayload}}), renewRes2);
  assert.equal(renewRes1.statusCode, 200);
  assert.equal(renewRes1.body, 'ok');
  assert.equal(renewRes2.statusCode, 200);
  assert.equal(synced.length, 2);
  assert.equal(synced[0].verified.state, 'ACTIVE');
  assert.deepEqual(synced[0], synced[1]);

  // Billing retry grace period extends expiry past expiresDate
  currentTransaction = {
    ...currentTransaction,
    expiresDate: fixedNow - 10_000,
    transactionId: 'tx-101',
  };
  currentRenewal = {gracePeriodExpiresDate: fixedNow + 7_200_000};
  const graceRes = makeRes();
  await handler(makeReq({body: {signedPayload: sandboxPayload}}), graceRes);
  assert.equal(graceRes.statusCode, 200);
  assert.equal(synced[2].verified.active, true);
  assert.equal(synced[2].verified.state, 'GRACE_PERIOD');
  assert.equal(synced[2].verified.expiry, fixedNow + 7_200_000);

  // Grace period expires -> inactive EXPIRED
  currentRenewal = {gracePeriodExpiresDate: fixedNow - 1_000};
  const graceExpiredRes = makeRes();
  await handler(makeReq({body: {signedPayload: sandboxPayload}}), graceExpiredRes);
  assert.equal(graceExpiredRes.statusCode, 200);
  assert.equal(synced[3].verified.active, false);
  assert.equal(synced[3].verified.state, 'EXPIRED');

  // Revocation removes entitlement immediately even when expiry is future
  currentRenewal = undefined;
  currentTransaction = {
    ...currentTransaction,
    expiresDate: fixedNow + 86_400_000,
    revocationDate: fixedNow - 500,
    transactionId: 'tx-102',
  };
  const revokedRes = makeRes();
  await handler(makeReq({body: {signedPayload: sandboxPayload}}), revokedRes);
  assert.equal(revokedRes.statusCode, 200);
  assert.equal(synced[4].verified.active, false);
  assert.equal(synced[4].verified.state, 'REVOKED');

  // V2 notifications place environment inside payload.data / summary, and TEST notifications omit signedTransactionInfo.
  const v2DataRes = makeRes();
  await handler(makeReq({body: {signedPayload: jwsWithPayload({data: {environment: 'Sandbox'}})}}), v2DataRes);
  assert.equal(v2DataRes.statusCode, 200);
  assert.equal(v2DataRes.body, 'ok');

  const testHandler = createAppleNotificationsHandler({
    now: () => fixedNow,
    appleStore: {
      async findByOriginalTransactionId() {
        throw new Error('should not query store for TEST notification');
      },
      async sync() {
        throw new Error('should not sync TEST notification');
      },
    },
    appleVerifier: () => ({
      async verifyAndDecodeNotification() {
        return {notificationType: 'TEST', notificationUUID: 'uuid-test-1', data: {environment: 'Sandbox'}};
      },
      async verifyAndDecodeTransaction() {
        throw new Error('unexpected transaction decode');
      },
      async verifyAndDecodeRenewalInfo() {
        throw new Error('unexpected renewal decode');
      },
    }),
  });
  const testNotifRes = makeRes();
  await testHandler(makeReq({body: {signedPayload: jwsWithPayload({notificationType: 'TEST', data: {environment: 'Sandbox'}})}}), testNotifRes);
  assert.equal(testNotifRes.statusCode, 200);
  assert.equal(testNotifRes.body, 'ignored');
});
