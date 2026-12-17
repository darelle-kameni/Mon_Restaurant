const crypto = require('crypto');
const { pool, withTransaction } = require('../config/db');
const { HttpError } = require('../middleware/errors');
const { logAudit } = require('../utils/audit');
const {
  asArray,
  asEnum,
  asInt,
  asString,
  asUuid,
} = require('../utils/validation');
const {
  fetchOrderBundle,
  publicOrder,
  round2,
  addStatusHistory,
} = require('../services/orders');
const {
  createPaymentAttempt,
  cancelPendingPayments,
  serializePayment,
  initiateMobileMoney,
  resolveProvider,
} = require('../services/paymentService');
const { getCredentialsSecret } = require('../services/paymentCredentialsService');
const { emitCashPending } = require('../socket/events');
const { generateReceiptPdf } = require('../services/receipt');

const OPERATORS = ['mtn', 'orange'];

/**
 * Vérifie que le paiement Mobile Money est disponible pour l'opérateur choisi :
 * soit en mode simulation, soit via des identifiants réels configurés.
 */
async function assertMobileMoneyAvailable(restaurantId, operator) {
  const provider = resolveProvider(operator);
  if (provider === 'simulate') return;
  const credentials = await getCredentialsSecret(restaurantId, provider);
  if (!credentials || !credentials.enabled) {
    throw new HttpError(
      503,
      `Paiement ${provider} non configuré pour ce restaurant. Le gérant doit renseigner ses identifiants.`
    );
  }
}

async function getTableContext(db, token, { forShare = false } = {}) {
  if (typeof token !== 'string' || token.length < 8 || token.length > 100) {
    throw new HttpError(404, 'QR code introuvable');
  }
  const result = await db.query(
    `SELECT t.id AS table_id, t.number AS table_number, t.status AS table_status,
            t.qr_revoked_at, z.name AS zone_name,
            r.id AS restaurant_id, r.name AS restaurant_name, r.phone, r.currency, r.settings,
            r.active AS restaurant_active
     FROM tables t
     JOIN restaurants r ON r.id = t.restaurant_id
     LEFT JOIN zones z ON z.id = t.zone_id
     WHERE t.qr_token = $1`,
    [token]
  );
  const row = result.rows[0];
  if (!row || row.qr_revoked_at || row.restaurant_active === false) {
    throw new HttpError(404, 'QR code invalide ou révoqué');
  }
  if (forShare) {
    await db.query('SELECT id FROM tables WHERE id = $1 FOR SHARE', [row.table_id]);
  }
  return row;
}

async function getPublicMenu(db, restaurantId) {
  const [categories, products] = await Promise.all([
    db.query(
      `SELECT id, name, position FROM categories
       WHERE restaurant_id = $1 AND active = TRUE ORDER BY position, created_at`,
      [restaurantId]
    ),
    db.query(
      `SELECT id, category_id, name, description, price, available, photo_url, options, position
       FROM products WHERE restaurant_id = $1 ORDER BY position, created_at`,
      [restaurantId]
    ),
  ]);
  const grouped = new Map();
  for (const product of products.rows) {
    const key = product.category_id || 'uncategorized';
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push({
      id: product.id,
      categoryId: product.category_id,
      name: product.name,
      description: product.description,
      price: Number(product.price),
      available: product.available,
      photoUrl: product.photo_url,
      options: Array.isArray(product.options) ? product.options : [],
    });
  }
  const result = categories.rows.map((category) => ({
    id: category.id,
    name: category.name,
    position: category.position,
    products: grouped.get(category.id) || [],
  }));
  const uncategorized = grouped.get('uncategorized') || [];
  if (uncategorized.length > 0) {
    result.push({ id: 'uncategorized', name: 'Autres', position: 9999, products: uncategorized });
  }
  return result;
}

async function resolveTable(req, res) {
  const context = await getTableContext(pool, req.params.token);
  const categories = await getPublicMenu(pool, context.restaurant_id);
  res.json({
    restaurant: {
      name: context.restaurant_name,
      phone: context.phone,
      currency: context.currency,
      settings: context.settings || {},
    },
    table: {
      number: context.table_number,
      zone: context.zone_name || null,
      status: context.table_status,
    },
    categories,
  });
}

function normalizePhone(value) {
  return String(value || '').replace(/\D/g, '');
}

function maskPhone(value) {
  const digits = normalizePhone(value);
  if (digits.length < 4) return '—';
  return `${digits.slice(0, 2)}****${digits.slice(-2)}`;
}

