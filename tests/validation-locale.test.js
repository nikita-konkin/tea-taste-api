const request = require('supertest');
const app = require('../app');

test.each([
  ['en', 'Enter a valid email address'],
  ['zh', '请输入有效的电子邮箱地址'],
  ['', 'Введите действительный адрес электронной почты'],
])('Sign-in validates the email in the %j locale', async (locale, message) => {
  const res = await request(app).post('/sign-in').set('X-Locale', locale)
    .send({ email: 'invalid', password: 'Testing1!' });
  expect([res.status, res.body.message]).toEqual([400, message]);
});

test('Sign-up explains the password rules in the preferred language', async () => {
  const res = await request(app).post('/sign-up').set('Accept-Language', 'zh-Hans,en;q=0.8')
    .send({ name: 'Taster', email: 'taster@example.com', password: 'weak' });
  expect([res.status, res.body.message]).toEqual([400, '密码必须为 4 到 30 个字符，并包含大小写字母、数字和符号']);
});

test('A public tasting route localizes invalid path parameters', async () => {
  const res = await request(app).get('/public-form/invalid!').set('X-Locale', 'zh');
  expect([res.status, res.body.message]).toEqual([400, '“sessionId”的格式无效']);
});
