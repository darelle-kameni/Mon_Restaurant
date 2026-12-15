const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const config = require('../config/env');

/**
 * Vérifie le JWT puis recharge l'utilisateur en base.
 * Le rôle et le restaurant ne sont donc jamais lus depuis le token seul :
 * une désactivation, un changement de rôle ou de restaurant est immédiat.
 */
async function authenticate(req, res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentification requise' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  try {
    const decoded = jwt.verify(token, config.jwtSecret);
    const result = await pool.query(
      `SELECT u.id, u.email, u.name, u.role, u.restaurant_id, u.active,
              r.active AS restaurant_active
       FROM users u
       LEFT JOIN restaurants r ON r.id = u.restaurant_id
       WHERE u.id = $1`,
      [decoded.sub]
    );
    const user = result.rows[0];
    if (!user || !user.active) {
      return res.status(401).json({ error: 'Compte inactif ou introuvable' });
    }
    if (user.restaurant_id && user.restaurant_active === false) {
      return res.status(403).json({ error: 'Espace restaurant désactivé' });
    }
    req.user = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      restaurantId: user.restaurant_id,
    };
    return next();
  } catch (err) {
    if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Session invalide ou expirée' });
    }
    return next(err);
  }
}

/** Authentification optionnelle (routes publiques enrichies). */
async function optionalAuthenticate(req, res, next) {
  if (!req.headers.authorization) return next();
  return authenticate(req, res, next);
}

module.exports = { authenticate, optionalAuthenticate };
