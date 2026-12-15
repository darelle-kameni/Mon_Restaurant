const express = require('express');
const {
  listOrders,
  getOrder,
  updateOrderStatus,
  cancelOrder,
  getReceiptPdf,
  STAFF_ROLES,
} = require('../controllers/orderController');
const { authenticate } = require('../middleware/auth');
const { authorize } = require('../middleware/role');
const { requireRestaurantContext } = require('../middleware/tenant');
const { asyncHandler } = require('../middleware/errors');

const router = express.Router();

router.use(authenticate, requireRestaurantContext);

router.get('/', authorize(...STAFF_ROLES), asyncHandler(listOrders));
router.get('/:id/receipt.pdf', authorize(...STAFF_ROLES), asyncHandler(getReceiptPdf));
router.get('/:id', authorize(...STAFF_ROLES), asyncHandler(getOrder));
router.patch('/:id/status', authorize('manager', 'cook', 'server'), asyncHandler(updateOrderStatus));
router.post('/:id/cancel', authorize('manager'), asyncHandler(cancelOrder));

module.exports = router;
