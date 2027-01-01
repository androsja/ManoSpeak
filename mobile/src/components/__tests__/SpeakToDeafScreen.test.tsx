import React from 'react';
import {DeviceEventEmitter, Keyboard, NativeModules, PermissionsAndroid, Platform} from 'react-native';
import renderer, {act} from 'react-test-renderer';
import {I18nProvider} from '../../i18n/I18n';
import type {InstalledPhrase, InstalledSign} from '../../services/SignLanguageService';
import {avatarZoomForStage, SpeakToDeafScreen} from '../SpeakToDeafScreen';

jest.mock('../../services/AndroidSpeechModelService', () => ({
  ensureAndroidSpeechModel: jest.fn(async () => undefined),
}));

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
    expect(avatar.props.playbackSpeed).toBe(2);
    expect(avatar.props.continuePhrase).toBe(true);

    act(() => avatar.props.onClipEnd());
    expect(tree!.root.findByProps({testID: 'mock-speak-avatar'}).props.clip).toBe('GRACIAS');

    await act(async () => {
      tree!.update(
        <I18nProvider>
          <SpeakToDeafScreen
            installedSigns={SIGNS}
            installedPhrases={PHRASES}
            playbackSpeed={1}
          />
        </I18nProvider>,
      );
    });
    expect(tree!.root.findByProps({testID: 'mock-speak-avatar'}).props.playbackSpeed).toBe(1);

    await act(async () => {
      tree!.update(
        <I18nProvider>
          <SpeakToDeafScreen
            installedSigns={SIGNS}
            installedPhrases={PHRASES}
            playbackSpeed={0.5}
          />
        </I18nProvider>,
      );
    });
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
    act(() => {
      tree!.unmount();
    });
  });

  it('shows listening banner until user finishes speaking on Android and plays recognized phrase', async () => {
    const previousOs = Platform.OS;
    Object.defineProperty(Platform, 'OS', {value: 'android', configurable: true});
    const startListeningService = jest.fn(async () => true);
    const finishListeningPhrase = jest.fn(async () => true);
    const stopListeningService = jest.fn(async () => true);
    const isListeningServiceReady = jest.fn(async () => true);
    NativeModules.VozualPictureInPicture = {
      startListeningService,
      finishListeningPhrase,
      stopListeningService,
      isListeningServiceReady,
    };
    jest
      .spyOn(PermissionsAndroid, 'request')
      .mockResolvedValueOnce(PermissionsAndroid.RESULTS.GRANTED);

    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(
        <I18nProvider>
          <SpeakToDeafScreen installedSigns={SIGNS} installedPhrases={PHRASES} />
        </I18nProvider>,
      );
    });

    await act(async () => {
      await tree!.root.findByProps({testID: 'speak-mic-button'}).props.onPress();
    });

    expect(startListeningService).toHaveBeenCalledTimes(1);
    expect(tree!.root.findByProps({testID: 'speak-listening-banner'})).toBeDefined();

    act(() => {
      DeviceEventEmitter.emit('onVozualPipSpeechEvent', {
        type: 'partialResults',
        value: ['hola'],
      });
    });
    expect(tree!.root.findByProps({testID: 'speak-partial-text'}).props.children).toContain('hola');

    await act(async () => {
      await tree!.root.findByProps({testID: 'speak-mic-button'}).props.onPress();
    });
    expect(finishListeningPhrase).toHaveBeenCalledTimes(1);

    act(() => {
      DeviceEventEmitter.emit('onVozualPipSpeechEvent', {
        type: 'results',
        value: ['Hola, gracias.'],
      });
    });

    expect(stopListeningService).toHaveBeenCalled();
    expect(tree!.root.findByProps({testID: 'mock-speak-avatar'}).props.clip).toBe('HOLA');
    act(() => {
      tree!.unmount();
    });
    Object.defineProperty(Platform, 'OS', {value: previousOs, configurable: true});
  });

  it('adds bottom keyboard overlap padding on Android and dismisses keyboard on submit', async () => {
    const previousOs = Platform.OS;
    Object.defineProperty(Platform, 'OS', {value: 'android', configurable: true});
    const listeners: Record<string, (event: {endCoordinates: {height: number; screenY: number}}) => void> = {};
    const addListenerSpy = jest.spyOn(Keyboard, 'addListener').mockImplementation(((
      eventName: string,
      callback: (event: {endCoordinates: {height: number; screenY: number}}) => void,
    ) => {
      listeners[eventName] = callback;
      return {remove: jest.fn()};
    }) as typeof Keyboard.addListener);
    const dismissSpy = jest.spyOn(Keyboard, 'dismiss').mockImplementation(jest.fn());

    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(
        <I18nProvider>
          <SpeakToDeafScreen installedSigns={SIGNS} installedPhrases={PHRASES} />
        </I18nProvider>,
      );
    });

    const root = tree!.root.findByProps({testID: 'speak-to-deaf-screen'});
    root.instance.measureInWindow = (
      cb: (x: number, y: number, width: number, height: number) => void,
    ) => cb(0, 40, 411, 790);

    act(() => {
      listeners.keyboardDidShow?.({endCoordinates: {height: 320, screenY: 600}});
    });
    expect(root.props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({paddingBottom: 230})]),
    );
    expect(tree!.root.findAllByProps({testID: 'speak-mic-button'})).toHaveLength(0);

    act(() => {
      tree!.root.findByProps({testID: 'speak-dismiss-keyboard-area'}).props.onPress();
    });
    expect(dismissSpy).toHaveBeenCalledTimes(1);

    act(() => {
      tree!.root.findByProps({testID: 'speak-text-input'}).props.onChangeText('hola');
    });
    act(() => {
      tree!.root.findByProps({testID: 'speak-text-submit'}).props.onPress();
    });
    expect(dismissSpy).toHaveBeenCalledTimes(2);

    act(() => {
      listeners.keyboardDidHide?.({endCoordinates: {height: 0, screenY: 923}});
    });
    expect(tree!.root.findByProps({testID: 'speak-mic-button'})).toBeDefined();

    addListenerSpy.mockRestore();
    dismissSpy.mockRestore();
    act(() => {
      tree!.unmount();
    });
    Object.defineProperty(Platform, 'OS', {value: previousOs, configurable: true});
  });

  it('shows shuffle button only when more than 3 phrases are playable and rotates without repeats', async () => {
    let smallTree: renderer.ReactTestRenderer;
    await act(async () => {
      smallTree = renderer.create(
        <I18nProvider>
          <SpeakToDeafScreen installedSigns={SIGNS} installedPhrases={PHRASES} />
        </I18nProvider>,
      );
    });
    expect(
      smallTree!.root.findAllByProps({testID: 'speak-shuffle-quick-phrases'}),
    ).toHaveLength(0);

    const manyPhrases: InstalledPhrase[] = [1, 2, 3, 4, 5, 6].map(num => ({
      id: `phrase-${num}`,
      spanish: `Frase ${num}`,
      glossSequence: ['HOLA', 'GRACIAS'],
    } as InstalledPhrase));

    let largeTree: renderer.ReactTestRenderer;
    await act(async () => {
      largeTree = renderer.create(
        <I18nProvider>
          <SpeakToDeafScreen installedSigns={SIGNS} installedPhrases={manyPhrases} />
        </I18nProvider>,
      );
    });

    expect(
      largeTree!.root.findAllByProps({testID: 'speak-controls-bar'}),
    ).toHaveLength(0);

    const firstQuickChip = largeTree!.root.findAll(
      el => String(el.props.testID ?? '').startsWith('speak-quick-phrase-'),
    )[0];
    act(() => {
      firstQuickChip.props.onPress();
    });

    const quickCard = largeTree!.root.findByProps({testID: 'speak-quick-phrases-card'});
    const controlsBar = largeTree!.root.findByProps({testID: 'speak-controls-bar'});
    expect(quickCard.props.style).toEqual(
      expect.objectContaining({overflow: 'hidden'}),
    );
    expect(
      quickCard.findAll(el => el.props.testID === 'speak-controls-bar'),
    ).toHaveLength(0);
    expect(
      controlsBar.findAll(el => el.props.testID === 'speak-quick-phrases-card'),
    ).toHaveLength(0);
    expect(
      quickCard.findAll(el => String(el.props.testID ?? '').startsWith('speak-quick-phrase-')).length,
    ).toBeGreaterThan(0);

    const shuffleBtn = largeTree!.root.findByProps({testID: 'speak-shuffle-quick-phrases'});
    const visibleIds = (node: renderer.ReactTestRenderer) =>
      Array.from(
        new Set(
          node.root
            .findAll(el => String(el.props.testID ?? '').startsWith('speak-quick-phrase-'))
            .map(el => el.props.testID as string),
        ),
      );

    const initialBatch = visibleIds(largeTree!);
    expect(initialBatch).toHaveLength(3);

    act(() => {
      shuffleBtn.props.onPress();
    });
    const nextBatch = visibleIds(largeTree!);
    expect(nextBatch).toHaveLength(3);
    for (const id of nextBatch) {
      expect(initialBatch).not.toContain(id);
    }
    act(() => {
      smallTree!.unmount();
      largeTree!.unmount();
    });
  });

  it('auto-dismisses no-match status messages after 4 seconds and clears on edit or dismiss', async () => {
    jest.useFakeTimers();
    let tree: renderer.ReactTestRenderer;
    try {
      await act(async () => {
        tree = renderer.create(
          <I18nProvider>
            <SpeakToDeafScreen installedSigns={SIGNS} installedPhrases={PHRASES} />
          </I18nProvider>,
        );
      });

      const input = tree!.root.findByProps({testID: 'speak-text-input'});
      const submit = () => tree!.root.findByProps({testID: 'speak-text-submit'});

      act(() => {
        input.props.onChangeText('palabra sin sena disponible');
      });
      act(() => {
        submit().props.onPress();
      });

      const statusText = tree!.root.findByProps({testID: 'speak-status-message'});
      expect(String(statusText.props.children)).not.toContain('instaladas');

      act(() => {
        jest.advanceTimersByTime(3999);
      });
      expect(tree!.root.findAllByProps({testID: 'speak-status-message'}).length).toBeGreaterThan(0);

      act(() => {
        jest.advanceTimersByTime(1);
      });
      expect(tree!.root.findAllByProps({testID: 'speak-status-message'})).toHaveLength(0);

      // Re-trigger and confirm typing clears it immediately without waiting 4s.
      act(() => {
        submit().props.onPress();
      });
      expect(tree!.root.findAllByProps({testID: 'speak-status-message'}).length).toBeGreaterThan(0);
      act(() => {
        tree!.root.findByProps({testID: 'speak-text-input'}).props.onChangeText('otra');
      });
      expect(tree!.root.findAllByProps({testID: 'speak-status-message'})).toHaveLength(0);

      // Re-trigger and confirm tapping dismiss clears it immediately.
      act(() => {
        submit().props.onPress();
      });
      expect(tree!.root.findAllByProps({testID: 'speak-status-message'}).length).toBeGreaterThan(0);
      act(() => {
        tree!.root.findByProps({testID: 'speak-status-dismiss'}).props.onPress();
      });
      expect(tree!.root.findAllByProps({testID: 'speak-status-message'})).toHaveLength(0);

      act(() => {
        tree!.unmount();
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it('renders the dismissible sign update banner on Comunicar and forwards review/dismiss', async () => {
    const onReviewSignUpdates = jest.fn();
    const onDismissSignUpdates = jest.fn();
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(
        <I18nProvider>
          <SpeakToDeafScreen
            installedSigns={SIGNS}
            installedPhrases={PHRASES}
            availableSignChangeCount={2}
            onReviewSignUpdates={onReviewSignUpdates}
            onDismissSignUpdates={onDismissSignUpdates}
          />
        </I18nProvider>,
      );
    });

    act(() => tree!.root.findByProps({testID: 'sign-update-review'}).props.onPress());
    expect(onReviewSignUpdates).toHaveBeenCalledTimes(1);

    act(() => tree!.root.findByProps({testID: 'sign-update-dismiss'}).props.onPress());
    expect(onDismissSignUpdates).toHaveBeenCalledTimes(1);

    act(() => {
      tree!.unmount();
    });
  });

  it('gives the stage to the avatar after the first phrase and keeps mic and text side by side', async () => {
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(
        <I18nProvider>
          <SpeakToDeafScreen installedSigns={SIGNS} installedPhrases={PHRASES} />
        </I18nProvider>,
      );
    });
    const root = tree!.root;
    const count = (testID: string) => root.findAllByProps({testID}).length;
    const title = 'Hablarle a una persona sorda';
    const titles = () => root.findAll(node => node.props.children === title).length;

    expect(titles()).toBeGreaterThan(0);
    expect(count('speak-text-submit')).toBe(0);

    act(() => root.findByProps({testID: 'speak-quick-phrase-hola-gracias'}).props.onPress());
    expect(titles()).toBe(0);
    // The caption shows the phrase, so the input does not repeat it.
    expect(root.findByProps({testID: 'speak-text-input'}).props.value).toBe('');
    expect(count('speak-mic-button')).toBeGreaterThan(0);

    act(() => root.findByProps({testID: 'speak-gloss-bar'}).props.onPress());
    expect(root.findByProps({testID: 'speak-text-input'}).props.value).not.toBe('');
    expect(count('speak-text-submit')).toBeGreaterThan(0);
    expect(count('speak-mic-button')).toBeGreaterThan(0);

    act(() => {
      tree!.unmount();
    });
  });

  it('zooms out on tall stages so wide signs keep both hands visible', () => {
    expect(avatarZoomForStage(1002, 729)).toBe(1);
    const zoom = avatarZoomForStage(1080, 1539);
    expect(zoom).toBeLessThan(0.7);
    expect(zoom * 1539).toBeGreaterThan(729 * 1.3);
    expect(avatarZoomForStage(0, 0)).toBe(1);
  });
});
