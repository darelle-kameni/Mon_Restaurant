const crypto = require('crypto');
const config = require('../config/env');
const { HttpError } = require('../middleware/errors');

/**
 * Interface d'un adaptateur de prestataire de paiement Mobile Money.
 *
 * Chaque prestataire réel (MTN MoMo, Orange Money, CinetPay, etc.) doit implémenter
 * cette interface. Le adaptateur « simulate » est fourni pour le développement.
 *
 * Méthodes :
 *  - initiate({ paymentId, orderId, amount, phone, operator, metadata }) -> { providerReference, pending }
 *  - verifyWebhook({ body, headers, signature }) -> { paymentId, status, reference, providerData }
 *  - refund({ paymentId, amount, reason }) -> { success, reference }
 */

class PaymentAdapterError extends Error {
  constructor(message, code = 'provider_error') {
    super(message);
    this.name = 'PaymentAdapterError';
    this.code = code;
  }
}

class PaymentAdapter {
  /** Nom lisible du prestataire (ex: 'MTN MoMo', 'Orange Money'). */
  get providerName() {
    throw new PaymentAdapterError('providerName doit être implémenté');
  }

  /** Identifiant technique du prestataire (ex: 'mtn_momo', 'orange_money'). */
  get providerId() {
    throw new PaymentAdapterError('providerId doit être implémenté');
  }

  async initiate() {
    throw new PaymentAdapterError('initiate doit être implémenté');
  }

  async verifyWebhook() {
    throw new PaymentAdapterError('verifyWebhook doit être implémenté');
  }

  /** Optionnel : interroge le statut réel d'un paiement (polling). Retourne null si non supporté. */
  async getStatus() {
    return null;
  }

  async refund() {
    throw new PaymentAdapterError('refund doit être implémenté');
  }
}

/**
 * Adaptateur de simulation (développement uniquement).
 * Confirme le paiement côté serveur après un délai configurable.
 * Interdit en production (voir env.js).
 */
class SimulateAdapter extends PaymentAdapter {
  get providerName() {
    return 'Simulate (développement)';
  }

  get providerId() {
    return 'simulate';
  }

  async initiate({ paymentId, orderId, amount, phone, operator, metadata = {} }) {
    const delay = Math.max(0, config.simulateDelayMs);
    const timer = setTimeout(async () => {
      // La confirmation réelle est gérée par paymentService.initiateMobileMoney
      // via setTimeout. Ici on se contente de revenir immédiatement.
    }, delay);
    if (timer.unref) timer.unref();

    return {
      providerReference: `SIM-${paymentId.slice(0, 8)}`,
      pending: true,
      expiresAt: new Date(Date.now() + delay).toISOString(),
    };
  }

  async verifyWebhook() {
    throw new PaymentAdapterError('Webhook indisponible en mode simulation', 'webhook_unavailable');
  }

  async refund({ paymentId, amount, reason }) {
    return { success: true, reference: `SIM-REF-${crypto.randomBytes(4).toString('hex')}`, reason };
  }
}

/**
 * Registre des adaptateurs disponibles.
 * Le simulateur est enregistré par défaut. Les prestataires réels
 * (MTN MoMo, Orange Money) sont enregistrés dans ./adapters/index.js
 * (appelé au démarrage) pour éviter les dépendances circulaires.
 */
const adapters = new Map();
adapters.set('simulate', new SimulateAdapter());

function registerAdapter(id, adapter) {
  if (!(adapter instanceof PaymentAdapter)) {
    throw new PaymentAdapterError(`L'adaptateur ${id} doit étendre PaymentAdapter`);
  }
  adapters.set(id, adapter);
}

function getAdapter(providerId = null) {
  const id = providerId || config.paymentProvider;
  const adapter = adapters.get(id);
  if (!adapter) {
    throw new HttpError(
      503,
      `Aucun adaptateur de paiement configuré pour le provider "${id}".`
    );
  }
  return adapter;
}

function listAdapters() {
  return Array.from(adapters.entries()).map(([id, adapter]) => ({
    id,
    name: adapter.providerName,
  }));
}

module.exports = {
  PaymentAdapter,
  PaymentAdapterError,
  SimulateAdapter,
  registerAdapter,
  getAdapter,
  listAdapters,
};
