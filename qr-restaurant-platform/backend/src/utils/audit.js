async function logAudit(db, { restaurantId = null, userId = null, action, entityType = null, entityId = null, details = {} }) {
  await db.query(
    `INSERT INTO audit_logs (restaurant_id, user_id, action, entity_type, entity_id, details)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [restaurantId, userId, action, entityType, entityId, JSON.stringify(details || {})]
  );
}

module.exports = { logAudit };
