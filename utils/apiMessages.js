// Messages the API sends back to a client, in three languages.
//
// Kept apart from utils/messages.js on purpose: that file is a byte-for-byte
// mirror of the frontend's catalogue, and these keys exist only here. Nothing
// in the app renders them from a key — they arrive already translated in the
// response body, because that is where the client shows them.
//
// The language comes from `req.locale` (middlewares/locale.js), which the app
// sets explicitly from the URL it is being read at. Russian is the default and
// the fallback, so a client that says nothing keeps the behaviour it had before
// any of this existed.

const MESSAGES = {
  ru: {
    'validation.required': 'Укажите поле «{field}»',
    'validation.invalid': 'Недопустимое значение в поле «{field}»',
    'validation.empty': 'Поле «{field}» не может быть пустым',
    'validation.unknown': 'Поле «{field}» не допускается',
    'validation.email': 'Введите действительный адрес электронной почты',
    'validation.password': 'Пароль должен содержать от 4 до 30 символов, включая строчные и прописные буквы, цифры и спецсимволы',
    'validation.pattern': 'Неверный формат поля «{field}»',
    'validation.string': 'Поле «{field}» должно быть строкой',
    'validation.short': 'Поле «{field}» должно содержать не менее {limit} символов',
    'validation.long': 'Поле «{field}» должно содержать не более {limit} символов',
    'validation.length': 'Поле «{field}» должно содержать ровно {limit} символов',
    'validation.number': 'Поле «{field}» должно быть числом',
    'validation.integer': 'Поле «{field}» должно быть целым числом',
    'validation.min': 'Значение поля «{field}» должно быть не меньше {limit}',
    'validation.max': 'Значение поля «{field}» должно быть не больше {limit}',
    'validation.precision': 'Поле «{field}» допускает не более {limit} знаков после запятой',
    'validation.objectMin': 'Укажите хотя бы {limit} полей',
    'validation.field.password': 'пароль',
    'validation.field.newPassword': 'новый пароль',
    'validation.field.oldPassword': 'текущий пароль',
    'validation.field.nickname': 'никнейм',
    'validation.field.text': 'текст',
    'api.default': 'Ошибка по умолчанию.',
    'api.notFound': 'Запись не найдена.',
    'api.badData': 'Переданы некорректные данные.',
    'api.badId': 'Невалидный id.',
    'api.authRequired': 'Необходима авторизация.',
    'api.updateRequired': 'Эта версия приложения устарела. Обновите его, чтобы продолжить',
    'api.adminOnly': 'Доступ только для администратора.',
    'api.noFileAccess': 'Нет доступа к этому файлу.',
    'api.wrongCredentials': 'Неправильные почта или пароль',
    'api.emailTaken': 'Пользователь уже зарегистрирован по данному email.',
    'api.wrongCurrentPassword': 'Неверный текущий пароль.',
    'api.passwordChanged': 'Пароль изменён.',
    'api.passwordChangedSignIn': 'Пароль изменён. Теперь вы можете войти.',
    'api.resetLinkSent': 'Если такой email зарегистрирован, ссылка отправлена.',
    'api.resetLinkInvalid': 'Ссылка недействительна или устарела. Запросите восстановление заново.',
    'mail.resetSubject': 'Восстановление пароля — Форма Чая',
    'mail.resetText': 'Вы запросили восстановление пароля на teaform.\n\nПерейдите по ссылке, чтобы задать новый пароль (действует 1 час):\n{link}\n\nЕсли вы не запрашивали восстановление — просто проигнорируйте это письмо.',
    'api.avatarUrlInvalid': 'Некорректная ссылка на аватар.',
    'api.noFileAvatar': 'Файл не получен: отправьте изображение в поле "avatar".',
    'api.noFilePhoto': 'Файл не получен: отправьте изображение в поле "photo".',
    'api.noFileAudio': 'Файл не получен: отправьте запись в поле "audio".',
    'api.audioUnavailable': 'Обработка аудио на сервере недоступна.',
    'api.audioFailed': 'Не удалось обработать запись. Попробуйте записать ещё раз.',
    'api.suggestionThanks': 'Спасибо! Предложение отправлено.',
    'api.suggestionNotFound': 'Предложение не найдено.',
    'api.formDeleted': 'Запись удалена.',
    'api.userDeleted': 'Пользователь и его данные удалены.',
    'api.deleteConfirmationRequired': 'Подтвердите удаление паролем или войдите через VK заново.',
    'api.vkNotConfigured': 'Вход через VK не настроен.',
    'api.tooManyRequests': 'Слишком много запросов с этого IP-адреса. Повторите попытку позже.',
    'api.tooManyLogins': 'Слишком много попыток входа. Повторите попытку позже.',
    'api.tooManyUploads': 'Слишком много загрузок. Повторите попытку позже.',
    'api.blockedCannotPublish': 'Запись скрыта администратором и не может быть опубликована.',
    'api.registrationClosed': 'Регистрация новых аккаунтов временно закрыта.',
    'api.noRecordings': 'У этой дегустации нет записей.',
    'api.extractQuota': 'Месячный лимит заполнений формы исчерпан, попробуйте в следующем месяце.',
  },
  en: {
    'validation.required': 'Enter “{field}”',
    'validation.invalid': 'Enter a valid value for “{field}”',
    'validation.empty': '“{field}” cannot be empty',
    'validation.unknown': '“{field}” is not allowed',
    'validation.email': 'Enter a valid email address',
    'validation.password': 'Use 4 to 30 characters with uppercase and lowercase letters, digits and symbols',
    'validation.pattern': '“{field}” has an invalid format',
    'validation.string': '“{field}” must be text',
    'validation.short': '“{field}” must contain at least {limit} characters',
    'validation.long': '“{field}” must contain at most {limit} characters',
    'validation.length': '“{field}” must contain exactly {limit} characters',
    'validation.number': '“{field}” must be a number',
    'validation.integer': '“{field}” must be an integer',
    'validation.min': '“{field}” must be at least {limit}',
    'validation.max': '“{field}” must be at most {limit}',
    'validation.precision': '“{field}” allows at most {limit} decimal places',
    'validation.objectMin': 'Provide at least {limit} fields',
    'validation.field.password': 'password',
    'validation.field.newPassword': 'new password',
    'validation.field.oldPassword': 'current password',
    'validation.field.nickname': 'nickname',
    'validation.field.text': 'text',
    'api.default': 'Something went wrong.',
    'api.notFound': 'Not found.',
    'api.badData': 'The data sent was not valid.',
    'api.badId': 'Invalid id.',
    'api.authRequired': 'You need to sign in.',
    'api.updateRequired': 'This version of the app is out of date. Update it to continue',
    'api.adminOnly': 'Administrators only.',
    'api.noFileAccess': 'You do not have access to this file.',
    'api.wrongCredentials': 'Wrong email or password',
    'api.emailTaken': 'An account with this email already exists.',
    'api.wrongCurrentPassword': 'The current password is wrong.',
    'api.passwordChanged': 'Password changed.',
    'api.passwordChangedSignIn': 'Password changed. You can sign in now.',
    'api.resetLinkSent': 'If that email is registered, a link has been sent.',
    'api.resetLinkInvalid': 'This link is invalid or has expired. Please request recovery again.',
    'mail.resetSubject': 'Reset your password — Tea Form',
    'mail.resetText': 'You asked to reset your password on teaform.\n\nOpen this link to set a new password (valid for 1 hour):\n{link}\n\nIf you did not ask for this, you can ignore this email.',
    'api.avatarUrlInvalid': 'That is not a valid avatar link.',
    'api.noFileAvatar': 'No file received: send the image in the "avatar" field.',
    'api.noFilePhoto': 'No file received: send the image in the "photo" field.',
    'api.noFileAudio': 'No file received: send the recording in the "audio" field.',
    'api.audioUnavailable': 'Audio processing is unavailable on the server.',
    'api.audioFailed': 'Could not process the recording. Please try recording again.',
    'api.suggestionThanks': 'Thank you. Your suggestion has been sent.',
    'api.suggestionNotFound': 'Suggestion not found.',
    'api.formDeleted': 'Tasting deleted.',
    'api.userDeleted': 'The user and their data have been deleted.',
    'api.deleteConfirmationRequired': 'Confirm deletion with your password or sign in with VK again.',
    'api.vkNotConfigured': 'VK sign-in is not configured.',
    'api.tooManyRequests': 'Too many requests from this IP address. Please try again later.',
    'api.tooManyLogins': 'Too many sign-in attempts. Please try again later.',
    'api.tooManyUploads': 'Too many uploads. Please try again later.',
    'api.blockedCannotPublish': 'An administrator has hidden this tasting, so it cannot be published.',
    'api.registrationClosed': 'New registrations are closed for now.',
    'api.noRecordings': 'This tasting has no recordings.',
    'api.extractQuota': 'The monthly allowance for filling the form is used up, try again next month.',
  },
  zh: {
    'validation.required': '请输入“{field}”',
    'validation.invalid': '请输入有效的“{field}”',
    'validation.empty': '“{field}”不能为空',
    'validation.unknown': '不允许使用字段“{field}”',
    'validation.email': '请输入有效的电子邮箱地址',
    'validation.password': '密码必须为 4 到 30 个字符，并包含大小写字母、数字和符号',
    'validation.pattern': '“{field}”的格式无效',
    'validation.string': '“{field}”必须是文本',
    'validation.short': '“{field}”至少需要 {limit} 个字符',
    'validation.long': '“{field}”最多允许 {limit} 个字符',
    'validation.length': '“{field}”必须正好包含 {limit} 个字符',
    'validation.number': '“{field}”必须是数字',
    'validation.integer': '“{field}”必须是整数',
    'validation.min': '“{field}”不能小于 {limit}',
    'validation.max': '“{field}”不能大于 {limit}',
    'validation.precision': '“{field}”最多允许 {limit} 位小数',
    'validation.objectMin': '请至少填写 {limit} 个字段',
    'validation.field.password': '密码',
    'validation.field.newPassword': '新密码',
    'validation.field.oldPassword': '当前密码',
    'validation.field.nickname': '昵称',
    'validation.field.text': '文本',
    'api.default': '出现错误。',
    'api.notFound': '未找到记录。',
    'api.badData': '提交的数据无效。',
    'api.badId': 'id 无效。',
    'api.authRequired': '请先登录。',
    'api.updateRequired': '此应用版本已过期，请更新后继续使用',
    'api.adminOnly': '仅管理员可访问。',
    'api.noFileAccess': '您没有该文件的访问权限。',
    'api.wrongCredentials': '邮箱或密码错误',
    'api.emailTaken': '该邮箱已注册。',
    'api.wrongCurrentPassword': '当前密码不正确。',
    'api.passwordChanged': '密码已修改。',
    'api.passwordChangedSignIn': '密码已修改，现在可以登录。',
    'api.resetLinkSent': '如果该邮箱已注册，链接已发送。',
    'api.resetLinkInvalid': '链接无效或已过期，请重新申请找回密码。',
    'mail.resetSubject': '重置密码 — 茶记',
    'mail.resetText': '您申请了重置 teaform 的密码。\n\n请打开以下链接设置新密码（1 小时内有效）：\n{link}\n\n如果这不是您本人的操作，请忽略此邮件。',
    'api.avatarUrlInvalid': '头像链接无效。',
    'api.noFileAvatar': '未收到文件：请在 "avatar" 字段中发送图片。',
    'api.noFilePhoto': '未收到文件：请在 "photo" 字段中发送图片。',
    'api.noFileAudio': '未收到文件：请在 "audio" 字段中发送录音。',
    'api.audioUnavailable': '服务器音频处理不可用。',
    'api.audioFailed': '录音处理失败，请重新录制。',
    'api.suggestionThanks': '谢谢！建议已发送。',
    'api.suggestionNotFound': '未找到该建议。',
    'api.formDeleted': '记录已删除。',
    'api.userDeleted': '该用户及其数据已删除。',
    'api.deleteConfirmationRequired': '请使用密码确认删除或重新通过 VK 登录。',
    'api.vkNotConfigured': '未配置 VK 登录。',
    'api.tooManyRequests': '来自此 IP 的请求过多，请稍后再试。',
    'api.tooManyLogins': '登录尝试次数过多，请稍后再试。',
    'api.tooManyUploads': '上传次数过多，请稍后再试。',
    'api.blockedCannotPublish': '管理员已隐藏该记录，无法公开发布。',
    'api.registrationClosed': '暂时关闭新账户注册。',
    'api.noRecordings': '该记录没有录音。',
    'api.extractQuota': '本月填写表单的次数已用完，请下个月再试。',
  },
};

