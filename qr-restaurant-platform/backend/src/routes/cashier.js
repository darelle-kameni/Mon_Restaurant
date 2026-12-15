const express = require('express');
const {
  listPendingCashOrders,
  confirmCashOrder,
  listCashHistory,
} = require('../controllers/cashierController');
const { authenticate } = require('../middleware/auth');
const { authorize } = require('../middleware/role');
const { requireRestaurantContext } = require('../middleware/tenant');
const { asyncHandler } = require('../middleware/errors');

const router = express.Router();

router.use(authenticate, authorize('manager', 'cashier'), requireRestaurantContext);

router.get('/pending', asyncHandler(listPendingCashOrders));
router.post('/orders/:id/confirm', asyncHandler(confirmCashOrder));
router.get('/history', asyncHandler(listCashHistory));

module.exports = router;
