const Suggestion = require('../models/suggestion');
const User = require('../models/user');
const { transaction } = require('../utils/sessionWrites');
const { t } = require('../utils/apiMessages');

// POST /suggestions — any signed-in user can leave feedback.
module.exports.createSuggestion = (req, res, next) => {
  const owner = req.user._id;
  transaction(async (session) => {
    // Writing the account in this transaction fences deletion against feedback
    // submitted by a request that had already passed authentication.
    const active = await User.updateOne({ _id: owner, deleting: { $ne: true } },
      { $currentDate: { updatedAt: true } },
      { session, timestamps: false });
    if (!active.matchedCount) throw Object.assign(new Error(t(req, 'api.authRequired')), { statusCode: 401 });
    await Suggestion.create([{ text: req.body.text, owner }], { session });
  })
    .then(() => res.send({ ok: true, message: t(req, 'api.suggestionThanks') }))
    .catch((err) => {
      if (err.statusCode) return next(err);
      if (err.name === 'ValidationError') {
        return next({ message: t(req, 'api.badData'), statusCode: 400 });
      }
      console.error('createSuggestion failed:', err);
      return next({ message: t(req, 'api.default'), statusCode: 500 });
    });
};

// GET /admin/suggestions — newest first, with the author attached.
module.exports.getSuggestions = (req, res, next) => {
  Suggestion.find({})
    .sort({ createdAt: -1 })
    .limit(500)
    .populate('owner', 'name nickname email avatar')
    .then((items) => res.send({ data: items }))
    .catch((err) => {
      console.error('getSuggestions failed:', err);
      next({ message: t(req, 'api.default'), statusCode: 500 });
    });
};

// DELETE /admin/suggestions/:id — dismiss a processed suggestion.
module.exports.deleteSuggestion = (req, res, next) => {
  Suggestion.findByIdAndDelete(req.params.id)
    .then((doc) => {
      if (!doc) return next({ message: t(req, 'api.suggestionNotFound'), statusCode: 404 });
      return res.send({ ok: true });
    })
    .catch((err) => {
      console.error('deleteSuggestion failed:', err);
      next({ message: t(req, 'api.default'), statusCode: 500 });
    });
};
