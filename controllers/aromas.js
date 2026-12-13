const { mutateSiteSession } = require('../utils/sessionWrites');
const Aroma = require('../models/aroma');
const AromaDB = require('../models/aromaDB');

const { delBySessionID } = require('../utils/delAllDocsFromCollection');
const { getTeaDataBySessionIdAndOwner,
  getTeaDataBySessionIdAndPublicAccess,
} = require('../utils/getTeaDataBy');

module.exports.createAroma = (req, res, next) => {
  const { aromaStage1, aromaStage2, aromaStage3, publicAccess } = req.body;

  const owner = req.user._id;
  const { sessionId } = req.params;
  const brewingCount = req.params.brewId;
  const aromaCount = req.params.aromaId;

  mutateSiteSession(req, async (session) => {
    const previous = await Aroma.findOne({
      owner, sessionId, brewingCount, aromaCount,
    }).session(session);
    const value = await Aroma.updateMany(
      { aromaCount, brewingCount,
        sessionId, owner,
      },
      {
        $set: {
          aromaStage1,
          aromaStage2,
          aromaStage3,
          sessionId,
          aromaCount,
          brewingCount,
          owner,
          publicAccess,
        },
      },
      { upsert: true, session },
    );
    return { value, changed: !previous || Object.entries({ aromaStage1, aromaStage2, aromaStage3 })
      .some(([key, item]) => item !== undefined && previous[key] !== item) };
  })
    .then(({ value: aroma }) =>
      res.send({
        data: aroma,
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

module.exports.patchAroma = (req, res, next) => {
  const { aromaStage1, aromaStage2, aromaStage3, publicAccess } = req.body;

  const owner = req.user._id;
  const { sessionId } = req.params;
  const brewingCount = req.params.brewId;
  const aromaCount = req.params.aromaId;

  mutateSiteSession(req, async (session) => {
    const previous = await Aroma.findOne({ owner, sessionId, brewingCount, aromaCount }).session(session);
    const value = await Aroma.findOneAndUpdate(
      { aromaCount, brewingCount,
        sessionId, owner },
      {
        $set: {
          aromaStage1,
          aromaStage2,
          aromaStage3,
          sessionId,
          aromaCount,
          brewingCount,
          owner,
          publicAccess,
        },
      },
      { session, new: true, runValidators: true },
    );
    const changed = previous && Object.entries({ aromaStage1, aromaStage2, aromaStage3 })
      .some(([key, item]) => item !== undefined && previous[key] !== item);
    return { value, changed };
  })
    .then(({ value: aroma }) =>
      res.send({
        data: aroma,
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

module.exports.getAromas = (req, res, next) => {
  getTeaDataBySessionIdAndOwner(req, res, next, Aroma);
};

module.exports.getPublicAromas = (req, res, next) => {
  getTeaDataBySessionIdAndPublicAccess(req, res, next, Aroma);
};

module.exports.delAromaBySessionID = (req, res, next) => {
  delBySessionID(req, res, next, Aroma);
};

module.exports.delAromaSelective = (req, res, next) => {
  const owner = req.user._id;
  const { sessionId } = req.params;

  const brewingCount = req.params.brewId;
  const aromaCount = req.params.aromaId;

  mutateSiteSession(req, async (session) => {
    const value = await Aroma.deleteMany(
      {
        owner,
        sessionId,
        brewingCount,
        aromaCount,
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

module.exports.getAllFromAromaDB = (req, res, next) => {
  AromaDB.find({})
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
