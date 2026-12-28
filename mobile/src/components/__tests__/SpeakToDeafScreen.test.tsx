import React from 'react';
import renderer, {act} from 'react-test-renderer';
import {I18nProvider} from '../../i18n/I18n';
import type {InstalledPhrase, InstalledSign} from '../../services/SignLanguageService';
import {SpeakToDeafScreen} from '../SpeakToDeafScreen';

jest.mock('../SkeletalAvatar', () => ({
  SkeletalAvatar: (props: Record<string, unknown>) => {
    const {View} = require('react-native');
    return <View testID="mock-speak-avatar" {...props} />;
  },
}));

const SIGNS: InstalledSign[] = [
  {
    id: 'hola',
    gloss: 'HOLA',
    motionFormat: 'legacy-json-v2',
    speechAliases: ['hola'],
  } as InstalledSign,
  {
    id: 'gracias',
    gloss: 'GRACIAS',
    motionFormat: 'legacy-json-v2',
    speechAliases: ['gracias'],
  } as InstalledSign,
];

const PHRASES: InstalledPhrase[] = [
  {
    id: 'hola-gracias',
    spanish: 'Hola, gracias.',
    glossSequence: ['HOLA', 'GRACIAS'],
  } as InstalledPhrase,
];

describe('SpeakToDeafScreen', () => {
  it('plays quick phrases offline without mic and supports slow speed, repeat, and text fallback', async () => {
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(
        <I18nProvider>
          <SpeakToDeafScreen installedSigns={SIGNS} installedPhrases={PHRASES} />
        </I18nProvider>,
      );
    });

    act(() => {
      tree!.root.findByProps({testID: 'speak-quick-phrase-hola-gracias'}).props.onPress();
    });

    const avatar = tree!.root.findByProps({testID: 'mock-speak-avatar'});
    expect(avatar.props.clip).toBe('HOLA');
    expect(avatar.props.playbackSpeed).toBe(1);
    expect(avatar.props.continuePhrase).toBe(true);

    act(() => avatar.props.onClipEnd());
    expect(tree!.root.findByProps({testID: 'mock-speak-avatar'}).props.clip).toBe('GRACIAS');

    act(() => tree!.root.findByProps({testID: 'speak-speed-toggle'}).props.onPress());
    expect(tree!.root.findByProps({testID: 'mock-speak-avatar'}).props.playbackSpeed).toBe(0.5);

    act(() => tree!.root.findByProps({testID: 'speak-repeat-button'}).props.onPress());
    expect(tree!.root.findByProps({testID: 'mock-speak-avatar'}).props.clip).toBe('HOLA');

    act(() => {
      tree!.root.findByProps({testID: 'speak-text-input'}).props.onChangeText('palabra desconocida');
    });
    act(() => {
      tree!.root.findByProps({testID: 'speak-text-submit'}).props.onPress();
    });
    expect(tree!.root.findByProps({testID: 'speak-status-message'})).toBeDefined();
  });
});
