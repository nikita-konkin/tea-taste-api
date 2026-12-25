const { t } = require('../utils/apiMessages');

// Turns away app installs older than MIN_APP_VERSION, so an API change can ask
// for an update instead of failing in a way the old app cannot explain. The
// site sends no X-App-Version and always passes.
module.exports = (req, res, next) => {
  if (Number(req.get('X-App-Version')) < Number(process.env.MIN_APP_VERSION)) {
    return res.status(426).json({ status: 'error', code: 'update_required', message: t(req, 'api.updateRequired') });
  }
  return next();
};
