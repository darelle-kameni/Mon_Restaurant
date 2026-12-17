const { HttpError } = require('../middleware/errors');

const STATUSES = [
  'panier',
  'attente_mm',
  'attente_caisse',
  'echec',
  'paye',
  'en_preparation',
  'prete',
  'servie',
  'cloturee',
  'annulee',
];

// Transitions autorisées par la cuisine / le service (le paiement est géré à part).
const TRANSITIONS = {
  paye: ['en_preparation'],
  en_preparation: ['prete'],
  prete: ['servie'],
  servie: ['cloturee'],
};

const ROLE_TRANSITIONS = {
  manager: TRANSITIONS,
  cook: {
    paye: ['en_preparation'],
    en_preparation: ['prete'],
  },
  server: {
    prete: ['servie'],
    servie: ['cloturee'],
  },
};

const TABLE_STATUS_BY_ORDER = {
  attente_caisse: 'attente_paiement',
  attente_mm: 'attente_paiement',
  paye: 'occupee',
  en_preparation: 'en_preparation',
  prete: 'prete',
  servie: 'occupee',
  cloturee: 'a_nettoyer',
};

function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function itemsQuery() {
  return `COALESCE((
    SELECT json_agg(json_build_object(
      'id', oi.id,
      'productId', oi.product_id,
      'productName', COALESCE(oi.product_name, p.name),
      'quantity', oi.quantity,
      'unitPrice', oi.unit_price,
      'options', oi.options,
      'variantName', oi.variant_name,
      'notes', oi.notes,
      'lineTotal', oi.line_total
    ) ORDER BY oi.created_at)
    FROM order_items oi
    LEFT JOIN products p ON p.id = oi.product_id
    WHERE oi.order_id = o.id
  ), '[]'::json) AS items`;
}

function normalizeItem(item) {
  return {
    id: item.id,
    productId: item.productId,
    productName: item.productName,
    quantity: Number(item.quantity),
    unitPrice: Number(item.unitPrice),
    options: Array.isArray(item.options) ? item.options : [],
    variantName: item.variantName ?? null,
    notes: item.notes,
    lineTotal: Number(item.lineTotal),
  };
}

function normalizeOrder(row) {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    tableId: row.table_id,
    tableNumber: row.table_number ?? null,
    number: row.number,
    status: row.status,
    orderType: row.order_type,
    subtotal: Number(row.subtotal),
    tax: Number(row.tax),
    serviceFee: Number(row.service_fee),
    paymentFee: Number(row.payment_fee),
    total: Number(row.total),
    currency: row.currency,
    paymentMethod: row.payment_method,
    paymentReference: row.payment_reference,
    notes: row.notes,
    trackingToken: row.tracking_token,
    idempotencyKey: row.idempotency_key,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    paidAt: row.paid_at,
    closedAt: row.closed_at,
    items: Array.isArray(row.items) ? row.items.map(normalizeItem) : [],
  };
}

function publicOrder(order) {
  return {
    id: order.id,
    number: order.number,
    status: order.status,
    orderType: order.orderType,
    subtotal: order.subtotal,
    tax: order.tax,
    serviceFee: order.serviceFee,
    paymentFee: order.paymentFee,
    total: order.total,
    currency: order.currency,
    paymentMethod: order.paymentMethod,
    notes: order.notes,
    tableNumber: order.tableNumber,
    items: order.items,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    paidAt: order.paidAt,
    closedAt: order.closedAt,
  };
}

async function fetchOrderBundle(db, orderId, restaurantId = null) {
  const result = await db.query(
    `SELECT o.*, t.number AS table_number, ${itemsQuery()}
     FROM orders o
     LEFT JOIN tables t ON t.id = o.table_id
     WHERE o.id = $1 AND ($2::uuid IS NULL OR o.restaurant_id = $2)`,
    [orderId, restaurantId]
  );
  if (result.rows.length === 0) throw new HttpError(404, 'Commande introuvable');
  return normalizeOrder(result.rows[0]);
}

async function fetchOrdersList(db, { restaurantId, statuses = null, activeOnly = false, limit = 100 }) {
  const params = [restaurantId];
  const conditions = ['o.restaurant_id = $1'];
  if (activeOnly) {
    conditions.push(`o.status IN ('paye', 'en_preparation', 'prete')`);
  } else if (statuses && statuses.length > 0) {
    params.push(statuses);
    conditions.push(`o.status = ANY($${params.length})`);
  }
  params.push(limit);
  const result = await db.query(
    `SELECT o.*, t.number AS table_number, ${itemsQuery()}
     FROM orders o
     LEFT JOIN tables t ON t.id = o.table_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY o.created_at DESC
     LIMIT $${params.length}`,
    params
  );
  return result.rows.map(normalizeOrder);
}

async function addStatusHistory(client, { orderId, restaurantId, fromStatus, toStatus, userId = null, reason = null }) {
  await client.query(
    `INSERT INTO order_status_history (order_id, restaurant_id, from_status, to_status, user_id, reason)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [orderId, restaurantId, fromStatus, toStatus, userId, reason]
  );
}

async function syncTableStatus(client, tableId, orderStatus) {
  const tableStatus = TABLE_STATUS_BY_ORDER[orderStatus];
  if (!tableId || !tableStatus) return;
  await client.query(`UPDATE tables SET status = $1, updated_at = NOW() WHERE id = $2`, [tableStatus, tableId]);
}

module.exports = {
  STATUSES,
  TRANSITIONS,
  ROLE_TRANSITIONS,
  TABLE_STATUS_BY_ORDER,
  round2,
  normalizeOrder,
  normalizeItem,
  publicOrder,
  fetchOrderBundle,
  fetchOrdersList,
  addStatusHistory,
  syncTableStatus,
};
