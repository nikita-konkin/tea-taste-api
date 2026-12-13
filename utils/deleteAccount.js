const fs = require('fs');
const path = require('path');
const createError = require('http-errors');
const User = require('../models/user');
const TeaForm = require('../models/teaform');
const Suggestion = require('../models/suggestion');
const {
  Tombstone, Operation, Conflict, Revoked,
} = require('../models/sync');
const { uploadDir } = require('../middlewares/upload');
const {
  children, transaction, mutateSession, removeSession,
} = require('./sessionWrites');

async function finishDeletion(owner) {
  await TeaForm.find({ owner }).select('sessionId').cursor().eachAsync(async ({ sessionId }) => {
    const filter = { owner, sessionId };
    await mutateSession(filter, async (session, form) => {
      if (!form) return {};
      await removeSession(filter, session);
      return { changed: true, deleted: true };
    }, { deleting: true });
  });
  await transaction(async (session) => {
    await [...children, Suggestion, Tombstone, Operation, Conflict, Revoked]
      .reduce(async (pending, model) => {
        await pending;
        await model.deleteMany({ owner }, { session });
      }, Promise.resolve());
    await TeaForm.updateMany({ blockedBy: owner }, { $unset: { blockedBy: 1 } }, { session });
  });
  const entries = await fs.promises.readdir(uploadDir);
  await Promise.all(entries.filter((name) => name.startsWith(`${owner}-`)).map(async (name) => {
    try {
      await fs.promises.unlink(path.join(uploadDir, name));
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
  }));
  await User.deleteOne({ _id: owner, deleting: true });
}

async function deleteAccount(owner, confirmation) {
  const user = await User.findOneAndUpdate(
    { _id: owner, ...confirmation, deleting: { $ne: true } },
    { $inc: { tokenVersion: 1 }, $set: { deleting: true } },
  );
  if (!user) {
    const current = await User.findById(owner).select('deleting');
    if (!current) throw createError(404, 'Account not found.');
    if (!current.deleting) throw createError(403, 'Account deletion was not authorized.');
  }
  await finishDeletion(owner);
}

async function resumeAccountDeletions() {
  const users = await User.find({ deleting: true }).select('_id');
  await users.reduce(async (pending, { _id }) => {
    await pending;
    try {
      await finishDeletion(_id);
    } catch (err) {
      console.error('Account deletion cleanup failed:', err.message);
    }
  }, Promise.resolve());
}

module.exports = { deleteAccount, resumeAccountDeletions };
