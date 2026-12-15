const express = require('express');
const {
  resolveTable,
  createOrder,
  getPublicOrder,
  payMobileMoney,
  payCash,
  downloadReceipt,
} = require('../controllers/publicController');
const { asyncHandler } = require('../middleware/errors');

const router = express.Router();

router.get('/table/:token', asyncHandler(resolveTable));
router.post('/table/:token/orders', asyncHandler(createOrder));
router.get('/order/:trackingToken', asyncHandler(getPublicOrder));
router.post('/order/:trackingToken/pay/mobile_money', asyncHandler(payMobileMoney));
router.post('/order/:trackingToken/pay/cash', asyncHandler(payCash));
router.get('/order/:trackingToken/receipt.pdf', asyncHandler(downloadReceipt));

module.exports = router;
