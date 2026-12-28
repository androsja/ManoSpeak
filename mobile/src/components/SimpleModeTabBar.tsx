import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {useI18n} from '../i18n/I18n';

export type SimpleVozualTab = 'speak' | 'listen' | 'signs';

type Props = {
  activeTab: SimpleVozualTab;
  onSelectTab: (tab: SimpleVozualTab) => void;
};

const TABS: Array<{
  id: SimpleVozualTab;
  icon: string;
  labelKey: 'nav.tab.speak' | 'nav.tab.listen' | 'nav.tab.signs';
}> = [
  {id: 'speak', icon: '💬', labelKey: 'nav.tab.speak'},
  {id: 'listen', icon: '👂', labelKey: 'nav.tab.listen'},
  {id: 'signs', icon: '📖', labelKey: 'nav.tab.signs'},
];

export const SimpleModeTabBar: React.FC<Props> = ({activeTab, onSelectTab}) => {
  const {t} = useI18n();

  return (
    <View style={styles.container} testID="simple-mode-tab-bar" accessibilityRole="tablist">
      {TABS.map(tab => {
        const selected = tab.id === activeTab;
        const label = t(tab.labelKey);
        return (
          <Pressable
            key={tab.id}
            testID={`simple-tab-${tab.id}`}
            accessibilityRole="tab"
            accessibilityState={{selected}}
            accessibilityLabel={label}
            style={[styles.tab, selected && styles.tabActive]}
            onPress={() => onSelectTab(tab.id)}>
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
