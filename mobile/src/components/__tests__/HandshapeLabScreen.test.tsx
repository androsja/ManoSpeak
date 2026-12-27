import React from 'react';
import renderer, {act} from 'react-test-renderer';
import {I18nProvider} from '../../i18n/I18n';
import type {InstalledSign} from '../../services/SignLanguageService';
import {HandshapeLabScreen} from '../HandshapeLabScreen';

jest.mock('../SkeletalAvatar', () => ({
  SkeletalAvatar: (props: Record<string, unknown>) => {
    const {View} = require('react-native');
    return <View testID="mock-handshape-avatar" {...props} />;
  },
}));

const SIGNS: InstalledSign[] = [
  {id: 'hola', gloss: 'HOLA', motionFormat: 'legacy-json-v2'} as InstalledSign,
  {id: 'gracias', gloss: 'GRACIAS', motionFormat: 'legacy-json-v2'} as InstalledSign,
];

describe('HandshapeLabScreen', () => {
  it('filters signs by posture, previews selected sign on avatar, and marks empty postures', async () => {
    const onClose = jest.fn();
    let tree: renderer.ReactTestRenderer;

    await act(async () => {
      tree = renderer.create(
        <I18nProvider>
          <HandshapeLabScreen installedSigns={SIGNS} onClose={onClose} />
        </I18nProvider>,
      );
    });

    act(() => tree!.root.findByProps({testID: 'handshape-sign-HOLA'}).props.onPress());
    expect(tree!.root.findByProps({testID: 'mock-handshape-avatar'}).props.clip).toBe('HOLA');

    act(() => tree!.root.findByProps({testID: 'handshape-posture-curved_c'}).props.onPress());
    expect(tree!.root.findByProps({testID: 'handshape-coming-soon'})).toBeDefined();

    act(() => tree!.root.findByProps({testID: 'handshape-close-button'}).props.onPress());
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
