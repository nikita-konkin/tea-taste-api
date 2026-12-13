const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const production = () => process.env.NODE_ENV === 'production';
const secret = () => (production() ? process.env.JWT_SECRET : 'dev-secret');
const cookieOptions = () => ({
  httpOnly: true,
  secure: production(),
  domain: production() ? '.teaform.ru' : undefined,
  sameSite: 'lax',
});

function issueToken(res, user, authenticatedAt) {
  const configured = Number(process.env.JWT_TTL_DAYS);
  const seconds = configured > 0 && Number.isFinite(configured)
    ? Math.max(1, Math.floor(configured * 86400)) : 30 * 86400;
  const token = jwt.sign({
    _id: user._id,
    ver: user.tokenVersion || 0,
    authTime: authenticatedAt ?? Math.floor(Date.now() / 1000),
  }, secret(), {
    algorithm: 'HS256', jwtid: crypto.randomUUID(), expiresIn: seconds,
  });
  res.cookie('jwt', token, { ...cookieOptions(), maxAge: seconds * 1000 });
  return token;
}

function readToken(token) {
  if (!token) return null;
  try {
    const claims = jwt.verify(token, secret(), { algorithms: ['HS256'] });
    if (!mongoose.isObjectIdOrHexString(claims._id)
      || !Number.isSafeInteger(claims.exp) || !Number.isSafeInteger(claims.iat)
      || !Number.isSafeInteger(claims.ver) || claims.ver < 0
      || typeof claims.jti !== 'string' || !claims.jti) return null;
    return claims;
  } catch (err) {
    return null;
  }
}

const clearToken = (res) => res.clearCookie('jwt', cookieOptions());

module.exports = { issueToken, readToken, clearToken };
