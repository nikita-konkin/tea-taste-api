const crypto = require('crypto');
const path = require('path');
const createError = require('http-errors');
const mongoose = require('mongoose');
const User = require('../models/user');
const TeaForm = require('../models/teaform');
const { Tombstone, Operation, Conflict, RETENTION_SECONDS } = require('../models/sync');
const {
  children, transaction, mutateSession, removeSession,
} = require('../utils/sessionWrites');
const { headerFields, brewFields, descriptorFields } = require('../utils/sessionValidation');
const { unlinkFormFiles, formFileUrls } = require('./teaforms');
const { ownsUpload } = require('./uploads');
const { buildSlug } = require('../utils/slugify');
const { t } = require('../utils/apiMessages');

const [Brewing, Aroma, Taste] = children;
const pick = (doc, fields) => Object.fromEntries(
  Object.keys(fields).filter((key) => doc[key] !== undefined).map((key) => [key, doc[key]]),
);

function signature(encoded) {
  const key = process.env.NODE_ENV === 'production' ? process.env.JWT_SECRET : 'dev-secret';
  return crypto.createHmac('sha256', key).update(encoded).digest('base64url');
}

function encode(owner, fields) {
  const body = Buffer.from(JSON.stringify({ v: 1, owner, ...fields })).toString('base64url');
  return `${body}.${signature(body)}`;
}

function decode(token, owner, page) {
  try {
    const [body, sig, extra] = token.split('.');
    const expected = signature(body);
    if (extra !== undefined || sig?.length !== expected.length
      || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) throw createError(400);
    const result = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (result.v !== 1 || result.owner !== owner || !Number.isSafeInteger(result.seq)
      || result.seq < 0 || !Number.isSafeInteger(result.at) || result.at <= 0
      || result.at > Date.now() || (page
      ? !mongoose.isObjectIdOrHexString(result.after) : result.after !== undefined)) {
      throw createError(400);
    }
    return result;
  } catch (err) {
    throw createError(400, 'Invalid sync cursor.');
  }
}

const expired = (cursor, seq, now) =>
  cursor.seq > seq || cursor.at <= now - RETENTION_SECONDS * 1000;

const rebootstrap = (res) => res.status(410).send({
  code: 'bootstrap_required', message: 'Start sync again with bootstrap.',
});

async function complete(forms, owner, session) {
  const filter = { owner, sessionId: { $in: forms.map((form) => form.sessionId) } };
  const grouped = new Map(forms.map((form) => [form.sessionId, new Map()]));
  const brewing = (doc) => {
    const byNumber = grouped.get(doc.sessionId);
    if (!byNumber.has(doc.brewingCount)) {
      byNumber.set(doc.brewingCount, { brewingCount: doc.brewingCount, aromas: [], tastes: [] });
    }
    return byNumber.get(doc.brewingCount);
  };
  const brews = await Brewing.find(filter).session(session).lean();
  brews.forEach((doc) => Object.assign(brewing(doc), pick(doc, brewFields)));
  const aromas = await Aroma.find(filter).sort({ aromaCount: 1 }).session(session).lean();
  aromas.forEach((doc) => brewing(doc).aromas.push({
    aromaCount: doc.aromaCount, ...pick(doc, descriptorFields('aroma')),
  }));
  const tastes = await Taste.find(filter).sort({ tasteCount: 1 }).session(session).lean();
  tastes.forEach((doc) => brewing(doc).tastes.push({
    tasteCount: doc.tasteCount, ...pick(doc, descriptorFields('taste')),
  }));
  return forms.map((form) => ({
    sessionId: form.sessionId,
    seq: form.seq,
    revision: form.revision,
    ...(form.createdAt && { createdAt: form.createdAt.toISOString() }),
    ...(form.updatedAt && { updatedAt: form.updatedAt.toISOString() }),
    publicAccess: Boolean(form.publicAccess),
    blocked: Boolean(form.blocked),
    ...(form.slug && { slug: form.slug }),
    photos: Array.isArray(form.photos)
      ? form.photos.map(({ url, kind, thumb }) => ({ url, kind, ...(thumb ? { thumb } : {}) }))
      : [],
    header: pick(form, headerFields),
    brewings: Array.from(grouped.get(form.sessionId).values())
      .sort((a, b) => a.brewingCount - b.brewingCount),
  }));
}

const deletedSession = ({
  sessionId, seq, revision, deletedAt,
}) => ({
  sessionId, seq, revision, deletedAt, deleted: true,
});

async function ownerSequence(owner, session) {
  const user = await User.findOne({ _id: owner, deleting: { $ne: true } }).session(session);
  if (!user) throw createError(401);
  return user.syncSeq;
}

module.exports.bootstrap = async (req, res, next) => {
  const owner = req.user._id;
  const { limit, page } = req.query;
  try {
    const offset = page && decode(page, owner, true);
    const now = Date.now();
    const data = await transaction(async (session) => {
      const seq = await ownerSequence(owner, session);
      if (offset && expired(offset, seq, now)) return null;
      const watermark = offset ? { seq: offset.seq, at: offset.at } : { seq, at: now };
      const filter = { owner };
      if (offset) filter._id = { $gt: offset.after };
      const forms = await TeaForm.find(filter).sort({ _id: 1 }).limit(limit + 1)
        .session(session)
        .lean();
      const nextPage = forms.length > limit
        ? encode(owner, { ...watermark, after: forms[limit - 1]._id }) : null;
      return {
        cursor: encode(owner, watermark),
        sessions: await complete(forms.slice(0, limit), owner, session),
        nextPage,
      };
    });
    return data ? res.send(data) : rebootstrap(res);
  } catch (err) {
    return next(err);
  }
};

