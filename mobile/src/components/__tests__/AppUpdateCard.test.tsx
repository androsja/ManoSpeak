import React from 'react';
import renderer, {act} from 'react-test-renderer';
import {AppUpdateCard} from '../AppUpdateCard';

describe('AppUpdateCard', () => {
  it('shows a non-blocking update action and forwards the user tap', () => {
    const onPress = jest.fn();
    let screen: renderer.ReactTestRenderer;
    act(() => {
      screen = renderer.create(
        <AppUpdateCard
          title="Nueva versión disponible"
          detail="Puedes seguir usando VOZUAL mientras se descarga."
          actionLabel="ACTUALIZAR"
          disabled={false}
          onPress={onPress}
        />,
      );
    });

    expect(screen!.root.findByProps({testID: 'app-update-card'})).toBeDefined();
    expect(screen!.root.findByProps({testID: 'app-update-action'}).props.accessibilityState.disabled).toBe(false);
    act(() => screen!.root.findByProps({testID: 'app-update-action'}).props.onPress());
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
