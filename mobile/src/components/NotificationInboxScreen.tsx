import React, {useEffect, useMemo, useState} from 'react';
import {
  Alert,
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import {useI18n} from '../i18n/I18n';
import {
  defaultNotificationPreferences,
  loadNotificationPreferences,
  saveNotificationPreferences,
  type NotificationPreferences,
} from '../services/NotificationService';
import type {NotificationInboxItem} from '../services/NotificationInboxService';

type InboxScreenProps = {
  events: readonly NotificationInboxItem[];
  loading: boolean;
  offline: boolean;
  onClose: () => void;
  onOpenPreferences: () => void;
  onOpenLibrary: () => void;
  onSetRead: (eventId: string, read: boolean) => void;
  onClearAll: () => void;
};

type PreferencesScreenProps = {onClose: () => void};

type EventGroup = {key: string; label: string; events: NotificationInboxItem[]};

function localDayKey(date: Date, locale: string): string {
  return new Intl.DateTimeFormat(locale, {year: 'numeric', month: '2-digit', day: '2-digit'}).format(date);
}

export function groupNotificationEventsByDate(
  events: readonly NotificationInboxItem[],
  locale: string,
): EventGroup[] {
  const groups = new Map<string, EventGroup>();
  const sortedEvents = [...events].sort((left, right) => right.createdAt - left.createdAt);
  for (const event of sortedEvents) {
    const date = new Date(event.createdAt);
    const key = localDayKey(date, locale);
    const group = groups.get(key) ?? {
      key,
      label: new Intl.DateTimeFormat(locale, {
        weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
      }).format(date),
      events: [],
    };
    group.events.push(event);
    groups.set(key, group);
  }
  return [...groups.values()];
}

function formatMinuteOfDay(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
}

function parseMinuteOfDay(value: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59 || minute % 15 !== 0) return null;
  return hour * 60 + minute;
}

function formatDeliveryTime(preferences: NotificationPreferences): string {
  return `${String(preferences.deliveryTime.hour).padStart(2, '0')}:${String(preferences.deliveryTime.minute).padStart(2, '0')}`;
}

