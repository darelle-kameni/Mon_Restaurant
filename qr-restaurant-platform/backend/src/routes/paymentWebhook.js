const express = require('express');
const { handleProviderWebhook } = require('../services/paymentService');
const { asyncHandler } = require('../middleware/errors');

const router = express.Router();

/**
 * Webhook de notification des prestataires Mobile Money.
 * Endpoint public (appelé par le prestataire), sans authentification JWT :
 * la vérification de signature propre au prestataire doit être ajoutée dans
 * l'adaptateur (verifyWebhook) avant toute confirmation.
 */
router.post('/:provider', asyncHandler(async (req, res) => {
  const provider = req.params.provider;
  const rawBody = req.rawBody ? req.rawBody.toString('utf8') : undefined;
  const outcome = await handleProviderWebhook(provider, req.body, req.headers, rawBody);
  res.json({ received: true, ...outcome });
}));

module.exports = router;
