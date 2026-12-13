const path = require('path');
const fs = require('fs');

const { uploadDir } = require('../middlewares/upload');
const { normalizeToMp3, hasFfmpeg } = require('../utils/audio');
const { makeThumb, removeThumb } = require('../utils/thumbnail');
const { t } = require('../utils/apiMessages');
const User = require('../models/user');

async function keepIfActive(req, files) {
  if (await User.exists({ _id: req.user._id, deleting: { $ne: true } })) return;
  await Promise.all(files.filter(Boolean).map((file) =>
    fs.promises.unlink(path.join(uploadDir, file)).catch(() => {})));
  throw Object.assign(new Error(t(req, 'api.authRequired')), { statusCode: 401 });
}

// Uploads are document-agnostic on purpose: the tasting form is only created
// at the last step of the wizard, while the earlier steps live in localStorage
// (which cannot hold a File). So a photo is stored as soon as it is picked and
// only its URL travels through the form state.
module.exports.createTeaPhoto = async (req, res, next) => {
  if (!req.file) {
    const e = new Error(t(req, 'api.noFilePhoto'));
    e.statusCode = 400;
    return next(e);
  }

  // A 320px WebP for the feed, which renders these at 130px. Best-effort: an
  // empty string means the card shows the original, exactly as it did before.
  try {
    const thumb = await makeThumb(req.file.filename);
    await keepIfActive(req, [req.file.filename, thumb]);
    return res.send({
      data: {
        url: `/api/uploads/${req.file.filename}`,
        ...(thumb ? { thumb: `/api/uploads/${thumb}` } : {}),
      },
    });
  } catch (err) {
    return next(err);
  }
};

// A voice note follows the same document-agnostic rule as a photo, with one
// extra step: the browser's own container (webm/opus, or mp4/aac on Safari) is
// not something SpeechKit will accept, so the recording is transcoded to mono
// mp3 here — at the one point every recording passes through — rather than at
// merge time, which keeps the concat a join of identical formats.
module.exports.createVoice = (req, res, next) => {
  if (!req.file) {
    const e = new Error(t(req, 'api.noFileAudio'));
    e.statusCode = 400;
    return next(e);
  }

  const raw = req.file.path;

  return hasFfmpeg()
    .then((ready) => {
      if (!ready) {
        const e = new Error(t(req, 'api.audioUnavailable'));
        e.statusCode = 500;
        throw e;
      }
      return normalizeToMp3(raw);
    })
    .then(async ({ filename, duration }) => {
      await keepIfActive(req, [filename]);
      return res.send({ data: { url: `/api/uploads/${filename}`, duration } });
    })
    .catch((err) => {
      fs.promises.unlink(raw).catch(() => {});
      if (err.statusCode) return next(err);
      const e = new Error(t(req, 'api.audioFailed'));
      e.statusCode = 400;
      return next(e);
    });
};

// True only for a bare filename inside uploadDir that this user uploaded.
// All three checks matter: the prefix proves ownership, basename rejects any
// path segment, and resolve() is the backstop against traversal.
const ownsUpload = (filename, userId) => {
  if (typeof filename !== 'string' || !filename) return false;
  if (path.basename(filename) !== filename) return false;
  if (!filename.startsWith(`${String(userId)}-`)) return false;
  return path.resolve(uploadDir, filename).startsWith(uploadDir + path.sep);
};

// File-type agnostic: the ownership prefix is all it checks, so photos and
// voice notes share it.
module.exports.deleteUpload = (req, res, next) => {
  const { filename } = req.params;

  if (!ownsUpload(filename, req.user._id)) {
    const e = new Error(t(req, 'api.noFileAccess'));
    e.statusCode = 403;
    return next(e);
  }

  // Idempotent: removing an already-removed file is a success, so the UI does
  // not have to distinguish a double click from a real failure. The thumbnail
  // goes with it — it has no owner of its own, so nothing else would ever
  // collect it.
  return fs.promises.unlink(path.join(uploadDir, filename))
    .then(() => removeThumb(filename))
    .then(() => res.status(204).send())
    .catch((err) => {
      if (err.code === 'ENOENT') return res.status(204).send();
      const e = new Error(t(req, 'api.default'));
      e.statusCode = 500;
      return next(e);
    });
};

module.exports.ownsUpload = ownsUpload;
