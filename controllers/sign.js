const bcrypt = require('bcryptjs');
const { issueToken, readToken, clearToken } = require('../utils/tokens');
const { Revoked } = require('../models/sync');
const { transaction } = require('../utils/sessionWrites');
const User = require('../models/user');
const { isRegistrationOpen, REGISTRATION_CLOSED_MESSAGE } = require('../utils/settings');
const { t } = require('../utils/apiMessages');

module.exports.loginUser = (req, res, next) => {
  const { email, password } = req.body;

  User.findOne({ email }).select('+password')
    .then((user) => {
      if (!user || user.deleting) throw new Error(t(req, 'api.wrongCredentials'));

      return bcrypt.compare(password, user.password).then((matched) => ({ matched, user }));
    })
    .then(({ matched, user }) => {
      if (!matched) throw new Error(t(req, 'api.wrongCredentials'));

      const token = issueToken(res, user);

      // The stored language rides back on the sign-in response so the app can
      // land the user in it without a second round trip. '' for the accounts
      // that never said — the app treats that as "leave them where they are".
      res.status(200).json({
        ok: true, message: 'Login successful', token, language: user.language || '',
      });
    })
    .catch((err) => {
      console.error(err);
      next({ message: err.message, statusCode: 401 });
    });
};

module.exports.createUser = (req, res, next) => {
  const { name, email, password } = req.body;

  // Checked before the hash: bcrypt is the expensive part of this handler, and
  // a closed door is usually closed because something is hammering it.
  isRegistrationOpen()
    .then((open) => {
      if (!open) {
        const e = new Error(REGISTRATION_CLOSED_MESSAGE);
        e.statusCode = 403;
        throw e;
      }
      return bcrypt.hash(password, 10);
    })
    // The language the sign-up form was read in is the best evidence we will
    // ever have of what this account wants, and it costs nothing to keep.
    .then((hash) => User.create({
      name, email, password: hash, language: req.locale,
    }))
    .then(() => res.send({ data: { name, email } }))
    .catch((err) => {
      if (err.statusCode) {
        return next({ message: err.message, statusCode: err.statusCode });
      } if (err.name === 'ValidationError') {
        return next({ message: t(req, 'api.badData'), statusCode: 400 });
      } if (err.code === 11000) {
        return next({ message: t(req, 'api.emailTaken'), statusCode: 409 });
      }
      return next({ message: t(req, 'api.default'), statusCode: 500 });
    });
};

module.exports.logoutUser = async (req, res, next) => {
  const payload = readToken(req.cookies.jwt);
  try {
    if (payload) {
      await transaction(async (session) => {
        const user = await User.updateOne({ _id: payload._id, deleting: { $ne: true } },
          { $currentDate: { updatedAt: true } },
          { session, timestamps: false });
        if (user.matchedCount) {
          await Revoked.updateOne({ jti: payload.jti }, {
            $max: { expiresAt: new Date(payload.exp * 1000) },
            $setOnInsert: { owner: payload._id },
          }, { upsert: true, session });
        }
      });
    }
    clearToken(res);
    return res.status(200).json({ ok: true, message: 'LogOut successful' });
  } catch (err) {
    return next(err);
  }
};
