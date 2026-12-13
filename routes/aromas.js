const privateRouter = require('express').Router();
const publicRouter = require('express').Router();

const { celebrate, Joi } = require('celebrate');
const { descriptorFields } = require('../utils/sessionValidation');

const fields = descriptorFields('aroma');

const {
  createAroma,
  delAromaBySessionID,
  getAromas,
  patchAroma,
  delAromaSelective,
  getAllFromAromaDB,
  getPublicAromas,
} = require('../controllers/aromas');

privateRouter.post(
  '/my-aromas/:sessionId/brew/:brewId/aroma/:aromaId',
  celebrate({
    body: Joi.object().keys({
      ...fields,
      aromaStage1: fields.aromaStage1.required(),
      publicAccess: Joi.boolean().required(),
    }),
    params: Joi.object().keys({
      sessionId: Joi.string().guid({ version: 'uuidv4' }).required(),
      brewId: Joi.number().integer().required(),
      aromaId: Joi.number().integer().required(),
    }),
  }),
  createAroma,
);

privateRouter.patch(
  '/my-aromas/:sessionId/brew/:brewId/aroma/:aromaId',
  celebrate({
    body: Joi.object().keys({
      ...fields,
      publicAccess: Joi.boolean(),
    }),
    params: Joi.object().keys({
      sessionId: Joi.string().guid({ version: 'uuidv4' }).required(),
      brewId: Joi.number().integer().required(),
      aromaId: Joi.number().integer().required(),
    }),
  }),
  patchAroma,
);

privateRouter.get('/my-aromas/:sessionId', getAromas);
privateRouter.get('/aromadb', getAllFromAromaDB);
privateRouter.delete('/my-aromas/:sessionId', delAromaBySessionID);
privateRouter.delete('/my-aromas/:sessionId/brew/:brewId/aroma/:aromaId', delAromaSelective);

publicRouter.get('/public-aromas/:sessionId', getPublicAromas);

module.exports.publicRouter = publicRouter;
module.exports.privateRouter = privateRouter;
