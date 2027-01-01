import React from 'react';
import renderer, {act} from 'react-test-renderer';
import {I18nProvider} from '../../i18n/I18n';
import {SignUpdateBanner} from '../SignUpdateBanner';

describe('SignUpdateBanner', () => {
  it('renders nothing when there are no pending sign updates', async () => {
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(
        <I18nProvider>
          <SignUpdateBanner count={0} onReview={jest.fn()} onDismiss={jest.fn()} />
        </I18nProvider>,
      );
    });

    expect(tree!.toJSON()).toBeNull();
  });

  it('forwards review and dismiss actions when updates are pending', async () => {
    const onReview = jest.fn();
    const onDismiss = jest.fn();
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(
        <I18nProvider>
          <SignUpdateBanner count={3} onReview={onReview} onDismiss={onDismiss} />
        </I18nProvider>,
      );
    });

    expect(tree!.root.findByProps({testID: 'sign-update-banner'})).toBeDefined();
    act(() => tree!.root.findByProps({testID: 'sign-update-review'}).props.onPress());
    expect(onReview).toHaveBeenCalledTimes(1);

    act(() => tree!.root.findByProps({testID: 'sign-update-dismiss'}).props.onPress());
    expect(onDismiss).toHaveBeenCalledTimes(1);

    act(() => {
      tree!.unmount();
    });
  });
});
