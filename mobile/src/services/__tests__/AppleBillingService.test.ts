const mockAuthState: {currentUser: {uid: string} | null} = {
  currentUser: {uid: 'user-ios-1'},
};
const mockGetIdToken = jest.fn(async () => 'firebase-jwt-token');
const mockEventRemove = jest.fn();
const mockAddListener = jest.fn(() => ({remove: mockEventRemove}));

jest.mock('@react-native-firebase/auth', () => ({
  getAuth: () => mockAuthState,
  getIdToken: () => mockGetIdToken(),
}));

jest.mock('react-native', () => ({
  Platform: {OS: 'ios'},
  NativeModules: {
    VozualStoreKit: {
      getPlans: jest.fn(),
      purchase: jest.fn(),
      finish: jest.fn(),
      restore: jest.fn(),
      syncCurrentEntitlements: jest.fn(),
      addListener: jest.fn(),
      removeListeners: jest.fn(),
    },
  },
  NativeEventEmitter: jest.fn(() => ({addListener: mockAddListener})),
}));

import {NativeEventEmitter, NativeModules} from 'react-native';
import {
  AppleBillingError,
  appleBillingErrorCode,
  getAppleBillingStatus,
  getApplePlans,
  isAppleBillingSupported,
  observeApplePurchaseUpdates,
  purchaseApplePlan,
  restoreApplePurchases,
  syncApplePurchases,
  switchApplePlan,
} from '../AppleBillingService';

const bridge = NativeModules.VozualStoreKit;
const originalFetch = global.fetch;

function jsonResponse(ok: boolean, body: unknown, status = ok ? 200 : 400) {
  return Promise.resolve({
    ok,
    status,
    json: async () => body,
  } as Response);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAuthState.currentUser = {uid: 'user-ios-1'};
  mockGetIdToken.mockResolvedValue('firebase-jwt-token');
  bridge.syncCurrentEntitlements.mockResolvedValue([]);
  bridge.restore.mockResolvedValue([]);
  bridge.finish.mockResolvedValue(undefined);
  mockAddListener.mockReturnValue({remove: mockEventRemove});
  global.fetch = jest.fn() as unknown as typeof fetch;
});

afterAll(() => {
  global.fetch = originalFetch;
});

it('gates iOS support by Platform.OS === "ios" and presence of VozualStoreKit', () => {
  expect(isAppleBillingSupported).toBe(true);

  const rn = require('react-native') as {Platform: {OS: string}};
  let androidSupported = true;
  rn.Platform.OS = 'android';
  try {
    jest.isolateModules(() => {
      androidSupported = require('../AppleBillingService').isAppleBillingSupported;
    });
  } finally {
    rn.Platform.OS = 'ios';
  }
  expect(androidSupported).toBe(false);
});

it('filters StoreKit plans to monthly (P1M) and annual (P1Y)', async () => {
  bridge.getPlans.mockResolvedValue([
    {id: 'monthly', price: '$4.99', currency: 'USD', period: 'P1M'},
    {id: 'annual', price: '$49.99', currency: 'USD', period: 'P1Y'},
    {id: 'monthly', price: '$1.99', currency: 'USD', period: 'P1W'},
  ]);

  await expect(getApplePlans()).resolves.toEqual([
    {id: 'monthly', price: '$4.99', currency: 'USD', period: 'P1M'},
    {id: 'annual', price: '$49.99', currency: 'USD', period: 'P1Y'},
  ]);
});

it('requires a signed-in VOZUAL account before reading status or purchasing', async () => {
  mockAuthState.currentUser = null;
  await expect(getAppleBillingStatus()).rejects.toMatchObject({code: 'sign-in-required'});
  await expect(purchaseApplePlan('monthly')).rejects.toMatchObject({code: 'sign-in-required'});
  expect(bridge.purchase).not.toHaveBeenCalled();
});

