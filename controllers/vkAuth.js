const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { issueToken } = require('../utils/tokens');
const User = require('../models/user');
const {
  newPkce, authorizeUrl, exchangeCode, fetchUserInfo, challengeOf,
} = require('../utils/vkid');
const { isRegistrationOpen } = require('../utils/settings');
const { t } = require('../utils/apiMessages');
const { LOCALES, DEFAULT_LOCALE, localizePath } = require('../utils/locale');

const STATE_COOKIE_MS = 10 * 60 * 1000;
const APP_CODE_TTL_MS = 2 * 60 * 1000;
const APP_CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
const APP_FAILURE = 'teaform://oauth/vk?error=';
const appCodes = new Map();

// Any app can register the teaform:// scheme, so the code alone must not be
// enough: it is tied to the challenge the app sent when it started the sign-in.
const createAppCode = (userId, challenge) => {
  const now = Date.now();
  appCodes.forEach((entry, key) => {
    if (entry.expiresAt <= now) appCodes.delete(key);
  });
  const code = crypto.randomBytes(32).toString('hex');
  appCodes.set(code, { userId: String(userId), challenge, expiresAt: now + APP_CODE_TTL_MS });
  return code;
};

// Same fallbacks as passwordReset.js: the real site in production, the
// sandbox proxy otherwise.
const frontendBase = () => process.env.FRONTEND_URL
  || (process.env.NODE_ENV === 'production' ? 'https://teaform.ru' : 'http://localhost:8088');

// The redirect URI registered in the VK app cabinet. Behind the outer nginx
// the /api prefix is stripped, so the backend route is /auth/vk/callback.
const redirectUri = () => process.env.VK_REDIRECT_URI || `${frontendBase()}/api/auth/vk/callback`;

const stateCookieOpts = () => ({
  maxAge: STATE_COOKIE_MS,
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax', // must survive the top-level redirect back from id.vk.com
});

// Which language the user was reading when they left for VK.
//
// This is a top-level browser redirect, not a fetch, so there is no X-Locale
// header to read and req.locale would fall back to whatever the browser's
// Accept-Language happens to say — which is exactly the guess the URL prefix
// exists to override. So the app passes ?locale= on the way out and we park it
// next to the PKCE material, which already has to survive the round trip.
//
// Untrusted like any query parameter: an exact match against the known locales
// or nothing.
const localeFromQuery = (req) => {
  const asked = String(req.query.locale || '').trim().toLowerCase();
  return LOCALES.includes(asked) ? asked : DEFAULT_LOCALE;
};

// GET /auth/vk — send the user to VK ID with fresh PKCE material.
module.exports.startVkAuth = (req, res, next) => {
  if (!process.env.VK_CLIENT_ID) {
    return next({ message: t(req, 'api.vkNotConfigured'), statusCode: 503 });
  }

  const returnTo = ['account-delete', 'app'].includes(req.query.returnTo) ? req.query.returnTo : '';
  const appChallenge = returnTo === 'app' ? String(req.query.challenge || '') : '';
  if (returnTo === 'app' && !APP_CHALLENGE.test(appChallenge)) {
    return res.redirect(`${APP_FAILURE}1`);
  }

  const { verifier, challenge, state } = newPkce();
  res.cookie('vk_state', state, stateCookieOpts());
  res.cookie('vk_pkce', verifier, stateCookieOpts());
  res.cookie('vk_locale', localeFromQuery(req), stateCookieOpts());
  res.cookie('vk_return', returnTo, stateCookieOpts());
  res.cookie('vk_challenge', appChallenge, stateCookieOpts());

  return res.redirect(authorizeUrl({
    clientId: process.env.VK_CLIENT_ID,
    redirectUri: redirectUri(),
    state,
    challenge,
  }));
};

