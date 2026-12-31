jest.mock('react-native', () => ({
  Alert: {alert: jest.fn()},
  ActivityIndicator: 'ActivityIndicator',
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  StyleSheet: {create: (styles: unknown) => styles},
  Switch: 'Switch',
  Text: 'Text',
  TextInput: 'TextInput',
  View: 'View',
}));

jest.mock('../../i18n/I18n', () => ({
  useI18n: (() => {
    const t = (key: string) => key;
    return () => ({locale: 'en-US', t});
  })(),
}));

jest.mock('../../services/NotificationService', () => ({
  defaultNotificationPreferences: () => ({
    consented: false,
    frequencyByType: {new_signs: 'weekly'},
    timeZone: 'America/Bogota',
    deliveryTime: {hour: 18, minute: 0},
    weeklyDay: 3,
    quietHours: {enabled: false, startMinute: 1260, endMinute: 480},
    languageIds: ['lsc-co'],
  }),
  loadNotificationPreferences: jest.fn(),
  saveNotificationPreferences: jest.fn(),
}));

import React from 'react';
import {Alert} from 'react-native';
import {act, create} from 'react-test-renderer';
import {
  NotificationInboxScreen,
  NotificationPreferencesScreen,
  groupNotificationEventsByDate,
} from '../NotificationInboxScreen';
import {
  loadNotificationPreferences,
  saveNotificationPreferences,
  type NotificationPreferences,
} from '../../services/NotificationService';
import type {NotificationInboxItem} from '../../services/NotificationInboxService';

const loadPreferencesMock = loadNotificationPreferences as jest.MockedFunction<typeof loadNotificationPreferences>;
const savePreferencesMock = saveNotificationPreferences as jest.MockedFunction<typeof saveNotificationPreferences>;

beforeEach(() => jest.clearAllMocks());

function defaultPreferences(): NotificationPreferences {
  return {
    consented: false,
    frequencyByType: {new_signs: 'weekly'},
    timeZone: 'America/Bogota',
    deliveryTime: {hour: 18, minute: 0},
    weeklyDay: 3,
    quietHours: {enabled: false, startMinute: 1260, endMinute: 480},
    languageIds: ['lsc-co'],
  };
}

function event(eventId: string, createdAt: number, read: boolean): NotificationInboxItem {
  return {
    eventId,
    type: 'new_signs',
    languageId: 'lsc-co',
    releaseId: eventId,
    signIds: ['HOLA', 'GRACIAS'],
    signNames: ['HOLA', 'GRACIAS'],
    createdAt,
    read,
  };
}

async function renderPreferences() {
  let renderer!: ReturnType<typeof create>;
  await act(async () => {
    renderer = create(<NotificationPreferencesScreen onClose={jest.fn()} />);
  });
  return renderer;
}

