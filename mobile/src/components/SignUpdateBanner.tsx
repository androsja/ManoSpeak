import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {useI18n} from '../i18n/I18n';

type Props = Readonly<{
  count: number;
  onReview: () => void;
  onDismiss: () => void;
  compact?: boolean;
}>;

/**
 * Dismissible reminder shown on Comunicar and Escuchar when published sign
 * updates are waiting to be downloaded from the sign library.
 */
export function SignUpdateBanner({count, onReview, onDismiss, compact = false}: Props) {
  const {t} = useI18n();
  if (count <= 0) return null;

  return (
    <View testID="sign-update-banner" style={[styles.card, compact && styles.cardCompact]}>
      <Pressable
        testID="sign-update-review"
        accessibilityRole="button"
        accessibilityLabel={t('listener.newSignsLabel', {count})}
        onPress={onReview}
        style={styles.reviewArea}
      >
        <View style={styles.copy}>
          <Text style={styles.title}>
            {t('listener.newSignsTitle', {count})}
          </Text>
          <Text style={styles.detail}>{t('listener.newSignsDetail')}</Text>
        </View>
        <Text style={styles.action}>{t('listener.download')}</Text>
      </Pressable>
      <Pressable
        testID="sign-update-dismiss"
        accessibilityRole="button"
        accessibilityLabel={t('listener.dismissNewSigns')}
        hitSlop={8}
        onPress={onDismiss}
        style={styles.dismissButton}
      >
        <Text accessible={false} style={styles.dismissText}>×</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    paddingLeft: 12,
    paddingRight: 6,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: '#15394B',
    borderWidth: 1,
    borderColor: '#16D9D1',
  },
  cardCompact: {
    marginTop: 0,
  },
  reviewArea: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  copy: {
    flex: 1,
  },
  title: {
    color: '#69DDD9',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  detail: {
    color: '#D8E1EC',
    marginTop: 3,
    fontSize: 11,
    fontWeight: '700',
    lineHeight: 15,
  },
  action: {
    minHeight: 36,
    color: '#07111F',
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: '#16D9D1',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.25,
    overflow: 'hidden',
    textAlignVertical: 'center',
  },
  dismissButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dismissText: {
    color: '#B8D6E3',
    fontSize: 20,
    fontWeight: '700',
    lineHeight: 22,
  },
});
