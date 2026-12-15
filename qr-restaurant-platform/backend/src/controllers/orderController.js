const { pool, withTransaction } = require('../config/db');
const { HttpError } = require('../middleware/errors');
const { logAudit } = require('../utils/audit');
const { asEnum, asString, asUuid } = require('../utils/validation');
const {
  STATUSES,
  TRANSITIONS,
  ROLE_TRANSITIONS,
  fetchOrderBundle,
  fetchOrdersList,
  addStatusHistory,
  syncTableStatus,
} = require('../services/orders');
const { cancelPendingPayments } = require('../services/paymentService');
const { emitOrderUpdated, emitOrderReady } = require('../socket/events');
const { generateReceiptPdf } = require('../services/receipt');

const STAFF_ROLES = ['manager', 'cook', 'server', 'cashier'];
const KITCHEN_STATUSES = ['en_preparation', 'prete', 'servie', 'cloturee'];

async function listOrders(req, res) {
  let statuses = null;
  if (req.query.status) {
    statuses = String(req.query.status)
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean);
    for (const status of statuses) {
      if (!STATUSES.includes(status)) throw new HttpError(400, `Statut inconnu : ${status}`);
    }
  }
  const activeOnly = req.query.active === 'true' || req.query.active === '1';
  const orders = await fetchOrdersList(pool, {
    restaurantId: req.user.restaurantId,
    statuses,
    activeOnly,
  });
  res.json(orders);
}

async function getOrder(req, res) {
  const id = asUuid(req.params.id, 'id');
  const order = await fetchOrderBundle(pool, id, req.user.restaurantId);
  res.json(order);
}

async function updateOrderStatus(req, res) {
  const id = asUuid(req.params.id, 'id');
  const status = asEnum(req.body.status, 'status', KITCHEN_STATUSES);
  const roleMap = ROLE_TRANSITIONS[req.user.role] || {};

  const outcome = await withTransaction(async (client) => {
    const current = await client.query(
      'SELECT * FROM orders WHERE id = $1 AND restaurant_id = $2 FOR UPDATE',
      [id, req.user.restaurantId]
    );
    if (current.rows.length === 0) throw new HttpError(404, 'Commande introuvable');
    const order = current.rows[0];
    if (order.status === status) return { changed: false };

    const allowed = roleMap[order.status] || [];
    if (!allowed.includes(status)) {
      throw new HttpError(403, 'Cette transition n’est pas autorisée pour votre rôle');
    }
    if (!(TRANSITIONS[order.status] || []).includes(status)) {
      throw new HttpError(409, 'Transition de statut invalide');
    }
    await client.query(
      `UPDATE orders
       SET status = $1::varchar, updated_at = NOW(),
           closed_at = CASE WHEN $1::varchar = 'cloturee' THEN NOW() ELSE closed_at END
       WHERE id = $2`,
      [status, id]
    );
    await addStatusHistory(client, {
      orderId: id,
      restaurantId: req.user.restaurantId,
      fromStatus: order.status,
      toStatus: status,
      userId: req.user.id,
    });
    await syncTableStatus(client, order.table_id, status);
    await logAudit(client, {
      restaurantId: req.user.restaurantId,
      userId: req.user.id,
      action: 'order.status',
      entityType: 'order',
      entityId: id,
      details: { from: order.status, to: status },
    });
    return { changed: true };
  });

  const order = await fetchOrderBundle(pool, id, req.user.restaurantId);
  if (outcome.changed) {
    const io = req.app.get('io');
    emitOrderUpdated(io, req.user.restaurantId, order);
    if (status === 'prete') emitOrderReady(io, req.user.restaurantId, order);
  }
  res.json(order);
}

async function cancelOrder(req, res) {
  const id = asUuid(req.params.id, 'id');
  const reason = asString(req.body.reason, 'reason', { max: 255 });

  const outcome = await withTransaction(async (client) => {
    const current = await client.query(
      'SELECT * FROM orders WHERE id = $1 AND restaurant_id = $2 FOR UPDATE',
      [id, req.user.restaurantId]
    );
    if (current.rows.length === 0) throw new HttpError(404, 'Commande introuvable');
    const order = current.rows[0];
    if (['annulee', 'cloturee'].includes(order.status)) {
      throw new HttpError(409, 'Cette commande est déjà clôturée ou annulée');
    }
    const wasPaid = Boolean(order.paid_at);
    if (wasPaid) {
      await client.query(
        `UPDATE payments SET status = 'rembourse', updated_at = NOW()
         WHERE order_id = $1 AND status = 'confirme'`,
        [id]
      );
    } else {
      await cancelPendingPayments(client, id);
    }
    await client.query(
      `UPDATE orders SET status = 'annulee', closed_at = NOW(), updated_at = NOW() WHERE id = $1`,
      [id]
    );
    await addStatusHistory(client, {
      orderId: id,
      restaurantId: req.user.restaurantId,
      fromStatus: order.status,
      toStatus: 'annulee',
      userId: req.user.id,
      reason,
    });
    if (order.table_id) {
      const others = await client.query(
        `SELECT count(*)::int AS count FROM orders
         WHERE table_id = $1 AND id <> $2
           AND status IN ('paye', 'en_preparation', 'prete', 'attente_caisse', 'attente_mm')`,
        [order.table_id, id]
      );
      if (others.rows[0].count === 0) {
        await client.query(`UPDATE tables SET status = 'libre', updated_at = NOW() WHERE id = $1`, [
          order.table_id,
        ]);
      }
    }
    await logAudit(client, {
      restaurantId: req.user.restaurantId,
      userId: req.user.id,
      action: 'order.cancel',
      entityType: 'order',
      entityId: id,
      details: { reason, wasPaid, refundRequired: wasPaid, amount: Number(order.total) },
    });
    return { wasPaid };
  });

  const order = await fetchOrderBundle(pool, id, req.user.restaurantId);
  emitOrderUpdated(req.app.get('io'), req.user.restaurantId, order, {
    reason: 'cancelled',
    refundRequired: outcome.wasPaid,
  });
  res.json({ order, refundRequired: outcome.wasPaid });
}

async function getReceiptPdf(req, res) {
  const id = asUuid(req.params.id, 'id');
  const result = await pool.query(
    `SELECT o.id, o.restaurant_id, o.paid_at, r.name AS restaurant_name, r.currency AS restaurant_currency,
            r.settings AS restaurant_settings
     FROM orders o JOIN restaurants r ON r.id = o.restaurant_id
     WHERE o.id = $1 AND o.restaurant_id = $2`,
    [id, req.user.restaurantId]
  );
  if (result.rows.length === 0) throw new HttpError(404, 'Commande introuvable');
  const row = result.rows[0];
  if (!row.paid_at) throw new HttpError(409, 'Le reçu sera disponible après confirmation du paiement');
  const order = await fetchOrderBundle(pool, id, req.user.restaurantId);
  const paymentResult = await pool.query(
    `SELECT * FROM payments WHERE order_id = $1 AND status = 'confirme' ORDER BY confirmed_at DESC LIMIT 1`,
    [id]
  );
  const pdf = generateReceiptPdf({
    restaurant: {
      name: row.restaurant_name,
      currency: row.restaurant_currency,
      settings: row.restaurant_settings || {},
    },
    order,
    payment: paymentResult.rows[0] || null,
  });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="recu-${order.number}.pdf"`);
  res.send(pdf);
}

module.exports = {
  listOrders,
  getOrder,
  updateOrderStatus,
  cancelOrder,
  getReceiptPdf,
  STAFF_ROLES,
};