module.exports.changes = async (req, res, next) => {
  const owner = req.user._id;
  const { limit, cursor } = req.query;
  try {
    const since = decode(cursor, owner, false);
    const now = Date.now();
    const data = await transaction(async (session) => {
      const seq = await ownerSequence(owner, session);
      if (expired(since, seq, now)) return null;
      const filter = { owner, seq: { $gt: since.seq } };
      const forms = await TeaForm.find(filter).sort({ seq: 1 }).limit(limit + 1)
        .session(session)
        .lean();
      const tombstones = await Tombstone.find(filter).sort({ seq: 1 }).limit(limit + 1)
        .session(session)
        .lean();
      const page = [...forms, ...tombstones].sort((a, b) => a.seq - b.seq).slice(0, limit);
      const sessions = await complete(page.filter((doc) => !doc.deletedAt), owner, session);
      const live = new Map(sessions.map((doc) => [doc.seq, doc]));
      const hasMore = forms.length + tombstones.length > limit;
      return {
        changes: page.map((doc) => (doc.deletedAt ? deletedSession(doc) : live.get(doc.seq))),
        cursor: encode(owner, { seq: hasMore ? page[page.length - 1].seq : seq, at: hasMore ? since.at : now }),
        hasMore,
      };
    });
    return data ? res.send(data) : rebootstrap(res);
  } catch (err) {
    return next(err);
  }
};

function photoUrls(photos) {
  if (!Array.isArray(photos)) return [];
  return photos.flatMap((photo) => [photo?.url, photo?.thumb].filter(Boolean));
}

async function replaceContent(req, filter, dbSession, existing, {
  header, brewings, photos, publicAccess: incomingPublic,
}) {
  if (incomingPublic === true && existing?.blocked) {
    throw createError(403, t(req, 'api.blockedCannotPublish'));
  }
  const existingUrls = new Set(photoUrls(existing?.photos));
  if (Array.isArray(photos)) {
    const unauthorized = photoUrls(photos).some((url) =>
      !existingUrls.has(url) && !ownsUpload(path.basename(url), filter.owner));
    if (unauthorized) throw createError(403, t(req, 'api.noFileAccess'));
  }

  const $unset = Object.fromEntries(
    Object.keys(headerFields).filter((key) => header[key] === undefined).map((key) => [key, 1]),
  );
  const publicAccess = typeof incomingPublic === 'boolean'
    ? incomingPublic : existing?.publicAccess === true;
  const $set = {
    ...header,
    publicAccess,
    ...(Array.isArray(photos) ? { photos } : {}),
  };
  const slug = !existing && header.nameRU ? buildSlug(header.nameRU, filter.sessionId) : '';
  const $setOnInsert = slug ? { slug } : {};
  await TeaForm.updateOne(filter, {
    $set, $unset, ...(Object.keys($setOnInsert).length ? { $setOnInsert } : {}),
  }, { upsert: true, session: dbSession });
  await Brewing.deleteMany(filter, { session: dbSession });
  await Aroma.deleteMany(filter, { session: dbSession });
  await Taste.deleteMany(filter, { session: dbSession });
  const rows = brewings.map(({ aromas, tastes, ...fields }) => ({
    ...fields, ...filter, publicAccess,
  }));
  const descriptorRows = (kind) => brewings.flatMap((item) => item[kind].map((fields) => ({
    ...fields, ...filter, publicAccess, brewingCount: item.brewingCount,
  })));
  const records = [rows, descriptorRows('aromas'), descriptorRows('tastes')];
  await children.reduce(async (pending, model, index) => {
    await pending;
    if (records[index].length) {
      // Match the site's upsert validation: optional fields may be absent.
      await model.bulkWrite(records[index].map((document) => ({ insertOne: { document } })), {
        session: dbSession, skipValidation: true,
      });
    }
  }, Promise.resolve());
  if (!Array.isArray(photos)) return null;
  const kept = new Set(photoUrls(photos));
  const dropped = [...existingUrls].filter((url) => !kept.has(url));
  return dropped.length ? dropped : null;
}

module.exports.putSession = async (req, res, next) => {
  const owner = req.user._id;
  const filter = { owner, sessionId: req.params.sessionId };
  const { baseRevision, operationId, session: incoming } = req.body;
  const key = { owner, operationId };
  try {
    const result = await transaction(async (dbSession) => {
      const prior = await Operation.findOne(key).session(dbSession).lean();
      if (prior) return prior;

      const outcome = await mutateSession(filter, async (session, existing) => {
        const tombstone = !existing && await Tombstone.findOne(filter).session(session).lean();
        const revision = existing?.revision || tombstone?.revision || 0;
        if (baseRevision !== (existing?.revision || 0) || (incoming === null && !existing)) {
          const [current] = existing ? await complete([existing], owner, session) : [];
          await Conflict.create([{
            ...filter, baseRevision, payload: req.incomingSession, createdAt: new Date(),
          }], { session });
          return { value: { revision, current: current || (tombstone && deletedSession(tombstone)) || null } };
        }
        if (incoming === null) {
          await removeSession(filter, session);
          return { changed: true, deleted: true, value: formFileUrls(existing) };
        }
        const droppedPhotos = await replaceContent(req, filter, session, existing, incoming);
        return { changed: true, created: !existing, value: droppedPhotos };
      }, { dbSession, ver: req.user.ver });

      const status = outcome.revision ? 200 : 409;
      const response = outcome.revision
        ? { sessionId: filter.sessionId, revision: outcome.revision } : outcome.value;
      await Operation.create([{ ...key, status, response, createdAt: new Date() }], {
        session: dbSession,
      });
      return { status, response, files: status === 200 && outcome.value };
    });
    if (result.files) unlinkFormFiles(result.files, owner);
    return res.status(result.status).send(result.response);
  } catch (err) {
    return next(err);
  }
};
