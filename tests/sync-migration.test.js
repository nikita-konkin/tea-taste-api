const mongoose = require('mongoose');
const { randomUUID } = require('crypto');
const db = require('./db');
const User = require('../models/user');
const TeaForm = require('../models/teaform');
const Brewing = require('../models/brewing');
const { migrate } = require('../utils/migrateSyncFoundation');

const owner = new mongoose.Types.ObjectId();
const sessionId = randomUUID();
const key = { owner, sessionId };
const older = new Date('2025-02-17T11:31:04Z');
const newer = new Date('2025-03-29T09:16:44Z');
const log = () => {};

beforeAll(async () => {
  await db.connect();
  await db.clear();
  await TeaForm.collection.dropIndex('sync_session_key');
  await Brewing.collection.dropIndex('sync_session_key');
  await User.collection.insertOne({ _id: owner, email: 'migration@example.com' });
  await TeaForm.collection.insertMany([
    { ...key, nameRU: 'Latest title', updatedAt: newer },
    { ...key, nameRU: 'Older title', updatedAt: older },
  ]);
  await Brewing.collection.insertMany([
    { ...key, brewingCount: 4, description: 'Older note', updatedAt: older },
    { ...key, brewingCount: 4, description: 'Latest note', updatedAt: newer },
    { ...key, brewingCount: 9, description: 'Another brewing', updatedAt: older },
  ]);
});
afterAll(db.close);

test('A dry run reports duplicate groups and leaves them intact.', async () => {
  const lines = [];
  await migrate(false, (line) => lines.push(line));
  expect([lines.filter((line) => line.includes('keep')).length, await TeaForm.countDocuments(key)])
    .toEqual([2, 2]);
});

test('Applying twice keeps the newest copies, retains other children, and backfills once.', async () => {
  await migrate(true, log);
  await migrate(true, log);
  const forms = await TeaForm.find(key).lean();
  const brewings = await Brewing.find(key).sort({ brewingCount: 1 }).lean();
  const indexes = await TeaForm.collection.indexes();
  expect([forms, brewings, indexes.find(({ name }) => name === 'sync_session_key')])
    .toMatchObject([
      [{ nameRU: 'Latest title', revision: 1, seq: 1 }],
      [{ description: 'Latest note' }, { description: 'Another brewing' }],
      { unique: true, key: { owner: 1, sessionId: 1 } },
    ]);
});
