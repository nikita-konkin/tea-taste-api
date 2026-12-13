const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const app = require('../app');
const db = require('./db');
const { uploadDir } = require('../middlewares/upload');
const User = require('../models/user');

const password = 'Crane!73fern';
let email;
let owner;

async function login() {
  const result = await request(app).post('/sign-in').send({ email, password });
  return result.headers['set-cookie'];
}
const profile = (cookie) => request(app).get('/profile/me').set('Cookie', cookie);

beforeAll(async () => {
  await db.connect();
  await db.clear();
});
afterAll(db.close);
beforeEach(async () => {
  email = `${crypto.randomUUID()}@example.com`;
  await request(app).post('/sign-up').send({ email, password, name: 'Orchid' });
  owner = (await User.findOne({ email })).id;
});

test.each([
  ['old-style', {}],
  ['expired', { ver: 0, jti: crypto.randomUUID(), exp: 1 }],
])('A %s token is refused.', async (kind, claims) => {
  const token = jwt.sign({ _id: owner, ...claims }, 'dev-secret');
  expect((await profile(`jwt=${token}`)).status).toBe(401);
});

test('Signing out revokes the submitted cookie and leaves another cookie valid.', async () => {
  const first = await login();
  const second = await login();
  await request(app).post('/sign-out').set('Cookie', first);
  expect([(await profile(first)).status, (await profile(second)).status]).toEqual([401, 200]);
});

test('Changing a password revokes old cookies and issues a working replacement.', async () => {
  const first = await login();
  const result = await request(app).patch('/profile/password').set('Cookie', first)
    .send({ oldPassword: password, newPassword: 'Branch!8972' });
  const renewed = result.headers['set-cookie'] || 'jwt=missing';
  expect([(await profile(first)).status, (await profile(renewed)).status]).toEqual([401, 200]);
});

test('Account deletion rejects an incorrect password.', async () => {
  const result = await request(app).delete('/profile/me').set('Cookie', await login())
    .send({ password: 'wrong' });
  expect(result.status).toBe(403);
});

test('Account deletion removes the account and revokes its cookie.', async () => {
  const cookie = await login();
  const result = await request(app).delete('/profile/me').set('Cookie', cookie).send({ password });
  expect([result.status, await User.findById(owner), (await profile(cookie)).status])
    .toEqual([200, null, 401]);
});

test('A valid token past half its life receives a fresh cookie.', async () => {
  const iat = Math.floor(Date.now() / 1000) - 900;
  const token = jwt.sign({ _id: owner, ver: 0, jti: crypto.randomUUID(), iat }, 'dev-secret', {
    expiresIn: 1300,
  });
  const result = await profile(`jwt=${token}`);
  expect(result.headers['set-cookie']?.[0]).toMatch(/^jwt=ey/);
});

test('An old VK login cannot authorize deletion without a password.', async () => {
  await User.updateOne({ _id: owner }, { vkId: crypto.randomUUID() });
  const iat = Math.floor(Date.now() / 1000) - 638;
  const token = jwt.sign({ _id: owner, ver: 0, jti: crypto.randomUUID(), iat }, 'dev-secret', {
    expiresIn: 1800,
  });
  const result = await request(app).delete('/profile/me').set('Cookie', `jwt=${token}`);
  expect(result.status).toBe(403);
});

test('A recent login authorizes deletion of a VK account.', async () => {
  await User.updateOne({ _id: owner }, { vkId: crypto.randomUUID() });
  const result = await request(app).delete('/profile/me').set('Cookie', await login()).send({});
  expect(result.status).toBe(200);
});

test('Account deletion removes unreferenced uploads belonging to the user.', async () => {
  const file = path.join(uploadDir, `${owner}-${crypto.randomUUID()}.webp`);
  await fs.promises.writeFile(file, 'fixture');
  let fileExists;
  try {
    await request(app).delete('/profile/me').set('Cookie', await login()).send({ password });
    fileExists = fs.existsSync(file);
  } finally {
    if (fs.existsSync(file)) await fs.promises.unlink(file);
  }
  expect(fileExists).toBe(false);
});

test('Confirming a password reset invalidates a previously issued cookie.', async () => {
  const cookie = await login();
  const reset = await request(app).post('/password-reset/request').send({ email });
  await request(app).post('/password-reset/confirm').send({
    token: reset.body.resetToken, newPassword: 'River!582leaf',
  });
  expect((await profile(cookie)).status).toBe(401);
});

test('Account deletion removes the owner?s tasting and sync records.', async () => {
  const cookie = await login();
  const sessionId = crypto.randomUUID();
  const session = {
    header: { nameRU: 'Frosted pear' },
    brewings: [{ brewingCount: 4, aromas: [{ aromaCount: 17, aromaStage1: 'orchard' }],
      tastes: [{ tasteCount: 31, tasteStage1: 'spice' }] }],
  };
  const put = () => request(app).put(`/sync/session/${sessionId}`).set('Cookie', cookie)
    .send({ operationId: crypto.randomUUID(), session, baseRevision: 0 });
  await put();
  await put();
  await request(app).post('/suggestions').set('Cookie', cookie).send({ text: 'A longer note.' });
  await request(app).delete('/profile/me').set('Cookie', cookie).send({ password });
  const owned = { owner: User.db.base.Types.ObjectId.createFromHexString(owner) };
  const collections = [
    'teaforms', 'brewings', 'aromas', 'tastes', 'suggestions',
    'syncoperations', 'syncconflicts', 'synctombstones',
  ];
  const counts = await Promise.all(collections.map((name) => User.db.collection(name).countDocuments(owned)));
  expect(counts).toEqual(collections.map(() => 0));
});
