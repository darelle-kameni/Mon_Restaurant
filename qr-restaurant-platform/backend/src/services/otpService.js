const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');
const { sendMail } = require('./mailer');
const config = require('../config/env');

const ROUNDS = 10;

/** Génère un code à 6 chiffres. */
function generateCode() {
  return String(crypto.randomInt(100000, 1000000));
}

/**
 * Crée un code à usage unique pour un email, l'enregistre (hashé) et l'envoie
 * par email. Les codes précédents non utilisés sont invalidés.
 */
async function createAndSendCode(email) {
  const code = generateCode();
  const codeHash = await bcrypt.hash(code, ROUNDS);
  const expiresAt = new Date(Date.now() + config.otpExpiresMin * 60000);

  // Invalider les anciens codes non utilisés pour cet email.
  await pool.query(
    `UPDATE auth_codes SET used_at = NOW()
     WHERE email = $1 AND purpose = 'login' AND used_at IS NULL`,
    [email]
  );

  await pool.query(
    `INSERT INTO auth_codes (email, code_hash, purpose, expires_at)
     VALUES ($1, $2, 'login', $3)`,
    [email, codeHash, expiresAt]
  );

  const text = `Votre code de connexion est : ${code}\n\nCe code expire dans ${config.otpExpiresMin} minute(s).\nSi vous n'êtes pas à l'origine de cette demande, ignorez cet email.`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 480px; margin: auto; padding: 24px; border: 1px solid #eee; border-radius: 12px;">
      <h2 style="margin: 0 0 16px; color: #1F2D5F;">Votre code de connexion</h2>
      <p style="color: #444;">Saisissez ce code pour vous connecter à votre espace :</p>
      <div style="font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #1F2D5F; background: #F6F2E9; padding: 16px; border-radius: 8px; text-align: center;">${code}</div>
      <p style="color: #888; font-size: 13px;">Ce code expire dans ${config.otpExpiresMin} minute(s).</p>
      <p style="color: #888; font-size: 12px;">Si vous n'êtes pas à l'origine de cette demande, ignorez cet email.</p>
    </div>
  `;

  const result = await sendMail({
    to: email,
    subject: 'Votre code de connexion — Ndop Table',
    text,
    html,
  });

  return { sent: result.sent, reason: result.reason, expiresInMin: config.otpExpiresMin, code };
}

/**
 * Vérifie un code pour un email. Retourne true si le code est valide et non
 * expiré, et marque le code comme utilisé.
 */
async function verifyCode(email, code) {
  const result = await pool.query(
    `SELECT id, code_hash, expires_at
     FROM auth_codes
     WHERE email = $1 AND purpose = 'login' AND used_at IS NULL
     ORDER BY created_at DESC LIMIT 1`,
    [email]
  );
  const row = result.rows[0];
  if (!row) return false;
  if (new Date(row.expires_at) < new Date()) return false;

  const valid = await bcrypt.compare(code, row.code_hash);
  if (!valid) return false;

  await pool.query('UPDATE auth_codes SET used_at = NOW() WHERE id = $1', [row.id]);
  return true;
}

module.exports = { generateCode, createAndSendCode, verifyCode };
