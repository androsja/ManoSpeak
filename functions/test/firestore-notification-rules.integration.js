import {test, before} from 'node:test';
import assert from 'node:assert/strict';

const projectId = process.env.GCLOUD_PROJECT ?? process.env.FIREBASE_PROJECT ?? 'demo-vozual-notification-tests';
const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';
const apiBase = 'http://' + emulatorHost + '/v1/projects/' + projectId + '/databases/(default)/documents';

function document(fields) {
  return {fields};
}

async function request(path, {method = 'GET', body, owner = false} = {}) {
  const response = await fetch(apiBase + '/' + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(owner ? {Authorization: 'Bearer owner'} : {}),
    },
    ...(body ? {body: JSON.stringify(body)} : {}),
  });
  return response;
}

async function runQuery(structuredQuery) {
  return fetch(apiBase + ':runQuery', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({structuredQuery}),
  });
}

async function seed(path, id, fields) {
  const response = await request(path + '?documentId=' + id, {
    method: 'POST',
    body: document(fields),
    owner: true,
  });
  assert.equal(response.ok, true, 'emulator seed failed for ' + path + '/' + id + ': ' + response.status);
}

before(async () => {
  await seed('notificationEvents', 'public-event', {
    schema: {stringValue: 'vozual.notification-event'},
    schemaVersion: {integerValue: '1'},
    type: {stringValue: 'new_signs'},
    published: {booleanValue: true},
    languageId: {stringValue: 'lsc-co'},
    releaseId: {stringValue: 'lsc-co-json-v1'},
  });
  await seed('notificationEvents', 'draft-event', {
    schema: {stringValue: 'vozual.notification-event'},
    schemaVersion: {integerValue: '1'},
    type: {stringValue: 'new_signs'},
    published: {booleanValue: false},
    languageId: {stringValue: 'lsc-co'},
    releaseId: {stringValue: 'lsc-co-json-v2'},
  });
  await seed('notificationInstallations', 'private-installation', {
    schema: {stringValue: 'vozual.notification-subscription'},
    fcmToken: {stringValue: 'private-token'},
  });
  await seed('notificationDeliveryAttempts', 'private-delivery', {
    installationId: {stringValue: 'private-installation'},
    eventId: {stringValue: 'public-event'},
  });
});

test('published sign events are readable without account authentication', async () => {
  const response = await request('notificationEvents/public-event');
  assert.equal(response.status, 200);
});

test('clients cannot read drafts, create events or change published events', async () => {
  assert.equal((await request('notificationEvents/draft-event')).status, 403);
  assert.equal((await request('notificationEvents?documentId=client-event', {
    method: 'POST',
    body: document({published: {booleanValue: true}}),
  })).status, 403);
  assert.equal((await request('notificationEvents/public-event', {
    method: 'PATCH',
    body: document({published: {booleanValue: false}}),
  })).status, 403);
});

test('installation tokens and delivery records are private to server operations', async () => {
  assert.equal((await request('notificationInstallations/private-installation')).status, 403);
  assert.equal((await request('notificationInstallations/private-installation', {
    method: 'PATCH',
    body: document({fcmToken: {stringValue: 'changed-token'}}),
  })).status, 403);
  assert.equal((await request('notificationDeliveryAttempts/private-delivery')).status, 403);
});

test('clients cannot list, create or delete private installation and delivery records', async () => {
  assert.equal((await request('notificationInstallations')).status, 403);
  assert.equal((await request('notificationInstallations?documentId=attacker-installation', {
    method: 'POST',
    body: document({fcmToken: {stringValue: 'attacker-controlled'}}),
  })).status, 403);
  assert.equal((await request('notificationInstallations/private-installation', {method: 'DELETE'})).status, 403);
  assert.equal((await request('notificationDeliveryAttempts')).status, 403);
  assert.equal((await request('notificationDeliveryAttempts/private-delivery', {method: 'DELETE'})).status, 403);
});

test('event collection queries require the public event predicates and exclude drafts', async () => {
  const filters = [
    ['schema', {stringValue: 'vozual.notification-event'}],
    ['schemaVersion', {integerValue: '1'}],
    ['type', {stringValue: 'new_signs'}],
    ['published', {booleanValue: true}],
  ].map(([fieldPath, value]) => ({
    fieldFilter: {field: {fieldPath}, op: 'EQUAL', value},
  }));
  const response = await runQuery({
    from: [{collectionId: 'notificationEvents'}],
    where: {compositeFilter: {op: 'AND', filters}},
  });
  assert.equal(response.status, 200);
  const rows = await response.json();
  assert.deepEqual(rows.filter(row => row.document).map(row => row.document.name.split('/').at(-1)), ['public-event']);
  assert.equal((await runQuery({from: [{collectionId: 'notificationEvents'}]})).status, 403);
});
