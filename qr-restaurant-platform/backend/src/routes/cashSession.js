const express = require('express');
const {
  listSessionsHandler,
  getCurrentSessionHandler,
  openSessionHandler,
  getSessionHandler,
  closeSessionHandler,
  addMovementHandler,
  listMovementsHandler,
  summaryHandler,
} = require('../controllers/cashSessionController');
const { authenticate } = require('../middleware/auth');
const { authorize } = require('../middleware/role');
const { requireRestaurantContext } = require('../middleware/tenant');
const { asyncHandler } = require('../middleware/errors');

const router = express.Router();

router.use(authenticate, authorize('manager', 'cashier'), requireRestaurantContext);

router.get('/', asyncHandler(listSessionsHandler));
router.get('/current', asyncHandler(getCurrentSessionHandler));
router.post('/', asyncHandler(openSessionHandler));
router.get('/:id', asyncHandler(getSessionHandler));
router.post('/:id/close', asyncHandler(closeSessionHandler));
router.get('/summary', asyncHandler(summaryHandler));

router.post('/:sessionId/movements', asyncHandler(addMovementHandler));
router.get('/:sessionId/movements', asyncHandler(listMovementsHandler));

module.exports = router;
