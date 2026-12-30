const router = require('express').Router();
const {
  celebrate,
  Joi,
  Segments,
} = require('celebrate');

const {
  loginUser,
  createUser,
  logoutUser,
} = require('../controllers/sign');

const {
  requestPasswordReset,
  confirmPasswordReset,
} = require('../controllers/passwordReset');

const { startVkAuth, vkCallback, exchangeVkAppCode } = require('../controllers/vkAuth');

const { getSettings } = require('../utils/settings');

// Define the Joi schema

const passwordSchema = Joi.string()
  .required()
  .pattern(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=[\]{};'":|,.<>/?]).{4,30}$/)
  .min(4);
const emailSchema = Joi.string().email().required();

router.post('/sign-in', celebrate({
  [Segments.BODY]: Joi.object().keys({
    email: emailSchema,
    password: passwordSchema,
  }),
}), loginUser);

router.post('/sign-up', celebrate({
  [Segments.BODY]: Joi.object().keys({
    name: Joi.string().min(1).max(30).required(),
    email: emailSchema,
    password: passwordSchema,
  }),
}), createUser);

router.post('/sign-out', logoutUser);

// Unauthenticated on purpose: the sign-up page has to know whether to offer a
// form before anyone has an account. Only the switches the page needs are
// exposed — never the whole settings document.
router.get('/settings', (req, res, next) => {
  getSettings()
    .then((settings) => res.send({ data: { registrationOpen: settings.registrationOpen } }))
    .catch(() => next({ message: 'Ошибка по умолчанию.', statusCode: 500 }));
});

router.get('/auth/vk', startVkAuth);
router.get('/auth/vk/callback', vkCallback);
router.post('/auth/vk/exchange', celebrate({
  [Segments.BODY]: Joi.object().keys({
    code: Joi.string().hex().length(64).required(),
    verifier: Joi.string().pattern(/^[A-Za-z0-9_-]{43,128}$/).required(),
  }),
}), exchangeVkAppCode);

router.post('/password-reset/request', celebrate({
  [Segments.BODY]: Joi.object().keys({
    email: emailSchema,
  }),
}), requestPasswordReset);

router.post('/password-reset/confirm', celebrate({
  [Segments.BODY]: Joi.object().keys({
    token: Joi.string().hex().length(64).required(),
    newPassword: passwordSchema,
  }),
}), confirmPasswordReset);

module.exports = router;
