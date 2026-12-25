const request = require('supertest');
const app = require('../app');

afterEach(() => { delete process.env.MIN_APP_VERSION; });

const status = async (minimum, version) => {
  if (minimum) process.env.MIN_APP_VERSION = minimum;
  const call = request(app).get('/sync/changes');
  return (await (version === undefined ? call : call.set('X-App-Version', version))).status;
};

test.each([
  ['an older app', '7', '6', 426],
  ['the oldest supported app', '7', '7', 401],
  ['a newer app', '7', '12', 401],
  ['the site, which names no version', '7', undefined, 401],
  ['an unreadable version', '7', 'beta', 401],
  ['any app when no minimum is set', '', '1', 401],
])('A request from %s gets the right status', async (_, minimum, version, expected) => {
  expect(await status(minimum, version)).toBe(expected);
});

test.each([
  ['', 'Эта версия приложения устарела. Обновите его, чтобы продолжить'],
  ['en', 'This version of the app is out of date. Update it to continue'],
  ['zh', '此应用版本已过期，请更新后继续使用'],
])('An older app is told to update in the %j locale', async (locale, message) => {
  process.env.MIN_APP_VERSION = '7';
  const res = await request(app).get('/sync/changes').set('X-App-Version', '6').set('X-Locale', locale);
  expect(res.body).toEqual({ status: 'error', code: 'update_required', message });
});

test('An older app cannot sign in', async () => {
  process.env.MIN_APP_VERSION = '7';
  const res = await request(app).post('/sign-in').set('X-App-Version', '6')
    .send({ email: 'taster@example.com', password: 'Abc1!xyz' });
  expect(res.status).toBe(426);
});
