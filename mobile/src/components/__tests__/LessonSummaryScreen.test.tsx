import React from 'react';
import renderer, {act} from 'react-test-renderer';
import {I18nProvider} from '../../i18n/I18n';
import {LessonSummaryScreen} from '../LessonSummaryScreen';

describe('LessonSummaryScreen', () => {
  it('renders summary stats and forwards Speak and Back actions', async () => {
    const onUseInSpeak = jest.fn();
    const onBackToLearn = jest.fn();
    let tree: renderer.ReactTestRenderer;

    await act(async () => {
      tree = renderer.create(
        <I18nProvider>
          <LessonSummaryScreen
            practicedCount={4}
            streakDays={3}
            onUseInSpeak={onUseInSpeak}
            onBackToLearn={onBackToLearn}
          />
        </I18nProvider>,
      );
    });

    expect(tree!.root.findByProps({testID: 'lesson-summary-screen'})).toBeDefined();
    act(() => tree!.root.findByProps({testID: 'summary-use-in-speak'}).props.onPress());
    expect(onUseInSpeak).toHaveBeenCalledTimes(1);

    act(() => tree!.root.findByProps({testID: 'summary-back-to-learn'}).props.onPress());
    expect(onBackToLearn).toHaveBeenCalledTimes(1);
  });
});
