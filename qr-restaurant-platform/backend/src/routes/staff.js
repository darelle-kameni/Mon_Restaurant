const express = require('express');
const { listStaff, createStaff, updateStaff } = require('../controllers/staffController');
const { authenticate } = require('../middleware/auth');
const { authorize } = require('../middleware/role');
const { requireRestaurantContext } = require('../middleware/tenant');
const { asyncHandler } = require('../middleware/errors');

const router = express.Router();

router.use(authenticate, authorize('manager'), requireRestaurantContext);

router.get('/', asyncHandler(listStaff));
router.post('/', asyncHandler(createStaff));
router.patch('/:id', asyncHandler(updateStaff));

module.exports = router;
