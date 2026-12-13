const mongoose = require('mongoose');
const createError = require('http-errors');
const User = require('../models/user');
const TeaForm = require('../models/teaform');
const Brewing = require('../models/brewing');
const Aroma = require('../models/aroma');
const Taste = require('../models/taste');
const { Tombstone } = require('../models/sync');

const children = [Brewing, Aroma, Taste];

async function transaction(work) {
  const dbSession = await mongoose.startSession();
  let result;
  try {
    await dbSession.withTransaction(async () => {
      result = await work(dbSession);
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
    return result;
  } finally {
    await dbSession.endSession();
  }
}

// Reserve the owner's sequence first. Concurrent writes to this document cause
// MongoDB to retry with a fresh snapshot, even for edits to different tastings.
async function mutateSession(filter, change, { dbSession, ver, deleting = false } = {}) {
  const run = async (session) => {
    const auth = { _id: filter.owner, deleting: deleting ? true : { $ne: true } };
    if (ver !== undefined) {
      if (ver === 0) auth.$or = [{ tokenVersion: 0 }, { tokenVersion: { $exists: false } }];
      else auth.tokenVersion = ver;
    }
    const user = await User.findOneAndUpdate(auth, { $inc: { syncSeq: 1 } }, {
      new: true, session, timestamps: false,
    });
    if (!user) throw createError(401);

    const form = await TeaForm.findOne(filter).session(session).lean();
    const outcome = await change(session, form);
    const { value, changed, deleted } = outcome;
    // The web API allows children to be staged before a header exists.
    // They become visible as part of the first complete session.
    if (!changed || (!form && !outcome.created)) {
      await User.updateOne(auth, { $inc: { syncSeq: -1 } }, { session, timestamps: false });
      return { value };
    }

    const previous = form || await Tombstone.findOne(filter).session(session).lean();
    const revision = (previous?.revision || 0) + 1;
    const seq = user.syncSeq;
    if (deleted) {
      await Tombstone.updateOne(filter, { revision, seq, deletedAt: new Date() }, {
        upsert: true, session,
      });
    } else {
      await TeaForm.updateOne(filter, { revision, seq }, { session, timestamps: false });
      if (!form && previous) await Tombstone.deleteOne(filter, { session });
    }
    return { value, revision, seq };
  };
  return dbSession ? run(dbSession) : transaction(run);
}

function mutateSiteSession(req, change) {
  return mutateSession({ owner: req.user._id, sessionId: req.params.sessionId }, change, {
    ver: req.user.ver,
  });
}

async function removeSession(filter, session) {
  const data = await TeaForm.deleteMany(filter, { session });
  await Brewing.deleteMany(filter, { session });
  await Aroma.deleteMany(filter, { session });
  await Taste.deleteMany(filter, { session });
  return data;
}

module.exports = {
  children, transaction, mutateSession, mutateSiteSession, removeSession,
};
