const { mutateSiteSession } = require('../utils/sessionWrites');
const Brewing = require('../models/brewing');
const Aroma = require('../models/aroma');
const Taste = require('../models/taste');
const { delBySessionID } = require('../utils/delAllDocsFromCollection');
const { getTeaDataBySessionIdAndOwner,
  getTeaDataBySessionIdAndPublicAccess,
} = require('../utils/getTeaDataBy');

module.exports.createBrew = (req, res, next) => {
  const { description, brewingRating, brewingTime, publicAccess } = req.body;

  const owner = req.user._id;
  const { sessionId } = req.params;
  const brewingCount = req.params.brewId;

  mutateSiteSession(req, async (session) => {
    const value = await Brewing.updateMany(
      { sessionId, brewingCount, owner },
      {
        $setOnInsert: {
          // aromas: aromas,
          // tastes: tastes,
          description,
          brewingRating,
          brewingTime,
          sessionId,
          brewingCount,
          owner,
          publicAccess,
        },
      },
      { upsert: true, session },
    );
    return { value, changed: value.upsertedCount > 0 };
  })
    .then(({ value: brew }) =>
      res.send({
        brew,
      }),
    )
    .catch((err) => {
      if (err.statusCode) {
        next(err);
      } else if (err.name === 'ValidationError') {
        const e = new Error(
          '400 — Переданы некорректные данные.',
        );
        e.statusCode = 400;
        next(e);
      } else {
        const e = new Error('500 — Ошибка по умолчанию.');
        e.statusCode = 500;
        next(e);
      }
    });
};

module.exports.patchBrew = (req, res, next) => {
  const { description, brewingRating, brewingTime, publicAccess } = req.body;

  const owner = req.user._id;
  const { sessionId } = req.params;
  const brewingCount = req.params.brewId;

  mutateSiteSession(req, async (session) => {
    const previous = await Brewing.findOne({ owner, sessionId, brewingCount }).session(session);
    const value = await Brewing.findOneAndUpdate(
      { sessionId, brewingCount, owner },
      {
        description,
        brewingRating,
        brewingTime,
        sessionId,
        brewingCount,
        owner,
        publicAccess,
      },
      { session, new: true },
    );
    const changed = previous && Object.entries({ description, brewingRating, brewingTime })
      .some(([key, item]) => item !== undefined && previous[key] !== item);
    return { value, changed };
  })
    .then(({ value: brew }) =>
      res.send({
        data: brew,
      }),
    )
    .catch((err) => {
      if (err.statusCode) {
        next(err);
      } else if (err.name === 'ValidationError') {
        const e = new Error(
          '400 — Переданы некорректные данные.',
        );
        e.statusCode = 400;
        next(e);
      } else {
        const e = new Error('500 — Ошибка по умолчанию.');
        e.statusCode = 500;
        next(e);
      }
    });
};

module.exports.getBrews = (req, res, next) => {
  getTeaDataBySessionIdAndOwner(req, res, next, Brewing);
};

module.exports.getPublicBrews = (req, res, next) => {
  getTeaDataBySessionIdAndPublicAccess(req, res, next, Brewing);
};

module.exports.delBrewsBySessionID = (req, res, next) => {
  delBySessionID(req, res, next, Brewing);
};

// Deletes ONE brewing of a session together with its aroma/taste records.
module.exports.delBrewSelective = (req, res, next) => {
  const owner = req.user._id;
  const { sessionId, brewId } = req.params;
  const filter = { owner, sessionId, brewingCount: brewId };

  mutateSiteSession(req, async (session) => {
    const brews = await Brewing.deleteMany(filter, { session });
    const aromas = await Aroma.deleteMany(filter, { session });
    const tastes = await Taste.deleteMany(filter, { session });
    const changed = brews.deletedCount + aromas.deletedCount + tastes.deletedCount > 0;
    return { changed, value: { brews, aromas, tastes } };
  })
    .then(({ value: { brews, aromas, tastes } }) => {
      if (brews.deletedCount === 0) {
        const e = new Error('404 ? ?????? ?? ???????.');
        e.statusCode = 404;
        return next(e);
      }
      return res.send({
        data: {
          brewings: brews.deletedCount,
          aromas: aromas.deletedCount,
          tastes: tastes.deletedCount,
        },
      });
    })
    .catch((err) => {
      const e = new Error(err.message);
      e.statusCode = 500;
      next(e);
    });
};
