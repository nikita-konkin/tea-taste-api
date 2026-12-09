const http = require('http');
const { complete, isConfigured } = require('../utils/deepseek');

// A stand-in for api.deepseek.com on an ephemeral local port: it records what
// arrives and answers with whatever the test hands it.
const fake = (status, reply) => new Promise((resolve) => {
  const requests = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      requests.push({ headers: req.headers, url: req.url, body: JSON.parse(raw) });
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(typeof reply === 'string' ? reply : JSON.stringify(reply));
    });
  });
  server.listen(0, '127.0.0.1', () => {
    process.env.DEEPSEEK_BASE_URL = `http://127.0.0.1:${server.address().port}`;
    process.env.DEEPSEEK_API_KEY = `sk-${Math.random().toString(36).slice(2)}`;
    resolve({ requests, close: () => new Promise((done) => { server.close(done); server.closeAllConnections(); }) });
  });
});

const answer = (content, finish = 'stop') => ({
  model: 'deepseek-flash',
  choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: finish }],
  usage: { prompt_tokens: 912, completion_tokens: 37, total_tokens: 949 },
});

const schema = () => ({
  type: 'object',
  properties: { [`поле${Math.floor(Math.random() * 1000)}`]: { type: ['string', 'null'] } },
});

test('the reply text comes back from a finished answer', async () => {
  const text = `{"nameRU": "Шэн ${Math.random().toString(36).slice(2)}"}`;
  const server = await fake(200, answer(text));
  const result = await complete({ system: 'Разбери', user: 'запись', schema: schema() });
  await server.close();
  expect(result.text).toBe(text);
});

test('the schema reaches the model inside the system prompt', async () => {
  const shape = schema();
  const server = await fake(200, answer('{}'));
  await complete({ system: 'Разбери', user: 'запись', schema: shape });
  await server.close();
  expect(server.requests[0].body.messages[0].content).toContain(JSON.stringify(shape));
});

test('a schema turns on json output', async () => {
  const server = await fake(200, answer('{}'));
  await complete({ system: 'Разбери', user: 'запись', schema: schema() });
  await server.close();
  expect(server.requests[0].body.response_format).toEqual({ type: 'json_object' });
});

test('thinking stays off so the answer arrives before the proxy gives up', async () => {
  const server = await fake(200, answer('{}'));
  await complete({ system: 'Разбери', user: 'запись', schema: schema() });
  await server.close();
  expect(server.requests[0].body.thinking).toEqual({ type: 'disabled' });
});

test('the key travels as a bearer token', async () => {
  const server = await fake(200, answer('{}'));
  await complete({ system: 'Разбери', user: 'запись' });
  await server.close();
  expect(server.requests[0].headers.authorization).toBe(`Bearer ${process.env.DEEPSEEK_API_KEY}`);
});

test('an answer cut off by max_tokens is not passed off as complete', async () => {
  const server = await fake(200, answer('{"brewings": [{"number": 1', 'length'));
  const result = await complete({ system: 'Разбери', user: 'запись', schema: schema() });
  await server.close();
  expect(result.ok).toBe(false);
});

test('a blank answer is not passed off as json', async () => {
  const server = await fake(200, answer(' '.repeat(3 + Math.floor(Math.random() * 40))));
  const result = await complete({ system: 'Разбери', user: 'запись', schema: schema() });
  await server.close();
  expect(result.ok).toBe(false);
});

test('a refused request names the status it came back with', async () => {
  const status = [401, 402, 429, 503][Math.floor(Math.random() * 4)];
  const server = await fake(status, '{"error": {"message": "nope"}}');
  const result = await complete({ system: 'Разбери', user: 'запись' });
  await server.close();
  expect(result.reason).toContain(String(status));
});

test('without a key the client does not claim to be configured', () => {
  delete process.env.DEEPSEEK_API_KEY;
  expect(isConfigured()).toBe(false);
});
