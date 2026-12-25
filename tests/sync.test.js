const { createHmac, randomUUID } = require('crypto');
const request = require('supertest');
const app = require('../app');
const db = require('./db');
const User = require('../models/user');

let cookie;
let adminCookie;
let sid;
const brew = { description: 'Mineral rinse', brewingTime: '0:0:37', brewingRating: 7 };
const header = { nameRU: 'Slate & plum', weight: 9, description: 'Bright finish' };
const password = 'Tangerine!69';

async function login(admin = false) {
  const email = `${randomUUID()}@example.com`;
  await request(app).post('/sign-up').send({ email, password, name: 'Taster' });
  if (admin) await User.updateOne({ email }, { role: 'admin' });
  const res = await request(app).post('/sign-in').send({ email, password });
  return res.headers['set-cookie'];
}

const call = (method, path, body, auth = cookie) => request(app)[method](path)
  .set('Cookie', auth).send(body);
const bootstrap = () => call('get', '/sync/bootstrap');
const changes = (cursor, limit = 1) => call('get', '/sync/changes').query({ cursor, limit });
const put = (baseRevision, session, operationId = randomUUID()) =>
  call('put', `/sync/session/${sid}`, { baseRevision, operationId, session });

beforeAll(async () => {
  await db.connect();
  await db.clear();
  cookie = await login();
  adminCookie = await login(true);
});
afterAll(db.close);
beforeEach(() => { sid = randomUUID(); });

test('A retry returns the stored result without creating a second session.', async () => {
  const operation = randomUUID();
  const cursor = (await bootstrap()).body.cursor || 'missing';
  const attempts = await Promise.all([
    put(0, { header, brewings: [{ ...brew, brewingCount: 3 }] }, operation),
    put(0, { header, brewings: [{ ...brew, brewingCount: 3 }] }, operation),
  ]);
  const feed = await changes(cursor);
  expect({
    results: attempts.map(({ status, body }) => [status, body.revision]),
    changes: feed.body.changes,
    hasMore: feed.body.hasMore,
  }).toMatchObject({
    results: [[200, 1], [200, 1]],
    changes: [{ sessionId: sid, revision: 1, brewings: [{ brewingCount: 3, ...brew }] }],
    hasMore: false,
  });
});

test('A conflicting edit keeps both versions and a retry returns the same conflict.', async () => {
  await put(0, { header, brewings: [] });
  const operation = randomUUID();
  const incoming = { header: { nameRU: 'Apricot kiln', price: 2.715 }, brewings: [] };
  const first = await put(0, incoming, operation);
  const retry = await put(0, incoming, operation);
  const stored = await User.db.collection('syncconflicts').find({ sessionId: sid }).toArray();
  expect([first.status, retry.body, stored]).toMatchObject([
    409,
    { ...first.body, revision: 1, current: { header } },
    [{ payload: incoming, baseRevision: 0 }],
  ]);
});

