const { mutateSiteSession } = require('./sessionWrites');
const { t } = require('./apiMessages');

module.exports.delBySessionID = async (req, res, next, model) => {
  const filter = { owner: req.user._id, sessionId: req.params.sessionId };
  try {
    const { value } = await mutateSiteSession(req, async (session) => {
      const data = await model.deleteMany(filter, { session });
      return { value: data, changed: data.deletedCount > 0 };
    });
    if (!value.deletedCount) return next({ statusCode: 404, message: t(req, 'api.notFound') });
    return res.send({ data: value });
  } catch (err) {
    return next(err);
  }
};
