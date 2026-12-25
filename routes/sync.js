const router = require('express').Router();
const { celebrate, Joi } = require('celebrate');
const { headerFields, brewFields, descriptorFields } = require('../utils/sessionValidation');
const { bootstrap, changes, putSession } = require('../controllers/sync');

const limit = Joi.number().integer().min(1).max(100)
  .default(25);
const count = Joi.number().integer().required();
const descriptors = (kind) => {
  const key = `${kind}Count`;
  const fields = descriptorFields(kind);
  return Joi.array().unique(key).items(Joi.object({
    ...fields, [`${kind}Stage1`]: fields[`${kind}Stage1`].required(), [key]: count,
  })).default([]);
};

router.get('/sync/bootstrap', celebrate({
  query: Joi.object({ limit, page: Joi.string().max(1024) }),
}), bootstrap);
router.get('/sync/changes', celebrate({
  query: Joi.object({ limit, cursor: Joi.string().max(1024).required() }),
}), changes);
const rememberIncoming = (req, res, next) => {
  req.incomingSession = req.body?.session;
  next();
};

const UPLOAD_URL = /^\/api\/uploads\/[A-Za-z0-9_-]+\.[A-Za-z0-9]{2,5}$/;
const photosSchema = Joi.array().max(3).unique('kind').items(
  Joi.object({
    url: Joi.string().pattern(UPLOAD_URL).required(),
    kind: Joi.string().valid('dry', 'liquor', 'wet').required(),
    thumb: Joi.string().pattern(UPLOAD_URL).allow(''),
  }),
);

router.put('/sync/session/:sessionId', rememberIncoming, celebrate({
  // Older site records may have a session ID other than a UUID.
  params: Joi.object({ sessionId: Joi.string().max(256).required() }),
  body: Joi.object({
    baseRevision: Joi.number().integer().min(0).required(),
    operationId: Joi.string().max(128).required(),
    session: Joi.object({
      header: Joi.object(headerFields).required(),
      brewings: Joi.array().unique('brewingCount').items(Joi.object({
        ...brewFields, brewingCount: count, aromas: descriptors('aroma'), tastes: descriptors('taste'),
      })).required(),
      photos: photosSchema,
      publicAccess: Joi.boolean(),
    }).allow(null).required(),
  }),
}), putSession);

module.exports = router;
