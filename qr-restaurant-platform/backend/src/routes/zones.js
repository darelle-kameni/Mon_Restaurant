const express = require('express');
const { listZones, createZone, updateZone, deleteZone } = require('../controllers/zoneController');
const { authenticate } = require('../middleware/auth');
const { authorize } = require('../middleware/role');
const { requireRestaurantContext } = require('../middleware/tenant');
const { asyncHandler } = require('../middleware/errors');

const router = express.Router();

router.use(authenticate, requireRestaurantContext);

router.get('/', authorize('manager', 'cook', 'server', 'cashier'), asyncHandler(listZones));
router.post('/', authorize('manager'), asyncHandler(createZone));
router.patch('/:id', authorize('manager'), asyncHandler(updateZone));
router.delete('/:id', authorize('manager'), asyncHandler(deleteZone));

module.exports = router;
