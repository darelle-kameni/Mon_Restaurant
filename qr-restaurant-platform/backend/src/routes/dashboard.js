const express = require('express');
const { summary } = require('../controllers/dashboardController');
const { authenticate } = require('../middleware/auth');
const { authorize } = require('../middleware/role');
const { requireRestaurantContext } = require('../middleware/tenant');
const { asyncHandler } = require('../middleware/errors');

const router = express.Router();

router.use(authenticate, authorize('manager'), requireRestaurantContext);

router.get('/summary', asyncHandler(summary));

module.exports = router;
