import React from 'react';
import {SkeletalAvatar} from '../SkeletalAvatar';
import {readInstalledSignPayload} from '../../services/SignLanguageService';

const {act, create} = require('react-test-renderer');
const injectedScripts: string[] = [];

jest.mock('react-native', () => ({
  Platform: {OS: 'ios'},
  Pressable: 'Pressable',
  StyleSheet: {create: <T,>(styles: T) => styles},
  Text: 'Text',
  View: 'View',
}));

jest.mock('react-native-fs', () => ({
  MainBundlePath: '/bundle',
}));

jest.mock('react-native-webview', () => {
  const ReactActual = require('react');
  const WebView = ReactActual.forwardRef((props: any, ref: any) => {
    ReactActual.useImperativeHandle(ref, () => ({
      injectJavaScript: (script: string) => {
        injectedScripts.push(script);
      },
      postMessage: jest.fn(),
      reload: jest.fn(),
    }));
    return ReactActual.createElement('WebView', props);
  });
  return {WebView};
});

jest.mock('../../services/SignLanguageService', () => ({
  readInstalledSignPayload: jest.fn(),
}));

const mockedReadPayload = readInstalledSignPayload as jest.MockedFunction<typeof readInstalledSignPayload>;

function samplePayload(label: string) {
  return {
    contentBase64: '',
    motionDocument: {
      fps: 30,
      frames: [
        {bodyHands: Array.from({length: 75}, () => [0, 0, 0]), face: [[0, 0, 0]]},
        {bodyHands: Array.from({length: 75}, () => [0.1, 0.2, 0]), face: [[0, 0, 0]]},
      ],
      avatarProfile: {activeHand: 'right', label},
    },
    avatarProfile: {activeHand: 'right', label},
  } as any;
}

describe('SkeletalAvatar queued sign preloading', () => {
  beforeEach(() => {
    injectedScripts.length = 0;
    mockedReadPayload.mockReset();
    mockedReadPayload.mockImplementation(async gloss => samplePayload(gloss));
  });

  it('preloads queued signs once and plays the preloaded follower without re-reading disk', async () => {
    let renderer: any;
    await act(async () => {
      renderer = create(
        <SkeletalAvatar
          clip="ÉL"
          playbackId={1}
          playbackSpeed={1}
          paused={false}
          continuePhrase={false}
          preloadClips={['OYENTE', 'BIEN']}
          installedSignsSignature="sig-1"
          avatarZoom={1}
          renderMode="rigged"
          onClipEnd={jest.fn()}
        />,
      );
    });

    const webView = renderer.root.findByType('WebView');
    await act(async () => {
      webView.props.onMessage({nativeEvent: {data: JSON.stringify({type: 'ready', riggedStatus: 'loaded', riggedAligned: true})}});
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockedReadPayload).toHaveBeenCalledWith('ÉL');
    expect(mockedReadPayload).toHaveBeenCalledWith('OYENTE');
    expect(mockedReadPayload).toHaveBeenCalledWith('BIEN');
    expect(injectedScripts.some(script => script.includes('window.installVozualMotionJson("OYENTE"'))).toBe(true);
    expect(injectedScripts.some(script => script.includes('window.preloadVozualClip?.("OYENTE")'))).toBe(true);
    expect(injectedScripts.some(script => script.includes('window.playVozualClip("ÉL", 1, 1, false, true)'))).toBe(true);
    expect(injectedScripts.some(script => script.includes('window.setVozualHasQueuedFollower?.(1, true)'))).toBe(true);

    const callsBeforeAdvance = mockedReadPayload.mock.calls.length;
    injectedScripts.length = 0;

    await act(async () => {
      renderer.update(
        <SkeletalAvatar
          clip="OYENTE"
          playbackId={2}
          playbackSpeed={1}
          paused={false}
          continuePhrase
          preloadClips={['BIEN']}
          installedSignsSignature="sig-1"
          avatarZoom={1}
          renderMode="rigged"
          onClipEnd={jest.fn()}
        />,
      );
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(mockedReadPayload).toHaveBeenCalledTimes(callsBeforeAdvance);
    expect(injectedScripts.some(script => script.includes('window.playVozualClip("OYENTE", 2, 1, true, true)'))).toBe(true);
    expect(injectedScripts.some(script => script.includes('window.installVozualMotionJson("OYENTE"'))).toBe(false);

    // Updating the installed library signature invalidates the WebView cache.
    await act(async () => {
      renderer.update(
        <SkeletalAvatar
          clip="OYENTE"
          playbackId={3}
          playbackSpeed={1}
          paused={false}
          continuePhrase={false}
          preloadClips={[]}
          installedSignsSignature="sig-2"
          avatarZoom={1}
          renderMode="rigged"
          onClipEnd={jest.fn()}
        />,
      );
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(mockedReadPayload).toHaveBeenCalledWith('OYENTE');
  });
});
