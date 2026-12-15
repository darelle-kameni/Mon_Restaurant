const bcrypt = require('bcryptjs');
const { pool, withTransaction } = require('../config/db');
const { DEFAULT_SETTINGS } = require('../config/defaultSettings');
const { HttpError } = require('../middleware/errors');
const { logAudit } = require('../utils/audit');
const { mergeSettings } = require('../utils/settings');
const { asEmail, asString } = require('../utils/validation');
const { validatePassword, ROUNDS } = require('./authController');

function slugify(value) {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
}

async function createRestaurant(req, res) {
  const name = asString(req.body.name, 'name', { max: 255 });
  const slugInput = req.body.slug ? asString(req.body.slug, 'slug', { max: 80 }) : slugify(name);
  const slug = slugInput || slugify(name);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new HttpError(400, 'slug invalide (minuscules, chiffres et tirets)');
  }
  const phone = req.body.phone ? asString(req.body.phone, 'phone', { max: 50, required: false }) : null;
  const currency = req.body.currency
    ? asString(req.body.currency, 'currency', { max: 3 }).toUpperCase()
    : 'XOF';
  const managerInput = req.body.manager;
  let manager = null;
  if (managerInput) {
    manager = {
      email: asEmail(managerInput.email),
      password: validatePassword(managerInput.password),
      name: asString(managerInput.name, 'manager.name', { max: 120, required: false }),
    };
  }

  const restaurant = await withTransaction(async (client) => {
    const inserted = await client.query(
      `INSERT INTO restaurants (name, slug, phone, currency, settings)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, name, slug, phone, currency, timezone, settings, active, created_at`,
      [name, slug, phone, currency, JSON.stringify(DEFAULT_SETTINGS)]
    );
    const created = inserted.rows[0];

    if (manager) {
      const existing = await client.query('SELECT id FROM users WHERE lower(email) = $1', [
        manager.email,
      ]);
      if (existing.rows.length > 0) throw new HttpError(409, 'Email du gérant déjà utilisé');
      const hash = await bcrypt.hash(manager.password, ROUNDS);
      await client.query(
        `INSERT INTO users (email, password_hash, role, restaurant_id, name)
         VALUES ($1, $2, 'manager', $3, $4)`,
        [manager.email, hash, created.id, manager.name]
      );
    }
    await logAudit(client, {
      restaurantId: created.id,
      userId: req.user.id,
      action: 'restaurant.create',
      entityType: 'restaurant',
      entityId: created.id,
      details: { slug, managerEmail: manager?.email || null },
    });
    return created;
  });

  res.status(201).json(restaurant);
}

async function listRestaurants(req, res) {
  const result = await pool.query(
    `SELECT r.id, r.name, r.slug, r.phone, r.currency, r.timezone, r.settings, r.active, r.created_at,
            (SELECT count(*)::int FROM users u WHERE u.restaurant_id = r.id AND u.role = 'manager' AND u.active) AS managers,
            (SELECT count(*)::int FROM tables t WHERE t.restaurant_id = r.id) AS tables
     FROM restaurants r
     ORDER BY r.created_at DESC`
  );
  res.json(result.rows);
}

async function getMyRestaurant(req, res) {
  if (!req.user.restaurantId) throw new HttpError(404, 'Aucun restaurant associé');
  const result = await pool.query(
    `SELECT id, name, slug, phone, currency, timezone, settings, active
     FROM restaurants WHERE id = $1`,
    [req.user.restaurantId]
  );
  if (result.rows.length === 0) throw new HttpError(404, 'Restaurant introuvable');
  res.json(result.rows[0]);
}

async function updateMyRestaurant(req, res) {
  const restaurantId = req.user.restaurantId;
  if (!restaurantId) throw new HttpError(403, 'Aucun restaurant associé');

  const updates = [];
  const params = [];
  const changed = [];

  if (req.body.name !== undefined) {
    params.push(asString(req.body.name, 'name', { max: 255 }));
    updates.push(`name = $${params.length}`);
    changed.push('name');
  }
  if (req.body.phone !== undefined) {
    params.push(asString(req.body.phone, 'phone', { max: 50, required: false }));
    updates.push(`phone = $${params.length}`);
    changed.push('phone');
  }
  if (req.body.currency !== undefined) {
    const currency = asString(req.body.currency, 'currency', { max: 3 }).toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) throw new HttpError(400, 'Devise invalide (ex : XOF)');
    params.push(currency);
    updates.push(`currency = $${params.length}`);
    changed.push('currency');
  }
  if (req.body.timezone !== undefined) {
    params.push(asString(req.body.timezone, 'timezone', { max: 64 }));
    updates.push(`timezone = $${params.length}`);
    changed.push('timezone');
  }
  if (req.body.settings !== undefined) {
    const current = await pool.query('SELECT settings FROM restaurants WHERE id = $1', [restaurantId]);
    if (current.rows.length === 0) throw new HttpError(404, 'Restaurant introuvable');
    const merged = mergeSettings(current.rows[0].settings, req.body.settings);
    params.push(JSON.stringify(merged));
    updates.push(`settings = $${params.length}::jsonb`);
    changed.push('settings');
  }

  if (updates.length === 0) throw new HttpError(400, 'Aucune modification fournie');

  params.push(restaurantId);
  const result = await pool.query(
    `UPDATE restaurants SET ${updates.join(', ')}, updated_at = NOW()
     WHERE id = $${params.length}
     RETURNING id, name, slug, phone, currency, timezone, settings, active`,
    params
  );
  if (result.rows.length === 0) throw new HttpError(404, 'Restaurant introuvable');

  await logAudit(pool, {
    restaurantId,
    userId: req.user.id,
    action: 'restaurant.update',
    entityType: 'restaurant',
    entityId: restaurantId,
    details: { changed },
  });
  res.json(result.rows[0]);
}

module.exports = { createRestaurant, listRestaurants, getMyRestaurant, updateMyRestaurant, slugify };