test.each([
  ['post', '/create-form/:id', header, { header }],
  ['patch', '/create-form/:id', { weight: 13 }, { header: { weight: 13 } }],
  ['post', '/my-brewings/:id/brew/3', { ...brew, publicAccess: false }, { brewings: [brew] }],
  ['patch', '/my-brewings/:id/brew/3', { brewingRating: 9 }, { brewings: [{ brewingRating: 9 }] }],
  ['post', '/my-aromas/:id/brew/3/aroma/17', { aromaStage1: 'old.path', publicAccess: false }, { brewings: [{ aromas: [{ aromaCount: 17 }] }] }],
  ['patch', '/my-aromas/:id/brew/3/aroma/17', { aromaStage1: 'hay' }, { brewings: [{ aromas: [{ aromaStage1: 'hay' }] }] }],
  ['post', '/my-tastes/:id/brew/3/taste/23', { tasteStage1: 'old.path', publicAccess: false }, { brewings: [{ tastes: [{ tasteCount: 23 }] }] }],
  ['patch', '/my-tastes/:id/brew/3/taste/23', { tasteStage1: 'hay' }, { brewings: [{ tastes: [{ tasteStage1: 'hay' }] }] }],
  ['delete', '/my-brewings/:id/brew/3', null, { brewings: [] }],
  ['delete', '/my-brews/:id', null, { brewings: [{ brewingCount: 3, aromas: expect.any(Array) }] }],
  ['delete', '/my-aromas/:id/brew/3/aroma/17', null, { brewings: [{ aromas: [] }] }],
  ['delete', '/my-aromas/:id', null, { brewings: [{ aromas: [] }] }],
  ['delete', '/my-tastes/:id/brew/3/taste/23', null, { brewings: [{ tastes: [] }] }],
  ['delete', '/my-tastes/:id', null, { brewings: [{ tastes: [] }] }],
  ['delete', '/my-form/:id', null, { deleted: true }],
  ['delete', '/admin/forms/:id', null, { deleted: true }],
])('%s %s appears in the change feed.', async (method, route, body, expected) => {
  const formCreate = method === 'post' && route.startsWith('/create-form');
  if (!formCreate) {
    const withBrew = !(method === 'post' && route.startsWith('/my-brewings'));
    await put(0, {
      header,
      brewings: withBrew ? [{
        ...brew,
        brewingCount: 3,
        aromas: [{ aromaCount: 17, aromaStage1: 'bark' }],
        tastes: method === 'post' && route.startsWith('/my-tastes')
          ? [] : [{ tasteCount: 23, tasteStage1: 'plum' }],
      }] : [],
    });
  }
  const cursor = (await bootstrap()).body.cursor || 'missing';
  const edit = await call(method, route.replace(':id', sid), body, route.startsWith('/admin') ? adminCookie : cookie);
  const feed = await changes(cursor);
  expect([edit.status, feed.body.changes]).toMatchObject([
    200, [{ sessionId: sid, revision: formCreate ? 1 : 2, ...expected }],
  ]);
});

test('Publication changes appear in the change feed and sync bidirectionally.', async () => {
  await put(0, { header, brewings: [] });
  const cursor = (await bootstrap()).body.cursor || 'missing';
  await call('patch', `/create-form/${sid}`, { publicAccess: true });
  const fromSite = await changes(cursor);
  expect(fromSite.body.changes).toMatchObject([{ sessionId: sid, publicAccess: true, revision: 2 }]);
  const fromApp = await put(2, { header, brewings: [], publicAccess: false });
  expect(fromApp.status).toBe(200);
  const afterApp = await changes(fromSite.body.cursor);
  expect(afterApp.body.changes).toMatchObject([{ sessionId: sid, revision: 3 }]);
  expect(Boolean(afterApp.body.changes[0].publicAccess)).toBe(false);
});

test('Blocked tastings cannot be published via sync and photos validate ownership.', async () => {
  await put(0, { header, brewings: [] });
  const stored = User.db.collection('teaforms');
  const doc = await stored.findOne({ sessionId: sid });
  await stored.updateOne({ sessionId: sid }, { $set: { blocked: true } });
  const blockedRes = await put(1, { header, brewings: [], publicAccess: true });
  expect(blockedRes.status).toBe(403);

  const foreignPhoto = [{ url: '/api/uploads/000000000000000000000000-photo.jpg', kind: 'dry' }];
  const badPhotoRes = await put(1, { header, brewings: [], photos: foreignPhoto });
  expect(badPhotoRes.status).toBe(403);

  const ownPhoto = [{ url: `/api/uploads/${doc.owner}-photo.jpg`, kind: 'dry', thumb: `/api/uploads/${doc.owner}-photo-thumb.webp` }];
  const okRes = await put(1, { header, brewings: [], photos: ownPhoto });
  expect(okRes.status).toBe(200);
  const boot = await bootstrap();
  const synced = boot.body.sessions.find((s) => s.sessionId === sid);
  expect(synced).toMatchObject({ blocked: true, photos: ownPhoto });
});

test('A malformed cursor is rejected.', async () => {
  expect((await changes('not.a~cursor')).status).toBe(400);
});

test('Bootstrap carries the first cursor through the last page.', async () => {
  const first = await call('get', '/sync/bootstrap').query({ limit: 1 });
  await put(0, { header, brewings: [] });
  const second = await call('get', '/sync/bootstrap').query({ limit: 1, page: first.body.nextPage });
  expect([second.body.cursor, second.body.sessions?.[0]?.sessionId])
    .toEqual([first.body.cursor, expect.not.stringMatching(first.body.sessions[0].sessionId)]);
});

