const { HttpError } = require('../middleware/errors');

function asString(value, field, { min = 1, max = 255, required = true } = {}) {
  if (value === undefined || value === null) {
    if (!required) return null;
    throw new HttpError(400, `${field} est requis`);
  }
  if (typeof value !== 'string') throw new HttpError(400, `${field} doit être une chaîne`);
  const trimmed = value.trim();
  if (required && trimmed.length < min) throw new HttpError(400, `${field} est requis`);
  if (trimmed.length > max) throw new HttpError(400, `${field} est trop long (max ${max})`);
  if (!required && trimmed.length === 0) return null;
  return trimmed;
}

function asEmail(value) {
  const email = asString(value, 'email', { max: 255 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, 'Adresse email invalide');
  }
  return email;
}

function asInt(value, field, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (!Number.isInteger(number) || number < min || number > max) {
    throw new HttpError(400, `${field} doit être un entier entre ${min} et ${max}`);
  }
  return number;
}

function asNumber(value, field, { min = -Infinity, max = Infinity } = {}) {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof number !== 'number' || !Number.isFinite(number) || number < min || number > max) {
    throw new HttpError(400, `${field} doit être un nombre valide`);
  }
  return number;
}

function asEnum(value, field, allowed) {
  if (!allowed.includes(value)) {
    throw new HttpError(400, `${field} doit être l'une des valeurs : ${allowed.join(', ')}`);
  }
  return value;
}

function asBool(value, field, defaultValue = false) {
  if (value === undefined || value === null) return defaultValue;
  if (typeof value === 'boolean') return value;
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new HttpError(400, `${field} doit être un booléen`);
}

function asHexColor(value, field) {
  if (typeof value !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(value.trim())) {
    throw new HttpError(400, `${field} doit être une couleur hexadécimale (#RRGGBB)`);
  }
  return value.trim().toUpperCase();
}

function asUuid(value, field) {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new HttpError(400, `${field} est invalide`);
  }
  return value;
}

function asArray(value, field, { max = 100 } = {}) {
  if (!Array.isArray(value)) throw new HttpError(400, `${field} doit être un tableau`);
  if (value.length > max) throw new HttpError(400, `${field} contient trop d'éléments (max ${max})`);
  return value;
}

module.exports = { asString, asEmail, asInt, asNumber, asEnum, asBool, asHexColor, asUuid, asArray };
