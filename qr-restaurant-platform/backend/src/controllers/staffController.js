const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');
const { HttpError } = require('../middleware/errors');
const { logAudit } = require('../utils/audit');
const { asBool, asEmail, asEnum, asString, asUuid } = require('../utils/validation');
const { validatePassword, ROUNDS } = require('./authController');

const STAFF_ROLES = ['manager', 'cook', 'server', 'cashier'];

async function listStaff(req, res) {
  const result = await pool.query(
    `SELECT id, email, name, role, active, created_at
     FROM users WHERE restaurant_id = $1 AND role <> 'client'
     ORDER BY created_at`,
    [req.user.restaurantId]
  );
  res.json(result.rows);
}

async function createStaff(req, res) {
  const email = asEmail(req.body.email);
  const password = validatePassword(req.body.password);
  const name = asString(req.body.name, 'name', { max: 120, required: false });
  const role = asEnum(req.body.role, 'role', STAFF_ROLES);

  const existing = await pool.query('SELECT id FROM users WHERE lower(email) = $1', [email]);
  if (existing.rows.length > 0) throw new HttpError(409, 'Email déjà utilisé');

  const hash = await bcrypt.hash(password, ROUNDS);
  const result = await pool.query(
    `INSERT INTO users (email, password_hash, role, restaurant_id, name)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, email, name, role, active, created_at`,
    [email, hash, role, req.user.restaurantId, name]
  );
  const user = result.rows[0];
  await logAudit(pool, {
    restaurantId: req.user.restaurantId,
    userId: req.user.id,
    action: 'staff.create',
    entityType: 'user',
    entityId: user.id,
    details: { role, email },
  });
  res.status(201).json(user);
}

async function updateStaff(req, res) {
  const id = asUuid(req.params.id, 'id');
  const target = await pool.query(
    `SELECT id, email, name, role, active FROM users
     WHERE id = $1 AND restaurant_id = $2 AND role <> 'client'`,
    [id, req.user.restaurantId]
  );
  if (target.rows.length === 0) throw new HttpError(404, 'Membre du personnel introuvable');
  const before = target.rows[0];

  const updates = [];
  const params = [];
  const changed = [];

  if (req.body.name !== undefined) {
    params.push(asString(req.body.name, 'name', { max: 120, required: false }));
    updates.push(`name = $${params.length}`);
    changed.push('name');
  }
  let nextRole = before.role;
  if (req.body.role !== undefined) {
    nextRole = asEnum(req.body.role, 'role', STAFF_ROLES);
    params.push(nextRole);
    updates.push(`role = $${params.length}`);
    changed.push('role');
  }
  let nextActive = before.active;
  if (req.body.active !== undefined) {
    nextActive = asBool(req.body.active, 'active');
    params.push(nextActive);
    updates.push(`active = $${params.length}`);
    changed.push('active');
  }
  if (req.body.password !== undefined) {
    const hash = await bcrypt.hash(validatePassword(req.body.password), ROUNDS);
    params.push(hash);
    updates.push(`password_hash = $${params.length}`);
    changed.push('password');
  }

  if (id === req.user.id && (nextActive === false || nextRole !== 'manager')) {
    throw new HttpError(400, 'Vous ne pouvez pas désactiver votre compte ni changer votre propre rôle');
  }

  const losesManager = before.role === 'manager' && (nextRole !== 'manager' || nextActive === false);
  if (losesManager) {
    const managers = await pool.query(
      `SELECT count(*)::int AS count FROM users WHERE restaurant_id = $1 AND role = 'manager' AND active`,
      [req.user.restaurantId]
    );
    if (managers.rows[0].count <= 1) {
      throw new HttpError(400, 'Le restaurant doit conserver au moins un gérant actif');
    }
  }

  if (updates.length === 0) throw new HttpError(400, 'Aucune modification fournie');
  params.push(id, req.user.restaurantId);
  const result = await pool.query(
    `UPDATE users SET ${updates.join(', ')}, updated_at = NOW()
     WHERE id = $${params.length - 1} AND restaurant_id = $${params.length} AND role <> 'client'
     RETURNING id, email, name, role, active, created_at`,
    params
  );
  if (result.rows.length === 0) throw new HttpError(404, 'Membre du personnel introuvable');

  await logAudit(pool, {
    restaurantId: req.user.restaurantId,
    userId: req.user.id,
    action: 'staff.update',
    entityType: 'user',
    entityId: id,
    details: { changed },
  });
  res.json(result.rows[0]);
}

module.exports = { listStaff, createStaff, updateStaff, STAFF_ROLES };
