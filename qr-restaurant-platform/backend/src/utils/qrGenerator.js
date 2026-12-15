const crypto = require('crypto');
const QRCode = require('qrcode');
const config = require('../config/env');

/** Jeton non devinable, encodage base64url (24 caractères). */
function generateQrToken() {
  return crypto.randomBytes(18).toString('base64url');
}

function buildTableQrUrl(token) {
  return `${config.publicAppUrl.replace(/\/$/, '')}/menu/${token}`;
}

async function generateTableQr(token) {
  const url = buildTableQrUrl(token);
  const qrImage = await QRCode.toDataURL(url, {
    width: 600,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: { dark: '#1F2D5F', light: '#FFFFFF' },
  });
  return { url, qrImage };
}

module.exports = { generateQrToken, buildTableQrUrl, generateTableQr };
