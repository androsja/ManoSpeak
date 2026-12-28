import React from 'react';
import renderer, {act} from 'react-test-renderer';
import {I18nProvider} from '../../i18n/I18n';
import {SimpleModeTabBar} from '../SimpleModeTabBar';

describe('SimpleModeTabBar', () => {
  it('renders Comunicar, Escuchar, and Señas tabs and switches cleanly', async () => {
    const onSelectTab = jest.fn();
    let tree: renderer.ReactTestRenderer;

    await act(async () => {
      tree = renderer.create(
        <I18nProvider>
          <SimpleModeTabBar activeTab="listen" onSelectTab={onSelectTab} />
        </I18nProvider>,
      );
    });

    expect(tree!.root.findByProps({testID: 'simple-tab-listen'}).props.accessibilityState.selected).toBe(true);
    expect(tree!.root.findByProps({testID: 'simple-tab-speak'}).props.accessibilityState.selected).toBe(false);
    expect(tree!.root.findByProps({testID: 'simple-tab-signs'}).props.accessibilityState.selected).toBe(false);

    act(() => tree!.root.findByProps({testID: 'simple-tab-speak'}).props.onPress());
    expect(onSelectTab).toHaveBeenCalledWith('speak');

    act(() => tree!.root.findByProps({testID: 'simple-tab-signs'}).props.onPress());
    expect(onSelectTab).toHaveBeenCalledWith('signs');
  });
});
