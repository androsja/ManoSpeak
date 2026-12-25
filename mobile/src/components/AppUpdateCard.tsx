import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';

type Props = Readonly<{
  title: string;
  detail: string;
  actionLabel: string;
  disabled: boolean;
  onPress: () => void;
}>;

export function AppUpdateCard({title, detail, actionLabel, disabled, onPress}: Props) {
  return (
    <View testID="app-update-card" style={styles.card}>
      <View style={styles.copy}>
        <Text accessibilityRole="header" style={styles.title}>{title}</Text>
        <Text style={styles.detail}>{detail}</Text>
      </View>
      <Pressable
        testID="app-update-action"
        accessibilityRole="button"
        accessibilityState={{disabled}}
        disabled={disabled}
        onPress={onPress}
        style={[styles.action, disabled && styles.actionDisabled]}
      >
        <Text style={styles.actionText}>{actionLabel}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    backgroundColor: '#0C2234',
    borderColor: '#16D9D1',
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
    marginTop: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  copy: {flex: 1, gap: 4},
  title: {color: '#F4FAFC', fontSize: 13, fontWeight: '800'},
  detail: {color: '#B8C9D9', fontSize: 11, lineHeight: 16},
  action: {
    alignItems: 'center',
    backgroundColor: '#16D9D1',
    borderRadius: 10,
    justifyContent: 'center',
    minHeight: 38,
    paddingHorizontal: 12,
  },
  actionDisabled: {opacity: 0.65},
  actionText: {color: '#07111F', fontSize: 10, fontWeight: '900', textAlign: 'center'},
});
