const { randomUUID } = require('crypto');
const request = require('supertest');
const app = require('../app');
const db = require('./db');
const User = require('../models/user');
const TeaForm = require('../models/teaform');
const { issueToken } = require('../utils/tokens');

const content = { header: { nameRU: 'Spring oolong' }, brewings: [] };
const createdAt = '2020-06-01T10:00:00.123Z';
const updatedAt = '2020-06-02T11:00:00.456Z';
let owner;
let cookie;
let sessionId;
let cursor;

const bootstrap = () => request(app).get('/sync/bootstrap').set('Cookie', cookie);
const put = (baseRevision, session, extra = {}) => request(app).put(`/sync/session/${sessionId}`)
  .set('Cookie', cookie).send({
    baseRevision, operationId: randomUUID(), session, ...extra,
  });

beforeAll(async () => {
  await db.connect();
  await db.clear();
});
afterAll(db.close);

beforeEach(async () => {
  const user = await User.create({ email: `${randomUUID()}@example.com`, password: 'Testing1!' });
  owner = user._id;
  cookie = `jwt=${issueToken({ cookie() {} }, user)}`;
  sessionId = randomUUID();
  cursor = (await bootstrap()).body.cursor;
  await put(0, content);
  await TeaForm.collection.updateOne({ owner, sessionId }, {
    $set: { createdAt: new Date(createdAt), updatedAt: new Date(updatedAt) },
  });
});

test('Bootstrap returns the stored creation and update timestamps', async () => {
  const res = await bootstrap();
  expect(res.body.sessions).toMatchObject([{ sessionId, createdAt, updatedAt }]);
});

test('Changes return the stored creation and update timestamps', async () => {
  const res = await request(app).get('/sync/changes').set('Cookie', cookie).query({ cursor });
  expect(res.body.changes).toMatchObject([{ sessionId, createdAt, updatedAt }]);
});

test('A conflict includes timestamps in the current live session', async () => {
  const res = await put(0, content);
  expect([res.status, res.body.current]).toMatchObject([409, { sessionId, createdAt, updatedAt }]);
});

test.each([
  ['createdAt', 'updatedAt', updatedAt],
  ['updatedAt', 'createdAt', createdAt],
])('Bootstrap omits a missing %s while returning the stored %s', async (missing, present, timestamp) => {
  await TeaForm.collection.updateOne({ owner, sessionId }, { $unset: { [missing]: 1 } });
  const res = await bootstrap();
  const session = res.body.sessions[0];
  expect([Object.hasOwn(session, missing), session[present]]).toEqual([false, timestamp]);
});

test('A replayed conflict still omits missing timestamps', async () => {
  await TeaForm.collection.updateOne({ owner, sessionId }, { $unset: { createdAt: 1, updatedAt: 1 } });
  const operationId = randomUUID();
  await put(0, content, { operationId });
  const retry = await put(0, content, { operationId });
  expect(retry.body.current).toEqual({
    sessionId, seq: 1, revision: 1, ...content,
  });
});

test.each([
  ['createdAt', createdAt],
  ['updatedAt', updatedAt],
])('A client cannot set %s through PUT', async (field, timestamp) => {
  const results = await Promise.all([
    put(1, { ...content, [field]: timestamp }),
    put(1, content, { [field]: timestamp }),
    put(1, { ...content, header: { ...content.header, [field]: timestamp } }),
  ]);
  expect(results.map((res) => res.status)).toEqual([400, 400, 400]);
});
