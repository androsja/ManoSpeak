import {getAuth, getIdToken} from '@react-native-firebase/auth';
import {NativeEventEmitter, NativeModules, Platform} from 'react-native';
import type {PlayAccess, PlayBillingStatus, PlayPlan} from './PlayBillingService';

type AppleReceipt = {signedTransaction: string; transactionId?: string; pending: boolean};
type AppleBridge = {
  getPlans: () => Promise<PlayPlan[]>;
  purchase: (plan: string, appAccountToken: string) => Promise<AppleReceipt>;
  finish: (transactionId: string) => Promise<void>;
  restore: () => Promise<AppleReceipt[]>;
  syncCurrentEntitlements?: () => Promise<AppleReceipt[]>;
  addListener?: (name: string) => void;
  removeListeners?: (count: number) => void;
};
const ENDPOINT = 'https://us-central1-vozual-lsc-prod.cloudfunctions.net/appleBilling';
const bridge = NativeModules.VozualStoreKit as AppleBridge | undefined;
export const isAppleBillingSupported = Platform.OS === 'ios' && Boolean(bridge);

export class AppleBillingError extends Error {
  constructor(public readonly code: string) { super(code); }
}

function signedInUser() {
  const user = getAuth().currentUser;
  if (!user) throw new AppleBillingError('sign-in-required');
  return user;
}

async function serverRequest<T>(action: 'status' | 'verify', uid: string, signedTransaction?: string): Promise<T> {
  const user = signedInUser();
  if (user.uid !== uid) throw new AppleBillingError('sign-in-required');
  const token = await getIdToken(user);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45000);
  try {
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${token}`},
      body: JSON.stringify({action, ...(signedTransaction ? {signedTransaction} : {})}),
      signal: controller.signal,
    });
    const result = await response.json();
    if (!response.ok) throw new AppleBillingError(typeof result.error === 'string' ? result.error : 'verification-unavailable');
    if (getAuth().currentUser?.uid !== uid) throw new AppleBillingError('sign-in-required');
    return result as T;
  } catch (error) {
    if (error instanceof AppleBillingError) throw error;
    throw new AppleBillingError('verification-unavailable');
  } finally {
    clearTimeout(timeout);
  }
}

export async function getApplePlans(): Promise<PlayPlan[]> {
  if (!isAppleBillingSupported || !bridge) throw new AppleBillingError('apple-unavailable');
  const plans = await bridge.getPlans();
  return plans.filter(plan => (plan.id === 'monthly' && plan.period === 'P1M')
    || (plan.id === 'annual' && plan.period === 'P1Y'));
}

export async function getAppleBillingStatus(): Promise<PlayBillingStatus & {appAccountToken: string}> {
  return serverRequest('status', signedInUser().uid);
}

async function verifyAppleReceipts(receipts: AppleReceipt[], uid: string): Promise<PlayAccess> {
  let active = false;
  let pending = false;
  for (const receipt of receipts) {
    if (receipt.pending) { pending = true; continue; }
    const result = await serverRequest<{active: boolean}>('verify', uid, receipt.signedTransaction);
    if (receipt.transactionId) await bridge?.finish(receipt.transactionId);
    active = active || result.active === true;
  }
  return {active, pending};
}

export async function syncApplePurchases(): Promise<PlayAccess> {
  if (!isAppleBillingSupported || !bridge) throw new AppleBillingError('apple-unavailable');
  if (!bridge.syncCurrentEntitlements) return {active: false, pending: false};
  const uid = signedInUser().uid;
  return verifyAppleReceipts(await bridge.syncCurrentEntitlements(), uid);
}

export async function restoreApplePurchases(): Promise<PlayAccess> {
  if (!isAppleBillingSupported || !bridge) throw new AppleBillingError('apple-unavailable');
  const uid = signedInUser().uid;
  return verifyAppleReceipts(await bridge.restore(), uid);
}

export async function purchaseApplePlan(plan: PlayPlan['id']): Promise<PlayAccess> {
  if (!isAppleBillingSupported || !bridge) throw new AppleBillingError('apple-unavailable');
  const uid = signedInUser().uid;
  const status = await serverRequest<PlayBillingStatus & {appAccountToken: string}>('status', uid);
  if (!status.checkoutEnabled || !status.appAccountToken) throw new AppleBillingError('checkout-unavailable');
  const current = bridge.syncCurrentEntitlements
    ? await syncApplePurchases()
    : await verifyAppleReceipts(await bridge.restore(), uid);
  if (current.active || current.pending) return current;
  if (getAuth().currentUser?.uid !== uid) throw new AppleBillingError('sign-in-required');
  const receipt = await bridge.purchase(plan, status.appAccountToken);
  return verifyAppleReceipts([receipt], uid);
}

export async function switchApplePlan(plan: PlayPlan['id']): Promise<PlayAccess> {
  if (!isAppleBillingSupported || !bridge) throw new AppleBillingError('apple-unavailable');
  const uid = signedInUser().uid;
  const status = await serverRequest<PlayBillingStatus & {appAccountToken: string}>('status', uid);
  if (!status.checkoutEnabled || !status.appAccountToken
      || (status.currentPlan !== 'monthly' && status.currentPlan !== 'annual')) {
    throw new AppleBillingError('checkout-unavailable');
  }
  if (status.currentPlan === plan) return restoreApplePurchases();
  const current = bridge.syncCurrentEntitlements
    ? await syncApplePurchases()
    : await restoreApplePurchases();
  if (!current.active) throw new AppleBillingError('verification-unavailable');
  if (getAuth().currentUser?.uid !== uid) throw new AppleBillingError('sign-in-required');
  const receipt = await bridge.purchase(plan, status.appAccountToken);
  return verifyAppleReceipts([receipt], uid);
}

export function observeApplePurchaseUpdates(onUpdate: () => void): () => void {
  if (!isAppleBillingSupported || !bridge) return () => undefined;
  const subscription = new NativeEventEmitter(bridge as never).addListener('VozualApplePurchasesUpdated', onUpdate);
  return () => subscription.remove();
}

export function appleBillingErrorCode(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code : 'purchase-failed';
}