export function NotificationInboxScreen({
  events, loading, offline, onClose, onOpenPreferences, onOpenLibrary, onSetRead, onClearAll,
}: InboxScreenProps) {
  const {locale, t} = useI18n();
  const groups = useMemo(() => groupNotificationEventsByDate(events, locale), [events, locale]);
  const unreadCount = events.reduce((count, event) => count + (event.read ? 0 : 1), 0);

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('notifications.inbox.close')}
          onPress={onClose} style={styles.headerAction}>
          <Text style={styles.headerActionText}>‹</Text>
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.eyebrow}>{t('notifications.inbox.eyebrow')}</Text>
          <Text accessibilityRole="header" style={styles.title}>{t('notifications.inbox.title')}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={t('notifications.inbox.preferences')}
          onPress={onOpenPreferences} style={styles.headerAction}>
          <Text style={styles.preferencesGlyph}>⚙</Text>
        </Pressable>
      </View>

      {unreadCount > 0 && (
        <View accessibilityRole="summary" style={styles.unreadSummary}>
          <View style={styles.unreadDot} />
          <Text style={styles.unreadSummaryText}>{t('notifications.inbox.unread', {count: unreadCount})}</Text>
        </View>
      )}
      {offline && (
        <View accessibilityRole="alert" style={styles.offlineNotice}>
          <Text style={styles.offlineNoticeText}>{t('notifications.inbox.offline')}</Text>
        </View>
      )}
      {events.length > 0 && (
        <View style={styles.inboxActions}>
          <Pressable testID="notification-inbox-clear-all" accessibilityRole="button"
            accessibilityLabel={t('notifications.inbox.clearAll')}
            onPress={() => Alert.alert(
              t('notifications.inbox.clearAllTitle'),
              t('notifications.inbox.clearAllDetail'),
              [
                {text: t('notifications.inbox.clearAllCancel'), style: 'cancel'},
                {text: t('notifications.inbox.clearAll'), style: 'destructive', onPress: onClearAll},
              ],
            )} style={styles.clearAllButton}>
            <Text style={styles.clearAllText}>{t('notifications.inbox.clearAll')}</Text>
          </Pressable>
        </View>
      )}

      <ScrollView contentContainerStyle={styles.scrollContent} accessibilityLabel={t('notifications.inbox.title')}>
        {loading && events.length === 0 && (
          <View testID="notification-inbox-loading" style={styles.loadingState}>
            <ActivityIndicator color="#16D9D1" />
            <Text style={styles.mutedText}>{t('notifications.inbox.loading')}</Text>
          </View>
        )}
        {!loading && events.length === 0 && (
          <View testID="notification-inbox-empty" style={styles.emptyState}>
            <Text style={styles.emptyGlyph}>♧</Text>
            <Text accessibilityRole="header" style={styles.emptyTitle}>{t('notifications.inbox.empty')}</Text>
            <Text style={styles.emptyDetail}>{t('notifications.inbox.emptyDetail')}</Text>
          </View>
        )}
        {groups.map(group => (
          <View key={group.key} style={styles.dateGroup}>
            <Text accessibilityRole="header" style={styles.dateHeading}>{group.label}</Text>
            {group.events.map(event => (
              <View key={event.eventId} testID={`notification-event-${event.eventId}`}
                style={[styles.eventCard, !event.read && styles.eventCardUnread]}>
                <View style={styles.eventHeading}>
                  <View style={styles.eventCopy}>
                    <Text style={styles.eventTitle}>{t('notifications.inbox.eventTitle', {count: event.signIds.length})}</Text>
                    {event.signNames.length > 0 && (
                      <Text style={styles.eventSignNames}>
                        {event.signNames.join(' · ')}
                        {event.signIds.length > event.signNames.length
                          ? ` ${t('notifications.inbox.moreSignNames', {count: event.signIds.length - event.signNames.length})}`
                          : ''}
                      </Text>
                    )}
                    <Text style={styles.eventTime}>
                      {new Intl.DateTimeFormat(locale, {hour: 'numeric', minute: '2-digit'}).format(new Date(event.createdAt))}
                    </Text>
                  </View>
                  <View style={[styles.statusBadge, !event.read && styles.statusBadgeUnread]}>
                    <Text style={[styles.statusText, !event.read && styles.statusTextUnread]}>
                      {event.read ? t('notifications.inbox.read') : t('notifications.inbox.unreadStatus')}
                    </Text>
                  </View>
                </View>
                <View style={styles.eventActions}>
                  <Pressable accessibilityRole="button" accessibilityLabel={t('notifications.inbox.openLibrary')}
                    onPress={onOpenLibrary} style={styles.primaryAction}>
                    <Text style={styles.primaryActionText}>{t('notifications.inbox.openLibrary')}</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button"
                    accessibilityLabel={event.read ? t('notifications.inbox.markUnread') : t('notifications.inbox.markRead')}
                    accessibilityState={{selected: event.read}}
                    onPress={() => onSetRead(event.eventId, !event.read)} style={styles.readAction}>
                    <Text style={styles.readActionText}>
                      {event.read ? t('notifications.inbox.markUnread') : t('notifications.inbox.markRead')}
                    </Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

export function NotificationPreferencesScreen({onClose}: PreferencesScreenProps) {
  const {locale, t} = useI18n();
  const [preferences, setPreferences] = useState<NotificationPreferences | null>(null);
  const [deliveryTime, setDeliveryTime] = useState('18:00');
  const [quietStart, setQuietStart] = useState('21:00');
  const [quietEnd, setQuietEnd] = useState('08:00');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    loadNotificationPreferences()
      .then(value => {
        if (!mounted) return;
        setPreferences(value);
        setDeliveryTime(formatDeliveryTime(value));
        setQuietStart(formatMinuteOfDay(value.quietHours.startMinute));
        setQuietEnd(formatMinuteOfDay(value.quietHours.endMinute));
      })
      .catch(() => {
        if (!mounted) return;
        setPreferences(defaultNotificationPreferences());
        setError(t('notifications.preferences.loadError'));
      })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [t]);

  const chooseFrequency = (frequency: NotificationPreferences['frequencyByType']['new_signs']) => {
    if (!preferences) return;
    setPreferences({
      ...preferences,
      consented: frequency === 'off' ? false : preferences.consented,
      frequencyByType: {new_signs: frequency},
    });
    setMessage('');
    setError('');
  };

  const save = async (consentedOverride?: boolean) => {
    if (!preferences) return;
    const frequency = preferences.frequencyByType.new_signs;
    const isDigest = frequency === 'daily' || frequency === 'weekly';
    // Hidden time fields must not block saving, so they fall back to the stored values.
    const deliveryMinute = isDigest ? parseMinuteOfDay(deliveryTime)
      : preferences.deliveryTime.hour * 60 + preferences.deliveryTime.minute;
    const quietVisible = frequency === 'immediate' && preferences.quietHours.enabled;
    const editedStart = parseMinuteOfDay(quietStart);
    const editedEnd = parseMinuteOfDay(quietEnd);
    const quietValid = editedStart !== null && editedEnd !== null && editedStart !== editedEnd;
    if (deliveryMinute === null || (quietVisible && !quietValid)) {
      setError(t('notifications.preferences.invalidTime'));
      setMessage('');
      return;
    }
    const next: NotificationPreferences = {
      ...preferences,
      consented: consentedOverride ?? preferences.consented,
      deliveryTime: {hour: Math.floor(deliveryMinute / 60), minute: deliveryMinute % 60},
      quietHours: {
        // Digests already have a chosen send time; quiet hours would silently move it.
        enabled: preferences.quietHours.enabled && !isDigest,
        startMinute: quietValid ? editedStart : preferences.quietHours.startMinute,
        endMinute: quietValid ? editedEnd : preferences.quietHours.endMinute,
      },
    };
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const result = await saveNotificationPreferences(next);
      if (result === 'permission-denied') {
        setPreferences({...next, consented: false});
        setMessage(t('notifications.preferences.permissionDenied'));
      } else {
        setPreferences(next);
        setMessage(t(result === 'off' ? 'notifications.preferences.pushOff' : 'notifications.preferences.saved'));
      }
    } catch {
      setPreferences(next);
      setError(t('notifications.preferences.saveError'));
    } finally {
      setSaving(false);
    }
  };

  const quietStartMinute = parseMinuteOfDay(quietStart);
  const quietEndMinute = parseMinuteOfDay(quietEnd);
  const quietEndsNextDay = quietStartMinute !== null && quietEndMinute !== null
    && quietEndMinute < quietStartMinute;
  const quietRangeValid = quietStartMinute !== null && quietEndMinute !== null
    && quietStartMinute !== quietEndMinute;

  const frequencyOptions: Array<{
    value: NotificationPreferences['frequencyByType']['new_signs']; label: string; detail: string;
  }> = [
    {value: 'immediate', label: t('notifications.frequency.immediate'), detail: t('notifications.frequency.immediateDetail')},
    {value: 'daily', label: t('notifications.frequency.daily'), detail: t('notifications.frequency.dailyDetail')},
    {value: 'weekly', label: t('notifications.frequency.weekly'), detail: t('notifications.frequency.weeklyDetail')},
    {value: 'off', label: t('notifications.frequency.off'), detail: t('notifications.frequency.offDetail')},
  ];

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('notifications.preferences.back')}
          onPress={onClose} style={styles.headerAction}>
          <Text style={styles.headerActionText}>‹</Text>
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.eyebrow}>{t('notifications.preferences.eyebrow')}</Text>
          <Text accessibilityRole="header" style={styles.title}>{t('notifications.preferences.title')}</Text>
        </View>
        <View style={styles.headerActionSpacer} />
      </View>

      {loading || !preferences ? (
        <View testID="notification-preferences-loading" style={styles.loadingState}>
          <ActivityIndicator color="#16D9D1" />
          <Text style={styles.mutedText}>{t('notifications.preferences.loading')}</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.preferencesContent}>
          <View style={styles.introCard}><Text style={styles.introText}>{t('notifications.preferences.intro')}</Text></View>

          <View style={styles.consentCard}>
            <View style={styles.quietCopy}>
              <Text style={styles.consentTitle}>{t('notifications.preferences.pushConsent')}</Text>
              <Text style={styles.frequencyDetail}>{t('notifications.preferences.pushConsentDetail')}</Text>
              {preferences.frequencyByType.new_signs === 'off'
                ? <Text style={styles.frequencyDetail}>{t('notifications.preferences.pushNeedsFrequency')}</Text>
                : null}
            </View>
            <Pressable testID="notification-push-activation" accessibilityRole="button"
              accessibilityLabel={t(preferences.consented
                ? 'notifications.preferences.pushDisable' : 'notifications.preferences.pushEnable')}
              accessibilityState={{disabled: saving
                || (!preferences.consented && preferences.frequencyByType.new_signs === 'off')}}
              disabled={saving || (!preferences.consented && preferences.frequencyByType.new_signs === 'off')}
              onPress={() => save(!preferences.consented)}
              style={[styles.pushActionButton, saving && styles.saveButtonDisabled]}>
              {saving ? <ActivityIndicator color="#07111F" />
                : <Text style={styles.pushActionText}>{t(preferences.consented
                  ? 'notifications.preferences.pushDisable' : 'notifications.preferences.pushEnable')}</Text>}
            </Pressable>
          </View>

          <View style={styles.preferenceSection}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>{t('notifications.preferences.frequency')}</Text>
            {frequencyOptions.map(option => {
              const selected = preferences.frequencyByType.new_signs === option.value;
              return (
                <Pressable key={option.value} testID={`notification-frequency-${option.value}`}
                  accessibilityRole="button" accessibilityLabel={`${option.label}. ${option.detail}`}
                  accessibilityState={{selected, disabled: saving}} disabled={saving}
                  onPress={() => chooseFrequency(option.value)}
                  style={[styles.frequencyOption, selected && styles.frequencyOptionSelected]}>
                  <View style={styles.frequencyHeading}>
                    <Text style={[styles.frequencyLabel, selected && styles.frequencyLabelSelected]}>{option.label}</Text>
                    <View style={[styles.radioOuter, selected && styles.radioOuterSelected]}>
                      {selected && <View style={styles.radioInner} />}
                    </View>
                  </View>
                  <Text style={styles.frequencyDetail}>{option.detail}</Text>
                </Pressable>
              );
            })}
          </View>

          {(preferences.frequencyByType.new_signs === 'daily' || preferences.frequencyByType.new_signs === 'weekly') && (
            <View style={styles.preferenceSection}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>{t('notifications.preferences.schedule')}</Text>
              <TimeField testID="notification-delivery-time" label={t('notifications.preferences.deliveryTime')}
                value={deliveryTime} onChange={setDeliveryTime} disabled={saving} />
              {preferences.frequencyByType.new_signs === 'weekly' && (
                <View style={styles.weekdaySection}>
                  <Text style={styles.fieldLabel}>{t('notifications.preferences.weeklyDay')}</Text>
                  <View style={styles.weekdayOptions}>
                    {Array.from({length: 7}, (_, day) => {
                      const label = new Intl.DateTimeFormat(locale, {weekday: 'short', timeZone: 'UTC'})
                        .format(new Date(Date.UTC(2024, 0, 7 + day)));
                      const selected = preferences.weeklyDay === day;
                      return (
                        <Pressable key={day} testID={`notification-weekday-${day}`}
                          accessibilityRole="button" accessibilityLabel={label}
                          accessibilityState={{selected, disabled: saving}} disabled={saving}
                          onPress={() => setPreferences({...preferences, weeklyDay: day})}
                          style={[styles.weekdayOption, selected && styles.weekdayOptionSelected]}>
                          <Text style={[styles.weekdayText, selected && styles.weekdayTextSelected]}>{label}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              )}
            </View>
          )}

          <View style={styles.timeZoneNotice}>
            <Text style={styles.fieldLabel}>{t('notifications.preferences.timeZone')}</Text>
            <Text accessibilityLabel={t('notifications.preferences.timeZoneValue', {timeZone: preferences.timeZone})}
              style={styles.timeZoneValue}>{preferences.timeZone}</Text>
          </View>

          {preferences.frequencyByType.new_signs === 'immediate' && <View style={styles.preferenceSection}>
            <View style={styles.quietHeading}>
              <View style={styles.quietCopy}>
                <Text accessibilityRole="header" style={styles.sectionTitle}>{t('notifications.preferences.quietHours')}</Text>
                <Text style={styles.frequencyDetail}>{t('notifications.preferences.quietHoursDetail')}</Text>
              </View>
              <Switch testID="notification-quiet-hours-enabled" accessibilityRole="switch"
                accessibilityLabel={t('notifications.preferences.quietHours')}
                accessibilityState={{checked: preferences.quietHours.enabled, disabled: saving}}
                value={preferences.quietHours.enabled} disabled={saving}
                onValueChange={enabled => setPreferences({...preferences,
                  quietHours: {...preferences.quietHours, enabled}})}
                trackColor={{false: '#405267', true: '#168D8B'}}
                thumbColor={preferences.quietHours.enabled ? '#16D9D1' : '#B6C4D4'} />
            </View>
            {preferences.quietHours.enabled && <View style={styles.timeFieldsRow}>
              <TimeField testID="notification-quiet-start" label={t('notifications.preferences.quietStart')}
                value={quietStart} onChange={setQuietStart} disabled={saving} />
              <TimeField testID="notification-quiet-end" label={t(quietEndsNextDay
                ? 'notifications.preferences.quietEndNextDay' : 'notifications.preferences.quietEnd')}
                value={quietEnd} onChange={setQuietEnd} disabled={saving} />
            </View>}
            {preferences.quietHours.enabled && quietRangeValid && (
              <Text testID="notification-quiet-summary" style={styles.frequencyDetail}>
                {t(quietEndsNextDay ? 'notifications.preferences.quietSummaryNextDay'
                  : 'notifications.preferences.quietSummary', {start: quietStart, end: quietEnd})}
              </Text>
            )}
          </View>}

          {message ? <Text accessibilityLiveRegion="polite" style={styles.successMessage}>{message}</Text> : null}
          {error ? <Text accessibilityRole="alert" style={styles.errorMessage}>{error}</Text> : null}
          <Pressable testID="notification-preferences-save" accessibilityRole="button"
            accessibilityLabel={t('notifications.preferences.save')} accessibilityState={{disabled: saving}}
            disabled={saving} onPress={() => save()}
            style={[styles.saveButton, saving && styles.saveButtonDisabled]}>
            {saving ? <ActivityIndicator color="#07111F" />
              : <Text style={styles.saveButtonText}>{t('notifications.preferences.save')}</Text>}
          </Pressable>
        </ScrollView>
      )}
      {error && loading ? <Text accessibilityRole="alert" style={styles.errorMessage}>{error}</Text> : null}
    </View>
  );
}

type TimeFieldProps = {testID: string; label: string; value: string; onChange: (value: string) => void; disabled: boolean};

function TimeField({testID, label, value, onChange, disabled}: TimeFieldProps) {
  return (
    <View style={styles.timeField}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput testID={testID} accessibilityLabel={label} accessibilityHint="24-hour clock, 15-minute steps"
        editable={!disabled} keyboardType="numbers-and-punctuation" maxLength={5} onChangeText={onChange}
        placeholder="18:00" placeholderTextColor="#7F91A6" value={value}
        style={[styles.timeInput, disabled && styles.timeInputDisabled]} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1, backgroundColor: '#0F172A'},
  header: {minHeight: 82, paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: '#243449'},
  headerAction: {width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#172638', borderWidth: 1, borderColor: '#31506A'},
  headerActionText: {color: '#E4EDF6', fontSize: 30, lineHeight: 34},
  preferencesGlyph: {color: '#A9B8C9', fontSize: 20},
  headerCopy: {flex: 1, gap: 2},
  headerActionSpacer: {width: 44},
  eyebrow: {color: '#69DDD9', fontSize: 10, fontWeight: '800', letterSpacing: 1},
  title: {color: '#F7F9FC', fontSize: 22, fontWeight: '800'},
  unreadSummary: {marginHorizontal: 16, marginTop: 12, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 9, borderRadius: 12, backgroundColor: '#15394B'},
  unreadDot: {width: 8, height: 8, borderRadius: 4, backgroundColor: '#16D9D1'},
  unreadSummaryText: {color: '#D8E1EC', fontSize: 13, fontWeight: '700'},
  inboxActions: {alignItems: 'flex-end', paddingHorizontal: 16, paddingTop: 8},
  clearAllButton: {minHeight: 36, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 10, borderWidth: 1, borderColor: '#405267', backgroundColor: '#172638'},
  clearAllText: {color: '#D8E1EC', fontSize: 12, fontWeight: '700'},
  offlineNotice: {marginHorizontal: 16, marginTop: 10, padding: 12, borderRadius: 12, backgroundColor: '#3A2D1A', borderWidth: 1, borderColor: '#8D6B32'},
  offlineNoticeText: {color: '#F3D9A4', fontSize: 13, lineHeight: 19},
  scrollContent: {padding: 16, paddingBottom: 32, gap: 18},
  loadingState: {minHeight: 180, alignItems: 'center', justifyContent: 'center', gap: 12},
  emptyState: {minHeight: 280, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 10},
  emptyGlyph: {color: '#69DDD9', fontSize: 32, marginBottom: 4},
  emptyTitle: {color: '#F7F9FC', fontSize: 19, fontWeight: '800', textAlign: 'center'},
  emptyDetail: {maxWidth: 360, color: '#A9B8C9', fontSize: 14, lineHeight: 21, textAlign: 'center'},
  mutedText: {color: '#A9B8C9', fontSize: 14},
  dateGroup: {gap: 10},
  dateHeading: {color: '#69DDD9', fontSize: 12, fontWeight: '800', textTransform: 'capitalize'},
  eventCard: {padding: 14, borderRadius: 16, gap: 14, backgroundColor: '#172638', borderWidth: 1, borderColor: '#2C3C50'},
  eventCardUnread: {borderColor: '#168D8B', backgroundColor: '#153142'},
  eventHeading: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12},
  eventCopy: {flex: 1, gap: 4},
  eventTitle: {color: '#F7F9FC', fontSize: 16, fontWeight: '800', lineHeight: 22},
  eventSignNames: {color: '#69DDD9', fontSize: 13, fontWeight: '700', lineHeight: 19},
  eventTime: {color: '#91A2B6', fontSize: 12},
  statusBadge: {minHeight: 28, paddingHorizontal: 9, justifyContent: 'center', borderRadius: 14, backgroundColor: '#243449'},
  statusBadgeUnread: {backgroundColor: '#16D9D1'},
  statusText: {color: '#D8E1EC', fontSize: 10, fontWeight: '800'},
  statusTextUnread: {color: '#07111F'},
  eventActions: {flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8},
  primaryAction: {minHeight: 42, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 12, backgroundColor: '#16D9D1'},
  primaryActionText: {color: '#07111F', fontSize: 12, fontWeight: '900'},
  readAction: {minHeight: 42, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: '#405267'},
  readActionText: {color: '#D8E1EC', fontSize: 12, fontWeight: '700'},
  preferencesContent: {padding: 16, paddingBottom: 32, gap: 14},
  introCard: {padding: 14, borderRadius: 14, backgroundColor: '#15394B', borderWidth: 1, borderColor: '#1A4960'},
  introText: {color: '#D8E1EC', fontSize: 14, lineHeight: 21},
  preferenceSection: {gap: 10, padding: 14, borderRadius: 16, backgroundColor: '#172638', borderWidth: 1, borderColor: '#2C3C50'},
  sectionTitle: {color: '#F7F9FC', fontSize: 15, fontWeight: '800'},
  frequencyOption: {padding: 13, gap: 5, borderRadius: 12, backgroundColor: '#102033', borderWidth: 1, borderColor: '#2C3C50'},
  frequencyOptionSelected: {borderColor: '#16D9D1', backgroundColor: '#15394B'},
  frequencyHeading: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12},
  frequencyLabel: {color: '#D8E1EC', fontSize: 14, fontWeight: '800'},
  frequencyLabelSelected: {color: '#69DDD9'},
  frequencyDetail: {color: '#A9B8C9', fontSize: 12, lineHeight: 18},
  radioOuter: {width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: '#71849A', alignItems: 'center', justifyContent: 'center'},
  radioOuterSelected: {borderColor: '#16D9D1'},
  radioInner: {width: 10, height: 10, borderRadius: 5, backgroundColor: '#16D9D1'},
  weekdaySection: {gap: 7},
  weekdayOptions: {flexDirection: 'row', justifyContent: 'space-between', gap: 5},
  weekdayOption: {flex: 1, minHeight: 40, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', borderRadius: 10, borderWidth: 1, borderColor: '#405267', backgroundColor: '#102033'},
  weekdayOptionSelected: {backgroundColor: '#16D9D1', borderColor: '#16D9D1'},
  weekdayText: {color: '#D8E1EC', fontSize: 11, fontWeight: '800'},
  weekdayTextSelected: {color: '#07111F'},
  timeZoneNotice: {gap: 5, paddingTop: 3},
  timeZoneValue: {color: '#69DDD9', fontSize: 14, fontWeight: '800'},
  timeField: {flex: 1, gap: 6},
  fieldLabel: {color: '#A9B8C9', fontSize: 12, fontWeight: '700'},
  timeInput: {minHeight: 46, paddingHorizontal: 12, borderRadius: 10, backgroundColor: '#102033', borderWidth: 1, borderColor: '#405267', color: '#F7F9FC', fontSize: 16, fontWeight: '700'},
  timeInputDisabled: {opacity: 0.6},
  quietHeading: {flexDirection: 'row', alignItems: 'center', gap: 12},
  quietCopy: {flex: 1, gap: 5},
  timeFieldsRow: {flexDirection: 'row', alignItems: 'flex-end', gap: 12},
  consentCard: {padding: 14, borderRadius: 16, gap: 12, backgroundColor: '#15394B', borderWidth: 1, borderColor: '#168D8B'},
  consentTitle: {color: '#F7F9FC', fontSize: 14, fontWeight: '800'},
  pushActionButton: {minHeight: 44, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#16D9D1'},
  pushActionText: {color: '#07111F', fontSize: 12, fontWeight: '900', letterSpacing: 0.5},
  successMessage: {paddingHorizontal: 4, color: '#69DDD9', fontSize: 13, lineHeight: 19},
  errorMessage: {paddingHorizontal: 4, color: '#FFB2A8', fontSize: 13, lineHeight: 19},
  saveButton: {minHeight: 50, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: '#16D9D1'},
  saveButtonDisabled: {opacity: 0.7},
  saveButtonText: {color: '#07111F', fontSize: 13, fontWeight: '900', letterSpacing: 0.5},
});
