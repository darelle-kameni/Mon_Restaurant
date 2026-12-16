const express = require('express');
const {
  listProvidersHandler,
  listCredentialsHandler,
  upsertCredentialsHandler,
  deleteCredentialsHandler,
} = require('../controllers/paymentCredentialsController');
const { authenticate } = require('../middleware/auth');
const { authorize } = require('../middleware/role');
const { requireRestaurantContext } = require('../middleware/tenant');
const { asyncHandler } = require('../middleware/errors');

const router = express.Router();

// Gestion des identifiants : réservée au gérant.
router.use(authenticate, authorize('manager'), requireRestaurantContext);

router.get('/providers', asyncHandler(listProvidersHandler));
router.get('/credentials', asyncHandler(listCredentialsHandler));
router.put('/credentials/:provider', asyncHandler(upsertCredentialsHandler));
router.delete('/credentials/:provider', asyncHandler(deleteCredentialsHandler));

module.exports = router;
