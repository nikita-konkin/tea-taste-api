const TeaForm = require('../models/teaform');
const Brewing = require('../models/brewing');
const Aroma = require('../models/aroma');
const Taste = require('../models/taste');

const sessionKey = { owner: 1, sessionId: 1 };
const brewingKey = { ...sessionKey, brewingCount: 1 };
const keys = [
  [TeaForm, sessionKey],
  [Brewing, brewingKey],
  [Aroma, { ...brewingKey, aromaCount: 1 }],
  [Taste, { ...brewingKey, tasteCount: 1 }],
];

async function buildSessionIndexes() {
  await keys.reduce(async (pending, [model, key]) => {
    await pending;
    const collection = model.db.db.collection(model.collection.name);
    // Existing non-unique indexes can coexist with this index on MongoDB 6+.
    await collection.createIndex(key, { unique: true, name: 'sync_session_key' });
  }, Promise.resolve());
}

module.exports = { keys, buildSessionIndexes };
