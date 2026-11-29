import {getAuth, getIdToken} from '@react-native-firebase/auth';
import {NativeEventEmitter, NativeModules, Platform} from 'react-native';

export type PlayPlan = {id: 'monthly' | 'annual'; price: string; currency: string; period: string};
export type PlayReceipt = {token: string; pending: boolean};
export type PlayAccess = {active: boolean; pending: boolean};
export type PlayBillingStatus = {
  checkoutEnabled: boolean;
  accountId: string;
  currentPlan: PlayPlan['id'] | null;
  paymentActionRequired: boolean;
};
type BillingBridge = {
  getPlans: () => Promise<PlayPlan[]>;
  purchase: (plan: string, accountId: string) => Promise<PlayReceipt[]>;
  restore: () => Promise<PlayReceipt[]>;
  addListener: (name: string) => void;
  removeListeners: (count: number) => void;
};
const ENDPOINT = 'https://us-central1-vozual-lsc-prod.cloudfunctions.net/playBilling';
const bridge = NativeModules.VozualPlayBilling as BillingBridge | undefined;
export const isPlayBillingSupported = Platform.OS === 'android' && Boolean(bridge);

export class PlayBillingError extends Error {
  constructor(public readonly code: string) { super(code); }
}

function signedInUser() {
  const user = getAuth().currentUser;
  if (!user) throw new PlayBillingError('sign-in-required');
  return user;
}

async function serverRequest<T>(action: 'status' | 'verify', uid: string, purchaseToken?: string): Promise<T> {
  const user = signedInUser();
  if (user.uid !== uid) throw new PlayBillingError('sign-in-required');
  const token = await getIdToken(user);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45000);
  try {
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${token}`},
      body: JSON.stringify({action, ...(purchaseToken ? {purchaseToken} : {})}),
      signal: controller.signal,
    });
    const result = await response.json();
    if (!response.ok) throw new PlayBillingError(typeof result.error === 'string' ? result.error : 'verification-unavailable');
    if (getAuth().currentUser?.uid !== uid) throw new PlayBillingError('sign-in-required');
    return result as T;
  } catch (error) {
    if (error instanceof PlayBillingError) throw error;
    throw new PlayBillingError('verification-unavailable');
  } finally { clearTimeout(timeout); }
}

export async function getPlayPlans(): Promise<PlayPlan[]> {
  if (!isPlayBillingSupported || !bridge) throw new PlayBillingError('play-unavailable');
  const plans = await bridge.getPlans();
  return plans.filter(plan => (plan.id === 'monthly' && plan.period === 'P1M')
    || (plan.id === 'annual' && plan.period === 'P1Y'));
}

export async function getPlayBillingStatus(): Promise<PlayBillingStatus> {
  const uid = signedInUser().uid;
  return serverRequest<PlayBillingStatus>('status', uid);
}

export async function verifyPlayReceipts(receipts: PlayReceipt[], uid = signedInUser().uid): Promise<PlayAccess> {
  let active = false;
  let pending = false;
  for (const receipt of receipts) {
    if (receipt.pending) { pending = true; continue; }
    const result = await serverRequest<{active: boolean}>('verify', uid, receipt.token);
    active = active || result.active === true;
  }
  return {active, pending};
}

export async function restorePlayPurchases(): Promise<PlayAccess> {
  if (!isPlayBillingSupported || !bridge) throw new PlayBillingError('play-unavailable');
  const uid = signedInUser().uid;
  return verifyPlayReceipts(await bridge.restore(), uid);
}

export async function purchasePlayPlan(plan: PlayPlan['id']): Promise<PlayAccess> {
  if (!isPlayBillingSupported || !bridge) throw new PlayBillingError('play-unavailable');
  const uid = signedInUser().uid;
  // Check the deployed server before allowing Google to charge a payment method.
  const readiness = await serverRequest<PlayBillingStatus>('status', uid);
  if (!readiness.checkoutEnabled || !/^[a-f0-9]{64}$/.test(readiness.accountId)) {
    throw new PlayBillingError('checkout-unavailable');
  }
  const owned = await bridge.restore();
  if (owned.length > 0) {
    const restored = await verifyPlayReceipts(owned, uid);
    if (restored.active || restored.pending) return restored;
  }
  if (getAuth().currentUser?.uid !== uid) throw new PlayBillingError('sign-in-required');
  try {
    const receipts = await bridge.purchase(plan, readiness.accountId);
    if (receipts.length === 0) throw new PlayBillingError('verification-unavailable');
    return await verifyPlayReceipts(receipts, uid);
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'already-owned') {
      return restorePlayPurchases();
    }
    throw error;
  }
}

export async function switchPlayPlan(plan: PlayPlan['id']): Promise<PlayAccess> {
  if (!isPlayBillingSupported || !bridge) throw new PlayBillingError('play-unavailable');
  const uid = signedInUser().uid;
  const readiness = await serverRequest<PlayBillingStatus>('status', uid);
  if (!readiness.checkoutEnabled || !/^[a-f0-9]{64}$/.test(readiness.accountId)
      || (readiness.currentPlan !== 'monthly' && readiness.currentPlan !== 'annual')) {
    throw new PlayBillingError('checkout-unavailable');
  }
  if (readiness.currentPlan === plan) return restorePlayPurchases();
  const owned = await bridge.restore();
  if (!owned.some(receipt => !receipt.pending)
      || !(await verifyPlayReceipts(owned, uid)).active) {
    throw new PlayBillingError('verification-unavailable');
  }
  if (getAuth().currentUser?.uid !== uid) throw new PlayBillingError('sign-in-required');
  // Google Play applies the Console's default replacement mode for a base-plan
  // switch within the same subscription product.
  const receipts = await bridge.purchase(plan, readiness.accountId);
  if (receipts.length === 0) throw new PlayBillingError('verification-unavailable');
  return verifyPlayReceipts(receipts, uid);
}

export function observePlayPurchaseUpdates(onUpdate: () => void): () => void {
  if (!isPlayBillingSupported || !bridge) return () => undefined;
  const subscription = new NativeEventEmitter(bridge).addListener('VozualPlayPurchasesUpdated', onUpdate);
  return () => subscription.remove();
}

export function playBillingErrorCode(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code : 'purchase-failed';
}