// GET /auth/vk/callback — verify state, trade the code for a profile and
// sign the user in (creating or linking the account as needed).
module.exports.vkCallback = async (req, res) => {
  const { code, state, device_id: deviceId } = req.query;
  const savedState = req.cookies.vk_state;
  const verifier = req.cookies.vk_pkce;
  const locale = LOCALES.includes(req.cookies.vk_locale) ? req.cookies.vk_locale : DEFAULT_LOCALE;
  res.clearCookie('vk_state');
  res.clearCookie('vk_pkce');
  res.clearCookie('vk_locale');
  const returnTo = req.cookies.vk_return || '';
  const isApp = returnTo === 'app';
  const suffix = returnTo === 'account-delete' ? 'returnTo=account-delete' : '';
  const appChallenge = req.cookies.vk_challenge;
  res.clearCookie('vk_return');
  res.clearCookie('vk_challenge');

  // Every exit from here goes back to the language the user left in — landing
  // an English reader on a Russian error page is a worse failure than the one
  // being reported.
  const back = (path) => `${frontendBase()}${localizePath(path, locale)}`;

  const fail = (reason, codeParam = '1') => {
    console.error('VK auth failed:', reason);
    if (isApp) return res.redirect(`${APP_FAILURE}${encodeURIComponent(codeParam)}`);
    return res.redirect(`${back('/sign-in')}?vk_error=${encodeURIComponent(codeParam)}${suffix ? `&${suffix}` : ''}`);
  };

  if (!code || !state || !savedState || !verifier || state !== savedState) {
    return fail('missing or mismatched state/code');
  }
  if (isApp && !appChallenge) return fail('missing app challenge');

  try {
    const tokens = await exchangeCode({
      clientId: process.env.VK_CLIENT_ID,
      clientSecret: process.env.VK_CLIENT_SECRET,
      code,
      deviceId,
      verifier,
      redirectUri: redirectUri(),
      state,
    });
    const info = await fetchUserInfo({
      clientId: process.env.VK_CLIENT_ID,
      accessToken: tokens.access_token,
    });

    const vkId = String(info.user_id);
    const email = info.email || '';
    const name = (`${info.first_name || ''} ${info.last_name || ''}`.trim() || `VK ${vkId}`).slice(0, 30);

    let user = await User.findOne({ vkId });
    if (!user && email) {
      // Same email already registered: link the VK identity to it.
      user = await User.findOneAndUpdate({ email }, { vkId }, { new: true });
    }
    if (!user) {
      // Closing registration has to close this door too, or the switch only
      // stops the half of sign-ups that go through the form. Accounts that
      // already exist — matched by vkId or linked by email above — still get in.
      if (!await isRegistrationOpen()) {
        return fail('Registration is closed.', 'closed');
      }

      // VK-only account: satisfy the required password with a random one
      // (the user can always set a real one via password reset).
      const randomPassword = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);
      user = await User.create({
        name,
        email: email || `vk${vkId}@vkid.local`,
        password: randomPassword,
        vkId,
        language: locale,
        ...(info.avatar ? { avatar: info.avatar } : {}),
      });
    }

    if (user.deleting) return fail('Account deletion is in progress.');
    if (isApp) {
      const appCode = createAppCode(user._id, appChallenge);
      return res.redirect(`teaform://oauth/vk?code=${appCode}`);
    }
    issueToken(res, user);

    // An existing account's own stored preference wins over the page they
    // happened to click the button on; a brand-new one has just been given
    // that page's language, so the two agree.
    return res.redirect(`${frontendBase()}${localizePath('/oauth/vk', user.language || locale)}${suffix ? `?${suffix}` : ''}`);
  } catch (err) {
    return fail(err.message);
  }
};

// POST /auth/vk/exchange — exchange a short-lived single-use app code, plus the
// verifier behind its challenge, for a standard httpOnly jwt session cookie.
module.exports.exchangeVkAppCode = async (req, res, next) => {
  try {
    const code = String(req.body?.code || '');
    const entry = appCodes.get(code);
    appCodes.delete(code);
    if (!entry || entry.expiresAt <= Date.now()
      || challengeOf(String(req.body?.verifier || '')) !== entry.challenge) {
      return next({ message: t(req, 'api.authRequired'), statusCode: 401 });
    }
    const user = await User.findOne({ _id: entry.userId, deleting: { $ne: true } });
    if (!user) {
      return next({ message: t(req, 'api.authRequired'), statusCode: 401 });
    }
    issueToken(res, user);
    return res.send({ ok: true });
  } catch (err) {
    return next({ message: t(req, 'api.default'), statusCode: 500 });
  }
};