const DEFAULT_LOCALE = 'ru';

// `req` rather than a bare locale string, so a caller cannot forget to pass the
// language and silently get Russian: every call site already has the request.
// Tolerates a missing req for the handful of places that build a message before
// one exists.
const t = (req, key) => {
  const locale = (req && req.locale) || DEFAULT_LOCALE;
  const table = MESSAGES[locale] || MESSAGES[DEFAULT_LOCALE];
  return table[key] || MESSAGES[DEFAULT_LOCALE][key] || key;
};

// For the rate limiters, which are configured once at startup and have no
// request in scope when the message is written. Express-rate-limit accepts a
// function, so the language is resolved per request after all.
const tFor = (key) => (req) => t(req, key);

const validationRules = {
  'any.required': 'required',
  'object.unknown': 'unknown',
  'object.min': 'objectMin',
  'string.empty': 'empty',
  'string.email': 'email',
  'string.base': 'string',
  'string.pattern.base': 'pattern',
  'string.guid': 'pattern',
  'string.hex': 'pattern',
  'string.length': 'length',
  'string.min': 'short',
  'string.max': 'long',
  'number.base': 'number',
  'number.integer': 'integer',
  'number.min': 'min',
  'number.max': 'max',
  'number.precision': 'precision',
};

function validationMessage(req, detail) {
  if (!detail || (!detail.path.length && detail.type !== 'object.min')) return t(req, 'api.badData');
  const { type, path, context } = detail;
  const fieldKey = `validation.field.${path.join('.')}`;
  const fieldName = t(req, fieldKey);
  const field = fieldName === fieldKey ? context.label : fieldName;
  const passwordPattern = type === 'string.pattern.base' && ['password', 'newPassword'].includes(path[0]);
  const rule = passwordPattern ? 'password' : validationRules[type] || 'invalid';
  return t(req, `validation.${rule}`).replace(/\{field\}/g, () => field)
    .replace(/\{limit\}/g, () => context.limit);
}

module.exports = {
  MESSAGES, DEFAULT_LOCALE, t, tFor, validationMessage,
};
