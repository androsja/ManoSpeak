import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {useI18n} from '../i18n/I18n';

export type VozualMode = 'learn' | 'speak' | 'listen';

type Props = {
  activeMode: VozualMode;
  onSelectMode: (mode: VozualMode) => void;
};

const TABS: Array<{
  id: VozualMode;
  icon: string;
  labelKey: 'nav.tab.learn' | 'nav.tab.speak' | 'nav.tab.listen';
}> = [
  {id: 'learn', icon: '🎓', labelKey: 'nav.tab.learn'},
  {id: 'speak', icon: '💬', labelKey: 'nav.tab.speak'},
  {id: 'listen', icon: '👂', labelKey: 'nav.tab.listen'},
];

export const ThreeModeTabBar: React.FC<Props> = ({activeMode, onSelectMode}) => {
  const {t} = useI18n();

  return (
    <View style={styles.container} testID="three-mode-tab-bar" accessibilityRole="tablist">
      {TABS.map(tab => {
        const selected = tab.id === activeMode;
        const label = t(tab.labelKey);
        return (
          <Pressable
            key={tab.id}
            testID={`three-mode-tab-${tab.id}`}
            accessibilityRole="tab"
            accessibilityState={{selected}}
            accessibilityLabel={label}
            style={[styles.tab, selected && styles.tabActive]}
            onPress={() => onSelectMode(tab.id)}>
            <Text style={styles.icon}>{tab.icon}</Text>
            <Text style={[styles.label, selected && styles.labelActive]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    backgroundColor: '#0B1222',
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 12,
  },
  tabActive: {
    backgroundColor: '#1E293B',
  },
  icon: {
    fontSize: 18,
    marginBottom: 2,
  },
  label: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
  },
  labelActive: {
    color: '#38BDF8',
    fontWeight: '700',
  },
});
