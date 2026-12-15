const crypto = require('crypto');
const config = require('../config/env');
const { withTransaction, query } = require('../config/db');
const { HttpError } = require('../middleware/errors');
const { logAudit } = require('../utils/audit');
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
 * Initie un paiement. Seul le fournisseur « simulate » (développement/démo) existe pour l'instant.
 * La confirmation est toujours effectuée côté serveur : le navigateur ne peut pas la déclencher.
 */
async function initiateMobileMoney({ paymentId, orderId, restaurantId }) {
  if (providerId() !== 'simulate') {
    throw new HttpError(
      503,
      'Paiement Mobile Money réel non configuré. Renseignez un adaptateur prestataire côté serveur.'
    );
  }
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

/** Point d'entrée unique pour les webhooks réels (à brancher sur un adaptateur vérifié). */
async function handleProviderWebhook({ paymentId, providerData, reference }) {
  if (providerId() === 'simulate') {
    throw new HttpError(404, 'Webhook indisponible en mode simulation');
  }
  return confirmPayment(paymentId, { reference, providerData });
}

module.exports = {
  setIo,
  providerId,
  serializePayment,
  createPaymentAttempt,
  cancelPendingPayments,
  confirmPayment,
  failPayment,
  initiateMobileMoney,
  handleProviderWebhook,
};
