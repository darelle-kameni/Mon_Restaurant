const { pool } = require('../config/db');
const { HttpError } = require('../middleware/errors');
const { logAudit } = require('../utils/audit');
const { asUuid, asString, asEnum, asNumber } = require('../utils/validation');
const {
  openSession,
  getCurrentSession,
  getSessionById,
  listSessions,
  closeSession,
  addMovement,
  listMovements,
  getSummary,
} = require('../services/cashSessionService');

async function listSessionsHandler(req, res) {
  const limit = asNumber(req.query.limit, 'limit', { min: 1, max: 200, required: false }) || 50;
  const sessions = await listSessions(req.user.restaurantId, { limit });
  res.json(sessions);
}

async function getCurrentSessionHandler(req, res) {
  const session = await getCurrentSession(req.user.restaurantId);
  res.json(session); // null si aucune session ouverte
}

async function openSessionHandler(req, res) {
  const openingFloat = asNumber(req.body.opening_float, 'opening_float', { min: 0, required: false }) || 0;
  const note = asString(req.body.note, 'note', { max: 500, required: false }) || null;

  const session = await openSession({
    restaurantId: req.user.restaurantId,
    openedBy: req.user.id,
    openingFloat,
    note,
  });

  res.status(201).json(session);
}

async function getSessionHandler(req, res) {
  const id = asUuid(req.params.id, 'id');
  const session = await getSessionById(id, req.user.restaurantId);
  res.json(session);
}

async function closeSessionHandler(req, res) {
  const id = asUuid(req.params.id, 'id');
  const closingAmount = asNumber(req.body.closing_amount, 'closing_amount', { min: 0 });
  const note = asString(req.body.note, 'note', { max: 500, required: false }) || null;

  const result = await closeSession({
    sessionId: id,
    restaurantId: req.user.restaurantId,
    closedBy: req.user.id,
    closingAmount,
    note,
  });

  res.json(result);
}

async function addMovementHandler(req, res) {
  const sessionId = asUuid(req.params.sessionId, 'session_id');
  const type = asEnum(req.body.type, 'type', ['entree', 'sortie']);
  const amount = asNumber(req.body.amount, 'amount', { min: 0 });
  const reason = asString(req.body.reason, 'reason', { max: 255, required: false }) || null;

  const movement = await addMovement({
    sessionId,
    restaurantId: req.user.restaurantId,
    type,
    amount,
    reason,
    createdBy: req.user.id,
  });

  res.status(201).json(movement);
}

async function listMovementsHandler(req, res) {
  const sessionId = asUuid(req.params.sessionId, 'session_id');
  const movements = await listMovements(sessionId, req.user.restaurantId);
  res.json(movements);
}

async function summaryHandler(req, res) {
  const from = req.query.from || new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const to = req.query.to || new Date().toISOString().slice(0, 10);
  const data = await getSummary(req.user.restaurantId, { from, to });
  res.json(data);
}

module.exports = {
  listSessionsHandler,
  getCurrentSessionHandler,
  openSessionHandler,
  getSessionHandler,
  closeSessionHandler,
  addMovementHandler,
  listMovementsHandler,
  summaryHandler,
};
