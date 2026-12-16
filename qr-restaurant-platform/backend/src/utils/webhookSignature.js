const crypto = require('crypto');

/**
 * Vérifie la signature HMAC d'un webhook de paiement.
 *
 * Prend en charge plusieurs formats d'en-têtes courants :
 *   - X-Webhook-Signature
 *   - X-Signature
 *   - X-Mtn-Signature
 *   - Authorization (Bearer <signature>)
 *
 * La comparaison est faite en temps constant (timingSafeEqual) pour éviter
 * les attaques par chronométrage.
 */
function extractSignature(headers) {
  if (!headers) return null;
  const candidates = [
    headers['x-webhook-signature'],
    headers['x-signature'],
    headers['x-mtn-signature'],
    headers['x-orange-signature'],
  ];
  for (const value of candidates) {
    if (value) return String(value);
  }
  // Format "Authorization: Bearer <signature>"
  const auth = headers['authorization'];
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    return auth.slice('Bearer '.length).trim();
  }
  return null;
}

function verifyHmacSignature({ secret, rawBody, signature, algorithm = 'sha256' }) {
  if (!secret || !signature || rawBody === undefined || rawBody === null) {
    return false;
  }
  // Accepte les signatures préfixées "sha256=".
  const normalized = String(signature).replace(/^sha256=/i, '');
  let expected;
  let provided;
  try {
    expected = Buffer.from(
      crypto.createHmac(algorithm, secret).update(rawBody).digest('hex'),
      'hex'
    );
    provided = Buffer.from(normalized, 'hex');
  } catch {
    return false;
  }
  if (expected.length === 0 || provided.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(expected, provided);
}

module.exports = { extractSignature, verifyHmacSignature };
