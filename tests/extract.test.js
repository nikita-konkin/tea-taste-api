const http = require('http');
const request = require('supertest');
const app = require('../app');
const db = require('./db');
const User = require('../models/user');
const TeaForm = require('../models/teaform');
const Brewing = require('../models/brewing');
const Aroma = require('../models/aroma');
const Taste = require('../models/taste');
const { MONTHLY_LIMIT_FILLINGS, currentPeriod } = require('../utils/extractQuota');
const { issueToken } = require('../utils/tokens');

// A stand-in for api.deepseek.com on an ephemeral local port, as in
// tests/deepseek.test.js. It records every request and answers with whatever the
// test hands it, so each test controls both what DeepSeek returns and whether it
// was called at all.
const startDeepSeek = (content, status = 200, finish = 'stop') => new Promise((resolve) => {
  const requests = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      requests.push({ headers: req.headers, body: JSON.parse(raw) });
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        model: 'deepseek-flash',
        choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: finish }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      }));
    });
  });
  server.listen(0, '127.0.0.1', () => {
    process.env.DEEPSEEK_BASE_URL = `http://127.0.0.1:${server.address().port}`;
    process.env.DEEPSEEK_API_KEY = `sk-${Math.random().toString(36).slice(2)}`;
    resolve({
      requests,
      close: () => new Promise((done) => { server.close(done); server.closeAllConnections(); }),
    });
  });
});

const formAnswer = (nameRU) => JSON.stringify({
  isTeaTasting: true,
  topic: '',
  nameRU,
  brewings: [],
});

// Each test gets its own user rather than sharing one, so no test depends on the
// state another left behind. The cookie is minted directly: signing up over HTTP
// in every test would run into the sign-in rate limit.
const newUser = async () => {
  const user = await User.create({
    name: 'Дегустатор',
    email: `extract-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`,
    password: `Aa1!${Math.random().toString(36).slice(2)}`,
  });
  return { cookie: [`jwt=${issueToken({ cookie: () => {} }, user)}`], userId: String(user._id) };
};

const fill = (cookie, parts) => request(app).post('/extract').set('Cookie', cookie).send({ parts });

beforeAll(async () => {
  await db.connect();
  await db.clear();
});

afterAll(async () => {
  delete process.env.DEEPSEEK_BASE_URL;
  delete process.env.DEEPSEEK_API_KEY;
  await db.close();
});

test('returns the form that DeepSeek produced for the parts', async () => {
  const { cookie } = await newUser();
  const nameRU = `Шэн ${Math.random().toString(36).slice(2)}`;
  const server = await startDeepSeek(formAnswer(nameRU));
  let res;
  try {
    res = await fill(cookie, [{ brewingNumber: 0, transcript: 'взял на пробу' }]);
  } finally {
    await server.close();
  }
  expect(res.body.data.nameRU).toBe(nameRU);
});

test('reports how many fillings are left this month', async () => {
  const { cookie } = await newUser();
  const server = await startDeepSeek(formAnswer('Шу пуэр'));
  let res;
  try {
    res = await fill(cookie, [{ brewingNumber: 0, transcript: 'взял на пробу' }]);
  } finally {
    await server.close();
  }
  expect(res.body.left).toBe(MONTHLY_LIMIT_FILLINGS - 1);
});

test('labels each note with its brewing number in the text sent to DeepSeek', async () => {
  const { cookie } = await newUser();
  const server = await startDeepSeek(formAnswer('Шу пуэр'));
  try {
    await fill(cookie, [
      { brewingNumber: 2, transcript: 'терпкий' },
      { brewingNumber: 0, transcript: 'взял на пробу' },
    ]);
  } finally {
    await server.close();
  }
  expect(server.requests[0].body.messages[1].content).toMatch(/\[Пролив 2\] терпкий\n\[О чае\] взял на пробу/);
});

test('ignores blank notes among real ones', async () => {
  const { cookie } = await newUser();
  const server = await startDeepSeek(formAnswer('Шу пуэр'));
  try {
    await fill(cookie, [
      { brewingNumber: 1, transcript: `терпкий ${Math.random().toString(36).slice(2)}` },
      { brewingNumber: 2, transcript: '   ' },
    ]);
  } finally {
    await server.close();
  }
  expect(server.requests[0].body.messages[1].content).not.toContain('[Пролив 2]');
});

test('refuses a request without a cookie', async () => {
  const res = await request(app).post('/extract')
    .send({ parts: [{ brewingNumber: 0, transcript: 'взял на пробу' }] });
  expect(res.status).toBe(401);
});

