import {
  collection,
  getDocsFromServer,
  getFirestore,
  limit,
  orderBy,
  query,
  where,
} from '@react-native-firebase/firestore';
import RNFS from 'react-native-fs';

const NOTIFICATION_EVENT_SCHEMA = 'vozual.notification-event';
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const CACHE_FILE = `${RNFS.DocumentDirectoryPath}/vozual-notification-inbox-v1.json`;
const CACHE_LIMIT = 100;

export type NotificationInboxEvent = Readonly<{
  eventId: string;
  type: 'new_signs';
  languageId: string;
  releaseId: string;
  signIds: readonly string[];
  createdAt: number;
}>;

export type NotificationInboxItem = NotificationInboxEvent & Readonly<{read: boolean}>;

type StoredInboxState = {
  schema: 'vozual.notification-inbox-local-state';
  schemaVersion: 1;
  events: NotificationInboxEvent[];
  readEventIds: string[];
};

type InboxStore = {
  read: () => Promise<unknown>;
  write: (state: StoredInboxState) => Promise<void>;
};

type InboxDependencies = {
  loadPublicEvents: (languageId: string) => Promise<unknown[]>;
  store: InboxStore;
};

type InboxLoadResult = Readonly<{
  events: readonly NotificationInboxItem[];
  offline: boolean;
}>;

function safeId(value: unknown): value is string {
  return typeof value === 'string' && SAFE_ID.test(value);
}

function timestampMilliseconds(value: unknown): number | null {
  let dateValue: unknown = value;
  if (typeof value === 'object' && value !== null && 'toDate' in value
      && typeof value.toDate === 'function') {
    try {
      dateValue = value.toDate();
    } catch {
      return null;
    }
  }
  if (dateValue instanceof Date) {
    const milliseconds = dateValue.getTime();
    return Number.isFinite(milliseconds) && milliseconds > 0 ? milliseconds : null;
  }
  if (typeof dateValue === 'number' && Number.isFinite(dateValue) && dateValue > 0) {
    return dateValue < 100_000_000_000 ? dateValue * 1000 : dateValue;
  }
  if (typeof dateValue === 'string') {
    const milliseconds = Date.parse(dateValue);
    return Number.isFinite(milliseconds) && milliseconds > 0 ? milliseconds : null;
  }
  return null;
}

export function parseNotificationInboxEvent(value: unknown): NotificationInboxEvent | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const event = value as Record<string, unknown>;
  if (event.schema !== NOTIFICATION_EVENT_SCHEMA
      || event.schemaVersion !== 1
      || event.type !== 'new_signs'
      || event.published !== true
      || !safeId(event.eventId)
      || !safeId(event.languageId)
      || !safeId(event.releaseId)
      || !Array.isArray(event.signIds)
      || event.signIds.length === 0
      || event.signIds.length > 10_000
      || event.signIds.some(signId => !safeId(signId))
      || new Set(event.signIds).size !== event.signIds.length) {
    return null;
  }
  const createdAt = timestampMilliseconds(event.createdAt);
  if (createdAt === null) return null;
  return Object.freeze({
    eventId: event.eventId,
    type: 'new_signs',
    languageId: event.languageId,
    releaseId: event.releaseId,
    signIds: Object.freeze([...event.signIds]) as readonly string[],
    createdAt,
  });
}

function emptyState(): StoredInboxState {
  return {
    schema: 'vozual.notification-inbox-local-state',
    schemaVersion: 1,
    events: [],
    readEventIds: [],
  };
}

function parseStoredState(value: unknown): StoredInboxState {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return emptyState();
  const state = value as Partial<StoredInboxState>;
  if (state.schema !== 'vozual.notification-inbox-local-state' || state.schemaVersion !== 1
      || !Array.isArray(state.events) || !Array.isArray(state.readEventIds)) return emptyState();
  const events = state.events.flatMap(event => {
    const parsed = parseNotificationInboxEvent({
      ...event,
      schema: NOTIFICATION_EVENT_SCHEMA,
      schemaVersion: 1,
      published: true,
    });
    return parsed ? [parsed] : [];
  });
  const knownIds = new Set(events.map(event => event.eventId));
  const readEventIds = state.readEventIds.filter(
    (eventId): eventId is string => safeId(eventId) && knownIds.has(eventId),
  );
  return {
    schema: 'vozual.notification-inbox-local-state',
    schemaVersion: 1,
    events: events.slice(0, CACHE_LIMIT),
    readEventIds: [...new Set(readEventIds)],
  };
}

