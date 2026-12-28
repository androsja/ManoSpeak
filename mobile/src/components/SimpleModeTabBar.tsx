import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {useI18n} from '../i18n/I18n';
import {ListenTabIcon, SignsTabIcon, SpeakTabIcon} from './TabIcons';

export type SimpleVozualTab = 'speak' | 'listen' | 'signs';

type Props = {
  activeTab: SimpleVozualTab;
  onSelectTab: (tab: SimpleVozualTab) => void;
};

const TABS: Array<{
  id: SimpleVozualTab;
  labelKey: 'nav.tab.speak' | 'nav.tab.listen' | 'nav.tab.signs';
  renderIcon: (color: string, active: boolean) => React.ReactNode;
}> = [
  {
    id: 'speak',
    labelKey: 'nav.tab.speak',
    renderIcon: (color, active) => <SpeakTabIcon color={color} active={active} />,
  },
  {
    id: 'listen',
    labelKey: 'nav.tab.listen',
    renderIcon: (color, active) => <ListenTabIcon color={color} active={active} />,
  },
  {
    id: 'signs',
    labelKey: 'nav.tab.signs',
    renderIcon: (color, active) => <SignsTabIcon color={color} active={active} />,
  },
];

export const SimpleModeTabBar: React.FC<Props> = ({activeTab, onSelectTab}) => {
  const {t} = useI18n();

  return (
    <View style={styles.container} testID="simple-mode-tab-bar" accessibilityRole="tablist">
      {TABS.map(tab => {
        const selected = tab.id === activeTab;
        const label = t(tab.labelKey);
        const iconColor = selected ? '#38BDF8' : '#94A3B8';
        return (
          <Pressable
            key={tab.id}
            testID={`simple-tab-${tab.id}`}
            accessibilityRole="tab"
            accessibilityState={{selected}}
            accessibilityLabel={label}
            style={[styles.tab, selected && styles.tabActive]}
            onPress={() => onSelectTab(tab.id)}>
            <View style={[styles.activePill, selected && styles.activePillVisible]} />
            <View style={styles.iconWrap}>{tab.renderIcon(iconColor, selected)}</View>
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={1.2}
              style={[styles.label, selected && styles.labelActive]}>
              {label}
            </Text>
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
    paddingHorizontal: 10,
    paddingTop: 4,
    paddingBottom: 8,
    gap: 6,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 4,
    paddingBottom: 6,
    borderRadius: 14,
  },
  tabActive: {
    backgroundColor: 'rgba(30, 41, 59, 0.9)',
  },
  activePill: {
    width: 24,
    height: 3,
    borderRadius: 999,
    marginBottom: 5,
    backgroundColor: 'transparent',
  },
  activePillVisible: {
    backgroundColor: '#38BDF8',
  },
  iconWrap: {
    marginBottom: 3,
    height: 22,
    justifyContent: 'center',
    alignItems: 'center',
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
