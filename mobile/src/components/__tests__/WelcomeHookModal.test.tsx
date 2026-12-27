import React from 'react';
import renderer, {act} from 'react-test-renderer';
import {I18nProvider} from '../../i18n/I18n';
import {WelcomeHookModal} from '../WelcomeHookModal';

jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/tmp',
  readFile: jest.fn(async () => {
    throw new Error('not found');
  }),
  writeFile: jest.fn(async () => undefined),
}));

jest.mock('../SkeletalAvatar', () => ({
  SkeletalAvatar: (props: Record<string, unknown>) => {
    const {View} = require('react-native');
    return <View testID="mock-welcome-avatar" {...props} />;
  },
}));

describe('WelcomeHookModal', () => {
  it('animates HOLA on the avatar, routes mode choices, and allows skipping without permission prompts', async () => {
    const onSelectMode = jest.fn();
    const onSkip = jest.fn();
    let tree: renderer.ReactTestRenderer;

    await act(async () => {
      tree = renderer.create(
        <I18nProvider>
          <WelcomeHookModal visible onSelectMode={onSelectMode} onSkip={onSkip} />
        </I18nProvider>,
      );
    });

    const avatar = tree!.root.findByProps({testID: 'mock-welcome-avatar'});
    expect(avatar.props.clip).toBe('HOLA');
    expect(avatar.props.renderMode).toBe('rigged');
    expect(avatar.props.paused).toBe(false);

    act(() => tree!.root.findByProps({testID: 'welcome-choice-learn'}).props.onPress());
    expect(onSelectMode).toHaveBeenCalledWith('learn');

    act(() => tree!.root.findByProps({testID: 'welcome-choice-speak'}).props.onPress());
    expect(onSelectMode).toHaveBeenCalledWith('speak');

    act(() => tree!.root.findByProps({testID: 'welcome-choice-listen'}).props.onPress());
    expect(onSelectMode).toHaveBeenCalledWith('listen');

    act(() => tree!.root.findByProps({testID: 'welcome-hook-skip'}).props.onPress());
    expect(onSkip).toHaveBeenCalledTimes(1);
  });
});
