const User = require('../models/user');
const { Revoked } = require('../models/sync');
const { issueToken, readToken, clearToken } = require('../utils/tokens');
const { t } = require('../utils/apiMessages');

module.exports = async (req, res, next) => {
  const reject = () => {
    if (req.cookies.jwt) clearToken(res);
    return next({ statusCode: 401, message: t(req, 'api.authRequired') });
  };
  const payload = readToken(req.cookies.jwt);
  if (!payload) return reject();
  try {
    const [user, revoked] = await Promise.all([
      User.findById(payload._id).select('tokenVersion deleting'),
      Revoked.exists({ jti: payload.jti }),
    ]);
    if (!user || user.deleting || user.tokenVersion !== payload.ver || revoked) return reject();

    req.user = payload;
    res.set('Cache-Control', 'no-store');
    // Defer renewal so password changes and deletion can set their own cookie.
    const { json } = res;
    if (Date.now() / 1000 - payload.iat > (payload.exp - payload.iat) / 2) {
      res.json = function sendWithRenewal(body) {
        if (this.statusCode < 400 && !this.getHeader('Set-Cookie')) {
          issueToken(this, user, payload.authTime ?? payload.iat);
        }
        return json.call(this, body);
      };
    }
    return next();
  } catch (err) {
    return next(err);
  }
};