export function createNotificationInboxClient(dependencies: InboxDependencies) {
  async function readState(): Promise<StoredInboxState> {
    try {
      return parseStoredState(await dependencies.store.read());
    } catch {
      return emptyState();
    }
  }

  function present(events: readonly NotificationInboxEvent[], readIds: ReadonlySet<string>) {
    return events.map(event => Object.freeze({...event, read: readIds.has(event.eventId)}));
  }

  async function load(languageIds: readonly string[] = ['lsc-co']): Promise<InboxLoadResult> {
    const requestedLanguages = [...new Set(languageIds.filter(safeId))];
    const cached = await readState();
    if (requestedLanguages.length === 0) {
      return {events: present(cached.events, new Set(cached.readEventIds)), offline: true};
    }

    const results = await Promise.allSettled(
      requestedLanguages.map(languageId => dependencies.loadPublicEvents(languageId)),
    );
    const successfulQueries = results.filter(result => result.status === 'fulfilled');
    if (successfulQueries.length === 0) {
      return {events: present(cached.events, new Set(cached.readEventIds)), offline: true};
    }

    const remoteEvents = successfulQueries.flatMap(result => (
      result.status === 'fulfilled'
        ? result.value.flatMap(event => {
          const parsed = parseNotificationInboxEvent(event);
          return parsed && requestedLanguages.includes(parsed.languageId) ? [parsed] : [];
        })
        : []
    ));
    const uniqueEvents = new Map<string, NotificationInboxEvent>();
    for (const event of [...remoteEvents, ...cached.events]) {
      if (!uniqueEvents.has(event.eventId)) uniqueEvents.set(event.eventId, event);
    }
    const events = [...uniqueEvents.values()]
      .sort((left, right) => right.createdAt - left.createdAt)
      .slice(0, CACHE_LIMIT);
    const retainedIds = new Set(events.map(event => event.eventId));
    const readEventIds = cached.readEventIds.filter(eventId => retainedIds.has(eventId));
    const nextState: StoredInboxState = {
      schema: 'vozual.notification-inbox-local-state',
      schemaVersion: 1,
      events,
      readEventIds,
    };
    await dependencies.store.write(nextState).catch(() => undefined);
    return {
      events: present(events, new Set(readEventIds)),
      offline: successfulQueries.length !== requestedLanguages.length,
    };
  }

  async function setRead(eventId: string, read: boolean): Promise<void> {
    if (!safeId(eventId)) return;
    const current = await readState();
    if (!current.events.some(event => event.eventId === eventId)) return;
    const readEventIds = new Set(current.readEventIds);
    if (read) readEventIds.add(eventId);
    else readEventIds.delete(eventId);
    await dependencies.store.write({...current, readEventIds: [...readEventIds]});
  }

  return Object.freeze({load, setRead});
}

const notificationInboxClient = createNotificationInboxClient({
  loadPublicEvents: async languageId => {
    const database = getFirestore();
    const snapshot = await getDocsFromServer(query(
      collection(database, 'notificationEvents'),
      where('schema', '==', NOTIFICATION_EVENT_SCHEMA),
      where('schemaVersion', '==', 1),
      where('published', '==', true),
      where('type', '==', 'new_signs'),
      where('languageId', '==', languageId),
      orderBy('createdAt', 'desc'),
      limit(CACHE_LIMIT),
    ));
    return snapshot.docs.map(document => document.data());
  },
  store: {
    async read() {
      if (!(await RNFS.exists(CACHE_FILE))) return emptyState();
      return JSON.parse(await RNFS.readFile(CACHE_FILE, 'utf8')) as unknown;
    },
    async write(state) {
      await RNFS.writeFile(CACHE_FILE, JSON.stringify(state), 'utf8');
    },
  },
});

export function loadNotificationInboxEvents(languageIds?: readonly string[]): Promise<InboxLoadResult> {
  return notificationInboxClient.load(languageIds);
}

export function setNotificationInboxEventRead(eventId: string, read: boolean): Promise<void> {
  return notificationInboxClient.setRead(eventId, read);
}
