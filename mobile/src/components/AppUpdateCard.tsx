import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';

type Props = Readonly<{
  title: string;
  detail: string;
  actionLabel: string;
  disabled: boolean;
  onPress: () => void;
  onDismiss?: () => void;
  dismissLabel?: string;
  compact?: boolean;
}>;

export function AppUpdateCard({
  title,
  detail,
  actionLabel,
  disabled,
  onPress,
  onDismiss,
  dismissLabel,
  compact = false,
}: Props) {
  return (
    <View testID="app-update-card" style={[styles.card, compact && styles.cardCompact]}>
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
      {onDismiss && (
        <Pressable
          testID="app-update-dismiss"
          accessibilityRole="button"
          accessibilityLabel={dismissLabel}
          hitSlop={8}
          onPress={onDismiss}
          style={styles.dismissButton}
        >
          <Text accessible={false} style={styles.dismissText}>×</Text>
        </Pressable>
      )}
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
    gap: 8,
    justifyContent: 'space-between',
    marginTop: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  cardCompact: {
    marginTop: 0,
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
  dismissButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dismissText: {
    color: '#B8C9D9',
    fontSize: 20,
    fontWeight: '700',
    lineHeight: 22,
  },
});