it('blocks checkout when the server disables Apple checkout and never finishes before server verify', async () => {
  (global.fetch as jest.Mock).mockImplementationOnce(() => jsonResponse(true, {
    checkoutEnabled: false,
    currentPlan: null,
    paymentActionRequired: false,
    appAccountToken: 'token-1',
  }));
  await expect(purchaseApplePlan('monthly')).rejects.toMatchObject({code: 'checkout-unavailable'});
  expect(bridge.purchase).not.toHaveBeenCalled();

  // Verify fails with account mismatch -> bridge.finish must NOT be called
  (global.fetch as jest.Mock)
    .mockImplementationOnce(() => jsonResponse(true, {
      checkoutEnabled: true,
      currentPlan: null,
      paymentActionRequired: false,
      appAccountToken: 'token-1',
    }))
    .mockImplementationOnce(() => jsonResponse(false, {error: 'purchase-account-mismatch'}, 409));
  bridge.purchase.mockResolvedValueOnce({
    signedTransaction: 'signed-jws',
    transactionId: 'tx-99',
    pending: false,
  });

  await expect(purchaseApplePlan('annual')).rejects.toMatchObject({code: 'purchase-account-mismatch'});
  expect(bridge.finish).not.toHaveBeenCalled();
});

it('verifies before calling bridge.finish and propagates pending or cancelled purchases', async () => {
  const order: string[] = [];
  (global.fetch as jest.Mock)
    .mockImplementationOnce(() => jsonResponse(true, {
      checkoutEnabled: true,
      currentPlan: null,
      paymentActionRequired: false,
      appAccountToken: 'uuid-token',
    }))
    .mockImplementationOnce(() => {
      order.push('verify');
      return jsonResponse(true, {active: true, expiresAt: Date.now() + 60_000});
    });
  bridge.purchase.mockImplementationOnce(async () => {
    order.push('purchase');
    return {signedTransaction: 'signed-jws', transactionId: 'tx-1', pending: false};
  });
  bridge.finish.mockImplementationOnce(async () => {
    order.push('finish');
  });

  await expect(purchaseApplePlan('monthly')).resolves.toEqual({active: true, pending: false});
  expect(order).toEqual(['purchase', 'verify', 'finish']);
  expect(bridge.syncCurrentEntitlements).toHaveBeenCalledTimes(1);
  expect(bridge.restore).not.toHaveBeenCalled();

  // Pending / Ask-to-Buy transaction does not verify or finish
  (global.fetch as jest.Mock).mockImplementationOnce(() => jsonResponse(true, {
    checkoutEnabled: true,
    currentPlan: null,
    paymentActionRequired: false,
    appAccountToken: 'uuid-token',
  }));
  bridge.purchase.mockResolvedValueOnce({signedTransaction: '', pending: true});
  await expect(purchaseApplePlan('monthly')).resolves.toEqual({active: false, pending: true});
  expect(bridge.finish).toHaveBeenCalledTimes(1);

  // User cancellation preserves error code
  (global.fetch as jest.Mock).mockImplementationOnce(() => jsonResponse(true, {
    checkoutEnabled: true,
    currentPlan: null,
    paymentActionRequired: false,
    appAccountToken: 'uuid-token',
  }));
  bridge.purchase.mockRejectedValueOnce({code: 'purchase-cancelled'});
  try {
    await purchaseApplePlan('monthly');
    throw new Error('Expected cancellation error');
  } catch (error) {
    expect(appleBillingErrorCode(error)).toBe('purchase-cancelled');
  }
});

