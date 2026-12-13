const { extractFromTranscript } = require('../utils/extractForm');
const { reserve, release } = require('../utils/extractQuota');
const { t } = require('../utils/apiMessages');

// Turns the app's transcript parts into field suggestions without writing
// anything: the user confirms field by field, so a confident-but-wrong
// extraction costs a rejected suggestion rather than overwritten data. Blank
// notes are skipped, and both 400 checks run before the allowance is touched or
// DeepSeek is called.
const failure = (statusCode, message) => Object.assign(new Error(message), { statusCode });

module.exports.extract = (req, res, next) => {
  const owner = req.user._id;
  const parts = req.body.parts
    .map(({ brewingNumber, whole, transcript }) => ({ brewingNumber, whole: Boolean(whole), transcript }))
    .filter((part) => part.transcript);
  if (!parts.length || parts.reduce((sum, part) => sum + part.transcript.length, 0) > 20000) {
    return next(failure(400, t(req, 'api.badData')));
  }
  return reserve(owner)
    .then((booking) => {
      if (!booking.ok) throw failure(429, t(req, 'api.extractQuota'));
      return extractFromTranscript(parts).then((result) => {
        if (!result.ok) return release(owner).then(() => { throw failure(502, result.reason); });
        return res.send({
          data: result.data,
          droppedPaths: result.droppedPaths,
          offTopic: Boolean(result.offTopic),
          topic: result.topic || '',
          left: booking.left,
        });
      });
    })
    .catch((err) => next(err.statusCode ? err : failure(500, t(req, 'api.default'))));
};
