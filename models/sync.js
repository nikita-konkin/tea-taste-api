const mongoose = require('mongoose');

const { Schema } = mongoose;
const owner = { type: Schema.Types.ObjectId, required: true };
const DAY_SECONDS = 86400;
const RETENTION_SECONDS = 180 * DAY_SECONDS;

const tombstone = new Schema({
  owner, sessionId: String, seq: Number, revision: Number, deletedAt: Date,
});
tombstone.index({ owner: 1, sessionId: 1 }, { unique: true });
tombstone.index({ owner: 1, seq: 1 });
tombstone.index({ deletedAt: 1 }, { expireAfterSeconds: RETENTION_SECONDS });

const operation = new Schema({
  owner, operationId: String, status: Number, response: Schema.Types.Mixed, createdAt: Date,
});
operation.index({ owner: 1, operationId: 1 }, { unique: true });
operation.index({ createdAt: 1 }, { expireAfterSeconds: 7 * DAY_SECONDS });

const conflict = new Schema({
  owner, sessionId: String, baseRevision: Number, payload: Schema.Types.Mixed, createdAt: Date,
});
conflict.index({ owner: 1, sessionId: 1 });

const revoked = new Schema({
  owner, jti: { type: String, unique: true }, expiresAt: Date,
});
revoked.index({ owner: 1 });
revoked.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = {
  DAY_SECONDS,
  RETENTION_SECONDS,
  Tombstone: mongoose.model('syncTombstone', tombstone),
  Operation: mongoose.model('syncOperation', operation),
  Conflict: mongoose.model('syncConflict', conflict),
  Revoked: mongoose.model('revokedToken', revoked),
};
