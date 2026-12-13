const fs = require('fs');
const bcrypt = require('bcryptjs');
const User = require('../models/user');
const { issueToken, clearToken } = require('../utils/tokens');
const { deleteAccount } = require('../utils/deleteAccount');
const { MONTHLY_LIMIT_SECONDS, currentPeriod } = require('../utils/voiceQuota');
const { MAX_TRACK_SECONDS } = require('../utils/audio');
const { t } = require('../utils/apiMessages');

const canConfirmVkDeletion = (user, token) => {
  const age = Date.now() / 1000 - (token.authTime ?? token.iat);
  return Boolean(user?.vkId && age >= 0 && age < 600);
};

module.exports.getUserById = (req, res, next) => {
  User.findById(req.user._id)
    .orFail(() => {
      const e = new Error(t(req, 'api.notFound'));
      e.statusCode = 404;
      return e;
    })
    .then((user) => {
      // The allowance is enforced server-side and silently, at the moment a
      // recording is sent off — so the only way a user can find out where they
      // stand before recording is to be told here. Same "old period reads as
      // zero" rule the quota check itself applies.
      const period = currentPeriod();
      const usedSeconds = user.voicePeriod === period ? (user.voiceSeconds || 0) : 0;

      res.send({
        data: user,
        canConfirmVkDeletion: canConfirmVkDeletion(user, req.user),
        voiceQuota: {
          usedSeconds,
          leftSeconds: Math.max(0, MONTHLY_LIMIT_SECONDS - usedSeconds),
          limitSeconds: MONTHLY_LIMIT_SECONDS,
          maxTrackSeconds: MAX_TRACK_SECONDS,
          period,
        },
      });
    })
    .catch((err) => {
      if (err.statusCode) {
        next(err);
      } else if (err.name === 'CastError') {
        const e = new Error(t(req, 'api.badId'));
        e.statusCode = 400;
        next(e);
      } else {
        const e = new Error(t(req, 'api.default'));
        e.statusCode = 500;
        next(e);
      }
    });
};

module.exports.updateUserProfile = (req, res, next) => {
  const {
    name,
    nickname,
    email,
    career,
    about,
    avatar,
    language,
  } = req.body;

  // Only overwrite the fields that were actually sent;
  // an empty string clears the (optional) field.
  const update = {};
  const unset = {};
  Object.entries({
    name, nickname, email, career, about, avatar, language,
  }).forEach(([key, value]) => {
    if (value === '' && key !== 'name' && key !== 'email') {
      unset[key] = 1;
    } else if (value !== undefined) {
      update[key] = value;
    }
  });
  if (Object.keys(unset).length) update.$unset = unset;

  User.findByIdAndUpdate(req.user._id, update, {
    new: true,
    runValidators: true,
  })
    .then((data) => {
      res.send({
        data,
      });
    })
    .catch((err) => {
      if (err.name === 'ValidationError') {
        const e = new Error(t(req, 'api.badData'));
        e.statusCode = 400;
        next(e);
      } else if (err.code === 11000) {
        // Two unique fields now, and "пользователь уже существует" is unhelpful
        // when what actually collided is a nickname someone else has taken.
        const collided = Object.keys(err.keyPattern || err.keyValue || {})[0];
        const e = new Error(collided === 'nickname'
          ? '409 — Этот никнейм уже занят.'
          : '409 — Данный пользователь уже существует');
        e.statusCode = 409;
        next(e);
      } else {
        const e = new Error(t(req, 'api.default'));
        e.statusCode = 500;
        next(e);
      }
    });
};

// Stores the uploaded file's public path as the user's avatar. The API is
// served behind the /api proxy prefix, so the browser-facing path is
// /api/uploads/<file> (express serves it at /uploads).
module.exports.updateUserAvatar = (req, res, next) => {
  if (!req.file) {
    const e = new Error(t(req, 'api.noFileAvatar'));
    e.statusCode = 400;
    return next(e);
  }

  const url = `/api/uploads/${req.file.filename}`;

  return User.findOneAndUpdate({ _id: req.user._id, deleting: { $ne: true } },
    { avatar: url },
    { new: true })
    .then(async (user) => {
      if (!user) {
        await fs.promises.unlink(req.file.path).catch(() => {});
        return next({ statusCode: 401, message: t(req, 'api.authRequired') });
      }
      return res.send({ data: { avatar: user.avatar } });
    })
    .catch(() => {
      const e = new Error(t(req, 'api.default'));
      e.statusCode = 500;
      next(e);
    });
};

module.exports.updateUserPassword = (req, res, next) => {
  const { oldPassword, newPassword } = req.body;

  User.findById(req.user._id).select('+password')
    .orFail(() => {
      const e = new Error(t(req, 'api.notFound'));
      e.statusCode = 404;
      return e;
    })
    .then(async (user) => {
      if (!(await bcrypt.compare(oldPassword, user.password))) {
        throw Object.assign(new Error(t(req, 'api.wrongCurrentPassword')), { statusCode: 401 });
      }
      const password = await bcrypt.hash(newPassword, 10);
      const updated = await User.findOneAndUpdate(
        { _id: user._id, password: user.password, deleting: { $ne: true } },
        { $set: { password }, $inc: { tokenVersion: 1 } },
        { new: true },
      );
      if (!updated) throw Object.assign(new Error(t(req, 'api.authRequired')), { statusCode: 401 });
      issueToken(res, updated);
      res.send({ ok: true, message: t(req, 'api.passwordChanged') });
    })
    .catch((err) => {
      if (err.statusCode) {
        next(err);
      } else {
        const e = new Error(t(req, 'api.default'));
        e.statusCode = 500;
        next(e);
      }
    });
};

module.exports.deleteMe = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select('+password');
    const recent = canConfirmVkDeletion(user, req.user);
    const password = req.body?.password;
    const matched = user && typeof password === 'string' && await bcrypt.compare(password, user.password);
    if (!recent && !matched) {
      return next({ statusCode: 403, message: t(req, 'api.deleteConfirmationRequired') });
    }
    await deleteAccount(user._id, { password: user.password });
    clearToken(res);
    return res.send({ ok: true, message: t(req, 'api.userDeleted') });
  } catch (err) {
    return next(err);
  }
};
