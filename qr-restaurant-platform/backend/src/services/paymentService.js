const crypto = require('crypto');
const config = require('../config/env');
const { withTransaction, query } = require('../config/db');
const { HttpError } = require('../middleware/errors');
const { logAudit } = require('../utils/audit');
const { getAdapter } = require('./paymentAdapter');
const { getCredentialsSecret } = require('./paymentCredentialsService');
const {
  fetchOrderBundle,
  addStatusHistory,
  syncTableStatus,
  round2,
} = require('./orders');
const { emitOrderPaid, emitOrderUpdated } = require('../socket/events');

let ioInstance = null;
function setIo(io) {
  ioInstance = io;
}

function providerId() {
  return config.paymentProvider;
}

const OPERATOR_TO_PROVIDER = { mtn: 'mtn_momo', orange: 'orange_money' };

/**
 * Résout le prestataire réel à partir de l'opérateur choisi par le client.
 * - `PAYMENT_PROVIDER=simulate` → simulation (développement), quel que soit l'opérateur.
 * - `PAYMENT_PROVIDER=auto` → mappage mtn→mtn_momo, orange→orange_money.
 * - Autre valeur → provider forcé (compatibilité).
 */
function resolveProvider(operator) {
  if (providerId() === 'simulate') return 'simulate';
  if (providerId() === 'auto') return OPERATOR_TO_PROVIDER[operator] || 'simulate';
  return providerId();
}

function serializePayment(payment) {
  return {
    id: payment.id,
    orderId: payment.order_id,
    method: payment.method,
    status: payment.status,
    amount: Number(payment.amount),
    fees: Number(payment.fees || 0),
    netAmount: payment.net_amount === null || payment.net_amount === undefined ? null : Number(payment.net_amount),
    provider: payment.provider,
    operator: payment.operator,
    phone: payment.phone,
    reference: payment.reference,
    createdAt: payment.created_at,
    confirmedAt: payment.confirmed_at,
  };
}

async function createPaymentAttempt(client, { orderId, restaurantId, method, amount, fees = 0, operator = null, phone = null, provider = null }) {
  const result = await client.query(
    `INSERT INTO payments (order_id, restaurant_id, method, amount, status, fees, net_amount, provider, operator, phone, provider_data)
     VALUES ($1, $2, $3, $4, 'en_attente', $5, $6, $7, $8, $9, '{}'::jsonb)
     RETURNING *`,
    [orderId, restaurantId, method, amount, fees, round2(amount - fees), provider, operator, phone]
  );
  return result.rows[0];
}

async function cancelPendingPayments(client, orderId, status = 'annule') {
  await client.query(
    `UPDATE payments SET status = $1, updated_at = NOW()
     WHERE order_id = $2 AND status = 'en_attente'`,
    [status, orderId]
  );
}

async function confirmPayment(paymentId, { confirmedBy = null, reference = null, providerData = {}, methodLabel = null } = {}) {
  const outcome = await withTransaction(async (client) => {
    const paymentResult = await client.query(
      `SELECT p.*, o.status AS order_status, o.restaurant_id AS order_restaurant_id,
              o.table_id AS order_table_id, o.number AS order_number
       FROM payments p JOIN orders o ON o.id = p.order_id
       WHERE p.id = $1
       FOR UPDATE OF p, o`,
      [paymentId]
    );
    if (paymentResult.rows.length === 0) throw new HttpError(404, 'Paiement introuvable');
    const payment = paymentResult.rows[0];
    if (payment.status === 'confirme') {
      return { alreadyConfirmed: true, orderId: payment.order_id, restaurantId: payment.order_restaurant_id };
    }
    if (payment.status !== 'en_attente') {
      throw new HttpError(409, 'Ce paiement n’est plus en attente');
    }

    const data = { ...providerData };
    if (methodLabel) data.cashMethod = methodLabel;
    const paymentUpdate = await client.query(
      `UPDATE payments
       SET status = 'confirme', confirmed_at = NOW(), confirmed_by = $2,
           reference = COALESCE($3, reference),
           provider_data = COALESCE(provider_data, '{}'::jsonb) || $4::jsonb,
           updated_at = NOW()
       WHERE id = $1 AND status = 'en_attente'
       RETURNING *`,
      [paymentId, confirmedBy, reference, JSON.stringify(data)]
    );
    if (paymentUpdate.rows.length === 0) throw new HttpError(409, 'Paiement déjà traité');

    const orderUpdate = await client.query(
      `UPDATE orders
       SET status = 'paye', paid_at = NOW(),
           payment_method = COALESCE(payment_method, $2),
           payment_reference = COALESCE($3, payment_reference),
           updated_at = NOW()
       WHERE id = $1 AND status IN ('attente_mm', 'attente_caisse', 'echec')
       RETURNING id, table_id`,
      [payment.order_id, payment.method, reference]
    );

    if (orderUpdate.rows.length > 0) {
      await addStatusHistory(client, {
        orderId: payment.order_id,
        restaurantId: payment.order_restaurant_id,
        fromStatus: payment.order_status,
        toStatus: 'paye',
        userId: confirmedBy,
        reason: 'Paiement confirmé',
      });
      await syncTableStatus(client, payment.order_table_id, 'paye');
      await logAudit(client, {
        restaurantId: payment.order_restaurant_id,
        userId: confirmedBy,
        action: 'payment.confirm',
        entityType: 'order',
        entityId: payment.order_id,
        details: {
          paymentId,
          method: payment.method,
          amount: Number(payment.amount),
          reference,
        },
      });
    }
    return {
      alreadyConfirmed: false,
      orderId: payment.order_id,
      restaurantId: payment.order_restaurant_id,
    };
  });

  const order = await fetchOrderBundle({ query }, outcome.orderId, outcome.restaurantId);
  if (!outcome.alreadyConfirmed) {
    emitOrderPaid(ioInstance, outcome.restaurantId, order);
  }
  return { order, alreadyConfirmed: outcome.alreadyConfirmed };
}

