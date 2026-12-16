const { pool } = require('../config/db');
const { HttpError } = require('../middleware/errors');
const { logAudit } = require('../utils/audit');

/**
 * Prestataires pris en charge. Chaque entrée décrit les champs de configuration
 * attendus (clés) et, pour chacun, s'il s'agit d'un secret à ne jamais exposer.
 */
const PROVIDERS = {
  mtn_momo: {
    label: 'MTN Mobile Money',
    fields: {
      api_user: { label: 'API User (X-Reference-Id)', secret: false },
      api_key: { label: 'Clé d’abonnement (API Key)', secret: true },
      base_url: { label: 'URL de base de l’API', secret: false },
      target_environment: { label: 'Environnement cible', secret: false },
      webhook_secret: { label: 'Secret de signature webhook (HMAC)', secret: true },
    },
  },
  orange_money: {
    label: 'Orange Money',
    fields: {
      merchant_code: { label: 'Code marchand', secret: false },
      username: { label: 'Nom d’utilisateur', secret: false },
      password: { label: 'Mot de passe', secret: true },
      base_url: { label: 'URL de base de l’API', secret: false },
      country: { label: 'Code pays (ex : CI, SN)', secret: false },
      webhook_secret: { label: 'Secret de signature webhook (HMAC)', secret: true },
    },
  },
};

function providerDefinition(provider) {
  const def = PROVIDERS[provider];
  if (!def) throw new HttpError(400, `Prestataire inconnu : ${provider}`);
  return def;
}

/**
 * Liste les providers avec leur état de configuration (sans exposer les secrets).
 */
function listProviders() {
  return Object.entries(PROVIDERS).map(([id, def]) => ({
    id,
    label: def.label,
    fields: Object.entries(def.fields).map(([key, field]) => ({
      key,
      label: field.label,
      secret: field.secret,
    })),
  }));
}

/**
 * Récupère les credentials d'un restaurant pour un provider,
 * en ne renvoyant QUE les champs non secrets (les secrets sont masqués).
 */
async function getCredentialsPublic(restaurantId) {
  const result = await pool.query(
    `SELECT provider, environment, enabled, config, updated_at
     FROM payment_credentials
     WHERE restaurant_id = $1
     ORDER BY provider`,
    [restaurantId]
  );
  const rows = result.rows.map((row) => {
    const def = PROVIDERS[row.provider];
    if (!def) return null;
    const config = row.config || {};
    const masked = {};
    for (const [key, field] of Object.entries(def.fields)) {
      if (field.secret) {
        masked[key] = config[key] ? '••••••••' : null;
      } else {
        masked[key] = config[key] ?? null;
      }
    }
    return {
      provider: row.provider,
      label: def.label,
      environment: row.environment,
      enabled: row.enabled,
      config: masked,
      updatedAt: row.updated_at,
    };
  });
  return rows.filter(Boolean);
}

/**
 * Récupère les credentials complets (secrets inclus) côté serveur,
 * pour un adaptateur de paiement. Ne doit JAMAIS être appelé depuis une route.
 */
async function getCredentialsSecret(restaurantId, provider) {
  providerDefinition(provider);
  const result = await pool.query(
    `SELECT environment, enabled, config
     FROM payment_credentials
     WHERE restaurant_id = $1 AND provider = $2`,
    [restaurantId, provider]
  );
  if (result.rows.length === 0) return null;
  const row = result.rows[0];
  return {
    provider,
    environment: row.environment,
    enabled: row.enabled,
    config: row.config || {},
  };
}

/**
 * Enregistre / met à jour les credentials d'un restaurant pour un provider.
 * Les secrets déjà enregistrés qui ne sont pas renvoyés (masqués) sont conservés.
 */
async function upsertCredentials({ restaurantId, provider, environment, enabled, config, userId }) {
  providerDefinition(provider);
  if (!['sandbox', 'production'].includes(environment)) {
    throw new HttpError(400, 'environment doit être "sandbox" ou "production"');
  }
  if (typeof config !== 'object' || config === null || Array.isArray(config)) {
    throw new HttpError(400, 'config doit être un objet');
  }

  const def = PROVIDERS[provider];
  const existing = await pool.query(
    `SELECT config FROM payment_credentials WHERE restaurant_id = $1 AND provider = $2`,
    [restaurantId, provider]
  );

  const current = existing.rows[0]?.config || {};
  const nextConfig = { ...current };
  for (const [key, field] of Object.entries(def.fields)) {
    const value = config[key];
    if (value === undefined) continue;
    if (field.secret && (value === null || value === '' || value === '••••••••')) {
      // Secret non renseigné (ou masqué) : on conserve l'existant.
      continue;
    }
    if (typeof value !== 'string') throw new HttpError(400, `${key} doit être une chaîne`);
    nextConfig[key] = value.trim();
  }

  const result = await pool.query(
    `INSERT INTO payment_credentials (restaurant_id, provider, environment, config, enabled, updated_at)
     VALUES ($1, $2, $3, $4::jsonb, $5, NOW())
     ON CONFLICT (restaurant_id, provider)
     DO UPDATE SET environment = EXCLUDED.environment,
                   config = EXCLUDED.config,
                   enabled = EXCLUDED.enabled,
                   updated_at = NOW()
     RETURNING provider, environment, enabled, updated_at`,
    [restaurantId, provider, environment, JSON.stringify(nextConfig), Boolean(enabled)]
  );

  await logAudit({
    restaurantId,
    userId,
    action: 'payment.credentials.update',
    entityType: 'payment_credentials',
    entityId: null,
    details: { provider, environment, enabled: Boolean(enabled) },
  });

  return result.rows[0];
}

/**
 * Supprime les credentials d'un restaurant pour un provider.
 */
async function deleteCredentials({ restaurantId, provider, userId }) {
  providerDefinition(provider);
  const result = await pool.query(
    `DELETE FROM payment_credentials WHERE restaurant_id = $1 AND provider = $2 RETURNING provider`,
    [restaurantId, provider]
  );
  if (result.rows.length === 0) throw new HttpError(404, 'Aucun identifiant à supprimer');

  await logAudit({
    restaurantId,
    userId,
    action: 'payment.credentials.delete',
    entityType: 'payment_credentials',
    entityId: null,
    details: { provider },
  });

  return { provider, removed: true };
}

module.exports = {
  PROVIDERS,
  listProviders,
  getCredentialsPublic,
  getCredentialsSecret,
  upsertCredentials,
  deleteCredentials,
};
