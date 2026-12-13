const mongoose = require('mongoose');
const TeaForm = require('../models/teaform');
const User = require('../models/user');
const { keys, buildSessionIndexes } = require('./sessionIndexes');
const { transaction } = require('./sessionWrites');

async function deduplicate(model, key, apply, log) {
  const groups = model.aggregate([
    { $set: { lastEdit: { $ifNull: ['$updatedAt', '$createdAt', { $toDate: '$_id' }] } } },
    { $sort: { lastEdit: -1, _id: -1 } },
    { $group: {
      _id: Object.fromEntries(Object.keys(key).map((field) => [field, `$${field}`])),
      ids: { $push: '$_id' },
      count: { $sum: 1 },
    } },
    { $match: { count: { $gt: 1 } } },
  ]).allowDiskUse(true).cursor();
  await groups.eachAsync(async ({ _id, ids: [keep, ...remove] }) => {
    log(`${model.collection.name} ${JSON.stringify(_id)}: keep ${keep}, remove ${remove.join(', ')}`);
    if (apply) await model.deleteMany({ _id: { $in: remove } });
  });
}

async function backfill(form) {
  await transaction(async (session) => {
    const pending = {
      _id: form._id,
      $or: [{ revision: { $exists: false } }, { seq: { $exists: false } }, { seq: 0 }],
    };
    if (!(await TeaForm.exists(pending).session(session))) return;
    const user = await User.findByIdAndUpdate(form.owner, { $inc: { syncSeq: 1 } }, {
      session, new: true, timestamps: false,
    });
    // Data left by a previously deleted owner has no feed.
    if (!user) {
      await TeaForm.updateOne(pending, { revision: form.revision || 1, seq: 0 }, {
        session, timestamps: false,
      });
      return;
    }
    await TeaForm.updateOne(pending, { revision: form.revision || 1, seq: user.syncSeq }, {
      session, timestamps: false,
    });
  });
}

async function migrate(apply, log = console.log) {
  log(apply ? 'Applying sync migration.' : 'Dry run; the database will not be changed.');
  log('Children belong to the owner/session key, and duplicate children are resolved independently by their own keys.');
  await keys.reduce((pending, [model, key]) =>
    pending.then(() => deduplicate(model, key, apply, log)), Promise.resolve());

  const filter = {
    $or: [{ revision: { $exists: false } }, { seq: { $exists: false } }, { seq: 0 }],
  };
  log(`Sessions awaiting revision/sequence backfill: ${await TeaForm.countDocuments(filter)}.`);
  if (apply) {
    await TeaForm.find(filter).sort({ _id: 1 }).select('owner revision')
      .cursor()
      .eachAsync(backfill);
    await buildSessionIndexes();
    log('Unique session indexes are ready.');
  }
}

async function main() {
  if (!process.env.API_MONGO_URI) throw new Error('Set API_MONGO_URI explicitly.');
  if (process.argv.slice(2).some((option) => option !== '--apply')) {
    throw new Error('The only supported option is --apply.');
  }
  try {
    // The dry run must never create any collections or indexes.
    await mongoose.connect(process.env.API_MONGO_URI, { autoCreate: false, autoIndex: false });
    await migrate(process.argv.includes('--apply'));
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(`Migration failed: ${err.message}`);
    process.exitCode = 1;
  });
}

module.exports = { migrate };
