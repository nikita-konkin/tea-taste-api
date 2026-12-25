const nodemailer = require('nodemailer');
const request = require('supertest');
const app = require('../app');
const db = require('./db');
const User = require('../models/user');

jest.mock('nodemailer');

const letter = async (locale) => {
  const sent = [];
  nodemailer.createTransport.mockReturnValue({ sendMail: async (mail) => { sent.push(mail); } });
  const email = `reader-${Math.random().toString(36).slice(2)}@example.com`;
  await User.create({ name: 'Reader', email, password: 'Abc1!xyz' });
  await request(app).post('/password-reset/request').set('X-Locale', locale).send({ email });
  return sent[0];
};

beforeAll(async () => {
  process.env.SMTP_HOST = 'smtp.example.com';
  process.env.FRONTEND_URL = 'https://tea.example.com';
  await db.connect();
  await db.clear();
});

afterAll(async () => { await db.close(); });

test.each([
  ['', 'Восстановление пароля — Форма Чая'],
  ['en', 'Reset your password — Tea Form'],
  ['zh', '重置密码 — 茶记'],
])('The reset email in the %j locale has a translated subject', async (locale, subject) => {
  expect((await letter(locale)).subject).toBe(subject);
});

test.each([
  ['', 'действует 1 час'],
  ['en', 'valid for 1 hour'],
  ['zh', '1 小时内有效'],
])('The reset email in the %j locale has translated text', async (locale, text) => {
  expect((await letter(locale)).text).toContain(text);
});

test.each([
  ['', 'https://tea.example.com/reset-password?token='],
  ['en', 'https://tea.example.com/en/reset-password?token='],
  ['zh', 'https://tea.example.com/zh/reset-password?token='],
])('The reset email in the %j locale links to the page in that language', async (locale, link) => {
  expect((await letter(locale)).text).toContain(`\n${link}`);
});