test('refuses an empty parts array', async () => {
  const { cookie } = await newUser();
  const res = await fill(cookie, []);
  expect(res.status).toBe(400);
});

test('refuses parts whose transcripts are all blank', async () => {
  const { cookie } = await newUser();
  const res = await fill(cookie, [
    { brewingNumber: 0, transcript: '   ' },
    { brewingNumber: 1, transcript: '' },
  ]);
  expect(res.status).toBe(400);
});

test('refuses transcripts longer than 20,000 characters together', async () => {
  const { cookie } = await newUser();
  const res = await fill(cookie, [
    { brewingNumber: 1, transcript: 'x'.repeat(15000) },
    { brewingNumber: 2, transcript: 'y'.repeat(15000) },
  ]);
  expect(res.status).toBe(400);
});

test('refuses once the month allowance is used up', async () => {
  const { cookie, userId } = await newUser();
  await User.updateOne({ _id: userId }, {
    extractCount: MONTHLY_LIMIT_FILLINGS,
    extractPeriod: currentPeriod(),
  });
  const res = await fill(cookie, [{ brewingNumber: 0, transcript: 'взял на пробу' }]);
  expect(res.status).toBe(429);
});

test('does not call DeepSeek once the month allowance is used up', async () => {
  const { cookie, userId } = await newUser();
  await User.updateOne({ _id: userId }, {
    extractCount: MONTHLY_LIMIT_FILLINGS,
    extractPeriod: currentPeriod(),
  });
  const server = await startDeepSeek(formAnswer('Шу пуэр'));
  try {
    await fill(cookie, [{ brewingNumber: 0, transcript: 'взял на пробу' }]);
  } finally {
    await server.close();
  }
  expect(server.requests).toHaveLength(0);
});

test('starts the allowance over in a new month', async () => {
  const { cookie, userId } = await newUser();
  await User.updateOne({ _id: userId }, {
    extractCount: MONTHLY_LIMIT_FILLINGS,
    extractPeriod: '2001-01',
  });
  const server = await startDeepSeek(formAnswer('Шу пуэр'));
  let res;
  try {
    res = await fill(cookie, [{ brewingNumber: 0, transcript: 'взял на пробу' }]);
  } finally {
    await server.close();
  }
  expect(res.body.left).toBe(MONTHLY_LIMIT_FILLINGS - 1);
});

test('answers 502 when DeepSeek fails', async () => {
  const { cookie } = await newUser();
  const server = await startDeepSeek('', 500);
  let res;
  try {
    res = await fill(cookie, [{ brewingNumber: 0, transcript: 'взял на пробу' }]);
  } finally {
    await server.close();
  }
  expect(res.status).toBe(502);
});

test('does not count a filling that DeepSeek failed', async () => {
  const { cookie, userId } = await newUser();
  const server = await startDeepSeek('', 500);
  try {
    await fill(cookie, [{ brewingNumber: 0, transcript: 'взял на пробу' }]);
  } finally {
    await server.close();
  }
  const user = await User.findById(userId).select('extractCount');
  expect(user.extractCount).toBe(0);
});

test('stores no form, brewing, aroma or taste', async () => {
  const { cookie, userId } = await newUser();
  const server = await startDeepSeek(formAnswer('Шу пуэр'));
  try {
    await fill(cookie, [
      { brewingNumber: 0, transcript: 'взял на пробу' },
      { brewingNumber: 1, transcript: 'терпкий' },
    ]);
  } finally {
    await server.close();
  }
  const counts = await Promise.all([
    TeaForm.countDocuments({ owner: userId }),
    Brewing.countDocuments({ owner: userId }),
    Aroma.countDocuments({ owner: userId }),
    Taste.countDocuments({ owner: userId }),
  ]);
  expect(counts).toEqual([0, 0, 0, 0]);
});

test('two concurrent requests at 499 used leave exactly one success', async () => {
  const { cookie, userId } = await newUser();
  await User.updateOne({ _id: userId }, {
    extractCount: MONTHLY_LIMIT_FILLINGS - 1,
    extractPeriod: currentPeriod(),
  });
  const server = await startDeepSeek(formAnswer('Шу пуэр'));
  let answers;
  try {
    answers = await Promise.all([
      fill(cookie, [{ brewingNumber: 0, transcript: 'взял на пробу' }]),
      fill(cookie, [{ brewingNumber: 1, transcript: 'терпкий' }]),
    ]);
  } finally {
    await server.close();
  }
  expect(answers.map((res) => res.status).sort()).toEqual([200, 429]);
});
