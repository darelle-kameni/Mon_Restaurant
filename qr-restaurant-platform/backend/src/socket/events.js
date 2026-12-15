function room(restaurantId, role) {
  return `restaurant:${restaurantId}:${role}`;
}

function managerRoom(restaurantId) {
  return room(restaurantId, 'managers');
}

function emitToRoles(io, restaurantId, roles, event, payload) {
  if (!io || !restaurantId) return;
  const rooms = new Set([managerRoom(restaurantId)]);
  for (const role of roles) rooms.add(room(restaurantId, role));
  io.to([...rooms]).emit(event, payload);
}

function emitCashPending(io, restaurantId, order) {
  emitToRoles(io, restaurantId, ['cashier'], 'order:cash_pending', order);
}

function emitOrderPaid(io, restaurantId, order) {
  emitToRoles(io, restaurantId, ['cook', 'server', 'cashier'], 'order:paid', order);
}

function emitOrderUpdated(io, restaurantId, order, meta = {}) {
  emitToRoles(io, restaurantId, ['cook', 'server', 'cashier'], 'order:updated', { order, ...meta });
}

function emitOrderReady(io, restaurantId, order) {
  emitToRoles(io, restaurantId, ['server', 'cashier'], 'order:ready', order);
}

module.exports = {
  room,
  managerRoom,
  emitToRoles,
  emitCashPending,
  emitOrderPaid,
  emitOrderUpdated,
  emitOrderReady,
};
