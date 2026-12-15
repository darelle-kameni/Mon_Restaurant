function requireRestaurantContext(req, res, next) {
  if (req.user?.role === 'admin' && !req.user.restaurantId) {
    return res.status(400).json({ error: 'Cette action nécessite un compte rattaché à un restaurant' });
  }
  if (!req.user?.restaurantId) {
    return res.status(403).json({ error: 'Aucun restaurant associé à ce compte' });
  }
  return next();
}

module.exports = { requireRestaurantContext };