describe('NotificationInboxScreen', () => {
  it('shows distinct loading, empty and offline feed states', () => {
    const props = {
      events: [], onClose: jest.fn(), onOpenPreferences: jest.fn(), onOpenLibrary: jest.fn(), onSetRead: jest.fn(),
      onClearAll: jest.fn(),
    };
    let loading!: ReturnType<typeof create>;
    act(() => { loading = create(<NotificationInboxScreen {...props} loading offline={false} />); });
    expect(loading.root.findByProps({testID: 'notification-inbox-loading'})).toBeTruthy();
    act(() => loading.unmount());

    let empty!: ReturnType<typeof create>;
    act(() => { empty = create(<NotificationInboxScreen {...props} loading={false} offline />); });
    expect(empty.root.findByProps({testID: 'notification-inbox-empty'})).toBeTruthy();
    expect(empty.root.findAll(node => String(node.type) === 'Text')
      .some(node => node.props.children === 'notifications.inbox.offline')).toBe(true);
  });

  it('groups events by date and exposes read state plus library and read actions', () => {
    const today = Date.parse('2026-12-23T16:00:00.000Z');
    const yesterday = Date.parse('2026-12-22T16:00:00.000Z');
    const groups = groupNotificationEventsByDate([
      event('yesterday', yesterday, true),
      event('today', today, false),
    ], 'en-US');
    expect(groups).toHaveLength(2);
    expect(groups[0].events[0].eventId).toBe('today');

    const openLibrary = jest.fn();
    const setRead = jest.fn();
    let renderer!: ReturnType<typeof create>;
    act(() => {
      renderer = create(<NotificationInboxScreen
        events={[event('today', today, false)]} loading={false} offline={false}
        onClose={jest.fn()} onOpenPreferences={jest.fn()} onOpenLibrary={openLibrary} onSetRead={setRead}
        onClearAll={jest.fn()}
      />);
    });
    expect(renderer.root.findByProps({testID: 'notification-event-today'})).toBeTruthy();
    const actionButtons = renderer.root.findAll(node => String(node.type) === 'Pressable');
    actionButtons.find(node => node.props.accessibilityLabel === 'notifications.inbox.openLibrary')
      ?.props.onPress();
    actionButtons.find(node => node.props.accessibilityLabel === 'notifications.inbox.markRead')
      ?.props.onPress();
    expect(openLibrary).toHaveBeenCalledTimes(1);
    expect(setRead).toHaveBeenCalledWith('today', true);
    expect(renderer.root.findAll(node => String(node.type) === 'Text')
      .some(node => String(node.props.children).includes('HOLA · GRACIAS'))).toBe(true);
  });

  it('confirms clearing the inbox before calling the clear action', () => {
    const clearAll = jest.fn();
    let renderer!: ReturnType<typeof create>;
    act(() => {
      renderer = create(<NotificationInboxScreen
        events={[event('today', Date.parse('2026-12-23T16:00:00.000Z'), false)]}
        loading={false} offline={false} onClose={jest.fn()} onOpenPreferences={jest.fn()}
        onOpenLibrary={jest.fn()} onSetRead={jest.fn()} onClearAll={clearAll}
      />);
    });
    act(() => renderer.root.findByProps({testID: 'notification-inbox-clear-all'}).props.onPress());
    expect(Alert.alert).toHaveBeenCalledWith(
      'notifications.inbox.clearAllTitle',
      'notifications.inbox.clearAllDetail',
      expect.any(Array),
    );
    const actions = (Alert.alert as jest.Mock).mock.calls[0][2] as Array<{style?: string; onPress?: () => void}>;
    act(() => actions.find(action => action.style === 'destructive')?.onPress?.());
    expect(clearAll).toHaveBeenCalledTimes(1);
  });

  it('loads the saved schedule and lets a user edit weekly delivery', async () => {
    loadPreferencesMock.mockResolvedValue(defaultPreferences());
    savePreferencesMock.mockResolvedValue('off');
    const renderer = await renderPreferences();
    const weeklyDay = renderer.root.findByProps({testID: 'notification-weekday-5'});
    expect(weeklyDay.props.accessibilityState.selected).toBe(false);
    await act(async () => weeklyDay.props.onPress());
    const deliveryInput = renderer.root.findByProps({testID: 'notification-delivery-time'});
    expect(deliveryInput.props.onChange).toEqual(expect.any(Function));

    await act(async () => {
      deliveryInput.props.onChange('19:15');
    });
    await act(async () => {
      renderer.root.findByProps({testID: 'notification-preferences-save'}).props.onPress();
    });
    expect(savePreferencesMock).toHaveBeenCalledWith(expect.objectContaining({
      weeklyDay: 5,
      deliveryTime: {hour: 19, minute: 15},
      quietHours: {enabled: false, startMinute: 1260, endMinute: 480},
    }));
    expect(renderer.root.findAll(node => String(node.type) === 'Text')
      .some(node => node.props.children === 'notifications.preferences.pushOff')).toBe(true);
  });

  it('keeps schedule controls usable with push off and exposes disabled/selected state', async () => {
    loadPreferencesMock.mockResolvedValue(defaultPreferences());
    savePreferencesMock.mockResolvedValue('off');
    const renderer = await renderPreferences();
    const frequencyOff = renderer.root.findByProps({testID: 'notification-frequency-off'});
    expect(frequencyOff.props.accessibilityState.selected).toBe(false);
    await act(async () => frequencyOff.props.onPress());

    const consent = renderer.root.findByProps({testID: 'notification-push-activation'});
    expect(consent.props.disabled).toBe(true);
    expect(renderer.root.findAll(node => String(node.type) === 'Text')
      .some(node => node.props.children === 'notifications.preferences.pushNeedsFrequency')).toBe(true);
    expect(renderer.root.findAll(node => node.props.testID === 'notification-quiet-hours-enabled')).toHaveLength(0);
    expect(renderer.root.findByProps({testID: 'notification-frequency-off'}).props.accessibilityState.selected).toBe(true);
    await act(async () => renderer.root.findByProps({testID: 'notification-preferences-save'}).props.onPress());
    expect(savePreferencesMock).toHaveBeenCalledWith(expect.objectContaining({
      consented: false,
      frequencyByType: {new_signs: 'off'},
    }));
  });

  it('shows a local delivery time for daily summaries and reserves weekday selection for weekly', async () => {
    loadPreferencesMock.mockResolvedValue(defaultPreferences());
    const renderer = await renderPreferences();
    await act(async () => renderer.root.findByProps({testID: 'notification-frequency-daily'}).props.onPress());
    expect(renderer.root.findByProps({testID: 'notification-delivery-time'})).toBeTruthy();
    expect(renderer.root.findAll(node => node.props.testID === 'notification-weekday-0')).toHaveLength(0);
  });

  it('labels weekly days with the same Sunday-zero indexes stored by the notification service', async () => {
    loadPreferencesMock.mockResolvedValue(defaultPreferences());
    const renderer = await renderPreferences();
    const expectedLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    expectedLabels.forEach((label, day) => {
      expect(renderer.root.findByProps({testID: `notification-weekday-${day}`}).props.accessibilityLabel).toBe(label);
    });
  });

  it('shows push activation near the top and asks for permission directly from that action', async () => {
    loadPreferencesMock.mockResolvedValue(defaultPreferences());
    savePreferencesMock.mockResolvedValue('permission-denied');
    const renderer = await renderPreferences();
    const ids = renderer.root.findAll(node => typeof node.props.testID === 'string')
      .map(node => node.props.testID);
    expect(ids.indexOf('notification-push-activation'))
      .toBeLessThan(ids.indexOf('notification-frequency-immediate'));
    await act(async () => renderer.root.findByProps({testID: 'notification-push-activation'}).props.onPress());
    expect(savePreferencesMock).toHaveBeenCalledWith(expect.objectContaining({consented: true}));
    expect(renderer.root.findAll(node => String(node.type) === 'Text').some(
      node => node.props.children === 'notifications.preferences.permissionDenied',
    )).toBe(true);
    expect(renderer.root.findByProps({testID: 'notification-push-activation'}).props.accessibilityLabel)
      .toBe('notifications.preferences.pushEnable');
  });

  it('offers quiet hours only for immediate delivery and explains when they end the next day', async () => {
    loadPreferencesMock.mockResolvedValue({...defaultPreferences(), frequencyByType: {new_signs: 'immediate'}});
    savePreferencesMock.mockResolvedValue('off');
    const renderer = await renderPreferences();
    const count = (testID: string) => renderer.root.findAll(node => node.props.testID === testID).length;
    expect(count('notification-quiet-start')).toBe(0);
    await act(async () => renderer.root.findByProps({testID: 'notification-quiet-hours-enabled'}).props.onValueChange(true));
    expect(renderer.root.findByProps({testID: 'notification-quiet-end'}).props.label).toBe('notifications.preferences.quietEndNextDay');
    expect(renderer.root.findByProps({testID: 'notification-quiet-summary'}).props.children)
      .toBe('notifications.preferences.quietSummaryNextDay');

    await act(async () => renderer.root.findByProps({testID: 'notification-quiet-start'}).props.onChange('06:00'));
    expect(renderer.root.findByProps({testID: 'notification-quiet-end'}).props.label).toBe('notifications.preferences.quietEnd');
    expect(renderer.root.findByProps({testID: 'notification-quiet-summary'}).props.children)
      .toBe('notifications.preferences.quietSummary');

    await act(async () => renderer.root.findByProps({testID: 'notification-quiet-start'}).props.onChange('08:00'));
    await act(async () => renderer.root.findByProps({testID: 'notification-preferences-save'}).props.onPress());
    expect(savePreferencesMock).not.toHaveBeenCalled();

    await act(async () => renderer.root.findByProps({testID: 'notification-quiet-start'}).props.onChange('22:15'));
    await act(async () => renderer.root.findByProps({testID: 'notification-preferences-save'}).props.onPress());
    expect(savePreferencesMock).toHaveBeenLastCalledWith(expect.objectContaining({
      quietHours: {enabled: true, startMinute: 1335, endMinute: 480},
    }));

    await act(async () => renderer.root.findByProps({testID: 'notification-frequency-daily'}).props.onPress());
    expect(count('notification-quiet-hours-enabled')).toBe(0);
    await act(async () => renderer.root.findByProps({testID: 'notification-preferences-save'}).props.onPress());
    expect(savePreferencesMock).toHaveBeenLastCalledWith(expect.objectContaining({
      quietHours: {enabled: false, startMinute: 1335, endMinute: 480},
    }));
  });

  it('rejects invalid times before saving', async () => {
    loadPreferencesMock.mockResolvedValue(defaultPreferences());
    const renderer = await renderPreferences();
    await act(async () => renderer.root.findByProps({testID: 'notification-delivery-time'}).props.onChange('22:10'));
    await act(async () => {
      renderer.root.findByProps({testID: 'notification-preferences-save'}).props.onPress();
    });
    expect(savePreferencesMock).not.toHaveBeenCalled();
    expect(renderer.root.findAll(node => String(node.type) === 'Text').some(
      node => node.props.children === 'notifications.preferences.invalidTime',
    )).toBe(true);
  });
});
