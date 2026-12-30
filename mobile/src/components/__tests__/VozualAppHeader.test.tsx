import React from 'react';
import renderer, {act} from 'react-test-renderer';
import {I18nProvider} from '../../i18n/I18n';
import {VozualAppHeader} from '../VozualAppHeader';

describe('VozualAppHeader', () => {
  it('opens the shared speed picker and fires notifications and settings actions', async () => {
    const onSelectPlaybackSpeed = jest.fn();
    const onOpenNotificationInbox = jest.fn();
    const onOpenSettings = jest.fn();

    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(
        <I18nProvider>
          <VozualAppHeader
            playbackSpeed={2}
            onSelectPlaybackSpeed={onSelectPlaybackSpeed}
            showNotifications
            notificationUnreadCount={3}
            onOpenNotificationInbox={onOpenNotificationInbox}
            appUpdateAvailable
            onOpenSettings={onOpenSettings}
          />
        </I18nProvider>,
      );
    });

    const speedBtn = tree!.root.findByProps({testID: 'app-speed-button'});
    expect(speedBtn.props.accessibilityState.expanded).toBe(false);

    act(() => {
      speedBtn.props.onPress();
    });
    expect(tree!.root.findByProps({testID: 'app-speed-button'}).props.accessibilityState.expanded).toBe(true);
    expect(tree!.root.findByProps({testID: 'app-speed-picker'})).toBeDefined();
    expect(tree!.root.findByProps({testID: 'app-speed-option-2'}).props.accessibilityState.selected).toBe(true);

    act(() => {
      tree!.root.findByProps({testID: 'app-speed-option-0.5'}).props.onPress();
    });
    expect(onSelectPlaybackSpeed).toHaveBeenCalledWith(0.5);
    expect(tree!.root.findByProps({testID: 'app-speed-button'}).props.accessibilityState.expanded).toBe(false);

    act(() => {
      tree!.root.findByProps({testID: 'app-notification-inbox-button'}).props.onPress();
    });
    expect(onOpenNotificationInbox).toHaveBeenCalledTimes(1);

    expect(tree!.root.findByProps({testID: 'app-settings-update-dot'})).toBeDefined();
    act(() => {
      tree!.root.findByProps({testID: 'app-settings-button'}).props.onPress();
    });
    expect(onOpenSettings).toHaveBeenCalledTimes(1);

    act(() => {
      tree!.unmount();
    });
  });
});
