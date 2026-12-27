import React from 'react';
import renderer, {act} from 'react-test-renderer';
import {I18nProvider} from '../../i18n/I18n';
import {createEmptyLearningProgress} from '../../services/LearningProgressService';
import type {InstalledPhrase, InstalledSign} from '../../services/SignLanguageService';
import {LearnHomeScreen} from '../LearnHomeScreen';

const SIGNS: InstalledSign[] = [
  {
    id: 'hola',
    gloss: 'HOLA',
    categories: ['saludos_cortesia'],
    lexicalClass: 'fixed_expression',
    motionFormat: 'legacy-json-v2',
    speechAliases: ['hola'],
    publishedAt: new Date().toISOString(),
  } as InstalledSign & {publishedAt: string},
  {
    id: 'gracias',
    gloss: 'GRACIAS',
    categories: ['saludos_cortesia'],
    lexicalClass: 'fixed_expression',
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

describe('LearnHomeScreen', () => {
  it('renders dynamic units, novedades spotlight, daily challenge, and opens dictionary', async () => {
    const onStartLesson = jest.fn();
    const onOpenDictionary = jest.fn();
    const onOpenHandGuide = jest.fn();
    let tree: renderer.ReactTestRenderer;

    await act(async () => {
      tree = renderer.create(
        <I18nProvider>
          <LearnHomeScreen
            installedSigns={SIGNS}
            installedPhrases={PHRASES}
            progress={createEmptyLearningProgress()}
            hasAccount={false}
            onStartLesson={onStartLesson}
            onOpenDictionary={onOpenDictionary}
            onOpenHandGuide={onOpenHandGuide}
          />
        </I18nProvider>,
      );
    });

    expect(tree!.root.findByProps({testID: 'learn-novedades-card'})).toBeDefined();
    expect(tree!.root.findByProps({testID: 'learn-daily-card'})).toBeDefined();
    expect(tree!.root.findByProps({testID: 'learn-unit-unit-saludos'})).toBeDefined();

    act(() => tree!.root.findByProps({testID: 'learn-open-dictionary'}).props.onPress());
    expect(onOpenDictionary).toHaveBeenCalledTimes(1);

    act(() => tree!.root.findByProps({testID: 'learn-open-hand-guide'}).props.onPress());
    expect(onOpenHandGuide).toHaveBeenCalledTimes(1);

    act(() => tree!.root.findByProps({testID: 'learn-start-unit-saludos'}).props.onPress());
    expect(onStartLesson).toHaveBeenCalledTimes(1);
  });
});
