import React from 'react';
import renderer, {act} from 'react-test-renderer';
import {I18nProvider} from '../../i18n/I18n';
import {ThreeModeTabBar} from '../ThreeModeTabBar';

describe('ThreeModeTabBar', () => {
  it('renders all 3 modes and switches cleanly on tap', async () => {
    const onSelectMode = jest.fn();
    let tree: renderer.ReactTestRenderer;

    await act(async () => {
      tree = renderer.create(
        <I18nProvider>
          <ThreeModeTabBar activeMode="learn" onSelectMode={onSelectMode} />
        </I18nProvider>,
      );
    });

    const learnTab = tree!.root.findByProps({testID: 'three-mode-tab-learn'});
    const speakTab = tree!.root.findByProps({testID: 'three-mode-tab-speak'});
    const listenTab = tree!.root.findByProps({testID: 'three-mode-tab-listen'});

    expect(learnTab.props.accessibilityState.selected).toBe(true);
    expect(speakTab.props.accessibilityState.selected).toBe(false);
    expect(listenTab.props.accessibilityState.selected).toBe(false);

    act(() => speakTab.props.onPress());
    expect(onSelectMode).toHaveBeenCalledWith('speak');

    act(() => listenTab.props.onPress());
    expect(onSelectMode).toHaveBeenCalledWith('listen');
  });
});
