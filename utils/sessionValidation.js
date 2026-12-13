const { Joi } = require('celebrate');

const headerFields = {
  nameRU: Joi.string().min(2).max(60),
  country: Joi.string().min(2).max(60).allow(''),
  shop: Joi.string().min(2).max(60).allow(''),
  type: Joi.string().min(2).max(60).allow(''),
  weight: Joi.number().integer(),
  water: Joi.string().min(2).max(60).allow(''),
  volume: Joi.number().integer(),
  temperature: Joi.number().integer(),
  price: Joi.number().precision(4),
  teaware: Joi.string().min(2).max(60).allow(''),
  brewingtype: Joi.string().min(2).max(60).allow(''),
  averageRating: Joi.number().min(1).max(10).precision(2),
  // Free text about the tea as a whole, and about the smell of the dry leaf.
  // Same 2000 characters a пролив description gets, and .allow('') so an
  // edit that empties the box actually clears the stored value.
  description: Joi.string().max(2000).allow(''),
  dryAromaDescription: Joi.string().max(2000).allow(''),
};

const brewFields = {
  description: Joi.string().min(1).max(2000),
  brewingRating: Joi.number().integer(),
  brewingTime: Joi.string().regex(
    /^(2[0-3]|[01]?[0-9]):([0-5]?[0-9]):([0-5]?[0-9])$/,
  ),
};

const descriptorFields = (kind) => ({
  [`${kind}Stage1`]: Joi.string().min(2).max(30),
  [`${kind}Stage2`]: Joi.string().min(0).max(30),
  [`${kind}Stage3`]: Joi.string().min(0).max(30),
});

module.exports = { headerFields, brewFields, descriptorFields };
