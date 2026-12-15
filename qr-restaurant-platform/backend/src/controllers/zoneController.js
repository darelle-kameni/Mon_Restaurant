const { pool } = require('../config/db');
const { HttpError } = require('../middleware/errors');
const { logAudit } = require('../utils/audit');
const { asInt, asString, asUuid } = require('../utils/validation');

async function listZones(req, res) {
  const result = await pool.query(
    `SELECT z.id, z.name, z.created_at,
            (SELECT count(*)::int FROM tables t WHERE t.zone_id = z.id) AS tables
     FROM zones z WHERE z.restaurant_id = $1 ORDER BY z.name`,
    [req.user.restaurantId]
  );
  res.json(result.rows);
}

async function createZone(req, res) {
  const name = asString(req.body.name, 'name', { max: 100 });
  const result = await pool.query(
    `INSERT INTO zones (restaurant_id, name) VALUES ($1, $2)
     RETURNING id, name, created_at`,
    [req.user.restaurantId, name]
  );
  await logAudit(pool, {
    restaurantId: req.user.restaurantId,
    userId: req.user.id,
    action: 'zone.create',
    entityType: 'zone',
    entityId: result.rows[0].id,
    details: { name },
  });
  res.status(201).json(result.rows[0]);
}

async function updateZone(req, res) {
  const id = asUuid(req.params.id, 'id');
  const name = asString(req.body.name, 'name', { max: 100 });
  const result = await pool.query(
    `UPDATE zones SET name = $1 WHERE id = $2 AND restaurant_id = $3
     RETURNING id, name, created_at`,
    [name, id, req.user.restaurantId]
  );
  if (result.rows.length === 0) throw new HttpError(404, 'Zone introuvable');
  res.json(result.rows[0]);
}

async function deleteZone(req, res) {
  const id = asUuid(req.params.id, 'id');
  const tables = await pool.query('SELECT count(*)::int AS count FROM tables WHERE zone_id = $1', [id]);
  if (tables.rows[0].count > 0) {
    throw new HttpError(409, 'Cette zone contient des tables : déplacez-les avant de la supprimer');
  }
  const result = await pool.query(
    'DELETE FROM zones WHERE id = $1 AND restaurant_id = $2 RETURNING id, name',
    [id, req.user.restaurantId]
  );
  if (result.rows.length === 0) throw new HttpError(404, 'Zone introuvable');
  await logAudit(pool, {
    restaurantId: req.user.restaurantId,
    userId: req.user.id,
    action: 'zone.delete',
    entityType: 'zone',
    entityId: id,
    details: { name: result.rows[0].name },
  });
  res.json({ ok: true });
}

module.exports = { listZones, createZone, updateZone, deleteZone };
