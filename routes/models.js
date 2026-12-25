const express = require('express');
const path = require('path');
const { getManifest } = require('../controllers/models');

const router = express.Router();

router.get('/models/manifest', getManifest);

if (process.env.MODEL_FILES_DIR) {
  router.use('/models/files', express.static(path.resolve(process.env.MODEL_FILES_DIR), {
    acceptRanges: true,
    etag: true,
    maxAge: '7d',
  }));
}

module.exports = router;