function computeTotals({ subtotal, settings, paymentMethod }) {
  const taxRate = Number(settings?.taxRate || 0);
  const serviceRate = Number(settings?.serviceFeeRate || 0);
  const mobileFeeRate = Number(settings?.mobileMoneyFeeRate || 0);
  const tax = round2(subtotal * taxRate);
  const serviceFee = round2(subtotal * serviceRate);
  const paymentFee = paymentMethod === 'mobile_money' ? round2(subtotal * mobileFeeRate) : 0;
  return {
    tax,
    serviceFee,
    paymentFee,
    total: round2(subtotal + tax + serviceFee + paymentFee),
  };
}

function validateItems(rawItems) {
  const items = asArray(rawItems, 'items', { max: 50 });
  if (items.length === 0) throw new HttpError(400, 'Le panier est vide');
  return items.map((raw, index) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new HttpError(400, `items[${index}] invalide`);
    }
    const productId = asUuid(raw.productId, `items[${index}].productId`);
    const quantity = asInt(raw.quantity, `items[${index}].quantity`, { min: 1, max: 99 });
    const notes = raw.notes === undefined || raw.notes === null
      ? null
      : asString(raw.notes, `items[${index}].notes`, { max: 300, required: false });
    const optionIds = raw.options === undefined || raw.options === null ? [] : asArray(raw.options, `items[${index}].options`, { max: 20 });
    for (const optionId of optionIds) {
      if (typeof optionId !== 'string') throw new HttpError(400, `options invalides pour items[${index}]`);
    }
    const variantId = raw.variantId === undefined || raw.variantId === null
      ? null
      : asString(raw.variantId, `items[${index}].variantId`, { max: 100 });
    return { productId, quantity, notes, optionIds: [...new Set(optionIds)], variantId };
  });
}

