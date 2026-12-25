import {initializeApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getFirestore} from 'firebase-admin/firestore';
import {getMessaging} from 'firebase-admin/messaging';
import {onCall, onRequest} from 'firebase-functions/v2/https';
import {onMessagePublished} from 'firebase-functions/v2/pubsub';
import {onSchedule} from 'firebase-functions/v2/scheduler';
import {onDocumentCreated, onDocumentDeleted, onDocumentWritten} from 'firebase-functions/v2/firestore';
import {readFileSync} from 'node:fs';
import {Environment, SignedDataVerifier} from '@apple/app-store-server-library';
import {GoogleAuth} from 'google-auth-library';
import {defineString} from 'firebase-functions/params';
import {createAccountAccessHandler} from './account-access.js';
import {
  accountHash, PACKAGE_NAME, paymentActionRequired, PRODUCT_ID, PurchaseError,
  tokenHash, validateToken,
} from './play-policy.js';
import {processPurchase} from './purchase-processor.js';
import {createPurchaseStore} from './purchase-store.js';
import {
  createRetentionOfferTargeter, QA_RETENTION_OFFER_API_PATH, QA_RETENTION_OFFER_ID,
} from './retention-offer-targeting.js';
import {
  APPLE_BUNDLE_ID, decodeUntrustedEnvironment, verifiedAppleTransaction,
} from './apple-policy.js';
import {createApplePurchaseStore} from './apple-store.js';
import {
  createAppleBillingHandler, createAppleNotificationsHandler,
} from './apple-billing-handlers.js';
import {createSignReleasePointerWriteHandler} from './sign-release-notifications.js';
import {createFirebaseNotificationStore, createNotificationDeliveryService} from './notification-delivery.js';