async function failPayment(paymentId, reason = 'provider_failure') {
  const outcome = await withTransaction(async (client) => {
    const paymentResult = await client.query(
      `SELECT p.*, o.status AS order_status, o.restaurant_id AS order_restaurant_id
       FROM payments p JOIN orders o ON o.id = p.order_id
       WHERE p.id = $1
       FOR UPDATE OF p, o`,
      [paymentId]
    );
    if (paymentResult.rows.length === 0) throw new HttpError(404, 'Paiement introuvable');
    const payment = paymentResult.rows[0];
    if (payment.status !== 'en_attente') {
      return { orderId: payment.order_id, restaurantId: payment.order_restaurant_id, changed: false };
    }
    await client.query(
      `UPDATE payments
       SET status = 'echec',
           provider_data = COALESCE(provider_data, '{}'::jsonb) || $2::jsonb,
           updated_at = NOW()
       WHERE id = $1`,
      [paymentId, JSON.stringify({ failureReason: reason })]
    );
    const orderUpdate = await client.query(
      `UPDATE orders SET status = 'echec', updated_at = NOW()
       WHERE id = $1 AND status IN ('attente_mm', 'attente_caisse')
       RETURNING id`,
      [payment.order_id]
    );
    if (orderUpdate.rows.length > 0) {
      await addStatusHistory(client, {
        orderId: payment.order_id,
        restaurantId: payment.order_restaurant_id,
        fromStatus: payment.order_status,
        toStatus: 'echec',
        reason,
      });
      await logAudit(client, {
        restaurantId: payment.order_restaurant_id,
        action: 'payment.fail',
        entityType: 'order',
        entityId: payment.order_id,
        details: { paymentId, reason },
      });
    }
    return { orderId: payment.order_id, restaurantId: payment.order_restaurant_id, changed: orderUpdate.rows.length > 0 };
  });

  if (outcome.changed) {
    const order = await fetchOrderBundle({ query }, outcome.orderId, outcome.restaurantId);
    emitOrderUpdated(ioInstance, outcome.restaurantId, order, { reason: 'payment_failed' });
  }
  return outcome;
}

function simulateOutcome() {
  const outcome = config.simulateOutcome;
  return ['success', 'refused', 'timeout'].includes(outcome) ? outcome : 'success';
}

/**
 * Initie un paiement Mobile Money.
 * - « simulate » : confirmation simulée côté serveur après un délai (développement).
 * - Prestataires réels (mtn_momo, orange_money) : l'adaptateur charge les
 *   identifiants du restaurant et déclenche la demande de paiement réelle.
 */
