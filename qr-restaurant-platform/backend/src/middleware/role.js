function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Non authentifié' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Accès interdit pour ce rôle' });
    }
    if (req.user.role !== 'admin' && allowedRoles.includes('__restaurant_required__') && !req.user.restaurantId) {
      return res.status(403).json({ error: 'Aucun restaurant associé à ce compte' });
    }
    next();
  };
}

module.exports = { authorize };
