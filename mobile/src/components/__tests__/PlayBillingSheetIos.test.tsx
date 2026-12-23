import React from 'react';
import {Linking} from 'react-native';
import {PlayBillingSheet} from '../PlayBillingSheet';
import {
  getAppleBillingStatus,
  getApplePlans,
  purchaseApplePlan,
  restoreApplePurchases,
  switchApplePlan,
} from '../../services/AppleBillingService';

const {act, create} = require('react-test-renderer');

jest.mock('react-native', () => ({
  ActivityIndicator: 'ActivityIndicator',
  Modal: 'Modal',
  Platform: {OS: 'ios'},
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  Text: 'Text',
  View: 'View',
  NativeModules: {},
  StyleSheet: {create: (styles: unknown) => styles},
  Linking: {openURL: jest.fn()},
}));

jest.mock('../../i18n/I18n', () => {
  const t = (key: string) => key;
  return {useI18n: () => ({t})};
});

jest.mock('../../services/PlayBillingService', () => ({
  getPlayBillingStatus: jest.fn(),
  getPlayPlans: jest.fn(),
  purchasePlayPlan: jest.fn(),
  restorePlayPurchases: jest.fn(),
  switchPlayPlan: jest.fn(),
  playBillingErrorCode: () => 'purchase-cancelled',
}));

jest.mock('../../services/AppleBillingService', () => ({
  getAppleBillingStatus: jest.fn(),
  getApplePlans: jest.fn(),
  purchaseApplePlan: jest.fn(),
  restoreApplePurchases: jest.fn(),
  switchApplePlan: jest.fn(),
  appleBillingErrorCode: (error: unknown) =>
    typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
      ? error.code
      : 'purchase-failed',
}));

beforeEach(() => {
  jest.clearAllMocks();
  (getApplePlans as jest.Mock).mockResolvedValue([
    {id: 'monthly', price: '$4.99', currency: 'USD', period: 'P1M'},
    {id: 'annual', price: '$49.99', currency: 'USD', period: 'P1Y'},
  ]);
  (getAppleBillingStatus as jest.Mock).mockResolvedValue({
    checkoutEnabled: true,
    appAccountToken: 'uuid-token',
    currentPlan: 'monthly',
    paymentActionRequired: false,
  });
});

it('uses Apple StoreKit APIs, App Store copy, and App Store payment management link on grace-period issues', async () => {
  (getAppleBillingStatus as jest.Mock)
    .mockResolvedValueOnce({
      checkoutEnabled: true,
      appAccountToken: 'uuid-token',
      currentPlan: 'monthly',
      paymentActionRequired: true,
    })
    .mockResolvedValueOnce({
      checkoutEnabled: true,
      appAccountToken: 'uuid-token',
      currentPlan: 'annual',
      paymentActionRequired: false,
    });
  (switchApplePlan as jest.Mock).mockResolvedValueOnce({active: true, pending: false});

  let tree: any;
  await act(async () => {
    tree = create(
      <PlayBillingSheet
        visible
        uid="ios-user"
        active
        freeTrialDays={7}
        freeDailyMinutes={60}
        onClose={jest.fn()}
        onSignIn={jest.fn()}
      />,
    );
  });

  const serialized = JSON.stringify(tree.toJSON());
  expect(serialized).toContain('appleBilling.paymentActionRequired');
  expect(serialized).toContain('appleBilling.updatePaymentMethod');
  expect(serialized).toContain('appleBilling.planChangeTerms');
  expect(serialized).not.toContain('playBilling.monthly');

  const managePaymentLink = tree.root.findAllByType('Pressable').find((button: any) =>
    button.findAllByType('Text').some((text: any) => text.props.children === 'appleBilling.updatePaymentMethod'));
  expect(managePaymentLink).toBeDefined();
  (Linking.openURL as jest.Mock).mockResolvedValueOnce(undefined);
  await act(async () => managePaymentLink.props.onPress());
  expect(Linking.openURL).toHaveBeenCalledWith('https://apps.apple.com/account/subscriptions');

  const annualSwitchButton = tree.root.findAllByType('Pressable').find((button: any) =>
    button.findAllByType('Text').some((text: any) => text.props.children === 'playBilling.annual'));
  await act(async () => annualSwitchButton.props.onPress());
  expect(switchApplePlan).toHaveBeenCalledWith('annual');
  const updatedSerialized = JSON.stringify(tree.toJSON());
  expect(updatedSerialized).toContain('appleBilling.planChangeVerified');
  expect(updatedSerialized).toContain('playBilling.monthly');
  expect(updatedSerialized).not.toContain('playBilling.annual');
  await act(async () => tree.unmount());
});

it('retains the server-reported active plan when Apple defers a plan switch until renewal', async () => {
  (switchApplePlan as jest.Mock).mockResolvedValueOnce({active: true, pending: false});
  let tree: any;
  await act(async () => {
    tree = create(
      <PlayBillingSheet
        visible
        uid="ios-user"
        active
        freeTrialDays={7}
        freeDailyMinutes={60}
        onClose={jest.fn()}
        onSignIn={jest.fn()}
      />,
    );
  });

  const annualSwitchButton = tree.root.findAllByType('Pressable').find((button: any) =>
    button.findAllByType('Text').some((text: any) => text.props.children === 'playBilling.annual'));
  await act(async () => annualSwitchButton.props.onPress());
  expect(switchApplePlan).toHaveBeenCalledWith('annual');
  expect(getAppleBillingStatus).toHaveBeenCalledTimes(2);
  const serialized = JSON.stringify(tree.toJSON());
  expect(serialized).toContain('appleBilling.planChangeVerified');
  expect(serialized).toContain('playBilling.annual');
  expect(serialized).not.toContain('playBilling.monthly');
  await act(async () => tree.unmount());
});

