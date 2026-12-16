const { pool, withTransaction } = require('../config/db');
const { HttpError } = require('../middleware/errors');
const { logAudit } = require('../utils/audit');
const { asUuid, asString, asNumber } = require('../utils/validation');

function round2(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Ouvre une nouvelle session de caisse pour le restaurant de l'utilisateur.
 * Une seule session ouverte à la fois par restaurant.
 */
async function openSession({ restaurantId, openedBy, openingFloat = 0, note = null }) {
  const outcome = await withTransaction(async (client) => {
    // Vérifier qu'aucune session n'est déjà ouverte
    const active = await client.query(
      `SELECT id FROM cash_sessions
       WHERE restaurant_id = $1 AND status = 'ouverte'
       ORDER BY opened_at DESC LIMIT 1`,
      [restaurantId]
    );
    if (active.rows.length > 0) {
      throw new HttpError(409, 'Une session de caisse est déjà ouverte pour ce restaurant. Clôturez-la avant d’en ouvrir une nouvelle.');
    }

    const result = await client.query(
      `INSERT INTO cash_sessions (restaurant_id, opened_by, opening_float, note, status)
       VALUES ($1, $2, $3, $4, 'ouverte')
       RETURNING *`,
      [restaurantId, openedBy, round2(openingFloat), note]
    );
    const session = result.rows[0];

    await logAudit(client, {
      restaurantId,
      userId: openedBy,
      action: 'cash.session.open',
      entityType: 'cash_session',
      entityId: session.id,
      details: { openingFloat: round2(openingFloat), note: note || null },
    });

    return { session, created: true };
  });

  return outcome.session;
}

/**
 * Récupère la session ouverte actuelle d'un restaurant (null si aucune).
 */
async function getCurrentSession(restaurantId) {
  const result = await pool.query(
    `SELECT cs.*,
            u.name AS opened_by_name, u.email AS opened_by_email,
            cu.name AS closed_by_name, cu.email AS closed_by_email
     FROM cash_sessions cs
     LEFT JOIN users u ON u.id = cs.opened_by
     LEFT JOIN users cu ON cu.id = cs.closed_by
     WHERE cs.restaurant_id = $1 AND cs.status = 'ouverte'
     ORDER BY cs.opened_at DESC LIMIT 1`,
    [restaurantId]
  );
  if (result.rows.length === 0) return null;
  const row = result.rows[0];
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    openedBy: row.opened_by,
    openedByName: row.opened_by_name,
    openedByEmail: row.opened_by_email,
    openedAt: row.opened_at,
    openingFloat: Number(row.opening_float),
    closedBy: row.closed_by,
    closedByName: row.closed_by_name,
    closedByEmail: row.closed_by_email,
    closedAt: row.closed_at,
    closingAmount: row.closing_amount === null ? null : Number(row.closing_amount),
    note: row.note,
    status: row.status,
  };
}

/**
 * Récupère une session par son ID (avec vérification de restaurant).
 */
async function getSessionById(sessionId, restaurantId) {
  const result = await pool.query(
    `SELECT cs.*,
            u.name AS opened_by_name,
            cu.name AS closed_by_name
     FROM cash_sessions cs
     LEFT JOIN users u ON u.id = cs.opened_by
     LEFT JOIN users cu ON cu.id = cs.closed_by
     WHERE cs.id = $1 AND cs.restaurant_id = $2`,
    [sessionId, restaurantId]
  );
  if (result.rows.length === 0) throw new HttpError(404, 'Session de caisse introuvable');
  const row = result.rows[0];
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    openedBy: row.opened_by,
    openedByName: row.opened_by_name,
    openedAt: row.opened_at,
    openingFloat: Number(row.opening_float),
    closedBy: row.closed_by,
    closedByName: row.closed_by_name,
    closedAt: row.closed_at,
    closingAmount: row.closing_amount === null ? null : Number(row.closing_amount),
    note: row.note,
    status: row.status,
  };
}

/**
 * Liste toutes les sessions d'un restaurant (ouvertes et closes).
 */
async function listSessions(restaurantId, { limit = 50 } = {}) {
  const result = await pool.query(
    `SELECT cs.*,
            u.name AS opened_by_name,
            cu.name AS closed_by_name
     FROM cash_sessions cs
     LEFT JOIN users u ON u.id = cs.opened_by
     LEFT JOIN users cu ON cu.id = cs.closed_by
     WHERE cs.restaurant_id = $1
     ORDER BY cs.opened_at DESC
     LIMIT $2`,
    [restaurantId, Math.min(limit, 200)]
  );
  return result.rows.map((row) => ({
    id: row.id,
    restaurantId: row.restaurant_id,
    openedBy: row.opened_by,
    openedByName: row.opened_by_name,
    openedAt: row.opened_at,
    openingFloat: Number(row.opening_float),
    closedBy: row.closed_by,
    closedByName: row.closed_by_name,
    closedAt: row.closed_at,
    closingAmount: row.closing_amount === null ? null : Number(row.closing_amount),
    note: row.note,
    status: row.status,
  }));
}

/**
 * Clôture une session ouverte. Vérifie que le montant de clôture est cohérent
 * avec les mouvements enregistrés (optionnel, avertissement uniquement).
 */
