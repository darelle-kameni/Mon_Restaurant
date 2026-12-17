const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const config = require('../config/env');
const { logAudit } = require('../utils/audit');
const { asEmail, asString } = require('../utils/validation');
const { HttpError } = require('../middleware/errors');
const { createAndSendCode, verifyCode: verifyOtpCode } = require('../services/otpService');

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

/**
 * Connexion sans mot de passe : envoie un code à usage unique par email.
 */
async function requestCode(req, res) {
  const email = asEmail(req.body.email);

  // Anti-énumération : on ne révèle pas si l'email existe.
  const userResult = await pool.query(
    'SELECT id FROM users WHERE lower(email) = $1 AND active = TRUE',
    [email]
  );

  if (userResult.rows.length === 0) {
    return res.json({ ok: true });
  }

  const result = await createAndSendCode(email);

  const payload = { ok: true };
  // En développement, si SMTP n'est pas configuré, on expose le code pour les tests.
  if (!config.isProduction && !result.sent) {
    payload.devCode = result.code;
    payload.warning = 'SMTP non configuré : le code n’a pas été envoyé par email.';
  }

  res.json(payload);
}

/**
 * Vérifie le code reçu par email et connecte l'utilisateur (JWT).
 */
async function verifyCode(req, res) {
  const email = asEmail(req.body.email);
  const code = asString(req.body.code, 'code', { min: 6, max: 6 });
  if (!/^\d{6}$/.test(code)) throw new HttpError(400, 'Code invalide');

  const valid = await verifyOtpCode(email, code);
  if (!valid) throw new HttpError(401, 'Code invalide ou expiré');

  const userResult = await pool.query(
    'SELECT * FROM users WHERE lower(email) = $1 AND active = TRUE',
    [email]
  );
  const user = userResult.rows[0];
  if (!user) throw new HttpError(401, 'Compte inactif ou introuvable');

  await logAudit(pool, {
    restaurantId: user.restaurant_id,
    userId: user.id,
    action: 'auth.login_otp',
    entityType: 'user',
    entityId: user.id,
  });

  res.json({ user: serializeUser(user), token: signToken(user) });
}

/**
 * Connexion Google (OAuth2) — redirige vers l'écran de consentement Google.
 */
async function googleAuth(req, res) {
  if (!config.googleClientId || !config.googleCallbackUrl) {
    throw new HttpError(503, 'Connexion Google non configurée');
  }
  const params = new URLSearchParams({
    client_id: config.googleClientId,
    redirect_uri: config.googleCallbackUrl,
    response_type: 'code',
    scope: 'openid email profile',
    access_type: 'online',
    prompt: 'select_account',
  });
  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
}

/**
 * Callback Google — échange le code, récupère l'identité, connecte l'utilisateur.
 */
async function googleCallback(req, res) {
  const fail = (reason) => res.redirect(`${config.frontendUrl}/login?error=${reason}`);
  const code = req.query.code;
  if (!code) return fail('google');

  let tokenData;
  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: config.googleClientId,
        client_secret: config.googleClientSecret,
        redirect_uri: config.googleCallbackUrl,
        grant_type: 'authorization_code',
      }),
    });
    tokenData = await tokenRes.json();
  } catch {
    return fail('google');
  }
  if (!tokenData.access_token) return fail('google');

  let googleUser;
  try {
    const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    googleUser = await userRes.json();
  } catch {
    return fail('google');
  }
  const email = (googleUser.email || '').toLowerCase();
  if (!email) return fail('google');

  // Trouver l'utilisateur existant, sinon créer un compte « client » (sans restaurant).
  let userResult = await pool.query('SELECT * FROM users WHERE lower(email) = $1', [email]);
  let user = userResult.rows[0];
  if (!user) {
    // Mot de passe inutilisable : hash d'une chaîne aléatoire non récupérable.
    const randomHash = await bcrypt.hash(require('crypto').randomUUID(), ROUNDS);
    const inserted = await pool.query(
      `INSERT INTO users (email, password_hash, role, restaurant_id, name, active)
       VALUES ($1, $2, 'client', NULL, $3, TRUE) RETURNING *`,
      [email, randomHash, googleUser.name || googleUser.email]
    );
    user = inserted.rows[0];
  }
  if (!user.active) return fail('inactive');

  await logAudit(pool, {
    restaurantId: user.restaurant_id,
    userId: user.id,
    action: 'auth.login_google',
    entityType: 'user',
    entityId: user.id,
  });

  const token = signToken(user);
  return res.redirect(`${config.frontendUrl}/auth/google?token=${token}`);
}

module.exports = {
  register,
  login,
  me,
  requestCode,
  verifyCode,
  googleAuth,
  googleCallback,
  validatePassword,
  signToken,
  serializeUser,
  ROUNDS,
};