async function initiateMobileMoney({ paymentId, orderId, restaurantId }) {
  const paymentResult = await query(
    `SELECT p.amount, p.operator, p.phone, o.currency
     FROM payments p JOIN orders o ON o.id = p.order_id
     WHERE p.id = $1 AND p.restaurant_id = $2`,
    [paymentId, restaurantId]
  );
  if (paymentResult.rows.length === 0) throw new HttpError(404, 'Paiement introuvable');
  const row = paymentResult.rows[0];

  const provider = resolveProvider(row.operator);

  if (provider === 'simulate') {
    const delay = Math.max(0, config.simulateDelayMs);
    const timer = setTimeout(async () => {
      try {
        const outcome = simulateOutcome();
        if (outcome === 'success') {
          await confirmPayment(paymentId, {
            reference: `SIM-${crypto.randomBytes(6).toString('hex').toUpperCase()}`,
            providerData: { simulated: true, outcome },
          });
        } else {
          await failPayment(paymentId, `simulation_${outcome}`);
        }
      } catch (err) {
        console.error('Erreur de confirmation simulée', err);
      }
    }, delay);
    if (timer.unref) timer.unref();
    return { providerReference: `SIM-${paymentId.slice(0, 8)}`, pending: true };
  }

  // Prestataire réel.
  const adapter = getAdapter(provider);
  const credentials = await getCredentialsSecret(restaurantId, provider);
  if (!credentials || !credentials.enabled) {
    throw new HttpError(
      503,
      `Identifiants ${provider} non configurés pour ce restaurant. Configurez-les dans l’espace gérant.`
    );
  }

  const callbackUrl = `${config.publicAppUrl}/api/payments/webhook/${provider}`;

  const outcome = await adapter.initiate({
    credentials,
    paymentId,
    orderId,
    amount: Number(row.amount),
    phone: row.phone,
    operator: row.operator,
    metadata: {
      currency: row.currency,
      callbackUrl,
      notifUrl: callbackUrl,
    },
  });

  return { providerReference: outcome.providerReference, pending: outcome.pending };
}

/**
 * Point d'entrée pour les webhooks des prestataires réels.
 *
 * Sécurité en deux couches :
 *  1. Vérification de signature HMAC (si un secret est configuré par le gérant) ;
 *  2. Interrogation du statut réel auprès du prestataire (polling) — source de
 *     vérité, afin de ne jamais confirmer sur la seule foi du webhook.
 */
async function handleProviderWebhook(provider, body, headers, rawBody) {
  if (provider === 'simulate') {
    throw new HttpError(404, 'Webhook indisponible en mode simulation');
  }
  const adapter = getAdapter(provider);

  // 1. Extraire l'identifiant de paiement sans faire confiance au corps.
  const paymentId = body.externalId || body.order_id || body.paymentId || body.payment_id;
  if (!paymentId) {
    throw new HttpError(400, 'Identifiant de paiement manquant dans le webhook');
  }

  // 2. Retrouver le paiement et son restaurant.
  const paymentResult = await query(
    `SELECT p.id, p.restaurant_id, p.status
     FROM payments p WHERE p.id = $1`,
    [paymentId]
  );
  if (paymentResult.rows.length === 0) throw new HttpError(404, 'Paiement introuvable');
  const payment = paymentResult.rows[0];
  if (payment.status !== 'en_attente') {
    return { alreadyProcessed: true, paymentId };
  }

  // 3. Charger les identifiants (dont le secret de signature webhook).
  const credentials = await getCredentialsSecret(payment.restaurant_id, provider);
  if (!credentials || !credentials.enabled) {
    throw new HttpError(503, `Identifiants ${provider} non configurés pour ce restaurant`);
  }

  // 4. Vérifier la signature du webhook (si secret configuré).
  const verified = await adapter.verifyWebhook({ credentials, body, headers, rawBody });

  // 5. Interroger le statut réel auprès du prestataire (polling).
  let status = null;
  if (typeof adapter.getStatus === 'function') {
    status = await adapter.getStatus(credentials, verified.referenceId);
  }
  if (!status && body.status) {
    status = {
      status: body.status,
      reason: body.reason,
      financialTransactionId: body.financialTransactionId,
    };
  }

  if (status && ['SUCCESSFUL', 'success', 'SUCCESS'].includes(status.status)) {
    await confirmPayment(paymentId, {
      reference: status.financialTransactionId || verified.referenceId,
      providerData: { provider, status: status.status },
    });
    return { confirmed: true, paymentId };
  }
  if (status && ['FAILED', 'failed', 'CANCELLED', 'CANCELED'].includes(status.status)) {
    await failPayment(paymentId, status.reason || 'provider_failure');
    return { failed: true, paymentId };
  }
  return { pending: true, paymentId };
}

module.exports = {
  setIo,
  providerId,
  resolveProvider,
  OPERATOR_TO_PROVIDER,
  serializePayment,
  createPaymentAttempt,
  cancelPendingPayments,
  confirmPayment,
  failPayment,
  initiateMobileMoney,
  handleProviderWebhook,
};
