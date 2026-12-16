const { pool } = require('../config/db');
const { getCurrentSession, listMovements } = require('../services/cashSessionService');

/**
 * Agrège les indicateurs clés du restaurant pour le tableau de bord gérant,
 * en une seule requête HTTP (temps réel côté frontend via Socket.IO).
 */
async function getDashboardData(restaurantId) {
  const [
    todayRes,
    kitchenRes,
    paidPendingRes,
    tablesRes,
    recentRes,
    topProductsRes,
  ] = await Promise.all([
    // CA et commandes payées du jour.
    pool.query(
      `SELECT COALESCE(sum(total), 0) AS revenue, count(*)::int AS orders_count
       FROM orders
       WHERE restaurant_id = $1 AND paid_at IS NOT NULL AND status <> 'annulee'
         AND paid_at >= current_date AND paid_at < current_date + interval '1 day'`,
      [restaurantId]
    ),
    // Commandes actives en cuisine (payées, en préparation, prêtes).
    pool.query(
      `SELECT status, count(*)::int AS count
       FROM orders
       WHERE restaurant_id = $1 AND status IN ('paye', 'en_preparation', 'prete', 'servie')
       GROUP BY status`,
      [restaurantId]
    ),
    // Commandes en attente de paiement (caisse + Mobile Money).
    pool.query(
      `SELECT status, count(*)::int AS count
       FROM orders
       WHERE restaurant_id = $1 AND status IN ('attente_caisse', 'attente_mm')
       GROUP BY status`,
      [restaurantId]
    ),
    // État des tables.
    pool.query(
      `SELECT status, count(*)::int AS count
       FROM tables
       WHERE restaurant_id = $1
       GROUP BY status`,
      [restaurantId]
    ),
    // Dernières commandes (les 8 plus récentes).
    pool.query(
      `SELECT o.id, o.number, o.status, o.total, o.currency, o.created_at,
              t.number AS table_number
       FROM orders o LEFT JOIN tables t ON t.id = o.table_id
       WHERE o.restaurant_id = $1
       ORDER BY o.created_at DESC
       LIMIT 8`,
      [restaurantId]
    ),
    // Top produits du jour.
    pool.query(
      `SELECT COALESCE(oi.product_name, p.name, 'Produit supprimé') AS product,
              sum(oi.quantity)::int AS quantity
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       LEFT JOIN products p ON p.id = oi.product_id
       WHERE o.restaurant_id = $1 AND o.paid_at IS NOT NULL AND o.status <> 'annulee'
         AND o.paid_at >= current_date AND o.paid_at < current_date + interval '1 day'
       GROUP BY 1 ORDER BY quantity DESC LIMIT 5`,
      [restaurantId]
    ),
  ]);

  const today = todayRes.rows[0];
  const revenue = Number(today.revenue);
  const ordersCount = today.orders_count;

  // Agrégation des commandes par statut.
  const kitchenCounts = { paye: 0, en_preparation: 0, prete: 0, servie: 0 };
  for (const row of kitchenRes.rows) kitchenCounts[row.status] = row.count;

  const pendingCounts = { attente_caisse: 0, attente_mm: 0 };
  for (const row of paidPendingRes.rows) pendingCounts[row.status] = row.count;

  // Agrégation des tables.
  let occupied = 0;
  let free = 0;
  let totalTables = 0;
  for (const row of tablesRes.rows) {
    totalTables += row.count;
    if (row.status === 'libre') free += row.count;
    else if (row.status !== 'a_nettoyer') occupied += row.count;
  }

  // Session de caisse ouverte.
  const session = await getCurrentSession(restaurantId);
  let cashSession = { open: false };
  if (session) {
    const movements = await listMovements(session.id, restaurantId);
    const netMovement = movements.reduce(
      (sum, m) => sum + (m.type === 'entree' ? m.amount : -m.amount),
      0
    );
    cashSession = {
      open: true,
      openingFloat: session.openingFloat,
      netMovement,
      expected: Math.round((session.openingFloat + netMovement) * 100) / 100,
    };
  }

  return {
    today: {
      revenue,
      ordersCount,
      averageTicket: ordersCount > 0 ? Math.round((revenue / ordersCount) * 100) / 100 : 0,
    },
    kitchen: {
      toPrepare: kitchenCounts.paye,
      inPreparation: kitchenCounts.en_preparation,
      ready: kitchenCounts.prete,
      served: kitchenCounts.servie,
    },
    pending: {
      cash: pendingCounts.attente_caisse,
      mobileMoney: pendingCounts.attente_mm,
      total: pendingCounts.attente_caisse + pendingCounts.attente_mm,
    },
    tables: { occupied, free, total: totalTables },
    cashSession,
    recentOrders: recentRes.rows.map((row) => ({
      id: row.id,
      number: row.number,
      status: row.status,
      total: Number(row.total),
      currency: row.currency,
      tableNumber: row.table_number,
      createdAt: row.created_at,
    })),
    topProducts: topProductsRes.rows.map((row) => ({
      product: row.product,
      quantity: row.quantity,
    })),
  };
}

async function summary(req, res) {
  const data = await getDashboardData(req.user.restaurantId);
  res.json(data);
}

module.exports = { summary, getDashboardData };
