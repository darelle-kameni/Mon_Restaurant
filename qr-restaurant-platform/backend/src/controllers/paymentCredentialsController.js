const { HttpError } = require('../middleware/errors');
const {
  listProviders,
  getCredentialsPublic,
  upsertCredentials,
  deleteCredentials,
} = require('../services/paymentCredentialsService');

async function listProvidersHandler(req, res) {
  res.json(listProviders());
}

async function listCredentialsHandler(req, res) {
  const credentials = await getCredentialsPublic(req.user.restaurantId);
  res.json(credentials);
}

async function upsertCredentialsHandler(req, res) {
  const provider = req.params.provider;
  const environment = req.body.environment || 'sandbox';
  const enabled = req.body.enabled !== undefined ? Boolean(req.body.enabled) : false;
  const config = req.body.config || {};

  const result = await upsertCredentials({
    restaurantId: req.user.restaurantId,
    provider,
    environment,
    enabled,
    config,
    userId: req.user.id,
  });

  res.json(result);
}

async function deleteCredentialsHandler(req, res) {
  const provider = req.params.provider;
  const result = await deleteCredentials({
    restaurantId: req.user.restaurantId,
    provider,
    userId: req.user.id,
  });
  res.json(result);
}

module.exports = {
  listProvidersHandler,
  listCredentialsHandler,
  upsertCredentialsHandler,
  deleteCredentialsHandler,
};
