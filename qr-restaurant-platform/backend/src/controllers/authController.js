const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const config = require('../config/env');
const { logAudit } = require('../utils/audit');
const { asEmail, asString } = require('../utils/validation');
const { HttpError } = require('../middleware/errors');

const ROUNDS = 10;

function signToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, restaurantId: user.restaurant_id },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );
}

function serializeUser(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    restaurantId: user.restaurant_id,
  };
}

function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 8) {
    throw new HttpError(400, 'Le mot de passe doit contenir au moins 8 caractères');
  }
  if (password.length > 72) {
    throw new HttpError(400, 'Le mot de passe est trop long (72 caractères maximum)');
  }
  return password;
}

/**
 * Inscription publique volontairement limitée au rôle « client ».
 * Aucun personnel ne peut être créé ici : cela relève du gérant ou de l'admin plateforme.
 */
async function register(req, res) {
  const email = asEmail(req.body.email);
  const password = validatePassword(req.body.password);
  const name = asString(req.body.name, 'name', { max: 120, required: false });

  const existing = await pool.query('SELECT id FROM users WHERE lower(email) = $1', [email]);
  if (existing.rows.length > 0) {
    throw new HttpError(409, 'Email déjà utilisé');
  }

  const passwordHash = await bcrypt.hash(password, ROUNDS);
  const result = await pool.query(
    `INSERT INTO users (email, password_hash, role, restaurant_id, name)
     VALUES ($1, $2, 'client', NULL, $3)
     RETURNING id, email, name, role, restaurant_id`,
    [email, passwordHash, name]
  );
  const user = result.rows[0];
  await logAudit(pool, {
    userId: user.id,
    action: 'auth.register',
    entityType: 'user',
    entityId: user.id,
    details: { role: 'client' },
  });
  res.status(201).json({ user: serializeUser(user), token: signToken(user) });
}

async function login(req, res) {
  const email = asEmail(req.body.email);
  const password = typeof req.body.password === 'string' ? req.body.password : '';

  const result = await pool.query('SELECT * FROM users WHERE lower(email) = $1', [email]);
  const user = result.rows[0];
  const valid = user ? await bcrypt.compare(password, user.password_hash) : false;
  if (!user || !valid || !user.active) {
    throw new HttpError(401, 'Identifiants invalides');
  }

  await logAudit(pool, {
    restaurantId: user.restaurant_id,
    userId: user.id,
    action: 'auth.login',
    entityType: 'user',
    entityId: user.id,
  });

  res.json({ user: serializeUser(user), token: signToken(user) });
}

async function me(req, res) {
  let restaurant = null;
  if (req.user.restaurantId) {
    const result = await pool.query(
      'SELECT id, name, slug, phone, currency, timezone, settings, active FROM restaurants WHERE id = $1',
      [req.user.restaurantId]
    );
    restaurant = result.rows[0] || null;
  }
  res.json({ user: req.user, restaurant });
}

module.exports = {
  register,
  login,
  me,
  validatePassword,
  signToken,
  serializeUser,
  ROUNDS,
};
