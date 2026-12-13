const router = require('express').Router();
const { celebrate, Joi } = require('celebrate');
const { extract } = require('../controllers/extract');

// The app's own speech notes: it recognises audio on the phone and asks here
// for the form those transcripts suggest. Nothing is stored — this is a
// suggestion, and the user confirms field by field before saving.
router.post('/extract', celebrate({
  body: Joi.object().keys({
    parts: Joi.array().min(1).max(60).items(
      Joi.object().keys({
        brewingNumber: Joi.number()
          .integer()
          .min(0)
          .max(50)
          .required(),
        whole: Joi.boolean(),
        transcript: Joi.string()
          .trim()
          .allow('')
          .max(20000)
          .required(),
      }),
    )
      .required(),
  }),
}), extract);

module.exports = router;