initializeApp();
const db = getFirestore();
const appleAppId = defineString('APPLE_APP_ID', {default: ''});
const appleRootCertificates = [
  readFileSync(new URL('./apple-roots/AppleRootCA-G2.cer', import.meta.url)),
  readFileSync(new URL('./apple-roots/AppleRootCA-G3.cer', import.meta.url)),
];
const auth = new GoogleAuth({scopes: ['https://www.googleapis.com/auth/androidpublisher']});
const options = {
  region: 'us-central1',
  serviceAccount: 'vozual-play-billing@vozual-lsc-prod.iam.gserviceaccount.com',
  maxInstances: 3,
  memory: '256MiB',
  timeoutSeconds: 60,
};
const notificationOptions = {
  region: 'us-central1',
  serviceAccount: 'vozual-notification-runtime@vozual-lsc-prod.iam.gserviceaccount.com',
  maxInstances: 10,
  memory: '256MiB',
  timeoutSeconds: 60,
};
const notificationDelivery = createNotificationDeliveryService({
  store: createFirebaseNotificationStore(db),
  sendMessage: message => getMessaging().send(message),
  validateToken: token => getMessaging().send({
    token,
    data: {vozualTokenValidation: 'true'},
  }, true),
  logger: console,
});
const purchases = db.collection('playPurchases');
const apiRoot = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE_NAME}`;

async function playRequest(path, data) {
  try {
    const client = await auth.getClient();
    return (await client.request({
      url: `${apiRoot}/${path}`,
      method: data === undefined ? 'GET' : 'POST',
      ...(data === undefined ? {} : {data}),
      timeout: 15000,
    })).data;
  } catch (error) {
    // Gaxios errors may include receipt URLs and authorization headers.
    const status = error?.response?.status;
    const apiError = error?.response?.data?.error;
    const operation = path.includes(':activateOfferTargeting') ? 'offer-targeting'
      : path.endsWith(':activate') ? 'offer-activate'
        : path.includes('/offers/') ? 'offer-read' : 'subscription';
    const reasons = Array.isArray(apiError?.errors)
      ? apiError.errors.map(item => item?.reason).filter(value => typeof value === 'string'
        && /^[A-Za-z_]+$/.test(value)).join(',') : '';
    const rawMessage = typeof apiError?.message === 'string' ? apiError.message : '';
    const token = path.match(/^purchases\/subscriptionsv2\/tokens\/([^:]+):activateOfferTargeting$/)?.[1];
    const safeMessage = rawMessage
      .replaceAll(token ? decodeURIComponent(token) : '\0', '[redacted]')
      .replace(/[A-Za-z0-9._:-]{40,}/g, '[redacted]')
      .slice(0, 180);
    console.error('Play API request failed:', operation,
      Number.isInteger(status) ? status : 'network',
      typeof apiError?.status === 'string' ? apiError.status : 'unknown', reasons || 'unknown',
      safeMessage || 'no-message');
    throw new PurchaseError('verification-unavailable', 503);
  }
}

const {claim: claimPurchase, store: storePurchase} = createPurchaseStore(db);
const appleStore = createApplePurchaseStore(db);

export const accountAccess = onRequest({...options, invoker: 'public', cors: false},
  createAccountAccessHandler({auth: getAuth(), db}));

function appleVerifier(environment) {
  const mode = environment === 'Sandbox' ? Environment.SANDBOX : Environment.PRODUCTION;
  const configuredAppId = appleAppId.value();
  const appId = mode === Environment.PRODUCTION && configuredAppId ? Number(configuredAppId) : undefined;
  return new SignedDataVerifier(appleRootCertificates, true, mode, APPLE_BUNDLE_ID, appId);
}

async function decodeAppleTransaction(signedTransaction) {
  const environment = decodeUntrustedEnvironment(signedTransaction);
  const transaction = await appleVerifier(environment).verifyAndDecodeTransaction(signedTransaction);
  return {environment, transaction};
}

async function appleRollout() {
  const config = (await db.doc('billingRollout/appleAppStore').get()).data();
  return config?.checkoutEnabled === true;
}

export const appleBilling = onRequest(
  {...options, invoker: 'public', cors: false},
  createAppleBillingHandler({
    auth: getAuth(),
    db,
    appleStore,
    decodeAppleTransaction,
    appleRollout,
  }),
);

export const appleBillingNotifications = onRequest(
  {...options, invoker: 'public', cors: false},
  createAppleNotificationsHandler({
    appleStore,
    appleVerifier,
  }),
);

const verifyAndSync = (uid, token) => processPurchase(uid, token, {
  readPurchase: value => playRequest(`purchases/subscriptionsv2/tokens/${encodeURIComponent(value)}`),
  claim: claimPurchase,
  acknowledge: value => playRequest(`purchases/subscriptions/${PRODUCT_ID}/tokens/${encodeURIComponent(value)}:acknowledge`, {}),
  store: storePurchase,
});
const targetQaRetentionOffer = createRetentionOfferTargeter({
  readPurchase: token => playRequest(`purchases/subscriptionsv2/tokens/${encodeURIComponent(token)}`),
  readOffer: () => playRequest(QA_RETENTION_OFFER_API_PATH),
  activate: (token, offerId) => playRequest(
    `purchases/subscriptionsv2/tokens/${encodeURIComponent(token)}:activateOfferTargeting`, {offerId}),
  reportContext: context => console.info('Play QA offer context:', JSON.stringify(context)),
});

async function maybeTargetQaRetentionOffer(uid, token) {
  try {
    const config = (await db.doc('billingRollout/googlePlay').get()).data();
    const targeted = await targetQaRetentionOffer({
      enabled: config?.retentionOfferTargetingTestEnabled === true, uid, token,
    });
    if (targeted) console.info('Play QA retention offer targeting verified.');
    return targeted;
  } catch {
    // A QA offer failure never changes a successfully verified purchase.
    console.error('Play QA retention offer targeting failed; purchase remains verified.');
    return false;
  }
}

async function refreshLatestPlaySubscription(uid) {
  const records = await purchases.where('uid', '==', uid).get();
  const current = records.docs.map(record => record.data())
    .filter(record => record.active === true && !record.supersededBy
      && record.expiry > Date.now() && typeof record.purchaseToken === 'string')
    .sort((a, b) => b.expiry - a.expiry)[0];
  if (!current) return;
  if (Number.isFinite(current.requestedAt) && Date.now() - current.requestedAt < 60_000) return;
  try { await verifyAndSync(uid, current.purchaseToken); }
  catch {
    // Keep the last server-verified access and let RTDN/hourly refresh retry.
    console.error('Play status refresh failed; cached verified status retained.');
    return;
  }
  await maybeTargetQaRetentionOffer(uid, current.purchaseToken);
}

async function rollout() {
  const config = (await db.doc('billingRollout/googlePlay').get()).data();
  return config?.checkoutEnabled === true;
}

export const playBilling = onRequest({...options, invoker: 'public', cors: false}, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.status(405).json({error: 'method-not-allowed'}); return; }
  try {
    if (!req.is('application/json') || Buffer.byteLength(JSON.stringify(req.body ?? {})) > 4608) {
      throw new PurchaseError('invalid-request');
    }
    const bearer = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
    if (!bearer) throw new PurchaseError('sign-in-required', 401);
    let uid;
    try { ({uid} = await getAuth().verifyIdToken(bearer, true)); }
    catch { throw new PurchaseError('sign-in-required', 401); }
    if (req.body.action === 'status') {
      if (!(await db.doc(`users/${uid}`).get()).exists) throw new PurchaseError('sign-in-required', 401);
      // Catch up immediately when the Plus sheet opens, even if RTDN delivery
      // is delayed or this deployment is the first one to retain Play state.
      await refreshLatestPlaySubscription(uid);
      const access = (await db.doc(`access/${uid}`).get()).data();
      const currentPlan = access?.plan === 'plus'
        && access.provider === 'google-play'
        && access.entitlementExpiresAt?.toMillis() > Date.now()
        && ['monthly', 'annual'].includes(access.basePlanId)
        ? access.basePlanId : null;
      const needsPaymentAction = paymentActionRequired(access?.subscriptionState);
      const enabled = await rollout() && !(access?.plan === 'plus'
        && access.entitlementExpiresAt?.toMillis() > Date.now()
        && access.provider === 'apple-app-store');
      if (enabled) {
        // Fail before checkout if the deployed identity cannot access Play.
        const catalog = await playRequest(`subscriptions/${PRODUCT_ID}`);
        if (!catalog.basePlans?.some(plan => plan.state === 'ACTIVE'
            && ['monthly', 'annual'].includes(plan.basePlanId))) {
          throw new PurchaseError('checkout-unavailable', 503);
        }
      }
      res.json({checkoutEnabled: enabled, accountId: accountHash(uid), currentPlan,
        paymentActionRequired: needsPaymentAction});
      return;
    }
    if (req.body.action !== 'verify') throw new PurchaseError('invalid-request');
    // Verification/restoration remains available when new checkout is disabled.
    const token = validateToken(req.body.purchaseToken);
    const result = await verifyAndSync(uid, token);
    const retentionOfferTargeted = await maybeTargetQaRetentionOffer(uid, token);
    res.json({...result, retentionOfferTargeted});
  } catch (error) {
    // Never log request bodies, purchase tokens, OAuth responses, or user IDs.
    const known = error instanceof PurchaseError;
    res.status(known ? error.status : 503).json({error: known ? error.code : 'verification-unavailable'});
  }
});

export const playBillingNotifications = onMessagePublished({
  ...options, topic: 'vozual-play-billing', retry: true,
}, async event => {
  const message = event.data.message.json;
  if (message?.packageName !== PACKAGE_NAME) return;
  const token = message.subscriptionNotification?.purchaseToken
    ?? message.voidedPurchaseNotification?.purchaseToken;
  if (!token) return; // Includes Console test notifications.
  const record = await purchases.doc(tokenHash(validateToken(token))).get();
  if (!record.exists) return; // The client claims first-time purchases.
  try { await getAuth().getUser(record.data().uid); }
  catch (error) { if (error.code === 'auth/user-not-found') return; throw error; }
  await verifyAndSync(record.data().uid, token);
  await maybeTargetQaRetentionOffer(record.data().uid, token);
});

export const refreshPlaySubscriptions = onSchedule({
  ...options, schedule: 'every 60 minutes', timeoutSeconds: 540,
}, async () => {
  // Backstop for delayed or missed RTDN; active entitlements also expire locally.
  const records = await purchases.where('active', '==', true).get();
  for (const record of records.docs) {
    try { await verifyAndSync(record.data().uid, record.data().purchaseToken); }
    catch { console.error('Play subscription refresh failed; retry scheduled.'); }
  }
});

export const deletePlayAccountData = onDocumentDeleted({
  ...options, document: 'users/{uid}', retry: true,
}, async event => {
  // Account deletion removes receipt linkage; cancelling Play billing remains
  // a separate user action in Google's subscription center.
  const records = await purchases.where('uid', '==', event.params.uid).get();
  const writer = db.bulkWriter();
  for (const record of records.docs) writer.delete(record.ref);
  await writer.close();
});

export const deleteAppleAccountData = onDocumentDeleted({
  ...options, document: 'users/{uid}', retry: true,
}, async event => appleStore.deleteAccount(event.params.uid));

export const observeSignJsonRelease = onDocumentWritten({
  ...notificationOptions,
  document: 'signJsonReleasePointers/{languageId}',
  retry: true,
}, createSignReleasePointerWriteHandler({db}));

export const setNotificationSubscription = onCall({
  ...notificationOptions,
  invoker: 'public',
  enforceAppCheck: true,
}, request => notificationDelivery.setSubscription(request));

export const removeNotificationSubscription = onCall({
  ...notificationOptions,
  invoker: 'public',
  enforceAppCheck: true,
}, request => notificationDelivery.removeSubscription(request));

export const deliverNewSignNotifications = onDocumentCreated({
  ...notificationOptions,
  timeoutSeconds: 540,
  document: 'notificationEvents/{eventId}',
  retry: true,
}, event => notificationDelivery.handleCreatedNotificationEvent(event.data));

export const dispatchNotificationDigests = onSchedule({
  ...notificationOptions,
  schedule: 'every 15 minutes',
  timeZone: 'UTC',
  timeoutSeconds: 540,
}, () => notificationDelivery.runScheduled());
