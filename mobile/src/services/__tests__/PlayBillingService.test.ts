jest.mock('react-native', () => ({
  Platform: {OS: 'android'},
  NativeModules: {VozualPlayBilling: {
    getPlans: jest.fn(), purchase: jest.fn(), restore: jest.fn(),
  }},
  NativeEventEmitter: jest.fn(),
}));
const mockUser = {uid: 'account-a'};
const mockAuth: {currentUser: typeof mockUser | null} = {currentUser: mockUser};
jest.mock('@react-native-firebase/auth', () => ({
  getAuth: () => mockAuth,
  getIdToken: jest.fn(async () => 'firebase-test-token'),
}));

import {NativeModules} from 'react-native';
import {getPlayPlans, purchasePlayPlan, restorePlayPurchases, switchPlayPlan} from '../PlayBillingService';

const bridge = NativeModules.VozualPlayBilling;
const mockFetch = jest.fn();
const accountId = 'a'.repeat(64);
const response = (body: object, ok = true) => ({ok, json: async () => body});

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.currentUser = mockUser;
  global.fetch = mockFetch;
  mockFetch.mockReset();
  mockFetch.mockResolvedValueOnce(response({checkoutEnabled: true, accountId}));
  bridge.restore.mockResolvedValue([]);
  bridge.purchase.mockResolvedValue([{token: 'play-test-receipt', pending: false}]);
});

it('uses localized Play prices and rejects unsupported periods', async () => {
  bridge.getPlans.mockResolvedValue([
    {id: 'monthly', price: '€2.79', currency: 'EUR', period: 'P1M'},
    {id: 'annual', price: '€27.99', currency: 'EUR', period: 'P1Y'},
    {id: 'monthly', price: '$0', currency: 'USD', period: 'P1W'},
  ]);
  expect(await getPlayPlans()).toHaveLength(2);
  expect((await getPlayPlans())[0].price).toBe('€2.79');
});

it('does not open checkout without a signed-in VOZUAL account', async () => {
  mockAuth.currentUser = null;
  await expect(purchasePlayPlan('monthly')).rejects.toMatchObject({code: 'sign-in-required'});
  expect(bridge.purchase).not.toHaveBeenCalled();
});

it('does not charge when server checkout is disabled or unreachable', async () => {
  mockFetch.mockReset().mockResolvedValueOnce(response({checkoutEnabled: false, accountId}));
  await expect(purchasePlayPlan('annual')).rejects.toMatchObject({code: 'checkout-unavailable'});
  mockFetch.mockRejectedValueOnce(new Error('offline'));
  await expect(purchasePlayPlan('monthly')).rejects.toMatchObject({code: 'verification-unavailable'});
  expect(bridge.purchase).not.toHaveBeenCalled();
});

it('binds checkout to the server account hash and verifies before granting access', async () => {
  mockFetch.mockResolvedValueOnce(response({active: true}));
  await expect(purchasePlayPlan('annual')).resolves.toEqual({active: true, pending: false});
  expect(bridge.purchase).toHaveBeenCalledWith('annual', accountId);
  expect(mockFetch.mock.calls[1][1]).toMatchObject({
    headers: {Authorization: 'Bearer firebase-test-token'},
    body: JSON.stringify({action: 'verify', purchaseToken: 'play-test-receipt'}),
  });
});

it('starts a monthly subscription with the monthly store product', async () => {
  mockFetch.mockResolvedValueOnce(response({active: true}));
  await expect(purchasePlayPlan('monthly')).resolves.toEqual({active: true, pending: false});
  expect(bridge.purchase).toHaveBeenCalledWith('monthly', accountId);
  expect(mockFetch.mock.calls[1][1].body).toBe(JSON.stringify({
    action: 'verify', purchaseToken: 'play-test-receipt',
  }));
});

it('does not grant or verify pending payments', async () => {
  bridge.purchase.mockResolvedValueOnce([{token: 'play-test-receipt', pending: true}]);
  await expect(purchasePlayPlan('monthly')).resolves.toEqual({active: false, pending: true});
  expect(mockFetch).toHaveBeenCalledTimes(1);
});

it('restores an existing purchase instead of purchasing it a second time', async () => {
  bridge.restore.mockResolvedValueOnce([{token: 'existing-receipt', pending: false}]);
  mockFetch.mockResolvedValueOnce(response({active: true}));
  await expect(purchasePlayPlan('monthly')).resolves.toEqual({active: true, pending: false});
  expect(bridge.purchase).not.toHaveBeenCalled();
});

it('verifies the owned monthly plan and sends an annual switch to Google Play', async () => {
  mockFetch.mockReset()
    .mockResolvedValueOnce(response({checkoutEnabled: true, accountId, currentPlan: 'monthly'}))
    .mockResolvedValueOnce(response({active: true}))
    .mockResolvedValueOnce(response({active: true}));
  bridge.restore.mockResolvedValueOnce([{token: 'monthly-receipt', pending: false}]);
  bridge.purchase.mockResolvedValueOnce([{token: 'annual-receipt', pending: false}]);
  await expect(switchPlayPlan('annual')).resolves.toEqual({active: true, pending: false});
  expect(bridge.purchase).toHaveBeenCalledWith('annual', accountId);
  expect(mockFetch.mock.calls[2][1].body).toBe(JSON.stringify({
    action: 'verify', purchaseToken: 'annual-receipt',
  }));
});

it('does not offer a plan switch without an active verified subscription', async () => {
  mockFetch.mockReset().mockResolvedValueOnce(response({checkoutEnabled: true, accountId, currentPlan: null}));
  await expect(switchPlayPlan('annual')).rejects.toMatchObject({code: 'checkout-unavailable'});
  expect(bridge.purchase).not.toHaveBeenCalled();
});

it('cannot grant access when server validation fails after payment', async () => {
  mockFetch.mockResolvedValueOnce(response({error: 'verification-unavailable'}, false));
  await expect(purchasePlayPlan('annual')).rejects.toMatchObject({code: 'verification-unavailable'});
});

it('rejects restoring a purchase belonging to a different VOZUAL account', async () => {
  bridge.restore.mockResolvedValueOnce([{token: 'other-account-receipt', pending: false}]);
  mockFetch.mockReset().mockResolvedValueOnce(response({error: 'purchase-account-mismatch'}, false));
  await expect(restorePlayPurchases()).rejects.toMatchObject({code: 'purchase-account-mismatch'});
});

it('stops checkout when the signed-in account changes during preflight', async () => {
  mockFetch.mockReset().mockImplementationOnce(async () => {
    mockAuth.currentUser = {uid: 'account-b'};
    return response({checkoutEnabled: true, accountId});
  });
  await expect(purchasePlayPlan('monthly')).rejects.toMatchObject({code: 'sign-in-required'});
  expect(bridge.purchase).not.toHaveBeenCalled();
});

it('does not verify a cancelled purchase', async () => {
  bridge.purchase.mockRejectedValueOnce({code: 'purchase-cancelled'});
  await expect(purchasePlayPlan('monthly')).rejects.toMatchObject({code: 'purchase-cancelled'});
  expect(mockFetch).toHaveBeenCalledTimes(1);
});
