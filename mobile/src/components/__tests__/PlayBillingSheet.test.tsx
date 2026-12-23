import React from 'react';
import {Linking} from 'react-native';
import {PlayBillingSheet} from '../PlayBillingSheet';
import {getPlayBillingStatus, getPlayPlans, purchasePlayPlan, switchPlayPlan} from '../../services/PlayBillingService';

const {act, create} = require('react-test-renderer');
jest.mock('react-native', () => ({
  ActivityIndicator: 'ActivityIndicator', Modal: 'Modal', Pressable: 'Pressable',
  ScrollView: 'ScrollView', Text: 'Text', View: 'View',
  NativeModules: {},
  StyleSheet: {create: (styles: unknown) => styles}, Linking: {openURL: jest.fn()},
}));
jest.mock('../../i18n/I18n', () => {
  const t = (key: string) => key;
  return {useI18n: () => ({t})};
});
jest.mock('../../services/PlayBillingService', () => ({
  getPlayBillingStatus: jest.fn(), getPlayPlans: jest.fn(), purchasePlayPlan: jest.fn(),
  restorePlayPurchases: jest.fn(), switchPlayPlan: jest.fn(),
  playBillingErrorCode: () => 'purchase-cancelled',
}));
jest.mock('../../services/AppleBillingService', () => ({
  getAppleBillingStatus: jest.fn(), getApplePlans: jest.fn(), purchaseApplePlan: jest.fn(),
  restoreApplePurchases: jest.fn(), switchApplePlan: jest.fn(),
  appleBillingErrorCode: () => 'purchase-cancelled',
}));

beforeEach(() => {
  jest.clearAllMocks();
  (getPlayPlans as jest.Mock).mockResolvedValue([
    {id: 'monthly', price: '¥400', currency: 'JPY', period: 'P1M'},
    {id: 'annual', price: '¥4,000', currency: 'JPY', period: 'P1Y'},
  ]);
  (getPlayBillingStatus as jest.Mock).mockResolvedValue({
    checkoutEnabled: true, accountId: 'a'.repeat(64), currentPlan: 'monthly', paymentActionRequired: false,
  });
});

it('explains a grace-period payment issue and links to payment management while Plus stays active', async () => {
  (getPlayBillingStatus as jest.Mock).mockResolvedValue({
    checkoutEnabled: true, accountId: 'a'.repeat(64), currentPlan: 'annual', paymentActionRequired: true,
  });
  let tree: any;
  await act(async () => {
    tree = create(<PlayBillingSheet visible uid="account-a" active freeTrialDays={7} freeDailyMinutes={60} onClose={jest.fn()} onSignIn={jest.fn()} />);
  });
  const serialized = JSON.stringify(tree.toJSON());
  expect(serialized).toContain('playBilling.paymentActionRequiredTitle');
  expect(serialized).toContain('playBilling.paymentActionRequired');
  expect(serialized).toContain('playBilling.active');
  const paymentLink = tree.root.findAllByType('Pressable').find((button: any) =>
    button.findAllByType('Text').some((text: any) => text.props.children === 'playBilling.updatePaymentMethod'));
  expect(paymentLink).toBeDefined();
  (Linking.openURL as jest.Mock).mockResolvedValueOnce(undefined);
  await act(async () => paymentLink.props.onPress());
  expect(Linking.openURL).toHaveBeenCalledWith(expect.stringContaining('play.google.com/store/account/subscriptions'));
  await act(async () => tree.unmount());
});

it('offers the annual plan to a monthly subscriber without showing a second monthly purchase', async () => {
  let tree: any;
  await act(async () => {
    tree = create(<PlayBillingSheet visible uid="account-a" active freeTrialDays={7} freeDailyMinutes={60} onClose={jest.fn()} onSignIn={jest.fn()} />);
  });
  const serialized = JSON.stringify(tree.toJSON());
  expect(serialized).toContain('playBilling.currentPlan');
  expect(serialized).toContain('¥4,000');
  expect(serialized).not.toContain('¥400');
  (switchPlayPlan as jest.Mock).mockResolvedValue({active: true, pending: false});
  await act(async () => tree.root.findAllByType('Pressable')[1].props.onPress());
  expect(switchPlayPlan).toHaveBeenCalledWith('annual');
  expect(purchasePlayPlan).not.toHaveBeenCalled();
  await act(async () => tree.unmount());
});