async function createOrder(req, res) {
  const table = await getTableContext(pool, req.params.token);
  const paymentMethod = asEnum(req.body.paymentMethod, 'paymentMethod', ['caisse', 'mobile_money']);
  const items = validateItems(req.body.items);
  const notes = req.body.notes === undefined ? null : asString(req.body.notes, 'notes', { max: 500, required: false });
  const idempotencyKey = req.body.idempotencyKey
    ? asString(req.body.idempotencyKey, 'idempotencyKey', { max: 100 })
    : null;
  if (idempotencyKey && idempotencyKey.length < 8) {
    throw new HttpError(400, 'idempotencyKey trop court');
  }

  const orderType = req.body.orderType
    ? asEnum(req.body.orderType, 'orderType', ['sur_place', 'a_emporter', 'livraison'])
    : 'sur_place';

  const settings = table.settings || {};
  if (paymentMethod === 'caisse' && settings.cashEnabled === false) {
    throw new HttpError(400, 'Le paiement à la caisse est désactivé pour ce restaurant');
  }
  if (paymentMethod === 'mobile_money' && settings.mobileMoneyEnabled === false) {
    throw new HttpError(400, 'Le paiement Mobile Money est désactivé pour ce restaurant');
  }

  let operator = null;
  let phone = null;
  if (paymentMethod === 'mobile_money') {
    operator = asEnum(req.body.operator, 'operator', OPERATORS);
    phone = normalizePhone(req.body.phone);
    if (!/^\d{8,15}$/.test(phone)) {
      throw new HttpError(400, 'Numéro de téléphone Mobile Money invalide');
    }
    await assertMobileMoneyAvailable(table.restaurant_id, operator);
  }

  const result = await withTransaction(async (client) => {
    const context = await getTableContext(client, req.params.token);
    if (idempotencyKey) {
      const existing = await client.query(
        'SELECT id, table_id, restaurant_id FROM orders WHERE idempotency_key = $1',
        [idempotencyKey]
      );
      if (existing.rows.length > 0) {
        const row = existing.rows[0];
        if (row.table_id !== context.table_id || row.restaurant_id !== context.restaurant_id) {
          throw new HttpError(409, 'Clé d’idempotence déjà utilisée pour une autre commande');
        }
        const order = await fetchOrderBundle(client, row.id);
        return { existing: true, order };
      }
    }

    const productIds = [...new Set(items.map((item) => item.productId))];
    const productsResult = await client.query(
      `SELECT id, name, price, available, options, variants FROM products
       WHERE restaurant_id = $1 AND id = ANY($2::uuid[])
       FOR SHARE`,
      [context.restaurant_id, productIds]
    );
    const productMap = new Map(productsResult.rows.map((row) => [row.id, row]));

    const pricedItems = [];
    let subtotal = 0;
    for (const item of items) {
      const product = productMap.get(item.productId);
      if (!product) throw new HttpError(400, 'Un plat du panier est introuvable');
      if (!product.available) {
        throw new HttpError(409, `Le plat « ${product.name} » n'est plus disponible`);
      }
      const productOptions = Array.isArray(product.options) ? product.options : [];
      const productVariants = Array.isArray(product.variants) ? product.variants : [];
      const optionMap = new Map(productOptions.map((option) => [option.id, option]));
      const selectedOptions = [];
      for (const optionId of item.optionIds) {
        const option = optionMap.get(optionId);
        if (!option) throw new HttpError(400, `Option invalide pour « ${product.name} »`);
        selectedOptions.push({ id: option.id, name: option.name, price: Number(option.price) });
      }
      // Portion / taille : le client doit en choisir une si le plat en propose.
      let selectedVariant = null;
      let basePrice = Number(product.price);
      if (item.variantId) {
        const variant = productVariants.find((v) => v.id === item.variantId);
        if (!variant) throw new HttpError(400, `Portion invalide pour « ${product.name} »`);
        selectedVariant = variant;
        basePrice = Number(variant.price);
      } else if (productVariants.length > 0) {
        throw new HttpError(400, `Choisissez une portion pour « ${product.name} »`);
      }
      const unitPrice = round2(
        basePrice + selectedOptions.reduce((sum, option) => sum + option.price, 0)
      );
      const lineTotal = round2(unitPrice * item.quantity);
      subtotal = round2(subtotal + lineTotal);
      pricedItems.push({
        productId: product.id,
        productName: product.name,
        quantity: item.quantity,
        unitPrice,
        lineTotal,
        notes: item.notes,
        options: selectedOptions,
        variantName: selectedVariant ? selectedVariant.name : null,
      });
    }

    const totals = computeTotals({ subtotal, settings: context.settings || {}, paymentMethod });
    const status = paymentMethod === 'caisse' ? 'attente_caisse' : 'attente_mm';
    const trackingToken = crypto.randomBytes(24).toString('base64url');

    const orderInsert = await client.query(
      `INSERT INTO orders (restaurant_id, table_id, number, status, order_type, subtotal, tax, service_fee, payment_fee,
                           total, currency, payment_method, notes, tracking_token, idempotency_key, created_at, updated_at)
       VALUES ($1, $2, 'CMD-' || lpad(nextval('order_number_seq')::text, 6, '0'), $3, $4, $5, $6, $7, $8, $9, $10,
               $11, $12, $13, $14, NOW(), NOW())
       RETURNING *`,
      [
        context.restaurant_id,
        context.table_id,
        status,
        orderType,
        subtotal,
        totals.tax,
        totals.serviceFee,
        totals.paymentFee,
        totals.total,
        context.currency,
        paymentMethod,
        notes,
        trackingToken,
        idempotencyKey,
      ]
    );
    const order = orderInsert.rows[0];

    for (const item of pricedItems) {
      await client.query(
        `INSERT INTO order_items (order_id, product_id, product_name, quantity, unit_price, options, notes, line_total, variant_name)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9)`,
        [
          order.id,
          item.productId,
          item.productName,
          item.quantity,
          item.unitPrice,
          JSON.stringify(item.options),
          item.notes,
          item.lineTotal,
          item.variantName,
        ]
      );
    }

    const payment = await createPaymentAttempt(client, {
      orderId: order.id,
      restaurantId: context.restaurant_id,
      method: paymentMethod,
      amount: totals.total,
      fees: totals.paymentFee,
      operator,
      phone,
      provider: paymentMethod === 'mobile_money' ? resolveProvider(operator) : null,
    });
    await addStatusHistory(client, {
      orderId: order.id,
      restaurantId: context.restaurant_id,
      fromStatus: null,
      toStatus: status,
      reason: 'Commande créée par le client',
    });
    await client.query(
      `UPDATE tables SET status = 'attente_paiement', updated_at = NOW()
       WHERE id = $1 AND status = 'libre'`,
      [context.table_id]
    );
    await logAudit(client, {
      restaurantId: context.restaurant_id,
      action: 'order.create',
      entityType: 'order',
      entityId: order.id,
      details: { number: order.number, total: totals.total, paymentMethod, itemCount: pricedItems.length },
    });
    return { existing: false, orderId: order.id, paymentId: payment.id, restaurantId: context.restaurant_id, paymentMethod };
  });

  if (result.existing) {
    const order = result.order;
    const latest = await pool.query(
      `SELECT * FROM payments WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [order.id]
    );
    return res.status(200).json({
      order: publicOrder(order),
      trackingToken: order.trackingToken,
      payment: latest.rows[0] ? serializePayment(latest.rows[0]) : null,
      idempotent: true,
    });
  }

  const order = await fetchOrderBundle(pool, result.orderId, result.restaurantId);
  if (result.paymentMethod === 'caisse') {
    emitCashPending(req.app.get('io'), result.restaurantId, publicOrder(order));
  } else {
    await initiateMobileMoney({
      paymentId: result.paymentId,
      orderId: result.orderId,
      restaurantId: result.restaurantId,
    });
  }
  res.status(201).json({
    order: publicOrder(order),
    trackingToken: order.trackingToken,
  });
}

async function getPublicOrder(req, res) {
  const token = asString(req.params.trackingToken, 'trackingToken', { max: 100 });
  const orderResult = await pool.query(
    `SELECT o.*, t.number AS table_number, r.name AS restaurant_name, r.currency AS restaurant_currency,
            r.settings AS restaurant_settings, r.phone AS restaurant_phone, ${''}
            COALESCE((
              SELECT json_agg(json_build_object(
                'id', oi.id, 'productId', oi.product_id,
                'productName', COALESCE(oi.product_name, p.name),
                'quantity', oi.quantity, 'unitPrice', oi.unit_price,
                'options', oi.options, 'notes', oi.notes, 'lineTotal', oi.line_total
              ) ORDER BY oi.created_at)
              FROM order_items oi LEFT JOIN products p ON p.id = oi.product_id
              WHERE oi.order_id = o.id
            ), '[]'::json) AS items
     FROM orders o
     JOIN restaurants r ON r.id = o.restaurant_id
     LEFT JOIN tables t ON t.id = o.table_id
     WHERE o.tracking_token = $1`,
    [token]
  );
  if (orderResult.rows.length === 0) throw new HttpError(404, 'Commande introuvable');
  const row = orderResult.rows[0];
  const order = {
    id: row.id,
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
    notes: row.notes,
    tableNumber: row.table_number,
    items: (Array.isArray(row.items) ? row.items : []).map((item) => ({
      id: item.id,
      productId: item.productId,
      productName: item.productName,
      quantity: Number(item.quantity),
      unitPrice: Number(item.unitPrice),
      options: Array.isArray(item.options) ? item.options : [],
      variantName: item.variantName ?? null,
      notes: item.notes,
      lineTotal: Number(item.lineTotal),
    })),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    paidAt: row.paid_at,
    closedAt: row.closed_at,
  };
  const payments = await pool.query(
    `SELECT method, status, operator, phone, amount, reference, created_at, confirmed_at
     FROM payments WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1`,
    [row.id]
  );
  const paymentRow = payments.rows[0] || null;
  const payment = paymentRow
    ? {
        method: paymentRow.method,
        status: paymentRow.status,
        operator: paymentRow.operator,
        phone: maskPhone(paymentRow.phone),
        amount: Number(paymentRow.amount),
        reference: paymentRow.reference,
        createdAt: paymentRow.created_at,
        confirmedAt: paymentRow.confirmed_at,
      }
    : null;
  const history = await pool.query(
    `SELECT from_status, to_status, reason, created_at
     FROM order_status_history WHERE order_id = $1 ORDER BY created_at`,
    [row.id]
  );
  res.json({
    order,
    trackingToken: token,
    payment,
    history: history.rows.map((h) => ({
      fromStatus: h.from_status,
      toStatus: h.to_status,
      reason: h.reason,
      createdAt: h.created_at,
    })),
    restaurant: {
      name: row.restaurant_name,
      phone: row.restaurant_phone,
      currency: row.restaurant_currency,
      settings: row.restaurant_settings || {},
    },
  });
}

async function switchPaymentMethod(req, res, method) {
  const token = asString(req.params.trackingToken, 'trackingToken', { max: 100 });
  let operator = null;
  let phone = null;
  if (method === 'mobile_money') {
    operator = asEnum(req.body.operator, 'operator', OPERATORS);
    phone = normalizePhone(req.body.phone);
    if (!/^\d{8,15}$/.test(phone)) {
      throw new HttpError(400, 'Numéro de téléphone Mobile Money invalide');
    }
  }

  const outcome = await withTransaction(async (client) => {
    const orderResult = await client.query(
      `SELECT o.*, r.settings, r.currency
       FROM orders o JOIN restaurants r ON r.id = o.restaurant_id
       WHERE o.tracking_token = $1
       FOR UPDATE OF o`,
      [token]
    );
    if (orderResult.rows.length === 0) throw new HttpError(404, 'Commande introuvable');
    const order = orderResult.rows[0];
    if (order.status === 'paye' || order.paid_at) throw new HttpError(409, 'Cette commande est déjà payée');
    if (!['attente_mm', 'attente_caisse', 'echec'].includes(order.status)) {
      throw new HttpError(409, 'Cette commande ne peut plus changer de moyen de paiement');
    }
    const settings = order.settings || {};
    if (method === 'caisse' && settings.cashEnabled === false) {
      throw new HttpError(400, 'Le paiement à la caisse est désactivé');
    }
    if (method === 'mobile_money' && settings.mobileMoneyEnabled === false) {
      throw new HttpError(400, 'Le paiement Mobile Money est désactivé');
    }
    if (method === 'mobile_money') {
      await assertMobileMoneyAvailable(order.restaurant_id, operator);
    }

    await cancelPendingPayments(client, order.id);
    const totals = computeTotals({ subtotal: Number(order.subtotal), settings, paymentMethod: method });
    const nextStatus = method === 'caisse' ? 'attente_caisse' : 'attente_mm';
    await client.query(
      `UPDATE orders SET status = $1, payment_method = $2, payment_fee = $3,
                         total = $4, payment_reference = NULL, updated_at = NOW()
       WHERE id = $5`,
      [nextStatus, method, totals.paymentFee, totals.total, order.id]
    );
    if (order.status !== nextStatus) {
      await addStatusHistory(client, {
        orderId: order.id,
        restaurantId: order.restaurant_id,
        fromStatus: order.status,
        toStatus: nextStatus,
        reason: method === 'caisse' ? 'Passage au paiement caisse' : 'Passage au paiement Mobile Money',
      });
    }
    const payment = await createPaymentAttempt(client, {
      orderId: order.id,
      restaurantId: order.restaurant_id,
      method,
      amount: totals.total,
      fees: totals.paymentFee,
      operator,
      phone,
      provider: method === 'mobile_money' ? resolveProvider(operator) : null,
    });
    await logAudit(client, {
      restaurantId: order.restaurant_id,
      action: 'order.payment_method',
      entityType: 'order',
      entityId: order.id,
      details: { method, total: totals.total },
    });
    return { orderId: order.id, restaurantId: order.restaurant_id, paymentId: payment.id, method };
  });

  const order = await fetchOrderBundle(pool, outcome.orderId, outcome.restaurantId);
  if (outcome.method === 'caisse') {
    emitCashPending(req.app.get('io'), outcome.restaurantId, publicOrder(order));
  } else {
    await initiateMobileMoney({
      paymentId: outcome.paymentId,
      orderId: outcome.orderId,
      restaurantId: outcome.restaurantId,
    });
  }
  res.json({ order: publicOrder(order), trackingToken: token });
}

async function payMobileMoney(req, res) {
  return switchPaymentMethod(req, res, 'mobile_money');
}

async function payCash(req, res) {
  return switchPaymentMethod(req, res, 'caisse');
}

async function downloadReceipt(req, res) {
  const token = asString(req.params.trackingToken, 'trackingToken', { max: 100 });
  const orderResult = await pool.query(
    `SELECT o.*, t.number AS table_number, r.name AS restaurant_name, r.currency AS restaurant_currency,
            r.settings AS restaurant_settings
     FROM orders o
     JOIN restaurants r ON r.id = o.restaurant_id
     LEFT JOIN tables t ON t.id = o.table_id
     WHERE o.tracking_token = $1`,
    [token]
  );
  if (orderResult.rows.length === 0) throw new HttpError(404, 'Commande introuvable');
  const row = orderResult.rows[0];
  if (!row.paid_at) throw new HttpError(409, 'Le reçu sera disponible après confirmation du paiement');
  const order = await fetchOrderBundle(pool, row.id, row.restaurant_id);
  const paymentResult = await pool.query(
    `SELECT * FROM payments WHERE order_id = $1 AND status = 'confirme' ORDER BY confirmed_at DESC LIMIT 1`,
    [row.id]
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
  resolveTable,
  createOrder,
  getPublicOrder,
  payMobileMoney,
  payCash,
  downloadReceipt,
  maskPhone,
  normalizePhone,
  computeTotals,
};
