const router = require('express').Router();

const {
  celebrate,
  Joi,
} = require('celebrate');

const {
  deleteMe,
  getUserById,
  updateUserProfile,
  updateUserPassword,
  updateUserAvatar,
} = require('../controllers/users');

const { uploadAvatar } = require('../middlewares/upload');
const { LOCALES } = require('../utils/locale');

// Same password rules as at sign-up (see routes/signs.js).
const passwordSchema = Joi.string()
  .required()
  .pattern(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=[\]{};'":|,.<>/?]).{4,30}$/)
  .min(4)
  .label('пароль')
  .messages({
    'string.pattern.base': 'Ваш "пароль" должен содержать только буквы (как заглавные, так и строчные), цифры и символы и иметь длину от 4 до 30 символов.',
    'string.empty': 'Ваш "пароль" не может быть пустым.',
    'string.min': 'Ваш "пароль" должен иметь минимум {#limit} знаков.',
    'any.required': 'Введите "пароль".',
  });

router.get('/profile/me', getUserById);
router.delete('/profile/me', deleteMe);

router.patch('/profile/me', celebrate({
  body: Joi.object().keys({
    name: Joi.string().min(2).max(30),
    nickname: Joi.string().min(2).max(30).allow('')
      .messages({
        'string.min': 'Никнейм должен быть не короче {#limit} символов.',
        'string.max': 'Никнейм должен быть не длиннее {#limit} символов.',
      }),
    email: Joi.string().email(),
    career: Joi.string().min(2).max(100).allow(''),
    about: Joi.string().min(2).max(500).allow(''),
    avatar: Joi.alternatives().try(
      Joi.string().uri({ scheme: ['http', 'https'] }),
      Joi.string().pattern(/^\/[^\s]+$/), // site-relative path (uploaded avatar)
    ).allow(''),
    // '' clears the preference back to "never said" — the same $unset the
    // other optional fields get. Anything outside the three we serve is
    // rejected here rather than stored and puzzled over at sign-in.
    language: Joi.string().valid(...LOCALES).allow(''),
  }).min(1),
}), updateUserProfile);

router.post('/profile/avatar', uploadAvatar, updateUserAvatar);

router.patch('/profile/password', celebrate({
  body: Joi.object().keys({
    oldPassword: Joi.string().required(),
    newPassword: passwordSchema,
  }),
}), updateUserPassword);

module.exports = router;
