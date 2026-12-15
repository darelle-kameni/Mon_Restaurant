const { pool } = require('../config/db');
const { HttpError } = require('../middleware/errors');
const { logAudit } = require('../utils/audit');
const { asEnum, asInt, asUuid } = require('../utils/validation');
const { generateQrToken, generateTableQr } = require('../utils/qrGenerator');

const TABLE_STATUSES = [
  'libre',
  'occupee',
  'attente_paiement',
  'en_preparation',
  'prete',
  'addition_demandee',
  'a_nettoyer',
];

async function listTables(req, res) {
  const result = await pool.query(
    `SELECT t.id, t.restaurant_id, t.zone_id, t.number, t.status, t.created_at, t.updated_at,
            z.name AS zone_name
     FROM tables t
     LEFT JOIN zones z ON z.id = t.zone_id
     WHERE t.restaurant_id = $1
     ORDER BY t.number`,
    [req.user.restaurantId]
  );
  res.json(result.rows);
}

async function ensureZone(client, zoneId, restaurantId) {
  const result = await client.query('SELECT id FROM zones WHERE id = $1 AND restaurant_id = $2', [
    zoneId,
    restaurantId,
  ]);
  if (result.rows.length === 0) throw new HttpError(400, 'Zone introuvable pour ce restaurant');
}

async function createTable(req, res) {
  const number = asInt(req.body.number, 'number', { min: 1, max: 999 });
  const zoneId = req.body.zoneId ? asUuid(req.body.zoneId, 'zoneId') : null;
  if (zoneId) await ensureZone(pool, zoneId, req.user.restaurantId);

  const token = generateQrToken();
  const { url, qrImage } = await generateTableQr(token);
  const result = await pool.query(
    `INSERT INTO tables (restaurant_id, zone_id, number, qr_token)
     VALUES ($1, $2, $3, $4)
     RETURNING id, restaurant_id, zone_id, number, status, qr_token, created_at`,
    [req.user.restaurantId, zoneId, number, token]
  );
  const table = result.rows[0];
  await logAudit(pool, {
    restaurantId: req.user.restaurantId,
    userId: req.user.id,
    action: 'table.create',
    entityType: 'table',
    entityId: table.id,
    details: { number },
  });
  res.status(201).json({ ...table, qrData: url, qrImage });
}

async function updateTable(req, res) {
  const id = asUuid(req.params.id, 'id');
  const current = await pool.query(
    'SELECT * FROM tables WHERE id = $1 AND restaurant_id = $2',
    [id, req.user.restaurantId]
  );
  if (current.rows.length === 0) throw new HttpError(404, 'Table introuvable');

  const updates = [];
  const params = [];
  if (req.body.number !== undefined) {
    params.push(asInt(req.body.number, 'number', { min: 1, max: 999 }));
    updates.push(`number = $${params.length}`);
  }
  if (req.body.zoneId !== undefined) {
    const zoneId = req.body.zoneId ? asUuid(req.body.zoneId, 'zoneId') : null;
    if (zoneId) await ensureZone(pool, zoneId, req.user.restaurantId);
    params.push(zoneId);
    updates.push(`zone_id = $${params.length}`);
  }
  if (updates.length === 0) throw new HttpError(400, 'Aucune modification fournie');

  params.push(id, req.user.restaurantId);
  const result = await pool.query(
    `UPDATE tables SET ${updates.join(', ')}, updated_at = NOW()
     WHERE id = $${params.length - 1} AND restaurant_id = $${params.length}
     RETURNING id, zone_id, number, status, qr_token, created_at, updated_at`,
    params
  );
  res.json(result.rows[0]);
}

async function updateTableStatus(req, res) {
  const id = asUuid(req.params.id, 'id');
  const status = asEnum(req.body.status, 'status', TABLE_STATUSES);
  const result = await pool.query(
    `UPDATE tables SET status = $1, updated_at = NOW()
     WHERE id = $2 AND restaurant_id = $3
     RETURNING id, zone_id, number, status`,
    [status, id, req.user.restaurantId]
  );
  if (result.rows.length === 0) throw new HttpError(404, 'Table introuvable');
  await logAudit(pool, {
    restaurantId: req.user.restaurantId,
    userId: req.user.id,
    action: 'table.status',
    entityType: 'table',
    entityId: id,
    details: { status },
  });
  res.json(result.rows[0]);
}

async function regenerateQr(req, res) {
  const id = asUuid(req.params.id, 'id');
  const token = generateQrToken();
  const result = await pool.query(
    `UPDATE tables SET qr_token = $1, qr_revoked_at = NULL, updated_at = NOW()
     WHERE id = $2 AND restaurant_id = $3
     RETURNING id, number, qr_token`,
    [token, id, req.user.restaurantId]
  );
  if (result.rows.length === 0) throw new HttpError(404, 'Table introuvable');
  const { url, qrImage } = await generateTableQr(token);
  await logAudit(pool, {
    restaurantId: req.user.restaurantId,
    userId: req.user.id,
    action: 'table.qr_regenerate',
    entityType: 'table',
    entityId: id,
  });
  res.json({ ...result.rows[0], qrData: url, qrImage });
}

async function getTableQr(req, res) {
  const id = asUuid(req.params.id, 'id');
  const result = await pool.query(
    'SELECT id, number, qr_token FROM tables WHERE id = $1 AND restaurant_id = $2',
    [id, req.user.restaurantId]
  );
  if (result.rows.length === 0) throw new HttpError(404, 'Table introuvable');
  const { url, qrImage } = await generateTableQr(result.rows[0].qr_token);
  res.json({ ...result.rows[0], qrData: url, qrImage });
}

async function deleteTable(req, res) {
  const id = asUuid(req.params.id, 'id');
  const orders = await pool.query('SELECT count(*)::int AS count FROM orders WHERE table_id = $1', [id]);
  if (orders.rows[0].count > 0) {
    throw new HttpError(409, 'Cette table possède un historique de commandes : désactivez-la plutôt');
  }
  const result = await pool.query(
    'DELETE FROM tables WHERE id = $1 AND restaurant_id = $2 RETURNING id, number',
    [id, req.user.restaurantId]
  );
  if (result.rows.length === 0) throw new HttpError(404, 'Table introuvable');
  await logAudit(pool, {
    restaurantId: req.user.restaurantId,
    userId: req.user.id,
    action: 'table.delete',
    entityType: 'table',
    entityId: id,
    details: { number: result.rows[0].number },
  });
  res.json({ ok: true });
}

module.exports = {
  listTables,
  createTable,
  updateTable,
  updateTableStatus,
  regenerateQr,
  getTableQr,
  deleteTable,
  TABLE_STATUSES,
};
