import React from 'react';
import renderer, {act} from 'react-test-renderer';
import {I18nProvider} from '../../i18n/I18n';
import type {LearningLesson} from '../../services/LearningCurriculumService';
import {LessonPlayerScreen} from '../LessonPlayerScreen';

jest.mock('../SkeletalAvatar', () => ({
  SkeletalAvatar: (props: Record<string, unknown>) => {
    const {View} = require('react-native');
    return <View testID="mock-lesson-avatar" {...props} />;
  },
}));

const LESSON: LearningLesson = {
  id: 'unit-saludos-l1',
  unitId: 'unit-saludos',
  titleKey: 'Lección 1',
  glosses: ['HOLA', 'GRACIAS'],
  exercises: [
    {
      id: 'ex-discover',
      type: 'discover',
      promptSpanish: 'Hola',
      targetGloss: 'HOLA',
      glossSequence: ['HOLA'],
      facialCue: 'Sonrisa suave',
    },
    {
      id: 'ex-rec',
      type: 'recognize_meaning',
      promptSpanish: 'Hola',
      targetGloss: 'HOLA',
      glossSequence: ['HOLA'],
      options: ['Hola', 'Gracias'],
    },
    {
      id: 'ex-seq',
      type: 'build_sequence',
      promptSpanish: 'Hola, gracias.',
      targetGloss: 'HOLA',
      glossSequence: ['HOLA', 'GRACIAS'],
    },
    {
      id: 'ex-pairs',
      type: 'match_pairs',
      promptSpanish: 'Une cada seña',
      targetGloss: 'HOLA',
      glossSequence: ['HOLA', 'GRACIAS'],
      pairs: [
        {gloss: 'HOLA', spanish: 'Hola'},
        {gloss: 'GRACIAS', spanish: 'Gracias'},
      ],
    },
  ],
};

describe('LessonPlayerScreen', () => {
  it('completes all 4 exercise types with non-punitive retry on mistakes', async () => {
    const onComplete = jest.fn();
    let tree: renderer.ReactTestRenderer;

    await act(async () => {
      tree = renderer.create(
        <I18nProvider>
          <LessonPlayerScreen lesson={LESSON} onComplete={onComplete} onClose={jest.fn()} />
        </I18nProvider>,
      );
    });

    // 1. Discover (with facial cue)
    expect(tree!.root.findByProps({testID: 'lesson-facial-cue'})).toBeDefined();
    act(() => tree!.root.findByProps({testID: 'lesson-primary-action'}).props.onPress());

    // 2. Recognize meaning (wrong first -> non-punitive retry queued -> later passes)
    act(() => tree!.root.findByProps({testID: 'lesson-option-1'}).props.onPress());
    act(() => tree!.root.findByProps({testID: 'lesson-primary-action'}).props.onPress());
    expect(tree!.root.findByProps({testID: 'lesson-feedback'}).props.children).toContain('Casi');
    act(() => tree!.root.findByProps({testID: 'lesson-primary-action'}).props.onPress());

    // 3. Build sequence
    // Sorted bank: ['GRACIAS', 'HOLA'] -> tap index 1 ('HOLA') then index 0 ('GRACIAS')
    act(() => tree!.root.findByProps({testID: 'lesson-seq-chip-1'}).props.onPress());
    act(() => tree!.root.findByProps({testID: 'lesson-seq-chip-0'}).props.onPress());
    act(() => tree!.root.findByProps({testID: 'lesson-primary-action'}).props.onPress());
    act(() => tree!.root.findByProps({testID: 'lesson-primary-action'}).props.onPress());

    // 4. Match pairs
    act(() => tree!.root.findByProps({testID: 'lesson-pair-gloss-HOLA'}).props.onPress());
    act(() => tree!.root.findByProps({testID: 'lesson-pair-spanish-HOLA'}).props.onPress());
    act(() => tree!.root.findByProps({testID: 'lesson-pair-gloss-GRACIAS'}).props.onPress());
    act(() => tree!.root.findByProps({testID: 'lesson-pair-spanish-GRACIAS'}).props.onPress());
    act(() => tree!.root.findByProps({testID: 'lesson-primary-action'}).props.onPress());

    // 5. Queued retry of recognize_meaning -> answer 'Hola' (index 0)
    act(() => tree!.root.findByProps({testID: 'lesson-option-0'}).props.onPress());
    act(() => tree!.root.findByProps({testID: 'lesson-primary-action'}).props.onPress());
    act(() => tree!.root.findByProps({testID: 'lesson-primary-action'}).props.onPress());

    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete.mock.calls[0][0].builtPhrase).toBe(true);
  });
});
