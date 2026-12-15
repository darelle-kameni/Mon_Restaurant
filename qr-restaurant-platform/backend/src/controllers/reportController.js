const { pool } = require('../config/db');
const { PdfWriter } = require('../utils/pdf');
const { formatMoney } = require('../services/receipt');

function parseDate(value, fallback) {
  if (!value) return fallback;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Date invalide (format AAAA-MM-JJ)');
  return value;
}

function dateRange(query) {
  const today = new Date().toISOString().slice(0, 10);
  const thirtyDaysAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  let from;
  let to;
  try {
    from = parseDate(query.from, thirtyDaysAgo);
    to = parseDate(query.to, today);
  } catch (err) {
    const { HttpError } = require('../middleware/errors');
    throw new HttpError(400, err.message);
  }
  if (from > to) {
    const { HttpError } = require('../middleware/errors');
    throw new HttpError(400, 'La date de début doit précéder la date de fin');
  }
  return { from, to };
}

async function getSummaryData(restaurantId, { from, to }) {
  const params = [restaurantId, from, to];
  const [
    totalsRes,
    pendingRes,
    refundsRes,
    byMethodRes,
    byDayRes,
    topProductsRes,
    byTableRes,
    byCategoryRes,
    restaurantRes,
  ] = await Promise.all([
    pool.query(
      `SELECT count(*)::int AS paid_orders,
              COALESCE(sum(subtotal), 0) AS subtotal,
              COALESCE(sum(tax), 0) AS tax,
              COALESCE(sum(service_fee), 0) AS service_fee,
              COALESCE(sum(payment_fee), 0) AS payment_fee,
              COALESCE(sum(total), 0) AS total
       FROM orders
       WHERE restaurant_id = $1 AND paid_at IS NOT NULL AND status <> 'annulee'
         AND paid_at >= $2::date AND paid_at < ($3::date + interval '1 day')`,
      params
    ),
    pool.query(
      `SELECT count(*)::int AS count, COALESCE(sum(total), 0) AS amount
       FROM orders
       WHERE restaurant_id = $1 AND status IN ('attente_caisse', 'attente_mm')`,
      [restaurantId]
    ),
    pool.query(
      `SELECT count(*)::int AS count, COALESCE(sum(amount), 0) AS amount
       FROM payments
       WHERE restaurant_id = $1 AND status = 'rembourse'
         AND updated_at >= $2::date AND updated_at < ($3::date + interval '1 day')`,
      params
    ),
    pool.query(
      `SELECT method, count(*)::int AS count, COALESCE(sum(amount), 0) AS amount
       FROM payments
       WHERE restaurant_id = $1 AND status = 'confirme'
         AND confirmed_at >= $2::date AND confirmed_at < ($3::date + interval '1 day')
       GROUP BY method ORDER BY method`,
      params
    ),
    pool.query(
      `SELECT (paid_at AT TIME ZONE 'UTC')::date AS day, count(*)::int AS orders, COALESCE(sum(total), 0) AS total
       FROM orders
       WHERE restaurant_id = $1 AND paid_at IS NOT NULL AND status <> 'annulee'
         AND paid_at >= $2::date AND paid_at < ($3::date + interval '1 day')
       GROUP BY 1 ORDER BY 1`,
      params
    ),
    pool.query(
      `SELECT COALESCE(oi.product_name, p.name, 'Produit supprimé') AS product,
              sum(oi.quantity)::int AS quantity, COALESCE(sum(oi.line_total), 0) AS revenue
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       LEFT JOIN products p ON p.id = oi.product_id
       WHERE o.restaurant_id = $1 AND o.paid_at IS NOT NULL AND o.status <> 'annulee'
         AND o.paid_at >= $2::date AND o.paid_at < ($3::date + interval '1 day')
       GROUP BY 1 ORDER BY revenue DESC LIMIT 10`,
      params
    ),
    pool.query(
      `SELECT t.number AS table_number, count(*)::int AS orders, COALESCE(sum(o.total), 0) AS total
       FROM orders o LEFT JOIN tables t ON t.id = o.table_id
       WHERE o.restaurant_id = $1 AND o.paid_at IS NOT NULL AND o.status <> 'annulee'
         AND o.paid_at >= $2::date AND o.paid_at < ($3::date + interval '1 day')
       GROUP BY t.number ORDER BY total DESC`,
      params
    ),
    pool.query(
      `SELECT COALESCE(c.name, 'Sans catégorie') AS category,
              sum(oi.quantity)::int AS quantity, COALESCE(sum(oi.line_total), 0) AS revenue
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       LEFT JOIN products p ON p.id = oi.product_id
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE o.restaurant_id = $1 AND o.paid_at IS NOT NULL AND o.status <> 'annulee'
         AND o.paid_at >= $2::date AND o.paid_at < ($3::date + interval '1 day')
       GROUP BY 1 ORDER BY revenue DESC`,
      params
    ),
    pool.query('SELECT name, currency FROM restaurants WHERE id = $1', [restaurantId]),
  ]);

  const totals = totalsRes.rows[0];
  const byMethod = byMethodRes.rows.map((row) => ({
    method: row.method,
    count: row.count,
    amount: Number(row.amount),
  }));
  const collected = byMethod.reduce((sum, row) => sum + row.amount, 0);
  return {
    from,
    to,
    restaurant: restaurantRes.rows[0] || null,
    totals: {
      paidOrders: totals.paid_orders,
      subtotal: Number(totals.subtotal),
      tax: Number(totals.tax),
      serviceFee: Number(totals.service_fee),
      paymentFee: Number(totals.payment_fee),
      grossSales: Number(totals.total),
      collected,
      pendingOrders: pendingRes.rows[0].count,
      pendingAmount: Number(pendingRes.rows[0].amount),
      refundsCount: refundsRes.rows[0].count,
      refundsAmount: Number(refundsRes.rows[0].amount),
      averageTicket: totals.paid_orders > 0 ? Number(totals.total) / totals.paid_orders : 0,
    },
    byMethod,
    byDay: byDayRes.rows.map((row) => ({
      day: row.day,
      orders: row.orders,
      total: Number(row.total),
    })),
    topProducts: topProductsRes.rows.map((row) => ({
      product: row.product,
      quantity: row.quantity,
      revenue: Number(row.revenue),
    })),
    byTable: byTableRes.rows.map((row) => ({
      tableNumber: row.table_number,
      orders: row.orders,
      total: Number(row.total),
    })),
    byCategory: byCategoryRes.rows.map((row) => ({
      category: row.category,
      quantity: row.quantity,
      revenue: Number(row.revenue),
    })),
  };
}

