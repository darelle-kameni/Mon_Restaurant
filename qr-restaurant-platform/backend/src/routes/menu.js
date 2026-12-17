const express = require('express');
const {
  listMenu,
  createCategory,
  updateCategory,
  deleteCategory,
  createProduct,
  updateProduct,
  deleteProduct,
  setAvailability,
} = require('../controllers/menuController');
const { authenticate } = require('../middleware/auth');
const { authorize } = require('../middleware/role');
const { requireRestaurantContext } = require('../middleware/tenant');
const { asyncHandler } = require('../middleware/errors');

const router = express.Router();

router.use(authenticate, requireRestaurantContext);

router.get('/', authorize('manager', 'cook', 'server', 'cashier'), asyncHandler(listMenu));
router.post('/categories', authorize('manager', 'cook'), asyncHandler(createCategory));
router.patch('/categories/:id', authorize('manager', 'cook'), asyncHandler(updateCategory));
router.delete('/categories/:id', authorize('manager', 'cook'), asyncHandler(deleteCategory));
router.post('/products', authorize('manager', 'cook'), asyncHandler(createProduct));
router.patch('/products/:id/availability', authorize('manager', 'cook'), asyncHandler(setAvailability));
router.patch('/products/:id', authorize('manager', 'cook'), asyncHandler(updateProduct));
router.delete('/products/:id', authorize('manager', 'cook'), asyncHandler(deleteProduct));

module.exports = router;
