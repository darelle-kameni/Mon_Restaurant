const express = require('express');
const {
  listTables,
  createTable,
  updateTable,
  updateTableStatus,
  regenerateQr,
  getTableQr,
  deleteTable,
} = require('../controllers/tableController');
const { authenticate } = require('../middleware/auth');
const { authorize } = require('../middleware/role');
const { requireRestaurantContext } = require('../middleware/tenant');
const { asyncHandler } = require('../middleware/errors');

const router = express.Router();

router.use(authenticate, requireRestaurantContext);

router.get('/', authorize('manager', 'cook', 'server', 'cashier'), asyncHandler(listTables));
router.post('/', authorize('manager'), asyncHandler(createTable));
router.patch('/:id/status', authorize('manager', 'server'), asyncHandler(updateTableStatus));
router.post('/:id/qr', authorize('manager'), asyncHandler(regenerateQr));
router.get('/:id/qr', authorize('manager'), asyncHandler(getTableQr));
router.patch('/:id', authorize('manager'), asyncHandler(updateTable));
router.delete('/:id', authorize('manager'), asyncHandler(deleteTable));

module.exports = router;