async function summary(req, res) {
  const { from, to } = dateRange(req.query);
  const data = await getSummaryData(req.user.restaurantId, { from, to });
  res.json(data);
}

function csvEscape(value) {
  const text = value === null || value === undefined ? '' : String(value);
  if (/[";\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

async function salesCsv(req, res) {
  const { from, to } = dateRange(req.query);
  const result = await pool.query(
    `SELECT o.number, o.paid_at, t.number AS table_number, o.status, o.payment_method,
            o.subtotal, o.tax, o.service_fee, o.payment_fee, o.total, o.currency
     FROM orders o LEFT JOIN tables t ON t.id = o.table_id
     WHERE o.restaurant_id = $1 AND o.paid_at IS NOT NULL AND o.status <> 'annulee'
       AND o.paid_at >= $2::date AND o.paid_at < ($3::date + interval '1 day')
     ORDER BY o.paid_at`,
    [req.user.restaurantId, from, to]
  );
  const header = [
    'Numero',
    'Date',
    'Table',
    'Statut',
    'Moyen de paiement',
    'Sous-total',
    'Taxes',
    'Service',
    'Frais de paiement',
    'Total',
    'Devise',
  ];
  const lines = [header.join(';')];
  for (const row of result.rows) {
    lines.push(
      [
        row.number,
        row.paid_at ? new Date(row.paid_at).toISOString() : '',
        row.table_number ?? '',
        row.status,
        row.payment_method || '',
        row.subtotal,
        row.tax,
        row.service_fee,
        row.payment_fee,
        row.total,
        row.currency,
      ]
        .map(csvEscape)
        .join(';')
    );
  }
  const csv = `\ufeff${lines.join('\r\n')}`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="ventes-${from}-${to}.csv"`);
  res.send(csv);
}

async function summaryPdf(req, res) {
  const { from, to } = dateRange(req.query);
  const data = await getSummaryData(req.user.restaurantId, { from, to });
  const writer = new PdfWriter();
  writer.band();
  writer.text(data.restaurant?.name || 'Restaurant', { size: 18, bold: true, color: [31, 45, 95] });
  writer.moveDown(2);
  writer.text(`Rapport des ventes`, { size: 13, bold: true });
  writer.text(`Période : ${from} → ${to}`, { size: 10 });
  writer.moveDown(6);
  writer.rule();
  const t = data.totals;
  const rows = [
    ['Commandes payées', String(t.paidOrders)],
    ['Chiffre d’affaires', formatMoney(t.grossSales)],
    ['Montant encaissé', formatMoney(t.collected)],
    ['En attente', `${t.pendingOrders} commande(s) · ${formatMoney(t.pendingAmount)}`],
    ['Remboursements', `${t.refundsCount} · ${formatMoney(t.refundsAmount)}`],
    ['Taxes', formatMoney(t.tax)],
    ['Service', formatMoney(t.serviceFee)],
    ['Frais de paiement', formatMoney(t.paymentFee)],
  ];
  for (const [label, value] of rows) {
    writer.text(label, { size: 10 });
    writer.lines.push(`BT /F2 10 Tf 380 ${writer.y.toFixed(2)} Td (${value.replace(/[()\\]/g, '')}) Tj ET`);
    writer.y -= 16;
  }
  writer.moveDown(8);
  writer.text('Par moyen de paiement', { size: 11, bold: true, color: [31, 45, 95] });
  for (const row of data.byMethod) {
    writer.text(`${row.method} : ${row.count} paiement(s) — ${formatMoney(row.amount)}`, { size: 9 });
    writer.y -= 14;
  }
  writer.moveDown(8);
  writer.text('Top produits', { size: 11, bold: true, color: [31, 45, 95] });
  for (const row of data.topProducts) {
    writer.text(`${row.product} — ${row.quantity} × — ${formatMoney(row.revenue)}`, { size: 9 });
    writer.y -= 14;
  }
  writer.footer(`Rapport ${from} → ${to}`);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="rapport-${from}-${to}.pdf"`);
  res.send(writer.toBuffer());
}

module.exports = { summary, salesCsv, summaryPdf };