it('shows Apple renewal terms, handles purchase errors and restore, and gates unsigned checkout', async () => {
  const onClose = jest.fn();
  const onSignIn = jest.fn();
  (purchaseApplePlan as jest.Mock).mockRejectedValueOnce({code: 'purchase-account-mismatch'});
  (restoreApplePurchases as jest.Mock).mockResolvedValueOnce({active: false, pending: false});

  let tree: any;
  await act(async () => {
    tree = create(
      <PlayBillingSheet
        visible
        uid="ios-user"
        active={false}
        freeTrialDays={7}
        freeDailyMinutes={60}
        onClose={onClose}
        onSignIn={onSignIn}
      />,
    );
  });
  expect(JSON.stringify(tree.toJSON())).toContain('appleBilling.renewal');

  const monthlyButton = tree.root.findAllByType('Pressable').find((button: any) =>
    button.findAllByType('Text').some((text: any) => text.props.children === 'playBilling.monthly'));
  await act(async () => monthlyButton.props.onPress());
  expect(purchaseApplePlan).toHaveBeenCalledWith('monthly');
  expect(JSON.stringify(tree.toJSON())).toContain('appleBilling.accountMismatch');

  const restoreButton = tree.root.findAllByType('Pressable').find((button: any) =>
    button.findAllByType('Text').some((text: any) => text.props.children === 'playBilling.restore'));
  await act(async () => restoreButton.props.onPress());
  expect(restoreApplePurchases).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(tree.toJSON())).toContain('appleBilling.noPurchases');

  await act(async () => {
    tree.update(
      <PlayBillingSheet
        visible
        uid={undefined}
        active={false}
        freeTrialDays={7}
        freeDailyMinutes={60}
        onClose={onClose}
        onSignIn={onSignIn}
      />,
    );
  });
  const signedOutMonthly = tree.root.findAllByType('Pressable').find((button: any) =>
    button.findAllByType('Text').some((text: any) => text.props.children === 'playBilling.monthly'));
  await act(async () => signedOutMonthly.props.onPress());
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onSignIn).toHaveBeenCalledTimes(1);
  await act(async () => tree.unmount());
});

it('shows Apple unavailable copy when iOS plans fail to load and clears stale feedback across transitions', async () => {
  (getApplePlans as jest.Mock).mockRejectedValueOnce(new Error('offline'));
  (restoreApplePurchases as jest.Mock).mockResolvedValueOnce({active: false, pending: false});

  let tree: any;
  await act(async () => {
    tree = create(
      <PlayBillingSheet
        visible
        uid="ios-user"
        active={false}
        freeTrialDays={7}
        freeDailyMinutes={60}
        onClose={jest.fn()}
        onSignIn={jest.fn()}
      />,
    );
  });
  const offlineSerialized = JSON.stringify(tree.toJSON());
  expect(offlineSerialized).toContain('appleBilling.productsUnavailable');
  expect(offlineSerialized).not.toContain('playBilling.productsUnavailable');
  expect(offlineSerialized).toContain('appleBilling.termsOfUse');

  const termsLink = tree.root.findAllByType('Pressable').find((button: any) =>
    button.findAllByType('Text').some((text: any) => text.props.children === 'appleBilling.termsOfUse'));
  expect(termsLink).toBeDefined();
  (Linking.openURL as jest.Mock).mockResolvedValueOnce(undefined);
  await act(async () => termsLink.props.onPress());
  expect(Linking.openURL).toHaveBeenCalledWith('https://www.apple.com/legal/internet-services/itunes/dev/stdeula/');

  (getApplePlans as jest.Mock).mockResolvedValueOnce([
    {id: 'monthly', price: '$9.900', currency: 'COP', period: 'P1M'},
    {id: 'annual', price: '$99.900', currency: 'COP', period: 'P1Y'},
  ]);
  const retryButton = tree.root.findAllByType('Pressable').find((button: any) =>
    button.findAllByType('Text').some((text: any) => text.props.children === 'playBilling.retry'));
  await act(async () => retryButton.props.onPress());

  const restoreButton = tree.root.findAllByType('Pressable').find((button: any) =>
    button.findAllByType('Text').some((text: any) => text.props.children === 'playBilling.restore'));
  await act(async () => restoreButton.props.onPress());
  expect(JSON.stringify(tree.toJSON())).toContain('appleBilling.noPurchases');

  await act(async () => {
    tree.update(
      <PlayBillingSheet
        visible
        uid="ios-user"
        active
        freeTrialDays={7}
        freeDailyMinutes={60}
        onClose={jest.fn()}
        onSignIn={jest.fn()}
      />,
    );
  });
  expect(JSON.stringify(tree.toJSON())).not.toContain('appleBilling.noPurchases');

  let resolvePendingRestore!: (value: {active: boolean; pending: boolean}) => void;
  (restoreApplePurchases as jest.Mock).mockImplementationOnce(
    () => new Promise(resolve => { resolvePendingRestore = resolve; }),
  );
  const activeRestoreButton = tree.root.findAllByType('Pressable').find((button: any) =>
    button.findAllByType('Text').some((text: any) => text.props.children === 'playBilling.restore'));
  await act(async () => {
    void activeRestoreButton.props.onPress();
  });
  await act(async () => {
    tree.update(
      <PlayBillingSheet
        visible
        uid="ios-user"
        active={false}
        freeTrialDays={7}
        freeDailyMinutes={60}
        onClose={jest.fn()}
        onSignIn={jest.fn()}
      />,
    );
  });
  await act(async () => {
    resolvePendingRestore({active: true, pending: false});
  });
  expect(JSON.stringify(tree.toJSON())).not.toContain('playBilling.activated');
  await act(async () => tree.unmount());
});
