import React, {useEffect, useRef} from 'react';
import {ScrollView, StyleSheet, Text, View} from 'react-native';
import {useI18n} from '../i18n/I18n';

export type SpeechPlaybackPosition = {
  words: readonly string[];
  activeIndex: number | null;
};

/** Follows actual avatar playback, including separate repeated occurrences. */
export function SpeechPlaybackProgress({words, activeIndex}: SpeechPlaybackPosition) {
  const {t} = useI18n();
  const scrollView = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const wordPositions = useRef(new Map<number, number>());
  const activeWord = activeIndex === null ? undefined : words[activeIndex];

  useEffect(() => {
    if (activeIndex === null) return;
    const x = wordPositions.current.get(activeIndex);
    if (x !== undefined) scrollView.current?.scrollTo({x: Math.max(0, x - 60), animated: true});
  }, [activeIndex]);

  const label = activeWord
    ? t('listener.playbackProgress', {word: activeWord, current: (activeIndex ?? 0) + 1, total: words.length})
    : t('listener.signSequence');

  return (
    <View style={styles.container} testID="speech-playback-progress">
      <Text style={styles.label} accessibilityLiveRegion="polite">{label}</Text>
      <ScrollView ref={scrollView} horizontal showsHorizontalScrollIndicator={false}>
        <View style={styles.words}>
          {words.length === 0 && <Text style={styles.word}>—</Text>}
          {words.map((word, index) => {
            const active = index === activeIndex;
            return (
              <Text
                key={`${index}-${word}`}
                testID={`speech-playback-word-${index}`}
                accessibilityState={{selected: active}}
                style={[styles.word, active && styles.activeWord]}
                onLayout={event => {
                  const x = event.nativeEvent.layout.x;
                  wordPositions.current.set(index, x);
                  if (active) scrollView.current?.scrollTo({x: Math.max(0, x - 60), animated: true});
                }}
              >{word}</Text>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {marginTop: 5, borderTopWidth: 1, borderTopColor: '#31506A', paddingTop: 5},
  label: {color: '#D8E1EC', fontSize: 11, lineHeight: 16, textAlign: 'center'},
  words: {flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 3},
  word: {color: '#D8E1EC', fontSize: 13, lineHeight: 20, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5},
  activeWord: {color: '#16D9D1', backgroundColor: '#15394B', fontWeight: '900', textDecorationLine: 'underline'},
});
