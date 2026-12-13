const privateRouter = require('express').Router();
const { celebrate, Joi, Segments } = require('celebrate');

const { createSuggestion } = require('../controllers/suggestions');

privateRouter.post('/suggestions', celebrate({
  [Segments.BODY]: Joi.object().keys({
    text: Joi.string().min(5).max(1000).required(),
  }),
}), createSuggestion);

module.exports.privateRouter = privateRouter;
