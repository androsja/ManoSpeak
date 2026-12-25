jest.mock('@react-native-firebase/firestore', () => ({
  collection: jest.fn(),
  getDocsFromServer: jest.fn(),
  getFirestore: jest.fn(),
  limit: jest.fn(),
  orderBy: jest.fn(),
  query: jest.fn(),
  where: jest.fn(),
}));

jest.mock('react-native-fs', () => ({
  __esModule: true,
  default: {DocumentDirectoryPath: '/documents', exists: jest.fn(), readFile: jest.fn(), writeFile: jest.fn()},
}));

import {
  createNotificationInboxClient,
  decodePublishedSignName,
  parseNotificationInboxEvent,
  type NotificationInboxEvent,
} from '../NotificationInboxService';

function rawEvent(overrides: Record<string, unknown> = {}) {
  return {
    schema: 'vozual.notification-event',
    schemaVersion: 1,
    eventId: 'release_2026_12_23',
    type: 'new_signs',
    languageId: 'lsc-co',
    releaseId: 'release_2026_12_23',
    signIds: ['HOLA', 'GRACIAS'],
    createdAt: '2026-12-23T16:00:00.000Z',
    published: true,
    ...overrides,
  };
}

function makeHarness(options: {
  remote?: unknown[];
  failLanguages?: string[];
  cached?: NotificationInboxEvent[];
  readEventIds?: string[];
} = {}) {
  let state: unknown = {
    schema: 'vozual.notification-inbox-local-state',
    schemaVersion: 1,
    events: options.cached ?? [],
    readEventIds: options.readEventIds ?? [],
  };
  let remoteEvents = options.remote ?? [];
  const remoteLoads: string[] = [];
  const client = createNotificationInboxClient({
    loadPublicEvents: async languageId => {
      remoteLoads.push(languageId);
      if (options.failLanguages?.includes(languageId)) throw new Error('network-unavailable');
      return remoteEvents;
    },
    store: {
      read: async () => structuredClone(state),
      write: async next => { state = structuredClone(next); },
    },
  });
  return {
    client,
    remoteLoads,
    state: () => structuredClone(state),
    setRemoteEvents: (events: unknown[]) => { remoteEvents = events; },
  };
}

describe('NotificationInboxService event validation', () => {
  it('accepts only published, supported events and normalizes timestamps', () => {
    expect(parseNotificationInboxEvent(rawEvent())).toEqual(expect.objectContaining({
      eventId: 'release_2026_12_23',
      languageId: 'lsc-co',
      signIds: ['HOLA', 'GRACIAS'],
      createdAt: Date.parse('2026-12-23T16:00:00.000Z'),
    }));
    expect(parseNotificationInboxEvent(rawEvent({published: false}))).toBeNull();
    expect(parseNotificationInboxEvent(rawEvent({schemaVersion: 2}))).toBeNull();
    expect(parseNotificationInboxEvent(rawEvent({type: 'announcement'}))).toBeNull();
    expect(parseNotificationInboxEvent(rawEvent({eventId: '../private'}))).toBeNull();
    expect(parseNotificationInboxEvent(rawEvent({signIds: ['HOLA', 'HOLA']}))).toBeNull();
  });

  it('decodes published sign IDs into readable names and ignores malformed IDs', () => {
    expect(decodePublishedSignName('lsc-co', 'lsc-co-00006800006f00006c000061')).toBe('HOLA');
    expect(decodePublishedSignName('lsc-co', 'lsc-co-00007000006f00007200002000006600006100007600006f000072'))
      .toBe('POR FAVOR');
    expect(decodePublishedSignName('lsc-co', 'lsc-co-not-encoded')).toBeNull();
    const parsed = parseNotificationInboxEvent(rawEvent({signIds: [
      'lsc-co-00006800006f00006c000061',
      'lsc-co-000067000072000061000063000069000061000073',
      'lsc-co-00007000006f00007200002000006600006100007600006f000072',
      'lsc-co-00006800006100007300007400006100002000006c00007500006500006700006f',
    ]}));
    expect(parsed?.signNames).toEqual(['HOLA', 'GRACIAS', 'POR FAVOR']);
  });

  it('loads an empty public feed without coupling it to push permission state', async () => {
    const harness = makeHarness();
    await expect(harness.client.load(['lsc-co'])).resolves.toEqual({events: [], offline: false});
    expect(harness.remoteLoads).toEqual(['lsc-co']);
  });

  it('deduplicates stable event IDs and keeps local read state across refreshes', async () => {
    const harness = makeHarness({remote: [rawEvent(), rawEvent()]});
    const first = await harness.client.load(['lsc-co']);
    expect(first.offline).toBe(false);
    expect(first.events).toHaveLength(1);
    expect(first.events[0].read).toBe(false);

    await harness.client.setRead('release_2026_12_23', true);
    const next = await harness.client.load(['lsc-co']);
    expect(next.events).toHaveLength(1);
    expect(next.events[0].read).toBe(true);
    expect((harness.state() as {readEventIds: string[]}).readEventIds)
      .toEqual(['release_2026_12_23']);
  });

  it('clears the local list without allowing old remote events to reappear', async () => {
    const oldEvent = rawEvent();
    const harness = makeHarness({remote: [oldEvent]});
    await expect(harness.client.load(['lsc-co'])).resolves.toMatchObject({offline: false});
    await harness.client.clearAll();
    expect((harness.state() as {events: unknown[]}).events).toEqual([]);
    await expect(harness.client.load(['lsc-co'])).resolves.toMatchObject({events: [], offline: false});

    harness.setRemoteEvents([rawEvent({
      eventId: 'release_2026_12_24',
      releaseId: 'release_2026_12_24',
      createdAt: '2026-12-24T16:00:00.000Z',
    })]);
    const next = await harness.client.load(['lsc-co']);
    expect(next.events.map(event => event.eventId)).toEqual(['release_2026_12_24']);
  });

  it('serves validated cached events when the network is unavailable', async () => {
    const cachedEvent = parseNotificationInboxEvent(rawEvent());
    expect(cachedEvent).not.toBeNull();
    const harness = makeHarness({
      failLanguages: ['lsc-co'],
      cached: [cachedEvent as NotificationInboxEvent],
      readEventIds: ['release_2026_12_23'],
    });
    const result = await harness.client.load(['lsc-co']);
    expect(result.offline).toBe(true);
    expect(result.events).toHaveLength(1);
    expect(result.events[0].read).toBe(true);
  });

  it('reports partial connectivity while retaining events from successful language queries', async () => {
    const harness = makeHarness({
      remote: [rawEvent()],
      failLanguages: ['lsc-us'],
    });
    const result = await harness.client.load(['lsc-co', 'lsc-us']);
    expect(result.offline).toBe(true);
    expect(result.events.map(event => event.eventId)).toEqual(['release_2026_12_23']);
  });

  it('ignores unsupported or malformed events and does not mark unknown IDs as read', async () => {
    const harness = makeHarness({remote: [
      rawEvent(),
      rawEvent({eventId: 'hidden', published: false}),
      rawEvent({eventId: 'broken', languageId: '../invalid'}),
    ]});
    const result = await harness.client.load(['lsc-co']);
    expect(result.events.map(event => event.eventId)).toEqual(['release_2026_12_23']);
    await harness.client.setRead('unknown', true);
    expect((harness.state() as {readEventIds: string[]}).readEventIds).toEqual([]);
  });
});
