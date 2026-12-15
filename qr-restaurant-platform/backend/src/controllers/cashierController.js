const { pool } = require('../config/db');
const { HttpError } = require('../middleware/errors');
const { logAudit } = require('../utils/audit');
const { asEnum, asString, asUuid } = require('../utils/validation');
const { fetchOrderBundle, fetchOrdersList } = require('../services/orders');
const { confirmPayment } = require('../services/paymentService');

const CASH_METHODS = ['especes', 'mobile_money_manuel', 'carte', 'autre'];

async function listPendingCashOrders(req, res) {
  const orders = await fetchOrdersList(pool, {
    restaurantId: req.user.restaurantId,
    statuses: ['attente_caisse'],
    limit: 200,
  });
  res.json(orders);
}

async function confirmCashOrder(req, res) {
  const id = asUuid(req.params.id, 'id');
  const methodLabel = asEnum(req.body.method || 'especes', 'method', CASH_METHODS);
  const reference = asString(req.body.reference, 'reference', { max: 100, required: false });

  const orderResult = await pool.query(
    'SELECT id, status FROM orders WHERE id = $1 AND restaurant_id = $2',
    [id, req.user.restaurantId]
  );
  if (orderResult.rows.length === 0) throw new HttpError(404, 'Commande introuvable');
  if (orderResult.rows[0].status !== 'attente_caisse') {
    throw new HttpError(409, 'Cette commande n’est pas en attente de paiement à la caisse');
  }
  const paymentResult = await pool.query(
    `SELECT id FROM payments
     WHERE order_id = $1 AND method = 'caisse' AND status = 'en_attente'
     ORDER BY created_at DESC LIMIT 1`,
    [id]
  );
  if (paymentResult.rows.length === 0) {
    throw new HttpError(409, 'Aucun paiement caisse en attente pour cette commande');
  }

  const { order } = await confirmPayment(paymentResult.rows[0].id, {
    confirmedBy: req.user.id,
    reference: reference || null,
    methodLabel,
    providerData: { cashierId: req.user.id, cashMethod: methodLabel },
  });
  await logAudit(pool, {
    restaurantId: req.user.restaurantId,
    userId: req.user.id,
    action: 'cashier.confirm',
    entityType: 'order',
    entityId: id,
    details: { amount: order.total, methodLabel, reference: reference || null },
  });
  res.json(order);
}

async function listCashHistory(req, res) {
  const result = await pool.query(
    `SELECT p.id, p.amount, p.fees, p.net_amount, p.reference, p.confirmed_at, p.provider_data,
            o.number AS order_number, o.status AS order_status, o.payment_method,
            t.number AS table_number, u.name AS cashier_name, u.email AS cashier_email
     FROM payments p
     JOIN orders o ON o.id = p.order_id
     LEFT JOIN tables t ON t.id = o.table_id
     LEFT JOIN users u ON u.id = p.confirmed_by
     WHERE p.restaurant_id = $1 AND p.method = 'caisse' AND p.status = 'confirme'
     ORDER BY p.confirmed_at DESC
     LIMIT 200`,
    [req.user.restaurantId]
  );
  res.json(
    result.rows.map((row) => ({
      id: row.id,
      amount: Number(row.amount),
      fees: Number(row.fees || 0),
      netAmount: row.net_amount === null ? null : Number(row.net_amount),
      reference: row.reference,
      confirmedAt: row.confirmed_at,
      cashMethod: row.provider_data?.cashMethod || 'especes',
      orderNumber: row.order_number,
      orderStatus: row.order_status,
      paymentMethod: row.payment_method,
      tableNumber: row.table_number,
      cashierName: row.cashier_name,
      cashierEmail: row.cashier_email,
    }))
  );
}

module.exports = { listPendingCashOrders, confirmCashOrder, listCashHistory, CASH_METHODS };