it('returns already active entitlements silently during purchase and maps timeouts/network errors to verification-unavailable', async () => {
  (global.fetch as jest.Mock)
    .mockImplementationOnce(() => jsonResponse(true, {
      checkoutEnabled: true,
      currentPlan: null,
      paymentActionRequired: false,
      appAccountToken: 'uuid-token',
    }))
    .mockImplementationOnce(() => jsonResponse(true, {active: true, expiresAt: Date.now() + 60_000}));
  bridge.syncCurrentEntitlements.mockResolvedValueOnce([
    {signedTransaction: 'existing-jws', transactionId: 'tx-existing', pending: false},
  ]);

  await expect(purchaseApplePlan('monthly')).resolves.toEqual({active: true, pending: false});
  expect(bridge.purchase).not.toHaveBeenCalled();
  expect(bridge.finish).toHaveBeenCalledWith('tx-existing');

  // Network error -> verification-unavailable
  (global.fetch as jest.Mock).mockRejectedValueOnce(new Error('Network request failed'));
  await expect(getAppleBillingStatus()).rejects.toEqual(new AppleBillingError('verification-unavailable'));

  // Timeout abort test using fake timers
  jest.useFakeTimers();
  try {
    (global.fetch as jest.Mock).mockImplementationOnce((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(new Error('Aborted')));
    }));
    const pendingStatus = getAppleBillingStatus();
    const expectation = expect(pendingStatus).rejects.toMatchObject({code: 'verification-unavailable'});
    await jest.advanceTimersByTimeAsync(45000);
    await expectation;
  } finally {
    jest.useRealTimers();
  }
});

it('switches plans, restores purchases, syncs background entitlements, and observes native events', async () => {
  // Explicit restore uses bridge.restore()
  bridge.restore.mockResolvedValueOnce([
    {signedTransaction: 'restored-jws', transactionId: 'tx-restored', pending: false},
  ]);
  (global.fetch as jest.Mock).mockImplementationOnce(() => jsonResponse(true, {active: true, expiresAt: Date.now() + 60_000}));
  await expect(restoreApplePurchases()).resolves.toEqual({active: true, pending: false});
  expect(bridge.restore).toHaveBeenCalledTimes(1);
  expect(bridge.finish).toHaveBeenCalledWith('tx-restored');

  // Silent sync handles pending + inactive receipts cleanly
  bridge.syncCurrentEntitlements.mockResolvedValueOnce([{signedTransaction: '', pending: true}]);
  await expect(syncApplePurchases()).resolves.toEqual({active: false, pending: true});

  // Plan switch monthly -> annual verifies active entitlement then purchases target plan
  (global.fetch as jest.Mock)
    .mockImplementationOnce(() => jsonResponse(true, {
      checkoutEnabled: true,
      currentPlan: 'monthly',
      paymentActionRequired: false,
      appAccountToken: 'uuid-token',
    }))
    .mockImplementationOnce(() => jsonResponse(true, {active: true, expiresAt: Date.now() + 60_000}))
    .mockImplementationOnce(() => jsonResponse(true, {active: true, expiresAt: Date.now() + 120_000}));
  bridge.syncCurrentEntitlements.mockResolvedValueOnce([
    {signedTransaction: 'monthly-jws', transactionId: 'tx-m', pending: false},
  ]);
  bridge.purchase.mockResolvedValueOnce({
    signedTransaction: 'annual-jws',
    transactionId: 'tx-a',
    pending: false,
  });

  await expect(switchApplePlan('annual')).resolves.toEqual({active: true, pending: false});
  expect(bridge.purchase).toHaveBeenCalledWith('annual', 'uuid-token');
  expect(bridge.finish).toHaveBeenCalledWith('tx-a');

  // Same-plan switch routes to restore rather than starting duplicate checkout
  (global.fetch as jest.Mock)
    .mockImplementationOnce(() => jsonResponse(true, {
      checkoutEnabled: true,
      currentPlan: 'annual',
      paymentActionRequired: false,
      appAccountToken: 'uuid-token',
    }));
  bridge.restore.mockResolvedValueOnce([]);
  await expect(switchApplePlan('annual')).resolves.toEqual({active: false, pending: false});

  // Native event observer registration and cleanup
  const onUpdate = jest.fn();
  const unsubscribe = observeApplePurchaseUpdates(onUpdate);
  expect(NativeEventEmitter).toHaveBeenCalledWith(bridge);
  expect(mockAddListener).toHaveBeenCalledWith('VozualApplePurchasesUpdated', onUpdate);
  unsubscribe();
  expect(mockEventRemove).toHaveBeenCalledTimes(1);
});
