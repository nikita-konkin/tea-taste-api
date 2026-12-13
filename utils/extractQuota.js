const User = require('../models/user');
const { currentPeriod } = require('./voiceQuota');

// Filling the form from a transcript is billed to whoever owns the DeepSeek
// account, so one account is allowed five hundred fillings a calendar month.
// Counted on the user rather than trusted to the client, like the speech quota.
const MONTHLY_LIMIT_FILLINGS = 500;

// Checks and books one filling in a single atomic update, before anything is
// sent to DeepSeek. A new month resets the counter, and the filter is what
// stops two concurrent requests from both passing the limit: once the count
// reaches the ceiling the document no longer matches, so the second request
// is refused.
const reserve = async (owner) => {
  const period = currentPeriod();
  const user = await User.findOneAndUpdate(
    {
      _id: owner,
      $or: [
        { extractPeriod: { $ne: period } },
        { extractCount: { $lt: MONTHLY_LIMIT_FILLINGS } },
      ],
    },
    [
      {
        $set: {
          extractPeriod: period,
          extractCount: {
            $cond: [
              { $eq: ['$extractPeriod', period] },
              { $add: ['$extractCount', 1] },
              1,
            ],
          },
        },
      },
    ],
    { new: true },
  );
  return user ? { ok: true, left: MONTHLY_LIMIT_FILLINGS - user.extractCount } : { ok: false };
};

// Given back when DeepSeek failed, so a filling that produced nothing does not
// cost the account one. The filter keeps the count from going below zero.
const release = (owner) => User.updateOne(
  { _id: owner, extractCount: { $gt: 0 } },
  { $inc: { extractCount: -1 } },
);

module.exports = { reserve, release, MONTHLY_LIMIT_FILLINGS, currentPeriod };
