import assert from 'node:assert/strict';
import test from 'node:test';
import {Timestamp} from 'firebase-admin/firestore';
import {createAccountAccessHandler} from '../src/account-access.js';

const CREATED_AT = Date.parse('2026-11-20T12:00:00.000Z');

function createHarness({
  access = {}, usage = {}, action = 'status',
  verifyIdToken = async () => ({uid: 'account-a'}),
} = {}) {
  const documents = new Map([
    ['access/account-a', access],
    ['usage/account-a/periods/2026-11-29', usage],
  ]);
  const writes = [];
  const db = {
    doc(path) { return {path}; },
    async runTransaction(callback) {
      const pending = [];
      const transaction = {
        async get(reference) {
          const value = documents.get(reference.path);
          return {exists: value !== undefined, data: () => value};
        },
        set(reference, value, options) { pending.push({reference, value, options}); },
      };
      const result = await callback(transaction);
      for (const write of pending) {
        const current = documents.get(write.reference.path) ?? {};
        const next = write.options?.merge ? {...current, ...write.value} : write.value;
        documents.set(write.reference.path, next);
        writes.push(write);
      }
      return result;
    },
  };
  let authUserLookups = 0;
  const auth = {
    verifyIdToken,
    async getUser() {
      authUserLookups += 1;
      return {metadata: {creationTime: new Date(CREATED_AT).toISOString()}};
    },
  };
  const handler = createAccountAccessHandler({auth, db, now: () => CREATED_AT + 1000});
  const req = {
    method: 'POST',
    headers: {authorization: 'Bearer valid-token'},
    body: {action, periodId: '2026-11-29', consumedSeconds: 90},
    is: contentType => contentType === 'application/json',
  };
  const response = {
    statusCode: 200,
    headers: {},
    set(name, value) { this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  return {handler, req, response, documents, writes, get authUserLookups() { return authUserLookups; }};
}

test('account sync stores the Auth creation time and raises the saved usage total', async () => {
  const harness = createHarness({access: {plan: 'plus', provider: 'google-play'}});
  await harness.handler(harness.req, harness.response);

  assert.equal(harness.response.statusCode, 200);
  assert.equal(harness.response.body.trialStartedAt, CREATED_AT);
  assert.equal(harness.response.body.usage.consumedSeconds, 90);
  assert.equal(harness.documents.get('access/account-a').plan, 'plus');
  assert.equal(harness.documents.get('access/account-a').trialStartedAt.toMillis(), CREATED_AT);
  assert.equal(harness.documents.get('usage/account-a/periods/2026-11-29').consumedSeconds, 90);
  assert.equal(harness.response.headers['Cache-Control'], 'no-store');
});

test('account sync never lowers usage or replaces a newer trial anchor', async () => {
  const earlierAnchor = Timestamp.fromMillis(CREATED_AT - 1000);
  const harness = createHarness({
    access: {plan: 'plus', trialStartedAt: earlierAnchor},
    usage: {periodId: '2026-11-29', consumedSeconds: 120},
  });
  harness.req.body.consumedSeconds = 45;
  await harness.handler(harness.req, harness.response);

  assert.equal(harness.response.statusCode, 200);
  assert.equal(harness.response.body.trialStartedAt, CREATED_AT - 1000);
  assert.equal(harness.response.body.usage.consumedSeconds, 120);
  assert.equal(harness.documents.get('access/account-a').trialStartedAt.toMillis(), CREATED_AT - 1000);
  assert.equal(harness.documents.get('access/account-a').plan, 'plus');
  assert.equal(harness.documents.get('usage/account-a/periods/2026-11-29').consumedSeconds, 120);
  assert.equal(harness.writes.length, 0);
});

test('account sync rejects invalid local dates and revoked Firebase tokens', async () => {
  const invalidDate = createHarness();
  invalidDate.req.body.periodId = '2026-02-30';
  await invalidDate.handler(invalidDate.req, invalidDate.response);
  assert.equal(invalidDate.response.statusCode, 400);

  const revokedToken = createHarness({verifyIdToken: async () => { throw new Error('revoked'); }});
  await revokedToken.handler(revokedToken.req, revokedToken.response);
  assert.equal(revokedToken.response.statusCode, 401);
});

test('usage-only sync saves monotonic totals without looking up the Auth profile', async () => {
  const harness = createHarness({action: 'usage'});
  await harness.handler(harness.req, harness.response);

  assert.equal(harness.response.statusCode, 200);
  assert.equal(harness.response.body.trialStartedAt, undefined);
  assert.equal(harness.response.body.usage.consumedSeconds, 90);
  assert.equal(harness.authUserLookups, 0);
  assert.equal(harness.writes.some(write => write.reference.path === 'access/account-a'), false);
});
