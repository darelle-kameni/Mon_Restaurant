const express = require('express');
const { summary, salesCsv, summaryPdf } = require('../controllers/reportController');
const { authenticate } = require('../middleware/auth');
const { authorize } = require('../middleware/role');
const { requireRestaurantContext } = require('../middleware/tenant');
const { asyncHandler } = require('../middleware/errors');

const router = express.Router();

router.use(authenticate, authorize('manager'), requireRestaurantContext);

router.get('/summary', asyncHandler(summary));
router.get('/sales.csv', asyncHandler(salesCsv));
router.get('/summary.pdf', asyncHandler(summaryPdf));

module.exports = router;