async function closeSession({ sessionId, restaurantId, closedBy, closingAmount, note = null }) {
  const outcome = await withTransaction(async (client) => {
    const sessionResult = await client.query(
      `SELECT * FROM cash_sessions WHERE id = $1 AND restaurant_id = $2 FOR UPDATE`,
      [sessionId, restaurantId]
    );
    if (sessionResult.rows.length === 0) throw new HttpError(404, 'Session de caisse introuvable');
    const session = sessionResult.rows[0];
    if (session.status !== 'ouverte') {
      throw new HttpError(409, 'Cette session est déjà clôturée');
    }

    const movementsResult = await client.query(
      `SELECT COALESCE(sum(CASE WHEN type = 'entree' THEN amount ELSE -amount END), 0) AS net_movement,
              count(*)::int AS movement_count
       FROM cash_movements
       WHERE session_id = $1`,
      [sessionId]
    );
    const netMovement = Number(movementsResult.rows[0].net_movement || 0);

    const expectedClosing = round2(Number(session.opening_float) + netMovement);
    const providedClosing = round2(closingAmount);

    await client.query(
      `UPDATE cash_sessions
       SET status = 'close', closed_by = $1, closed_at = NOW(),
           closing_amount = $2, note = COALESCE($3, note), updated_at = NOW()
       WHERE id = $4 AND status = 'ouverte'
       RETURNING *`,
      [closedBy, providedClosing, note, sessionId]
    );

    await logAudit(client, {
      restaurantId,
      userId: closedBy,
      action: 'cash.session.close',
      entityType: 'cash_session',
      entityId: sessionId,
      details: {
        openingFloat: Number(session.opening_float),
        netMovement,
        expectedClosing,
        providedClosing,
        difference: round2(providedClosing - expectedClosing),
        note: note || null,
      },
    });

    return { session, netMovement, expectedClosing, providedClosing };
  });

  return {
    ...outcome.session,
    netMovement: outcome.netMovement,
    expectedClosing: outcome.expectedClosing,
    providedClosing: outcome.providedClosing,
    difference: round2(outcome.providedClosing - outcome.expectedClosing),
  };
}

/**
 * Ajoute un mouvement de caisse (entrée ou sortie) à une session ouverte.
 */
async function addMovement({ sessionId, restaurantId, type, amount, reason, createdBy }) {
  const outcome = await withTransaction(async (client) => {
    const sessionResult = await client.query(
      `SELECT id, status FROM cash_sessions WHERE id = $1 AND restaurant_id = $2 FOR UPDATE`,
      [sessionId, restaurantId]
    );
    if (sessionResult.rows.length === 0) throw new HttpError(404, 'Session de caisse introuvable');
    if (sessionResult.rows[0].status !== 'ouverte') {
      throw new HttpError(409, 'Impossible d’ajouter un mouvement sur une session clôturée');
    }

    const result = await client.query(
      `INSERT INTO cash_movements (restaurant_id, session_id, type, amount, reason, created_by)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [restaurantId, sessionId, type, round2(amount), reason || null, createdBy]
    );

    await logAudit(client, {
      restaurantId,
      userId: createdBy,
      action: `cash.movement.${type}`,
      entityType: 'cash_movement',
      entityId: result.rows[0].id,
      details: { sessionId, type, amount: round2(amount), reason: reason || null },
    });

    return result.rows[0];
  });

  return {
    id: outcome.id,
    sessionId: outcome.session_id,
    type: outcome.type,
    amount: Number(outcome.amount),
    reason: outcome.reason,
    createdBy: outcome.created_by,
    createdAt: outcome.created_at,
  };
}

/**
 * Liste les mouvements d'une session.
 */
async function listMovements(sessionId, restaurantId) {
  const result = await pool.query(
    `SELECT cm.*,
            u.name AS created_by_name
     FROM cash_movements cm
     LEFT JOIN users u ON u.id = cm.created_by
     WHERE cm.session_id = $1 AND cm.restaurant_id = $2
     ORDER BY cm.created_at DESC`,
    [sessionId, restaurantId]
  );
  return result.rows.map((row) => ({
    id: row.id,
    sessionId: row.session_id,
    type: row.type,
    amount: Number(row.amount),
    reason: row.reason,
    createdBy: row.created_by,
    createdByName: row.created_by_name,
    createdAt: row.created_at,
  }));
}

/**
 * Résumé de caisse pour une période donnée (ouverts + clôturés).
 */
async function getSummary(restaurantId, { from, to }) {
  const sessions = await pool.query(
    `SELECT status, opening_float, closing_amount
     FROM cash_sessions
     WHERE restaurant_id = $1
       AND opened_at >= $2::date
       AND opened_at < ($3::date + interval '1 day')`,
    [restaurantId, from, to]
  );

  const movements = await pool.query(
    `SELECT type, COALESCE(sum(amount), 0) AS total
     FROM cash_movements cm
     JOIN cash_sessions cs ON cs.id = cm.session_id
     WHERE cm.restaurant_id = $1
       AND cm.created_at >= $2::date
       AND cm.created_at < ($3::date + interval '1 day')
     GROUP BY type`,
    [restaurantId, from, to]
  );

  const byType = {};
  for (const row of movements.rows) {
    byType[row.type] = Number(row.total);
  }

  let totalOpening = 0;
  let totalClosing = 0;
  let openCount = 0;
  let closedCount = 0;
  for (const row of sessions.rows) {
    totalOpening += Number(row.opening_float || 0);
    if (row.status === 'close') {
      totalClosing += Number(row.closing_amount || 0);
      closedCount += 1;
    } else {
      openCount += 1;
    }
  }

  return {
    from,
    to,
    sessions: {
      open: openCount,
      closed: closedCount,
      total: openCount + closedCount,
    },
    floats: {
      totalOpening: round2(totalOpening),
      totalClosing: round2(totalClosing),
    },
    movements: {
      entree: round2(byType.entree || 0),
      sortie: round2(byType.sortie || 0),
      net: round2((byType.entree || 0) - (byType.sortie || 0)),
    },
  };
}

module.exports = {
  openSession,
  getCurrentSession,
  getSessionById,
  listSessions,
  closeSession,
  addMovement,
  listMovements,
  getSummary,
};
