const { mutateSiteSession } = require('../utils/sessionWrites');
const Taste = require('../models/taste');
const TasteDB = require('../models/tasteDB');
const { delBySessionID } = require('../utils/delAllDocsFromCollection');
const { getTeaDataBySessionIdAndOwner,
  getTeaDataBySessionIdAndPublicAccess,
} = require('../utils/getTeaDataBy');

module.exports.createTaste = (req, res, next) => {
  const { tasteStage1, tasteStage2, tasteStage3, publicAccess } = req.body;

  const owner = req.user._id;
  const { sessionId } = req.params;
  const brewingCount = req.params.brewId;
  const tasteCount = req.params.tasteId;

  mutateSiteSession(req, async (session) => {
    const value = await Taste.updateMany(
      { tasteCount, brewingCount,
        sessionId, owner },
      {
        $setOnInsert: {
          tasteStage1,
          tasteStage2,
          tasteStage3,
          sessionId,
          tasteCount,
          brewingCount,
          owner,
          publicAccess,
        },
      },
      { upsert: true, session },
    );
    return { value, changed: value.upsertedCount > 0 };
  })
    .then(({ value: taste }) =>
      res.send({
        data: taste,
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

module.exports.patchTaste = (req, res, next) => {
  const { tasteStage1, tasteStage2, tasteStage3, publicAccess } = req.body;

  const owner = req.user._id;
  const { sessionId } = req.params;
  const brewingCount = req.params.brewId;
  const tasteCount = req.params.tasteId;

  mutateSiteSession(req, async (session) => {
    const previous = await Taste.findOne({ owner, sessionId, brewingCount, tasteCount }).session(session);
    const value = await Taste.findOneAndUpdate(
      { tasteCount, brewingCount,
        sessionId, owner },
      { $set: {
        tasteStage1,
        tasteStage2,
        tasteStage3,
        sessionId,
        tasteCount,
        brewingCount,
        owner,
        publicAccess,
      } },
      { session, new: true, runValidators: true },
    );
    const changed = previous && Object.entries({ tasteStage1, tasteStage2, tasteStage3 })
      .some(([key, item]) => item !== undefined && previous[key] !== item);
    return { value, changed };
  })
    .then(({ value: taste }) =>
      res.send({
        data: taste,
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

module.exports.getTastes = (req, res, next) => {
  getTeaDataBySessionIdAndOwner(req, res, next, Taste);
};

module.exports.getPublicTastes = (req, res, next) => {
  getTeaDataBySessionIdAndPublicAccess(req, res, next, Taste);
};

module.exports.delTasteBySessionID = (req, res, next) => {
  delBySessionID(req, res, next, Taste);
};

module.exports.delTasteSelective = (req, res, next) => {
  const owner = req.user._id;
  const { sessionId } = req.params;

  const brewingCount = req.params.brewId;
  const tasteCount = req.params.tasteId;

  mutateSiteSession(req, async (session) => {
    const value = await Taste.deleteMany(
      {
        owner,
        sessionId,
        brewingCount,
        tasteCount,
      },
      { session },
    );
    return { value, changed: value.deletedCount > 0 };
  })
    .then(
      ({ value: response }) => {
        res.send({
          data: response,
        });
        return response;
      })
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

module.exports.getAllFromTasteDB = (req, res, next) => {
  TasteDB.find({})
    .then((response) =>
      res.send({
        response,
      }),
    )
    .catch((err) => {
      const e = new Error(err.message);
      e.statusCode = 500;
      next(e);
    });
};