test('A cursor ahead of a restored owner sequence requires bootstrap.', async () => {
  const other = await login();
  const result = await call('put', `/sync/session/${sid}`, {
    baseRevision: 0, operationId: randomUUID(), session: { header, brewings: [] },
  }, other);
  const boot = await call('get', '/sync/bootstrap', null, other);
  const { owner } = await User.db.collection('teaforms').findOne({ sessionId: result.body.sessionId });
  await User.updateOne({ _id: owner }, { syncSeq: 0 });
  const feed = await call('get', '/sync/changes', null, other).query({ cursor: boot.body.cursor });
  expect([feed.status, feed.body.code]).toEqual([410, 'bootstrap_required']);
});

test('A cursor older than the deletion horizon requires bootstrap.', async () => {
  const boot = await bootstrap();
  const [part] = boot.body.cursor.split('.');
  const fields = JSON.parse(Buffer.from(part, 'base64url'));
  fields.at -= 181 * 86400000;
  const body = Buffer.from(JSON.stringify(fields)).toString('base64url');
  const signature = createHmac('sha256', 'dev-secret').update(body).digest('base64url');
  const feed = await changes(`${body}.${signature}`);
  expect([feed.status, feed.body.code]).toEqual([410, 'bootstrap_required']);
});

test('A retry of an offline deletion leaves a single tombstone.', async () => {
  await put(0, { header, brewings: [] });
  const { cursor } = (await bootstrap()).body;
  const operation = randomUUID();
  await put(1, null, operation);
  await put(1, null, operation);
  expect((await changes(cursor)).body.changes).toEqual([
    { sessionId: sid, seq: expect.any(Number), deletedAt: expect.any(String), deleted: true, revision: 2 },
  ]);
});

test('Replacing content preserves the site-owned publication, slug, moderation and voice fields.', async () => {
  await call('post', `/create-form/${sid}`, { ...header, publicAccess: true });
  const stored = User.db.collection('teaforms');
  await stored.updateOne({ sessionId: sid }, {
    $set: { blocked: true, 'voice.transcript': 'Leave this voice recording alone.' },
  });
  const before = await stored.findOne({ sessionId: sid });
  const result = await put(1, { header: { nameRU: 'Apricot smoke' }, brewings: [] });
  expect([result.body.revision, await stored.findOne({ sessionId: sid })]).toMatchObject([
    2, {
      nameRU: 'Apricot smoke',
      slug: before.slug,
      publicAccess: true,
      blocked: true,
      voice: { transcript: 'Leave this voice recording alone.' },
    },
  ]);
});

test('A session deleted on the site is recreated at base 0 with the next revision.', async () => {
  await put(0, { header, brewings: [] });
  await call('delete', `/my-form/${sid}`);
  const res = await put(0, { header, brewings: [{ ...brew, brewingCount: 2 }] });
  expect([res.status, res.body.revision]).toEqual([200, 3]);
});

test('A deletion that meets a site deletion gets the tombstone back.', async () => {
  await put(0, { header, brewings: [] });
  await call('delete', `/my-form/${sid}`);
  const res = await put(1, null);
  expect([res.status, res.body.current]).toMatchObject([409, { sessionId: sid, revision: 2, deleted: true }]);
});

test('Concurrent edits on different sessions can be read in sequence across pages.', async () => {
  const { cursor } = (await bootstrap()).body;
  const other = randomUUID();
  await Promise.all([sid, other].map((id) => call('put', `/sync/session/${id}`, {
    baseRevision: 0, operationId: randomUUID(), session: { header, brewings: [] },
  })));
  const first = (await changes(cursor)).body;
  const second = (await changes(first.cursor)).body;
  const entries = [...first.changes, ...second.changes];
  expect([first.hasMore, second.hasMore, entries.map((item) => item.seq), entries.map((item) => item.sessionId).sort()])
    .toEqual([true, false, [entries[0].seq, entries[0].seq + 1], [sid, other].sort()]);
});