it('offers the monthly plan to an annual subscriber without showing a second annual purchase', async () => {
  (getPlayBillingStatus as jest.Mock).mockResolvedValue({
    checkoutEnabled: true, accountId: 'a'.repeat(64), currentPlan: 'annual', paymentActionRequired: false,
  });
  let tree: any;
  await act(async () => {
    tree = create(<PlayBillingSheet visible uid="account-a" active freeTrialDays={7} freeDailyMinutes={60} onClose={jest.fn()} onSignIn={jest.fn()} />);
  });
  const serialized = JSON.stringify(tree.toJSON());
  expect(serialized).toContain('playBilling.currentPlan');
  expect(serialized).toContain('¥400');
  expect(serialized).not.toContain('¥4,000');
  (switchPlayPlan as jest.Mock).mockResolvedValue({active: true, pending: false});
  await act(async () => tree.root.findAllByType('Pressable')[1].props.onPress());
  expect(switchPlayPlan).toHaveBeenCalledWith('monthly');
  expect(purchasePlayPlan).not.toHaveBeenCalled();
  await act(async () => tree.unmount());
});

it('displays the exact localized store prices and renewal terms', async () => {
  let tree: any;
  await act(async () => {
  tree = create(<PlayBillingSheet visible uid="account-a" active={false} freeTrialDays={7} freeDailyMinutes={60} onClose={jest.fn()} onSignIn={jest.fn()} />);
  });
  const serialized = JSON.stringify(tree.toJSON());
  expect(serialized).toContain('¥400');
  expect(serialized).toContain('¥4,000');
  expect(serialized).toContain('playBilling.renewal');
  expect(serialized).toContain('playBilling.trialAndQuota');
  await act(async () => tree.unmount());
});

it('requires sign-in before attempting a store purchase', async () => {
  let tree: any;
  const signIn = jest.fn();
  const close = jest.fn();
  await act(async () => {
    tree = create(<PlayBillingSheet visible active={false} freeTrialDays={7} freeDailyMinutes={60} onClose={close} onSignIn={signIn} />);
  });
  const buttons = tree.root.findAllByType('Pressable');
  await act(async () => buttons[1].props.onPress());
  expect(signIn).toHaveBeenCalled();
  expect(close).toHaveBeenCalled();
  expect(purchasePlayPlan).not.toHaveBeenCalled();
  await act(async () => tree.unmount());
});

it('opens and closes the access explanation without starting a purchase or changing plans', async () => {
  let tree: any;
  const signIn = jest.fn();
  await act(async () => {
    tree = create(<PlayBillingSheet visible active={false} freeTrialDays={7} freeDailyMinutes={60} onClose={jest.fn()} onSignIn={signIn} />);
  });
  expect(tree.root.findAllByProps({testID: 'access-policy-guide'})).toHaveLength(0);
  await act(async () => { tree.root.findByProps({testID: 'billing-access-guide'}).props.onPress(); });
  expect(tree.root.findAllByProps({testID: 'access-policy-guide'})).toHaveLength(1);
  expect(purchasePlayPlan).not.toHaveBeenCalled();
  expect(switchPlayPlan).not.toHaveBeenCalled();
  expect(signIn).not.toHaveBeenCalled();
  await act(async () => { tree.root.findByProps({testID: 'billing-access-guide'}).props.onPress(); });
  expect(tree.root.findAllByProps({testID: 'access-policy-guide'})).toHaveLength(0);
  await act(async () => tree.unmount());
});

it('shows pending payment without announcing that Plus is active', async () => {
  let tree: any;
  (purchasePlayPlan as jest.Mock).mockResolvedValue({active: false, pending: true});
  await act(async () => {
    tree = create(<PlayBillingSheet visible uid="account-a" active={false} freeTrialDays={7} freeDailyMinutes={60} onClose={jest.fn()} onSignIn={jest.fn()} />);
  });
  await act(async () => tree.root.findAllByType('Pressable')[1].props.onPress());
  expect(JSON.stringify(tree.toJSON())).toContain('playBilling.pending');
  expect(JSON.stringify(tree.toJSON())).not.toContain('playBilling.activated');
  await act(async () => tree.unmount());
});

it('clears the active-purchase confirmation when the Plus entitlement expires', async () => {
  let tree: any;
  const props = {visible: true, uid: 'account-a', freeTrialDays: 7, freeDailyMinutes: 60,
    onClose: jest.fn(), onSignIn: jest.fn()};
  (purchasePlayPlan as jest.Mock).mockResolvedValue({active: true, pending: false});
  await act(async () => {
    tree = create(<PlayBillingSheet {...props} active={false} />);
  });
  await act(async () => tree.root.findAllByType('Pressable')[1].props.onPress());
  expect(JSON.stringify(tree.toJSON())).toContain('playBilling.activated');

  await act(async () => {
    tree.update(<PlayBillingSheet {...props} active />);
  });
  await act(async () => {
    tree.update(<PlayBillingSheet {...props} active={false} />);
  });
  expect(JSON.stringify(tree.toJSON())).not.toContain('playBilling.activated');
  await act(async () => tree.unmount());
});
