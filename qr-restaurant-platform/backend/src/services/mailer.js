const nodemailer = require('nodemailer');
const config = require('../config/env');

let transporter = null;

/**
 * Transport SMTP unique, créé à la demande.
 * Retourne null si SMTP n'est pas configuré (les emails ne sont alors pas envoyés).
 */
function getTransporter() {
  if (!config.smtpHost || !config.smtpUser) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: config.smtpHost,
      port: config.smtpPort,
      secure: config.smtpSecure,
      auth: { user: config.smtpUser, pass: config.smtpPass },
    });
  }
  return transporter;
}

/**
 * Envoie un email. En cas d'absence de configuration SMTP, ne lève pas d'erreur
 * mais journalise l'échec (utile en développement).
 */
async function sendMail({ to, subject, text, html }) {
  const transport = getTransporter();
  if (!transport) {
    console.error(`[mailer] SMTP non configuré — email non envoyé à ${to} (sujet : ${subject})`);
    return { sent: false, reason: 'smtp_not_configured' };
  }
  try {
    await transport.sendMail({
      from: config.emailFrom,
      to,
      subject,
      text,
      html,
    });
    return { sent: true };
  } catch (err) {
    console.error(`[mailer] Échec d'envoi à ${to} :`, err.message);
    return { sent: false, reason: 'smtp_error' };
  }
}

/** Vérifie que l'envoi d'email est opérationnel. */
function isMailConfigured() {
  return Boolean(config.smtpHost && config.smtpUser);
}

module.exports = { sendMail, isMailConfigured };
