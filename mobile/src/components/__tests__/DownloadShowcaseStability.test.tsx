const mockViewUnmounted = jest.fn();

jest.mock('react-native', () => {
  const ReactActual = jest.requireActual('react');
  const View = ({children}: {children?: unknown}) => {
    ReactActual.useEffect(() => () => mockViewUnmounted(), []);
    return children ?? null;
  };
  const animation = () => ({start: jest.fn(), stop: jest.fn()});
  return {
    ActivityIndicator: 'ActivityIndicator',
    Alert: {alert: jest.fn()},
    Animated: {
      Value: jest.fn(() => ({interpolate: jest.fn()})),
      View: 'Animated.View',
      loop: jest.fn(animation),
      sequence: jest.fn(animation),
      timing: jest.fn(animation),
    },
    BackHandler: {addEventListener: jest.fn()},
    Easing: {inOut: jest.fn(), out: jest.fn(), ease: jest.fn()},
    FlatList: 'FlatList',
    Platform: {OS: 'android'},
    Pressable: 'Pressable',
    ScrollView: 'ScrollView',
    StyleSheet: {create: (styles: unknown) => styles},
    Text: 'Text',
    TextInput: 'TextInput',
    TouchableOpacity: 'TouchableOpacity',
    View,
  };
});
jest.mock('../../services/SignLanguageService', () => ({}));
jest.mock('../../services/AndroidSpeechModelService', () => ({ensureAndroidSpeechModel: jest.fn()}));
jest.mock('../../services/SignPreviewUsageService', () => ({
  loadSignPreviewUsage: jest.fn(),
  recordSignPreviewPlayback: jest.fn(),
}));
jest.mock('../../services/UsageMeterService', () => ({millisecondsUntilNextUsageDay: jest.fn()}));
jest.mock('../SignPreviewModal', () => ({SignPreviewModal: () => null}));

import React from 'react';
import renderer, {act} from 'react-test-renderer';
import {ModernDownloadShowcase} from '../SignLanguageLibraryScreen';

const showcase = (voiceProgress: number, recentGlosses: string[]) => (
  <ModernDownloadShowcase
    signsProgress={voiceProgress / 100}
    signsDone={false}
    voiceProgress={voiceProgress}
    voiceDone={false}
    finalizing={false}
    recentGlosses={recentGlosses}
    t={(key, params) => `${key} ${JSON.stringify(params ?? {})}`}
  />
);

describe('ModernDownloadShowcase', () => {
  it('updates voice progress and recent signs without remounting native rows', () => {
    let screen: renderer.ReactTestRenderer;
    act(() => { screen = renderer.create(showcase(12, ['ABUELO', 'ADULTO', 'AGOSTO', 'AGUA'])); });
    act(() => { screen.update(showcase(13, ['ADULTO', 'AGOSTO', 'AGUA', 'AMIGO'])); });
    act(() => { screen.update(showcase(14, ['AGOSTO', 'AGUA', 'AMIGO', 'ANCIANO'])); });

    expect(mockViewUnmounted).not.toHaveBeenCalled();
    const output = JSON.stringify(screen!.toJSON());
    expect(output).toContain('ANCIANO');
    expect(output).not.toContain('ABUELO');
    act(() => screen!.unmount());
  });
});
