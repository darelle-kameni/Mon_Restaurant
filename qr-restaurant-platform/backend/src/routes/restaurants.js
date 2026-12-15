const express = require('express');
const {
  createRestaurant,
  listRestaurants,
  getMyRestaurant,
  updateMyRestaurant,
} = require('../controllers/restaurantController');
const { authenticate } = require('../middleware/auth');
const { authorize } = require('../middleware/role');
const { requireRestaurantContext } = require('../middleware/tenant');
const { asyncHandler } = require('../middleware/errors');

const router = express.Router();

router.post('/', authenticate, authorize('admin'), asyncHandler(createRestaurant));
router.get('/', authenticate, authorize('admin'), asyncHandler(listRestaurants));
router.get('/me', authenticate, requireRestaurantContext, asyncHandler(getMyRestaurant));
router.patch('/me', authenticate, authorize('manager'), requireRestaurantContext, asyncHandler(updateMyRestaurant));

module.exports = router;
