import React, {useState} from 'react';
import {Modal, Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {useI18n} from '../i18n/I18n';
import {PLAYBACK_SPEEDS, type PlaybackSpeed} from '../services/PlaybackSpeed';
import {NotificationBellIcon, SettingsGearIcon} from './TabIcons';

type Props = {
  playbackSpeed: PlaybackSpeed;
  onSelectPlaybackSpeed: (speed: PlaybackSpeed) => void;
  showNotifications?: boolean;
  notificationUnreadCount?: number;
  onOpenNotificationInbox?: () => void;
  appUpdateAvailable?: boolean;
  onOpenSettings: () => void;
};

/**
 * Shared brand header rendered across Comunicar, Escuchar, and Señas so
 * playback speed, notifications, and settings work identically everywhere.
 */
export const VozualAppHeader: React.FC<Props> = ({
  playbackSpeed,
  onSelectPlaybackSpeed,
  showNotifications = false,
  notificationUnreadCount = 0,
  onOpenNotificationInbox,
  appUpdateAvailable = false,
  onOpenSettings,
}) => {
  const {t} = useI18n();
  const [speedMenuVisible, setSpeedMenuVisible] = useState(false);

  return (
    <View testID="vozual-app-header" style={styles.header}>
      <View style={styles.headerRow}>
        <View style={styles.brandCopy}>
          <Text style={styles.logo} numberOfLines={1}>VOZUAL</Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            {t('listener.subtitle')}
          </Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable
            testID="app-speed-button"
            accessibilityRole="button"
            accessibilityLabel={t('listener.speedLabel', {speed: playbackSpeed})}
            accessibilityHint={t('listener.changeSpeed')}
            accessibilityState={{expanded: speedMenuVisible}}
            onPress={() => setSpeedMenuVisible(true)}
            style={styles.speedSelectorButton}
          >
            <Text style={styles.speedSelectorText}>{playbackSpeed}×</Text>
            <Text accessible={false} style={styles.speedSelectorChevron}>⌄</Text>
          </Pressable>

          {showNotifications && (
            <Pressable
              testID="app-notification-inbox-button"
              accessibilityRole="button"
              accessibilityLabel={t('listener.openNotifications', {count: notificationUnreadCount})}
              accessibilityState={{disabled: !onOpenNotificationInbox}}
              disabled={!onOpenNotificationInbox}
              onPress={onOpenNotificationInbox}
              style={styles.iconButton}
            >
              <NotificationBellIcon color="#D8E1EC" size={18} />
              {notificationUnreadCount > 0 && (
                <View style={styles.unreadBadge}>
                  <Text style={styles.unreadCount}>
                    {notificationUnreadCount > 99 ? '99+' : notificationUnreadCount}
                  </Text>
                </View>
              )}
            </Pressable>
          )}

          <Pressable
            testID="app-settings-button"
            accessibilityRole="button"
            accessibilityLabel={appUpdateAvailable
              ? t('listener.openSettingsUpdate')
              : t('listener.openSettings')}
            onPress={onOpenSettings}
            style={styles.iconButton}
          >
            <SettingsGearIcon color="#D8E1EC" size={18} />
            {appUpdateAvailable && <View testID="app-settings-update-dot" style={styles.updateDot} />}
          </Pressable>
        </View>
      </View>

      <Modal
        animationType="fade"
        transparent
        visible={speedMenuVisible}
        onRequestClose={() => setSpeedMenuVisible(false)}
      >
        <View style={styles.speedPickerOverlay}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('listener.closeSpeedMenu')}
            onPress={() => setSpeedMenuVisible(false)}
            style={StyleSheet.absoluteFill}
          />
          <View testID="app-speed-picker" style={styles.speedPickerCard}>
            <View style={styles.speedPickerHeader}>
              <Text style={styles.speedPickerTitle}>{t('listener.speed')}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('listener.closeSpeedMenu')}
                onPress={() => setSpeedMenuVisible(false)}
                style={styles.speedPickerCloseButton}
              >
                <Text accessible={false} style={styles.speedPickerCloseText}>×</Text>
              </Pressable>
            </View>
            <ScrollView
              style={styles.speedPickerScroll}
              contentContainerStyle={styles.speedPickerOptions}
              showsVerticalScrollIndicator={false}
            >
              {PLAYBACK_SPEEDS.map(speed => (
                <Pressable
                  key={speed}
                  testID={`app-speed-option-${speed}`}
                  accessibilityRole="button"
                  accessibilityLabel={t('listener.speedLabel', {speed})}
                  accessibilityState={{selected: playbackSpeed === speed}}
                  onPress={() => {
                    onSelectPlaybackSpeed(speed);
                    setSpeedMenuVisible(false);
                  }}
                  style={[
                    styles.speedPickerOption,
                    playbackSpeed === speed && styles.speedPickerOptionActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.speedPickerOptionText,
                      playbackSpeed === speed && styles.speedPickerOptionTextActive,
                    ]}
                  >
                    {speed}×
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  header: {
    width: '100%',
    maxWidth: 1024,
    alignSelf: 'center',
    backgroundColor: '#07111F',
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#16253A',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  brandCopy: {
    flex: 1,
    minWidth: 0,
  },
  logo: {
    color: '#F7F9FC',
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 1,
  },
  subtitle: {
    color: '#16D9D1',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.9,
    marginTop: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  speedSelectorButton: {
    minHeight: 44,
    minWidth: 58,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#31506A',
    backgroundColor: '#102337',
  },
  speedSelectorText: {
    color: '#D8E1EC',
    fontSize: 12,
    fontWeight: '900',
  },
  speedSelectorChevron: {
    color: '#69DDD9',
    fontSize: 14,
    fontWeight: '900',
  },
  iconButton: {
    width: 44,
    height: 44,
    position: 'relative',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#31506A',
    backgroundColor: '#102337',
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadBadge: {
    position: 'absolute',
    top: -3,
    right: -4,
    minWidth: 19,
    height: 19,
    paddingHorizontal: 4,
    borderWidth: 2,
    borderColor: '#07111F',
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#16D9D1',
  },
  unreadCount: {
    color: '#07111F',
    fontSize: 10,
    fontWeight: '900',
  },
  updateDot: {
    position: 'absolute',
    width: 9,
    height: 9,
    top: 3,
    right: 3,
    borderRadius: 5,
    backgroundColor: '#FFCE4A',
    borderWidth: 1,
    borderColor: '#07111F',
  },
  speedPickerOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    backgroundColor: '#020812CC',
  },
  speedPickerCard: {
    width: '100%',
    maxWidth: 340,
    maxHeight: '72%',
    padding: 18,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#28415D',
    backgroundColor: '#0B1829',
  },
  speedPickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 14,
  },
  speedPickerTitle: {
    color: '#F7F9FC',
    fontSize: 16,
    fontWeight: '800',
  },
  speedPickerCloseButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#122740',
  },
  speedPickerCloseText: {
    color: '#D8E1EC',
    fontSize: 22,
    fontWeight: '700',
  },
  speedPickerScroll: {
    flexGrow: 0,
  },
  speedPickerOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  speedPickerOption: {
    minWidth: 74,
    minHeight: 48,
    paddingHorizontal: 14,
    flexGrow: 1,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#31506A',
    backgroundColor: '#102337',
    alignItems: 'center',
    justifyContent: 'center',
  },
  speedPickerOptionActive: {
    borderColor: '#16D9D1',
    backgroundColor: '#15394B',
  },
  speedPickerOptionText: {
    color: '#D8E1EC',
    fontSize: 14,
    fontWeight: '800',
  },
  speedPickerOptionTextActive: {
    color: '#69DDD9',
    fontWeight: '900',
  },
});
