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
    expect(screen!.root.findAllByProps({testID: 'app-update-dismiss'})).toHaveLength(0);
    act(() => screen!.root.findByProps({testID: 'app-update-action'}).props.onPress());
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('renders a dismiss button when onDismiss is provided', () => {
    const onDismiss = jest.fn();
    let screen: renderer.ReactTestRenderer;
    act(() => {
      screen = renderer.create(
        <AppUpdateCard
          compact
          title="Nueva versión disponible"
          detail="Ya está disponible la versión 3.0.6."
          actionLabel="ACTUALIZAR"
          disabled={false}
          onPress={jest.fn()}
          onDismiss={onDismiss}
          dismissLabel="Ocultar aviso de actualización"
        />,
      );
    });

    act(() => screen!.root.findByProps({testID: 'app-update-dismiss'}).props.onPress());
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
